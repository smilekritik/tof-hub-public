const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');

const mappings = ['MappingItemId.json', 'MappingItemIdAndName.json', 'MappingItemIdAndColor.json'];
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function snapshot(root) {
  root = fs.realpathSync(root);
  const meta = readJson(path.join(root, 'export-version.json'));
  if (typeof meta.version !== 'string' || !meta.version || typeof meta.branch !== 'string' || !meta.branch) {
    throw new Error('Snapshot must have known version and branch in export-version.json');
  }
  const validationFile = path.join(root, 'export-validation.json');
  const validation = fs.existsSync(validationFile) ? readJson(validationFile) : null;
  const coverage = validation ? {
    mode: validation.mode, valid: validation.valid === true, passed: validation.passedChecks,
    total: validation.totalChecks,
    missing: (validation.results || []).filter(row => !row.found).map(row => row.label),
  } : null;
  const files = new Map();
  function add(file) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    if (files.has(relative.toLowerCase())) throw new Error('Ambiguous case-insensitive path: ' + relative);
    files.set(relative.toLowerCase(), {relative, file});
  }
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    if (!fs.lstatSync(dir).isDirectory() || fs.lstatSync(dir).isSymbolicLink()) throw new Error('Expected real directory: ' + dir);
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      if (entry.isSymbolicLink()) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && /\.json$/i.test(entry.name)) add(file);
    }
  }
  const hotta = path.join(root, 'Hotta');
  if (fs.existsSync(hotta) && fs.lstatSync(hotta).isSymbolicLink()) throw new Error('Unexpected Hotta link');
  walk(path.join(hotta, 'Content'));
  for (const name of mappings) {
    const file = path.join(root, name);
    if (fs.existsSync(file) && fs.lstatSync(file).isFile()) add(file);
  }
  return {version:meta.version, branch:meta.branch, coverage, files};
}

function tableRows(value) {
  if (record(value) && record(value.Rows)) return value.Rows;
  if (Array.isArray(value)) {
    const tables = value.filter(item => record(item) && record(item.Rows));
    if (tables.length === 1) return tables[0].Rows;
  }
  return null;
}
function rowDiff(before, after) {
  const a = tableRows(before), b = tableRows(after);
  if (!a || !b) return null;
  const old = Object.keys(a).sort(), next = Object.keys(b).sort();
  return {
    added: next.filter(key => !Object.hasOwn(a, key)),
    removed: old.filter(key => !Object.hasOwn(b, key)),
    changed: old.filter(key => Object.hasOwn(b,key) && !isDeepStrictEqual(a[key],b[key])),
  };
}
const digest = data => crypto.createHash('sha256').update(data).digest('hex');

function compareSnapshots(oldRoot, newRoot) {
  const old = snapshot(oldRoot), next = snapshot(newRoot);
  if (old.branch !== next.branch) throw new Error('Refusing to compare different client branches: ' + old.branch + ' vs ' + next.branch);
  if (old.version === next.version) throw new Error('Both snapshots declare the same version');
  const common = [...old.files.keys()].filter(key => next.files.has(key)).sort();
  const oldOnly = [...old.files.keys()].filter(key => !next.files.has(key));
  const newOnly = [...next.files.keys()].filter(key => !old.files.has(key));
  const identical = [], formattingOnly = [], changed = [], unreadable = [];
  for (const key of common) {
    const a = old.files.get(key), b = next.files.get(key);
    const aa = fs.readFileSync(a.file), bb = fs.readFileSync(b.file);
    const oldHash = digest(aa), newHash = digest(bb);
    if (oldHash === newHash) { identical.push(b.relative); continue; }
    try {
      const av = JSON.parse(aa.toString('utf8').replace(/^\uFEFF/, ''));
      const bv = JSON.parse(bb.toString('utf8').replace(/^\uFEFF/, ''));
      if (isDeepStrictEqual(av,bv)) formattingOnly.push(b.relative);
      else changed.push({file:b.relative, oldHash, newHash, rows:rowDiff(av,bv)});
    } catch {
      unreadable.push(b.relative);
    }
  }
  return {
    branch:old.branch, from:old.version, to:next.version,
    olderCoverage:old.coverage, newerCoverage:next.coverage,
    summary:{olderFiles:old.files.size,newerFiles:next.files.size,compared:common.length,identical:identical.length,formattingOnly:formattingOnly.length,changed:changed.length,unreadable:unreadable.length,olderOnlyNotCompared:oldOnly.length,newerOnlyNotCompared:newOnly.length},
    identical, formattingOnly, changed, unreadable,
    newerOnlyNotCompared:newOnly.sort().map(key => next.files.get(key).relative),
    // File-only entries are not proof of additions/removals in the client, especially with partial exports.
    limitation:'Only data JSON present in both snapshots is compared (byte equality, then semantic comparison if changed). Files missing on either side are not proof of game-content additions or deletions. Coverage measures export requirements, not whole-client content.',
  };
}
module.exports = {compareSnapshots};
if (require.main === module || process.argv[1] === '-') {
  try {
    const [oldRoot,newRoot,...rest] = process.argv.slice(2);
    if (!oldRoot || !newRoot || rest.length) throw new Error('Usage: node compare-readable-snapshots.cjs <older raw> <newer raw>');
    process.stdout.write(JSON.stringify(compareSnapshots(oldRoot,newRoot),null,2)+'\n');
  } catch(error) { console.error(error.message); process.exitCode = 1; }
}
