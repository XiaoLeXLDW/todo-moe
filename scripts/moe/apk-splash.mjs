import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DENSITIES, renderSplash } from '../../apps/mobile/moe/brand/splash-screen.cjs';

const mobile = fileURLToPath(new URL('../../apps/mobile/', import.meta.url));
const require = createRequire(import.meta.url);
const Jimp = require('jimp-compact');
const { AndroidConfig } = require('@expo/config-plugins');
const { unzipSync } = createRequire(new URL('../../packages/core/package.json', import.meta.url))('fflate');
const splash = require('../../apps/mobile/app.json').expo.plugins.find(entry => entry[0] === 'expo-splash-screen')[1];

export function inspectSplashTable(table) {
    const blocks = new Map();
    for (const [, name, values] of table.matchAll(/^    resource 0x[\da-f]+ ([^\s]+)[^\r\n]*\r?\n((?: {6}[^\r\n]*(?:\r?\n|$))*)/gm)) {
        blocks.set(name, values);
    }
    const themeName = 'style/Theme.App.SplashScreen';
    const theme = blocks.get(themeName) ?? '';
    if (!theme.includes('=@drawable/splashscreen_logo') || !theme.includes('=@color/splashscreen_background') ||
        !theme.includes('=@style/AppTheme')) throw new Error('APK splash theme is missing its logo, background or app theme.');
    const parents = new Set([themeName]);
    for (const name of parents) {
        const style = blocks.get(name);
        if (!style) throw new Error('Missing compiled splash parent ' + name);
        // aapt2 prints the public framework attribute as its ID without a framework table.
        if (/0x01010668|windowSplashScreenBehavior|icon_preferred/.test(style)) throw new Error('Forced Android splash icon in ' + name);
        for (const [, parent] of style.matchAll(/parent=(style\/[^\s]+)/g)) parents.add(parent);
    }
    const colors = blocks.get('color/splashscreen_background') ?? '';
    for (const [qualifier, expected] of [
        ['', '#ff' + splash.backgroundColor.slice(1)], ['night', '#ff' + splash.dark.backgroundColor.slice(1)],
    ]) {
        if (!colors.toLowerCase().includes('(' + qualifier + ') ' + expected.toLowerCase())) throw new Error('Incorrect splash color (' + qualifier + ')');
    }
    if (!/\(v31\) @(?:0x0106001f|android:color\/system_neutral1_50)\b/.test(colors) ||
        !/\(night-v31\) @(?:0x01060028|android:color\/system_neutral1_900)\b/.test(colors)) {
        throw new Error('APK splash is missing the default Android dynamic day/night colors.');
    }
    const logos = new Map();
    for (const [, qualifiers, file, type] of (blocks.get('drawable/splashscreen_logo') ?? '').matchAll(/\(([^()]*)\) \(file\) (\S+) type=(\w+)/g)) {
        if (type !== 'PNG') throw new Error('Unexpected splash image type ' + type);
        logos.set(qualifiers, file);
    }
    for (const density of Object.keys(DENSITIES)) {
        if (!logos.has(density)) throw new Error('Missing splash image for ' + density);
    }
    return { logos, colors: colors.trim().split(/\r?\n/).map(value => value.trim()), themeCount: parents.size };
}

async function verifySplashPixels(logos, read) {
    const source = await Jimp.read(resolve(mobile, splash.image));
    const night = splash.dark.image === splash.image ? source : await Jimp.read(resolve(mobile, splash.dark.image));
    const verified = [];
    for (const [qualifier, path] of logos) {
        const density = qualifier.split('-').find(token => Object.hasOwn(DENSITIES, token));
        const bytes = read(path);
        if (!density || !bytes) throw new Error('Missing splash pixels for ' + qualifier);
        const image = await Jimp.read(Buffer.from(bytes));
        const expected = renderSplash(qualifier.split('-').includes('night') ? night : source, DENSITIES[density], splash.imageWidth);
        const { width, height, data } = image.bitmap;
        if (width !== expected.bitmap.width || height !== expected.bitmap.height) throw new Error('Wrong splash canvas size for ' + qualifier);
        const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]].map(([x, y]) => data[(y * width + x) * 4 + 3]);
        if (corners.some(alpha => alpha !== 0)) throw new Error('Opaque splash corner in ' + qualifier);
        // AAPT may discard RGB under fully transparent pixels. All visible RGBA must match the V2 master.
        const art = expected.bitmap.data;
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] !== art[i + 3] || (art[i + 3] &&
                (data[i] !== art[i] || data[i + 1] !== art[i + 1] || data[i + 2] !== art[i + 2]))) {
                throw new Error('Splash artwork differs from the V2 foreground at pixel ' + (i / 4) + ' in ' + qualifier);
            }
        }
        verified.push({ qualifier, path, sidePx: width, cornerAlpha: corners });
    }
    return verified;
}

export async function verifyGeneratedSplash(res) {
    const readXml = path => AndroidConfig.Resources.readResourcesXMLAsync({ path });
    let foundTheme = false;
    for (const dir of readdirSync(res).filter(name => /^values(?:-|$)/.test(name))) {
        const file = join(res, dir, 'styles.xml');
        if (!existsSync(file)) continue;
        const xml = await readXml(file);
        for (const style of xml.resources.style ?? []) {
            if (style.$.name !== 'Theme.App.SplashScreen') continue;
            if (style.item?.some(item => item.$.name === 'android:windowSplashScreenBehavior')) {
                throw new Error('Stale forced splash icon after prebuild in ' + file);
            }
            if (dir === 'values') foundTheme = true;
        }
    }
    if (!foundTheme) throw new Error('Prebuild did not write the splash theme.');
    for (const [dir, expected] of [['values', splash.backgroundColor], ['values-night', splash.dark.backgroundColor]]) {
        const xml = await readXml(join(res, dir, 'colors.xml'));
        if (xml.resources.color?.find(color => color.$.name === 'splashscreen_background')?._ !== expected) {
            throw new Error('Stale splash background after prebuild in ' + dir);
        }
    }
    const logos = new Map();
    for (const density of Object.keys(DENSITIES)) {
        for (const qualifier of [density, 'night-' + density]) {
            logos.set(qualifier, join(res, 'drawable-' + qualifier, 'splashscreen_logo.png'));
        }
    }
    return verifySplashPixels(logos, readFileSync);
}

export async function verifyApkSplash(apkPath, sdk, apk = readFileSync(apkPath)) {
    const aapt2 = join(sdk, 'build-tools/36.0.0', process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
    const table = execFileSync(aapt2, ['dump', 'resources', apkPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const { logos, colors, themeCount } = inspectSplashTable(table);
    // ShrinkResources renames the ZIP entries, so resolve their compiled paths before extracting.
    const paths = new Set(logos.values());
    const files = unzipSync(apk, { filter: entry => paths.has(entry.name) });
    return { bitmaps: await verifySplashPixels(logos, path => files[path]), colors, themeCount, forcedIcon: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
    if (!process.argv[2] || !sdk) throw new Error('Set ANDROID_HOME and pass the APK path.');
    console.log(JSON.stringify(await verifyApkSplash(resolve(process.argv[2]), sdk), null, 2));
}
