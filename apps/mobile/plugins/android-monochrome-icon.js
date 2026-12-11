const fs = require('node:fs');
const path = require('node:path');
const Jimp = require('jimp-compact');
const { createRunOncePlugin, withDangerousMod } = require('@expo/config-plugins');
const { buildVectorDrawableXml } = require('../scripts/generate_android_monochrome_icon');

const RESOURCE_DIR = path.join('android', 'app', 'src', 'main', 'res');
const VECTOR_DRAWABLE_NAME = 'ic_launcher_monochrome.xml';
const MONOCHROME_REFERENCE = '@drawable/ic_launcher_monochrome';
const ADAPTIVE_ICON_FILES = ['ic_launcher.xml', 'ic_launcher_round.xml'];
const LEGACY_PIXEL_SIZES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const MONO_TAG = '<monochrome android:drawable="' + MONOCHROME_REFERENCE + '"/>';

const defaultAdaptiveIconXml = () => [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
  '    <background android:drawable="@mipmap/ic_launcher_background"/>',
  '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>',
  '</adaptive-icon>', '',
].join('\n');

function patchAdaptiveIconXml(xml, themed = true) {
  const source = (xml || defaultAdaptiveIconXml()).replace(/\s*<monochrome\b[^>]*\/>/g, '');
  return source.replace(/\s*<\/adaptive-icon>\s*$/, (themed ? '\n    ' + MONO_TAG : '') + '\n</adaptive-icon>\n');
}

function applyAndroidMonochromeIconResources(projectRoot) {
  const resDir = path.join(projectRoot, RESOURCE_DIR);
  const drawable = path.join(resDir, 'drawable');
  fs.mkdirSync(drawable, { recursive: true });
  fs.writeFileSync(path.join(drawable, VECTOR_DRAWABLE_NAME), buildVectorDrawableXml());

  for (const filename of ADAPTIVE_ICON_FILES) {
    const basePath = path.join(resDir, 'mipmap-anydpi-v26', filename);
    const baseXml = fs.existsSync(basePath) ? fs.readFileSync(basePath, 'utf8') : defaultAdaptiveIconXml();
    for (const api of [26, 33]) {
      const folder = path.join(resDir, 'mipmap-anydpi-v' + api);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, filename), patchAdaptiveIconXml(baseXml, api === 33));
    }
  }
}

const brandImage = (root, name) => Jimp.read(path.join(root, 'moe', 'brand', name + '.png'));

async function writeAndroidLegacyIconResources(projectRoot, layers) {
  const [background, foreground] = layers || await Promise.all(
    ['background', 'foreground'].map(name => brandImage(projectRoot, name)));
  if (background.bitmap.width !== background.bitmap.height ||
      background.bitmap.width !== foreground.bitmap.width ||
      background.bitmap.height !== foreground.bitmap.height) {
    throw new Error('Android launcher layers must use equally sized square canvases.');
  }
  const artwork = background.clone().composite(foreground, 0, 0);

  await Promise.all(Object.entries(LEGACY_PIXEL_SIZES).map(async ([density, size]) => {
    const layerSize = size * 108 / 72;
    const inset = (layerSize - size) / 2;
    const square = artwork.clone().resize(layerSize, layerSize).crop(inset, inset, size, size);
    const round = square.clone();
    const radius = size / 2;
    round.scan(0, 0, size, size, (x, y, i) => {
      const distance = Math.hypot(x + 0.5 - radius, y + 0.5 - radius);
      round.bitmap.data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, radius + 0.5 - distance)));
    });
    const dir = path.join(projectRoot, RESOURCE_DIR, 'mipmap-' + density);
    await fs.promises.mkdir(dir, { recursive: true });
    // Expo uses lossless PNG bytes at its .webp resource paths with its pinned Jimp backend.
    await Promise.all([['ic_launcher.webp', square], ['ic_launcher_round.webp', round]].map(async ([name, icon]) => {
      await fs.promises.writeFile(path.join(dir, name), await icon.getBufferAsync(Jimp.MIME_PNG));
    }));
  }));
}

async function writeAndroidLauncherResources(projectRoot) {
  applyAndroidMonochromeIconResources(projectRoot);
  const types = ['background', 'foreground', 'monochrome'];
  const layers = await Promise.all(types.map(name => brandImage(projectRoot, name)));
  await writeAndroidLegacyIconResources(projectRoot, layers);
  for (const [density, legacySize] of Object.entries(LEGACY_PIXEL_SIZES)) {
    const side = legacySize * 108 / 48;
    const folder = path.join(projectRoot, RESOURCE_DIR, 'mipmap-' + density);
    for (const [index, name] of types.entries()) {
      const input = layers[index];
      const destination = path.join(folder, 'ic_launcher_' + name + '.webp');
      if (input.bitmap.width === side && input.bitmap.height === side) {
        fs.copyFileSync(path.join(projectRoot, 'moe', 'brand', name + '.png'), destination);
      } else {
        const scaled = input.clone().resize(side, side);
        if (name !== 'background') {
          // Area sampling can transfer one or two alpha levels to a neighbouring
          // pixel whose centre falls beyond the 66dp grid at smaller densities.
          const radius = side * 33 / 108;
          scaled.scan(0, 0, side, side, (x, y, i) => {
            if (scaled.bitmap.data[i + 3] && Math.hypot(x + .5 - side / 2, y + .5 - side / 2) > radius) {
              scaled.bitmap.data.fill(0, i, i + 4);
            }
          });
        }
        await fs.promises.writeFile(destination, await scaled.getBufferAsync(Jimp.MIME_PNG));
      }
    }
  }
}

const withAndroidMonochromeIcon = config => withDangerousMod(config, [
  'android',
  async modConfig => {
    await writeAndroidLauncherResources(modConfig.modRequest.projectRoot);
    return modConfig;
  },
]);

module.exports = createRunOncePlugin(withAndroidMonochromeIcon, 'mindwtr-android-monochrome-icon', '2.0.0');
module.exports.writeAndroidLauncherResources = writeAndroidLauncherResources;
module.exports.__testables = {
  ADAPTIVE_ICON_FILES, MONOCHROME_REFERENCE, RESOURCE_DIR, VECTOR_DRAWABLE_NAME,
  applyAndroidMonochromeIconResources, defaultAdaptiveIconXml, patchAdaptiveIconXml, writeAndroidLegacyIconResources,
};
