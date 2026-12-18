#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const mobile = path.resolve(__dirname, '..');
const brand = path.join(mobile, 'moe', 'brand');
const vector = path.join(brand, 'v2', 'target-check.xml');

function buildVectorDrawableXml(scale) {
  const xml = fs.readFileSync(vector, 'utf8');
  if (scale === undefined) return xml;
  if (!Number.isFinite(scale) || scale <= 0) throw new TypeError('Expected a positive scale.');
  return xml.replace(/(android:scale[XY]=")[^"]+"/g, (_match, prefix) => prefix + scale + '"');
}

function writeExpoImageResources(projectRoot) {
  const images = path.join(projectRoot, 'assets', 'images');
  fs.mkdirSync(images, { recursive: true });
  for (const layer of ['background', 'foreground', 'monochrome']) {
    fs.copyFileSync(path.join(projectRoot, 'moe', 'brand', layer + '.png'),
      path.join(images, 'android-icon-' + layer + '.png'));
  }
}

async function generateIcon(projectRoot = mobile) {
  // The standalone package command and Expo prebuild consume the same generator.
  const { writeAndroidLauncherResources } = require('../plugins/android-monochrome-icon');
  writeExpoImageResources(projectRoot);
  await writeAndroidLauncherResources(projectRoot);
}

if (require.main === module) generateIcon().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

module.exports = { buildVectorDrawableXml, generateIcon, writeExpoImageResources };
