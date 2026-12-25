'use strict';
const fs = require('node:fs');
const path = require('node:path');

const content = 'Hotta/Content/';
const folders = ['Resources/Abilities/NPC', 'Resources/CoreBlueprints/Character/Monster'];
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const lower = s => s.toLowerCase();
const bossFamily = id => {
  const m = /^boss_hum_(\d+)(?:_|$)/i.exec(id);
  return m ? 'boss_hum_' + Number(m[1]) : lower(id).replace(/_(?:team8p|t8p|8p)(?:_.*)?$/, '');
};
const raidAsset = f => /(?:^|[/_])(?:team8p|t8p|8p)(?:[/_.]|$)/i.test(f);
const otherMode = f => /(?:^|[/_.-])(?:mmo|balance)(?:$|[/_.-])/i.test(f);
const classKey = id => lower(id).replace(/^boss_hum_0*(\d+)/, (_, n) => 'boss_hum_' + n);
const tableFields = /duration|interval|period|time|delay|stacks?/i;
const effectField = /^(?:GameplayEffect(?:Class)?|EffectClass|MechanicEffect(?:Class)?)$/;
const normalizeRef = ref => {
  const s = ref?.ObjectPath || ref?.AssetPathName;
  if (typeof s !== 'string' || (!s.startsWith('/Game/') && !s.startsWith(content))) return null;
  const parts = (s.startsWith('/Game/') ? s.slice(6) : s.slice(content.length)).split('/');
  // UE appends the exported object or object index after the package name.
  if (!parts.every(p => /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?$/.test(p)) ||
    parts.slice(0, -1).some(p => p.includes('.')) || !/^Resources(?:OverSea)?$/i.test(parts[0])) return null;
  return content + parts.slice(0, -1).concat(parts.at(-1).split('.')[0]).join('/') + '.json';
};
const objectKey = ref => typeof ref === 'string' ? ref : ref?.Key || null;
const uniqueBy = (xs, k) => [...new Map(xs.map(x => [k(x), x])).values()];
const order = xs => xs.sort((a,b) => compare(JSON.stringify(a), JSON.stringify(b)));

// All paths in the report are export-relative. Missing optional packages are evidence
// gaps, not a reason to substitute a nearby boss, difficulty or regional table.
function sourceIndex(rawRoot, read, issues) {
  let root = null;
  const cache = new Map();
  try { if (fs.existsSync(rawRoot)) root = fs.realpathSync(rawRoot); } catch { issues.add('inaccessible-raw-export'); }
  if (!root) issues.add('missing-raw-export');
  const safe = rel => {
    if (!root || typeof rel !== 'string' || !/^Hotta\/Content\/Resources(?:OverSea)?\//i.test(rel) ||
        !rel.split('/').every(s => s && s !== '.' && s !== '..' && !/[\\:\0]/.test(s))) return null;
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) return null;
    let resolved;
    try { resolved = fs.realpathSync(abs); } catch { issues.add('inaccessible-path: ' + rel); return null; }
    const inside = path.relative(root, resolved);
    return inside && !path.isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + path.sep) ? resolved : null;
  };
  function objects(file) {
    if (!cache.has(file)) {
      const abs = safe(file);
      let value;
      try {
        if (abs) value = JSON.parse(read(abs, 'utf8').replace(/^\uFEFF/, ''));
      } catch (e) {
        issues.add('unreadable-package: ' + file);
      }
      if (!Array.isArray(value)) issues.add((abs ? 'invalid-package: ' : 'missing-package: ') + file);
      cache.set(file, Array.isArray(value) ? value : []);
    }
    return cache.get(file);
  }
  function list(rel) {
    try { return fs.readdirSync(safe(rel),{withFileTypes:true}); }
    catch { issues.add('inaccessible-directory: ' + rel); return []; }
  }
  const dirs = folders.flatMap(prefix => {
    const base = content + prefix, abs = safe(base);
    if (!abs) { issues.add('missing-directory: ' + base); return []; }
    return list(base).filter(d => d.isDirectory() && !d.isSymbolicLink())
      .map(d => ({dir:base + '/' + d.name, family:bossFamily(d.name)}));
  });
  const seenDirs = new Map();
  function packages(dir) {
    if (seenDirs.has(dir)) return seenDirs.get(dir);
    const result = [], stack = [dir];
    while (stack.length) {
      const from = stack.pop();
      for (const entry of list(from)) {
        if (entry.isSymbolicLink()) continue;
        const rel = from + '/' + entry.name;
        if (entry.isDirectory()) stack.push(rel);
        if (entry.isFile() && entry.name.endsWith('.json')) result.push(rel);
      }
    }
    seenDirs.set(dir, result.sort(compare)); return result;
  }
  return {objects, dirs, packages, exists:file => Boolean(safe(file))};
}

