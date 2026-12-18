const fs = require('node:fs/promises');
const path = require('node:path');
const { XML } = require('@expo/config-plugins');
const Jimp = require('jimp-compact');

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

function renderSplash(source, scale, widthDp) {
    const side = 288 * scale;
    const width = widthDp * scale;
    const inset = (side - width) / 2;
    return new Jimp(side, side, 0x00000000).composite(source.clone().contain(width, width), inset, inset);
}

async function writeSplashImages(projectRoot, res, config) {
    // Expo 54 paints the window color into the PNG as well as colors.xml. During
    // a launcher transition only the illustration should travel over the page.
    const light = await Jimp.read(path.resolve(projectRoot, config.image));
    const darkPath = config.dark?.image;
    const dark = darkPath && darkPath !== config.image ? await Jimp.read(path.resolve(projectRoot, darkPath)) : light;
    for (const [density, scale] of Object.entries(DENSITIES)) {
        const png = image => renderSplash(image, scale, config.imageWidth).getBufferAsync(Jimp.MIME_PNG);
        const day = await png(light);
        for (const [prefix, bytes] of [['drawable', day], ['drawable-night', dark === light ? day : await png(dark)]]) {
            const dir = path.join(res, prefix + '-' + density);
            await fs.mkdir(dir, { recursive: true });
            await fs.writeFile(path.join(dir, 'splashscreen_logo.png'), bytes);
        }
    }
}

async function removeForcedSplashIcon(res) {
    for (const entry of await fs.readdir(res, { withFileTypes: true })) {
        if (!entry.isDirectory() || !/^values(?:-|$)/.test(entry.name)) continue;
        const file = path.join(res, entry.name, 'styles.xml');
        const xml = await XML.readXMLAsync({ path: file, fallback: '<resources/>' });
        let changed = false;
        for (const style of xml.resources?.style ?? []) {
            if (style.$?.name !== 'Theme.App.SplashScreen' || !style.item) continue;
            const items = style.item.filter(item =>
                !(item.$?.name === 'android:windowSplashScreenBehavior' && item._?.trim() === 'icon_preferred'));
            if (items.length !== style.item.length) {
                style.item = items;
                changed = true;
            }
        }
        if (changed) await XML.writeXMLAsync({ path: file, xml });
    }
}

async function writeSystemSplashColors(res) {
    // These public colors are also used by MoeSystemColorsModule for the
    // default dynamic palette. Older Android versions use the Expo colors.
    for (const [qualifier, tone] of [['values-v31', 50], ['values-night-v31', 900]]) {
        const dir = path.join(res, qualifier);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, 'moe_splash.xml'),
            '<resources>\n    <color name="splashscreen_background">@android:color/system_neutral1_' + tone + '</color>\n</resources>\n');
    }
}

module.exports = { DENSITIES, renderSplash, writeSplashImages, removeForcedSplashIcon, writeSystemSplashColors };
