'use strict';

/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS boundary shared by deployment and the bundled exporter. */
const fs = require('node:fs');
const path = require('node:path');
/* eslint-enable @typescript-eslint/no-require-imports */

const CATALOG = /^game-data\/[^/]+\/(?:(runtime|datamine)\/)?(items(?:-mmo)?\.json)$/;
const FRAGMENT = 'Hotta/Content/Resources/UI/bag/FragmentImage';
const PNG = `game-assets/png/${FRAGMENT}.png`;
const WEBP = `game-assets/webp/${FRAGMENT}.webp`;

function validImage(file, format) {
  const stat = fs.statSync(file, {throwIfNoEntry: false});
  if (!stat?.isFile() || stat.size < 24) return false;
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(24);
    if (fs.readSync(fd, header) !== header.length) return false;
    return format === 'png'
      ? header.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
        && header.readUInt32BE(8) === 13 && header.toString('ascii', 12, 16) === 'IHDR'
        && header.readUInt32BE(16) > 0 && header.readUInt32BE(20) > 0
      : header.toString('ascii', 0, 4) === 'RIFF' && header.readUInt32LE(4) + 8 === stat.size
        && header.toString('ascii', 8, 12) === 'WEBP' && /^VP8[ LX]$/.test(header.toString('ascii', 12, 16));
  } finally {
    fs.closeSync(fd);
  }
}

/** Operates on the full release manifest paths, not only delta entries. */
function validateItemFragmentMedia(publicDir, names) {
  const actual = new Set(names);
  const catalogs = [...actual].filter(name => {
    const match = CATALOG.exec(name);
    if (!match) return false;
    const localeDir = name.split('/').slice(0, 2).join('/');
    // Prefer served runtime copies; do not let a stale full copy trigger the guard.
    return match[1] === 'runtime' || !actual.has(`${localeDir}/runtime/${match[2]}`);
  });
  const findShard = (catalog) => {
    const dataset = JSON.parse(fs.readFileSync(path.join(publicDir, catalog), 'utf8'));
    return Object.values(dataset).some(row => (row?.shard ?? row?.trade?.shard) === true);
  };
  const consumer = catalogs.find(findShard);
  if (!consumer) return;
  const missing = [[PNG, 'png'], [WEBP, 'webp']].filter(([name, format]) =>
    !actual.has(name) || !validImage(path.join(publicDir, name), format));
  if (missing.length) {
    throw new Error(`Items fragment media required by ${consumer}: missing or invalid ${missing.map(([name]) => name).join(', ')}. Re-export FragmentImage and package both formats with the catalog.`);
  }
}

module.exports = { validateItemFragmentMedia };

if (require.main === module) {
  if (process.argv.length !== 3) {
    console.error('Usage: node item-fragment-media.cjs PUBLIC_ROOT < JSON_FILE_NAMES');
    process.exitCode = 1;
  } else {
    try {
      validateItemFragmentMedia(process.argv[2], JSON.parse(fs.readFileSync(0, 'utf8')));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
