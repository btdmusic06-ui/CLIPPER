import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const assets = new URL('../public/brand/', import.meta.url);
const file = (name) => readFileSync(new URL(name, assets));
const source = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const APPROVED_SHA = '7b5624fb642a9be1b4c57a4e0a4bd5701fd7399049b6b3dbda25218de8a7e211';

function pngDimensions(data) {
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(data.subarray(12, 16).toString('ascii'), 'IHDR');
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

test('published square identity is the exact owner-approved artwork', () => {
  for (const name of ['clipper-new-logo.png', 'clipper-stacked.png']) {
    assert.equal(sha(file(name)), APPROVED_SHA);
    assert.deepEqual(pngDimensions(file(name)), [1024, 1024]);
  }
});

test('website lockup, mark, favicons and PWA images retain proportional asset dimensions', () => {
  for (const [name, w, h] of [
    ['clipper-lockup.png', 827, 201], ['clipper-mark.png', 512, 512],
    ['favicon-16.png', 16, 16], ['favicon-32.png', 32, 32],
    ['apple-touch-icon.png', 180, 180], ['icon-192.png', 192, 192],
    ['icon-512.png', 512, 512],
  ]) assert.deepEqual(pngDimensions(file(name)), [w, h]);
  assert.equal(file('clipper-lockup.png')[25], 6, 'horizontal logo is RGBA');
  assert.equal(file('clipper-mark.png')[25], 6, 'X mark is RGBA');
  const ico = file('favicon.ico');
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 6);
  for (const [i, size] of [16, 32, 48, 64, 128, 256].entries()) {
    const row = 6 + 16 * i;
    const off = ico.readUInt32LE(row + 12), len = ico.readUInt32LE(row + 8);
    assert.deepEqual(pngDimensions(ico.subarray(off, off + len)), [size, size]);
  }
});

test('marketing components and public organization metadata identify the approved artwork', () => {
  const logo = source('app/components/ClipperLogo.tsx');
  assert.match(logo, /src="\/brand\/clipper-lockup\.png"/);
  assert.match(logo, /src="\/brand\/clipper-mark\.png"/);
  assert.match(logo, /aria-label=\{NAME\}/);
  assert.doesNotMatch(logo, /NAME\.split\(/);
  assert.match(source('app/page.tsx'), /logo:.*\/brand\/clipper-new-logo\.png/);
  assert.match(source('app/opengraph-image.tsx'), /clipper-lockup\.png/);
});
