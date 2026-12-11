#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const mobile = fileURLToPath(new URL('../../apps/mobile/', import.meta.url));
const brand = path.join(mobile, 'moe', 'brand');
const source = path.join(brand, 'v2');
const layoutPath = path.join(source, 'layout.json');
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const digest = data => createHash('sha256').update(data).digest('hex');
const layout = await readJson(layoutPath);

function render(...args) {
  const python = process.env.TODO_MOE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  execFileSync(python, ['-B', fileURLToPath(new URL('./render-brand.py', import.meta.url)), ...args], { stdio: 'inherit' });
}

// Raster masters are checked in, so normal packaging needs no SVG backend.
// Artists can explicitly refresh both master rasters using their offline Sharp installation.
if (process.argv.includes('--refresh-vector-masters')) {
  const sharp = require(process.env.TODO_MOE_SHARP || 'sharp');
  render('--svg-only');
  const illustration = await sharp(path.join(source, 'checklist.svg')).ensureAlpha()
    .png({ compressionLevel: 9, palette: false }).toBuffer();
  const svg = (await readFile(path.join(brand, 'monochrome.svg'), 'utf8'))
    .replace('<svg ', '<svg width="1728" height="1728" ');
  const coverage = await sharp(Buffer.from(svg)).ensureAlpha().extractChannel('alpha').png().toBuffer();
  await writeFile(path.join(source, 'checklist-2048.png'), illustration);
  await writeFile(path.join(source, layout.monochrome.coverage), coverage);
  layout.monochrome.vectorSha256 = digest(await readFile(path.join(source, layout.monochrome.vector)));
  layout.monochrome.coverageSha256 = digest(coverage);
  await writeFile(layoutPath, JSON.stringify(layout, null, 2) + '\n');
}
render();
process.env.EXPO_IMAGE_UTILS_NO_SHARP = '1';
const { generateIcon } = require('../../apps/mobile/scripts/generate_android_monochrome_icon');
await generateIcon(mobile);

// Match expo-splash-screen's 288dp canvas and the imageWidth configured by this app.
const { generateImageAsync, generateImageBackgroundAsync, compositeImagesAsync } = require('@expo/image-utils');
const config = require('../../apps/mobile/app.json').expo.plugins.find(plugin => plugin[0] === 'expo-splash-screen')[1];
for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const side = 288 * scale;
  const width = config.imageWidth * scale;
  const background = await generateImageBackgroundAsync({ width: side, height: side, backgroundColor: '#0D141B' });
  const { source: foreground } = await generateImageAsync({}, {
    src: path.join(brand, 'icon.png'), width, height: width, resizeMode: 'contain',
  });
  const offset = (side - width) / 2;
  const splash = await compositeImagesAsync({ background, foreground, x: offset, y: offset });
  for (const theme of ['', '-night']) {
    const dir = path.join(mobile, 'android/app/src/main/res', 'drawable' + theme + '-' + density);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'splashscreen_logo.png'), splash);
  }
}

const historical = (await readdir(brand)).filter(name => /^family-mascot-v[1-6]-.*\.png$/.test(name)).sort();
if (historical.length !== 6) throw new Error('The six historical mascot masters must all be present.');
const files = [...historical, ...(await readdir(source)).sort().map(file => 'v2/' + file),
  'foreground.png', 'background.png', 'icon.png', 'monochrome.svg', 'monochrome.png'];
const manifest = {
  artwork: 'v2-checklist-personal-mascot-18dp',
  layout: 'v2/layout.json',
  launcherBackground: layout.background,
  badgeBounds432: layout.badge.stickerBounds,
  safeCircleDp: 2 * layout.safeRadiusDp,
  files: await Promise.all(files.map(async file => {
    const data = await readFile(path.join(brand, file));
    return { file, bytes: data.length, sha256: digest(data) };
  })),
};
await writeFile(path.join(brand, 'asset-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Rebuilt Todo Moe V2 artwork, adaptive and themed launchers, five density fallbacks and splash assets.');
