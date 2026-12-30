import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cnBudget, download, fetchCn} from '../../scripts/forecast-io';
import {cleanPicture} from '../../scripts/encounter-forecast';
import {plainText} from '../encounter-forecast';

test('only approved CN paths reach fetch and redirects are rejected', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://tof-hub-ocsambf5xq-df.a.run.app/game-data/zh-CN/oow/seasons/s27.json');
    assert.equal(options.redirect, 'error');
    return new Response('{"season":27}');
  });
  const {signal} = cnBudget();
  for (const path of ['//other.test', '/game-data/zh-CN/../seq.json', '/game-data/zh-CN/seq.json?x',
    '/game-assets/webp/Hotta/Content/Resources/UI/../icon.webp']) {
    await assert.rejects(fetchCn(path, signal), /Unexpected CN resource/);
  }
  assert.deepEqual(await download('oow/seasons/s27.json', signal), {season:27});
  assert.equal(mock.mock.callCount(), 1);
});

test('rejects malformed, oversized or unsafe data before model validation', async t => {
  const {signal} = cnBudget();
  const bodies = ['{"a":{"__proto__":{}}}', '{"constructor":{}}', '{"prototype":{}}',
    new Uint8Array([34,255,34]), new Uint8Array(4 * 1024 * 1024 + 1)];
  t.mock.method(globalThis, 'fetch', async () => new Response(bodies.shift()));
  for (const error of [/Invalid CN field/, /Invalid CN field/, /Invalid CN field/, /utf-8/i, /Oversized/]) {
    await assert.rejects(download('fce.json', signal), error);
  }
  assert.equal(plainText('<b>Boss</b>\u202e1'), 'Boss 1');
});

test('a single deadline aborts pending requests and prevents late downloads', async t => {
  const {signal, remaining} = cnBudget(40);
  const mock = t.mock.method(globalThis, 'fetch', (_url: string, opts: RequestInit) =>
    new Promise((_resolve, reject) => {
      const timer = setTimeout(() => reject(Error('deadline missed')), 2000);
      opts.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(opts.signal?.reason);
      });
    }));
  await Promise.all(['seq.json', 'oow.json', 'fce.json'].map(file =>
    assert.rejects(download(file, signal), {name:'TimeoutError'})));
  await assert.rejects(download('team-raids.json', signal, 'handbook'), {name:'TimeoutError'});
  assert.equal(mock.mock.callCount(), 3);
  assert.equal(remaining(), 0);
});

test('image checks decode WebP and remove metadata', async () => {
  const sharp = require('../../../../scripts/lib/site-paths.cjs').sharp();
  const valid = await sharp({create:{width:2, height:2, channels:3, background:'red'}})
    .withMetadata().webp().toBuffer();
  const meta = await sharp(await cleanPicture(valid)).metadata();
  assert.equal(meta.width, 2);
  assert.equal(meta.exif, undefined);
  const fake = Buffer.from('RIFF0000WEBP');
  fake.writeUInt32LE(4, 4);
  await assert.rejects(cleanPicture(fake));
});
