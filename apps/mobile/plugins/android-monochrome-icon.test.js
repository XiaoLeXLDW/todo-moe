const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('node:crypto');
const Jimp = require('jimp-compact');
import { describe, expect, it } from 'vitest';
const { buildVectorDrawableXml } = require('../scripts/generate_android_monochrome_icon');
const {
  writeAndroidLauncherResources,
  __testables: {
    ADAPTIVE_ICON_FILES,
    MONOCHROME_REFERENCE,
    RESOURCE_DIR,
    VECTOR_DRAWABLE_NAME,
    applyAndroidMonochromeIconResources,
    patchAdaptiveIconXml,
    writeAndroidLegacyIconResources,
  },
} = require('./android-monochrome-icon');

describe('android monochrome icon packaging', () => {
  it('builds a transparent vector drawable glyph', () => {
    const xml = buildVectorDrawableXml();

    expect(xml).toContain('<vector');
    expect(xml).toContain('android:width="108dp"');
    expect(xml).toContain('android:viewportWidth="1024"');
    expect(xml).toContain('android:fillColor="#FFFFFFFF"');
    expect(xml).toContain('android:fillColor="#00000000"');
    expect(xml).toContain('android:strokeColor="#FFFFFFFF"');
    expect(xml).toContain('android:strokeWidth="56.507"');
    expect(xml).toContain('android:strokeLineCap="round"');
    expect(xml).toContain('android:strokeLineJoin="round"');
    expect(xml).toContain('android:scaleX="0.86" android:scaleY="0.86"');
    expect((xml.match(/<path/g) || []).length).toBe(2);
    expect(xml).toContain('M438.993,484.065 L505.168,549.282 L751.144,302.33');
    expect(xml).not.toContain('<background');
  });

  it('rewrites adaptive icon XML to use the vector monochrome drawable', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`;

    const patched = patchAdaptiveIconXml(xml);

    expect(patched).toContain(`<monochrome android:drawable="${MONOCHROME_REFERENCE}"/>`);
    expect(patched).not.toContain('@mipmap/ic_launcher_monochrome');
    expect(patchAdaptiveIconXml(patched)).toBe(patched);
  });

  it('adds a monochrome layer if Expo has not generated one yet', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;

    expect(patchAdaptiveIconXml(xml)).toContain(`<monochrome android:drawable="${MONOCHROME_REFERENCE}"/>`);
  });

  it('writes vector resources and patches both launcher XML files', () => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mindwtr-monochrome-icon-'));

    try {
      applyAndroidMonochromeIconResources(projectRoot);

      const resDir = path.join(projectRoot, RESOURCE_DIR);
      const vectorPath = path.join(resDir, 'drawable', VECTOR_DRAWABLE_NAME);
      expect(fs.readFileSync(vectorPath, 'utf8')).toContain('<vector');

      for (const filename of ADAPTIVE_ICON_FILES) {
        const read = api => fs.readFileSync(path.join(resDir, 'mipmap-anydpi-v' + api, filename), 'utf8');
        expect(read(26)).toContain('@mipmap/ic_launcher_foreground');
        expect(read(26)).not.toContain('<monochrome');
        expect(read(33)).toContain(`<monochrome android:drawable="${MONOCHROME_REFERENCE}"/>`);
      }
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });

  it('reproduces the approved 432px layers and keeps all five adaptive densities inside 66dp', async () => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-moe-v2-icon-'));
    try {
      const brand = path.join(projectRoot, 'moe/brand');
      fs.mkdirSync(brand, { recursive: true });
      const layers = {
        foreground: '00f38c058d443dfb067bba9b379edec9c429268a727639269f1a8025e8080914',
        background: '3c1eb4002ca7118e6f05a121b9180632e6bce4274cde9618c62f5aad2af9ebe4',
        monochrome: '9d34ea021442c7cc7ef660b1651443c6da0f38e4a8def35ab1a33a1b42b40054',
      };
      for (const name of Object.keys(layers)) {
        fs.copyFileSync(path.join(__dirname, '../moe/brand', name + '.png'), path.join(brand, name + '.png'));
      }
      await writeAndroidLauncherResources(projectRoot);
      for (const [density, size] of Object.entries({ mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 })) {
        for (const [name, expectedHash] of Object.entries(layers)) {
          const image = await Jimp.read(path.join(projectRoot, RESOURCE_DIR, 'mipmap-' + density, 'ic_launcher_' + name + '.webp'));
          expect([image.bitmap.width, image.bitmap.height]).toEqual([size, size]);
          if (size === 432) expect(createHash('sha256').update(image.bitmap.data).digest('hex')).toBe(expectedHash);
          if (name === 'background') continue;
          let outside = 0;
          image.scan(0, 0, size, size, (x, y, i) => {
            if (image.bitmap.data[i + 3] && Math.hypot(x + .5 - size / 2, y + .5 - size / 2) > size * 33 / 108) outside++;
          });
          expect(outside).toBe(0);
        }
      }
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });

  it('uses the 72dp desktop window and clips only the round legacy icon at every density', async () => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-moe-legacy-icon-'));
    try {
      const brand = path.join(projectRoot, 'moe', 'brand');
      fs.mkdirSync(brand, { recursive: true });
      const background = new Jimp(108, 108, 0xef180aff);
      background.composite(new Jimp(72, 72, 0x283644ff), 18, 18);
      const foreground = new Jimp(108, 108, 0);
      foreground.composite(new Jimp(36, 36, 0xffffffff), 36, 36);
      await Promise.all([
        background.writeAsync(path.join(brand, 'background.png')),
        foreground.writeAsync(path.join(brand, 'foreground.png')),
      ]);
      await writeAndroidLegacyIconResources(projectRoot);

      for (const [density, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
        const dir = path.join(projectRoot, RESOURCE_DIR, `mipmap-${density}`);
        const [square, round] = await Promise.all(
          ['ic_launcher.webp', 'ic_launcher_round.webp'].map((name) => Jimp.read(path.join(dir, name))),
        );
        expect([square.bitmap.width, square.bitmap.height, round.bitmap.width, round.bitmap.height])
          .toEqual([size, size, size, size]);
        expect(square.getPixelColor(2, 2)).toBe(0x283644ff);
        expect(round.getPixelColor(0, 0) & 255).toBe(0);
        const bright = (image) => Array.from({ length: size }, (_, x) =>
          image.bitmap.data[4 * (x + (size / 2) * size)] > 180).filter(Boolean).length;
        expect(bright(square)).toBe(size / 2);
        expect(bright(round)).toBe(size / 2);
        expect(round.getPixelColor(size / 2, size / 2)).toBe(0xffffffff);
      }
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });
});