function refs(o, out = new Set()) {
  if (o && typeof o === 'object') {
    const f = normalizeRef(o);
    if (f) out.add(f);
    for (const v of Object.values(o)) refs(v, out);
  }
  return out;
}
function effectConsumers(files, index, candidates) {
  const targets = new Map(candidates.map(p => [lower(p.file), []]));
  function walk(file, value, property) {
    if (!value || typeof value !== 'object') return;
    const ref = normalizeRef(value);
    const target = ref && targets.get(lower(ref));
    if (target && lower(file) !== lower(ref)) target.push({file,property});
    else if (!ref) for (const [k, v] of Object.entries(value)) walk(file, v, property + '.' + k);
  }
  for (const file of files) for (const o of index.objects(file)) {
    if (o.Name?.startsWith('Default__')) walk(file,o.Properties,o.Name+'.Properties');
  }
  for (const p of candidates) {
    const consumers=targets.get(lower(p.file));
    if (consumers.length) p.consumers = order(consumers);
  }
}
function constants(objects, field) {
  const tables = objects.filter(o => o.Type === 'CurveTable' && Object.hasOwn(o.Rows || {}, field));
  const keys = tables.length === 1 && tables[0].Rows[field]?.Keys;
  // Ignore multikey, extrapolated, empty or ambiguous rows, rather than guessing a level.
  return keys?.length === 1 && Number.isFinite(keys[0].Value) && [0,1].includes(keys[0].Time) ? keys[0].Value : null;
}

function parameters(file, index, diagnostics) {
  const objects = index.objects(file);
  const defaults = objects.filter(o => o.Name?.startsWith('Default__'));
  if (defaults.length !== 1) return [];
  const p = defaults[0].Properties;
  if (!p) return [];
  const values = [];
  function addScaled(sf,field,kind) {
    if (!Number.isFinite(sf?.Value)) return;
    const row = sf.Curve?.RowName, table = normalizeRef(sf.Curve?.CurveTable);
    const source = {file,object:defaults[0].Name,field,kind,unit:'seconds'};
    let value = sf.Value;
    if (row && row !== 'None' || sf.Curve?.CurveTable) {
      if (!row || row === 'None' || !table || otherMode(table) || !index.exists(table)) { diagnostics.add('missing-curve: ' + file); return; }
      const base = constants(index.objects(table), row);
      if (base === null) { diagnostics.add('unresolved-curve: ' + table + '#' + row); return; }
      Object.assign(source, {table,row,multiplier:sf.Value});
      value *= base;
    }
    if (Number.isFinite(value) && value > 0) values.push({...source,value});
  }
  const timed = p.DurationPolicy === 'EGameplayEffectDurationType::HasDuration';
  const persistent = timed || p.DurationPolicy === 'EGameplayEffectDurationType::Infinite';
  const magnitude = p.DurationMagnitude;
  if (timed && (!magnitude?.MagnitudeCalculationType || /^(?:EGameplayEffectMagnitudeCalculation::)?ScalableFloat$/.test(magnitude.MagnitudeCalculationType))) {
    addScaled(magnitude?.ScalableFloatMagnitude,'DurationMagnitude.ScalableFloatMagnitude','duration');
  }
  if (persistent) addScaled(p.Period,'Period','period');
  if (persistent && /^EGameplayEffectStackingType::AggregateBy(?:Source|Target)$/.test(p.StackingType) &&
      Number.isSafeInteger(p.StackLimitCount) && p.StackLimitCount > 0) {
    values.push({file,object:defaults[0].Name,field:'StackLimitCount',kind:'stackLimit',unit:'count',value:p.StackLimitCount});
  }
  return values;
}

