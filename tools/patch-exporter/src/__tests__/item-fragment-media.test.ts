import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { buildReleasePackage } from '../release-package';
import { validateItemFragmentMedia } from '../../../../scripts/lib/item-fragment-media.cjs';

const reference = 'Hotta/Content/Resources/UI/bag/FragmentImage';
const png = `game-assets/png/${reference}.png`;
const webp = `game-assets/webp/${reference}.webp`;
const catalog = 'game-data/en/runtime/items-mmo.json';
const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=', 'base64');
const webpBytes = Buffer.from('524946463c000000574542505650382030000000d001009d012a0100010001402625a00274ba01f80003b000fef2eb7ffcd815cd73eff7ffd2e0fd2e0fd2e0ffd2900000', 'hex');

function fixture(t: TestContext) {
  const scratch = path.resolve(__dirname, '../../../../ignore/item-fragment-media');
  fs.mkdirSync(scratch, {recursive: true});
  const root = fs.mkdtempSync(path.join(scratch, 'run-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const publicDir = path.join(root, 'public');
  const write = (name: string, bytes: string | Buffer) => {
    const file = path.join(publicDir, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, bytes);
  };
  return {root, publicDir, write};
}

test('both fragment images must be present in the manifest when a served catalog has shards', t => {
  const {publicDir, write} = fixture(t);
  write(catalog, JSON.stringify({1: {shard: true}}));
  write(png, pngBytes);
  write(webp, webpBytes);
  assert.throws(() => validateItemFragmentMedia(publicDir, [catalog]), /FragmentImage\.png.*FragmentImage\.webp/);
  assert.throws(() => validateItemFragmentMedia(publicDir, [catalog, webp]), /FragmentImage\.png/);
  assert.throws(() => validateItemFragmentMedia(publicDir, [catalog, png]), /FragmentImage\.webp/);
  assert.doesNotThrow(() => validateItemFragmentMedia(publicDir, [catalog, png, webp]));
});

test('uses runtime over a stale mirror, and respects explicit false over a legacy shard', t => {
  const {publicDir, write} = fixture(t);
  const mirror = 'game-data/en/datamine/items-mmo.json';
  write(mirror, JSON.stringify({1: {trade: {shard: true}}}));
  write(catalog, JSON.stringify({1: {shard: false, trade: {shard: true}}}));
  assert.doesNotThrow(() => validateItemFragmentMedia(publicDir, [catalog, mirror]));
  assert.throws(() => validateItemFragmentMedia(publicDir, [mirror]), /FragmentImage/);
});

test('refuses packaging corrupt fragment media and preserves both formats across a delta', async t => {
  const {root, publicDir, write} = fixture(t);
  const outFile = path.join(root, 'update.zip');
  write(catalog, JSON.stringify({1: {shard: true}}));
  write(png, pngBytes);
  write(webp, '<html>not the image</html>');
  await assert.rejects(buildReleasePackage({publicDir, outFile, jobs: 1}), /invalid.*FragmentImage\.webp/);
  assert.equal(fs.existsSync(outFile), false);
  write(webp, webpBytes);
  const full = await buildReleasePackage({publicDir, outFile, jobs: 1});
  assert.ok(full.manifest.files[png]);
  assert.ok(full.manifest.files[webp]);
  write(catalog, JSON.stringify({2: {shard: true}}));
  const delta = await buildReleasePackage({publicDir, outFile: path.join(root, 'delta.zip'), baseline: full.manifest, jobs: 1});
  assert.equal(delta.manifest.packed, 1);
  assert.ok(delta.manifest.files[png]);
  assert.ok(delta.manifest.files[webp]);
});