function inspectVariant(variant, index) {
  const issues = new Set(), assetMap = new Map();
  const bosses = [...new Set(variant.bossIds || [])].filter(id => typeof id === 'string').sort(compare);
  const familyNames = new Set(bosses.map(bossFamily));
  for (const dir of index.dirs.filter(d => familyNames.has(d.family))) {
    for (const file of index.packages(dir.dir)) {
      const k = lower(file);
      assetMap.set(k, assetMap.has(k) ? null : file);
    }
  }
  const files = [...assetMap.values()].filter(f => f && !otherMode(f)).sort(compare);
  if (!files.length) issues.add('no-boss-packages');
  const seeds = [];
  for (const boss of bosses) {
    const roots = files.filter(f => {
      if (!f.startsWith(content + folders[1] + '/') || !(raidAsset(f) || classKey(path.posix.basename(f,'.json')) === classKey(boss))) return false;
      const defs = index.objects(f).filter(o => o.Name?.startsWith('Default__'));
      const id = defs.length === 1 && defs[0].Properties?.ConfigID;
      return typeof id === 'string' && lower(id) === lower(boss);
    });
    if (roots.length === 1) seeds.push(roots[0]);
    if (roots.length > 1) issues.add('ambiguous-class-root: ' + boss);
  }
  seeds.sort(compare);
  const visited = new Map(), queue = seeds.map(f => [f, [f]]);
  for (let i=0; i<queue.length; ++i) {
    const [file, chain] = queue[i];
    if (visited.has(file)) continue;
    visited.set(file, chain);
    const exports = index.objects(file);
    const use = new Set();
    for (const o of exports) {
      if (o.Name?.startsWith('Default__')) refs(o.Properties, use);
      refs(o.SuperStruct || o.Super, use);
    }
    for (const ref of [...use].sort(compare)) {
      const dest = assetMap.get(lower(ref));
      if (dest && !otherMode(dest) && !visited.has(dest)) queue.push([dest, [...chain, dest]]);
    }
  }
  if (!seeds.length) issues.add('no-exact-class-root');
  const declarations = [], candidates = [], automatic = [];
  const scoped = files.filter(f => visited.has(f) || raidAsset(f));
  for (const f of scoped) {
    const scope = visited.has(f) ? 'class-reference' : 'raid-folder';
    const evidence = {scope,...(visited.has(f) ? {chain:visited.get(f)} : {})};
    for (const p of parameters(f,index,issues)) candidates.push({...p,...evidence});
    for (const obj of index.objects(f).filter(o => o.Type === 'CurveTable')) {
      for (const row of Object.keys(obj.Rows || {}).sort(compare).filter(x => tableFields.test(x))) {
        const value = constants(index.objects(f), row);
        if (value !== null) declarations.push({file:f,row,value,...evidence});
      }
    }
  }
  effectConsumers(scoped,index,candidates);
  // The generic link must come from the very MonsterInfoList row carrying the
  // displayed localization key. A directory name, a shared icon or matching prose
  // is never such a link. Do not duplicate or replace editorial steps.
  const cfg = variant.source?.configPath;
  const cfgRow = variant.source?.configRow;
  const sourceRows = (cfg && !otherMode(cfg) && cfgRow === variant.id && index.exists(cfg) ? index.objects(cfg) : [])
    .filter(o => o.Rows && Object.hasOwn(o.Rows,cfgRow));
  const row = sourceRows.length === 1 ? sourceRows[0].Rows[cfgRow] : null;
  if (!row) issues.add('missing-variant-row');
  const rawIds = new Set([...(row?.AllBossId || []), ...(row?.SettleBossId || [])].filter(x => typeof x === 'string' && x !== 'None'));
  const identity = bosses.length > 0 && bosses.length === rawIds.size && bosses.every(x => rawIds.has(x));
  if (row && !identity) issues.add('variant-boss-mismatch');
  const entries = Array.isArray(row?.MonsterInfoList) ? row.MonsterInfoList : [];
  for (const m of variant.mechanics || []) {
    if (!identity || !m.key || variant.mechanics.filter(v => v.key === m.key).length !== 1) continue;
    const matches = entries.filter(x => objectKey(x.WeakDesc) === m.key &&
      (m.localizationRef?.namespace || '') === (x.WeakDesc?.Namespace || '') &&
      (m.localizationRef?.tableId || '') === (x.WeakDesc?.TableId || ''));
    if (matches.length !== 1) continue;
    const entry = matches[0];
    const fields = Object.keys(entry).filter(k => effectField.test(k) && entry[k] != null);
    const fx = new Set(fields.map(k => normalizeRef(entry[k])));
    if (!fields.length) continue;
    if (fx.size !== 1 || fx.has(null)) { issues.add('ambiguous-mechanic-effect: ' + m.key); continue; }
    const effect = [...fx][0];
    if (otherMode(effect)) { issues.add('different-mode-effect: ' + effect); continue; }
    if (!index.exists(effect)) { issues.add('missing-mechanic-effect: ' + effect); continue; }
    const packageObjects = index.objects(effect);
    const defaults = packageObjects.filter(o => o.Name?.startsWith('Default__'));
    const bound = defaults.length === 1 && fields.every(k => {
      const ref = entry[k], refName = (ref.ObjectPath || ref.AssetPathName).split('.').at(-1);
      const baseName = defaults[0].Name.slice('Default__'.length);
      if (refName === baseName || refName === baseName.replace(/_C$/,'') || refName === defaults[0].Name) return true;
      // FModel's numeric suffix is an export index, not an asset filename.
      // Without a matching object identity an opaque subobject reference proves nothing.
      const name = /'([^']+)'$/.exec(ref.ObjectName || '')?.[1]?.split('.').at(-1);
      if (name) return [baseName,defaults[0].Name].includes(name);
      return refName === '0' && (packageObjects[0] === defaults[0] || packageObjects[0]?.Name === baseName);
    });
    if (!bound) { issues.add('unresolved-effect-object: ' + m.key); continue; }
    for (const p of parameters(effect,index,issues)) automatic.push({key:m.key,config:cfg,configRow:cfgRow,
      mechanicField:'MonsterInfoList['+entries.indexOf(entry)+'].'+fields.sort(compare)[0],...p});
  }
  // Review a proven reference chain first, then a raid-scoped consumer, and only
  // then a package without a consumer. Bare declarations do not assert a unit.
  const published = new Set(automatic.map(p => p.file+'#'+p.kind));
  const priority = p => p.scope === 'class-reference' ? 1 : p.consumers?.length ? 2 : 3;
  for (const p of candidates) {
    p.priority = priority(p);
    p.status = published.has(p.file+'#'+p.kind) ? 'direct-mechanic-effect' : 'needs-mechanic-link';
  }
  candidates.sort((a,b) => a.priority - b.priority || compare(a.file,b.file));
  return {id:variant.id,bossIds:bosses,roots:seeds,issues:[...issues].sort(compare),automatic:order(automatic),
    candidates,declarations:order(uniqueBy(declarations,x => x.file+'#'+x.row))};
}
function discoverRaidParameters(raids,rawRoot,{read=fs.readFileSync}={}) {
  const issues = new Set(), index = sourceIndex(rawRoot,read,issues);
  const variants = raids.flatMap(r => r.variants || []).filter(v => /^Team8P_\d+_D_II$/i.test(v.id))
    .sort((a,b) => compare(a.id,b.id)).map(v => inspectVariant(v,index));
  const reviewQueue = variants.flatMap(v => v.candidates.filter(p => p.priority < 3 && p.status === 'needs-mechanic-link' && !(p.kind === 'stackLimit' && p.value === 1))
    .map(p => ({variant:v.id,priority:p.priority,effect:p.file,kind:p.kind,unit:p.unit,value:p.value,
      field:p.field,...(p.table ? {table:p.table,row:p.row} : {}),...(p.chain ? {chain:p.chain} : {}),
      ...(p.consumers?.length ? {firstConsumer:p.consumers[0]} : {}),reason:p.status})))
    .sort((a,b) => a.priority - b.priority || compare(a.variant,b.variant) || compare(a.effect,b.effect));
  return {schemaVersion:1,mode:'Original Challenge',issues:[...issues].sort(compare),reviewQueue,variants};
}
function applyDiscoveredParameters(raids,report) {
  const byId = new Map(report.variants.map(v => [v.id,v]));
  for (const raid of raids) for (const variant of raid.variants || []) {
    const grouped = new Map();
    const labels = {duration:{en:'Effect duration',ru:'Длительность эффекта'},period:{en:'Effect tick interval',ru:'Интервал действия эффекта'},stackLimit:{en:'Stack limit',ru:'Предел зарядов'}};
    for (const p of byId.get(variant.id)?.automatic || []) {
      if (!grouped.has(p.key)) grouped.set(p.key,[]);
      grouped.get(p.key).push({label:labels[p.kind],value:p.value,seconds:p.unit === 'seconds'});
    }
    for (const [key,parameters] of grouped) {
      const tactics = variant.tactics ??= {steps:[]};
      const existing = tactics.steps.find(s => s.key === key);
      if (existing && !existing.parameters.length) existing.parameters = parameters;
      if (!existing) tactics.steps.push({key,parameters});
    }
  }
}
function reviewedValue(spec,file,index) {
  if (!index.exists(file)) return null;
  const value = spec.kind === 'curve' ? constants(index.objects(file),spec.row)
    : parameters(file,index,new Set()).find(p => p.kind === spec.kind)?.value;
  return Number.isFinite(value) && value > 0 && (spec.unit !== 'count' || Number.isSafeInteger(value)) ? value : null;
}
module.exports = {discoverRaidParameters,applyDiscoveredParameters,reviewedValue,sourceIndex};
