const crypto = require('node:crypto');
const fs = require('node:fs');
const tactics = require('../normalize-game-data/curated/raid-tactics.json');
const registry = require('../normalize-game-data/curated/raid-parameter-bindings.json');
const {reviewedValue,sourceIndex} = require('./raid-parameter-discovery.cjs');

const prefix = 'Hotta/Content/Resources/';
const digestOf = text => crypto.createHash('sha256').update(text).digest('hex').slice(0,16);
const sameIds = (expected,actual) => expected.length > 0 && expected.length === new Set(actual).size && expected.every(id => actual.includes(id));

function validateRegistry(config) {
  const seen = new Set();
  if (config.schemaVersion !== 1 || !Array.isArray(config.bindings)) throw Error('Invalid raid parameter registry version');
  for (const b of config.bindings) {
    const identity = b.variant+':'+b.key;
    if (!/^Team8P_\d+_D_II$/.test(b.variant) || !b.key || !/^[0-9a-f]{16}$/.test(b.digest) ||
        !b.bossIds?.length || new Set(b.bossIds).size !== b.bossIds.length || seen.has(identity) || !b.parameters?.length) {
      throw Error('Invalid or duplicate raid parameter binding: '+identity);
    }
    seen.add(identity);
    const fields = new Set();
    for (const p of b.parameters) {
      const field = [p.source,p.kind,p.row || ''].join('#');
      if (!/^(?:CoreBlueprints|Abilities)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.json$/.test(p.source) ||
          /(?:^|[/_.-])(?:mmo|balance)(?:$|[/_.-])/i.test(p.source) || fields.has(field) ||
          !['curve','duration','period','stackLimit'].includes(p.kind) || !p.label?.en || !p.label?.ru ||
          (p.kind === 'curve' ? !p.row || !['seconds','count'].includes(p.unit)
            : p.row || p.unit !== (p.kind === 'stackLimit' ? 'count' : 'seconds'))) {
        throw Error('Invalid or duplicate reviewed raid field: '+identity+'/'+field);
      }
      fields.add(field);
    }
  }
}
function auditReviewedBindings(raids, rawRoot, read = fs.readFileSync, config = registry) {
  validateRegistry(config);
  const variants = new Map(raids.flatMap(r => r.variants || []).map(v => [v.id,v]));
  const index = sourceIndex(rawRoot,read,new Set());
  return config.bindings.map(b => {
    const v = variants.get(b.variant);
    const matches = v?.mechanics.filter(m => m.key === b.key) || [];
    const status = !v ? 'variant-missing' : !sameIds(b.bossIds,v.bossIds) ? 'boss-set-changed'
      : matches.length !== 1 || !matches[0].text?.en ? 'mechanic-missing-or-ambiguous'
      : digestOf(matches[0].text.en) !== b.digest ? 'description-changed' : 'matched';
    return {variant:b.variant,bossIds:b.bossIds,key:b.key,digest:b.digest,status,parameters:b.parameters.map(p=>{
      const file=prefix+p.source;
      const value=status==='matched' ? reviewedValue(p,file,index) : null;
      return {...p,value,status:status!=='matched'?'not-applied':value===null?'missing-or-unresolved':'available'};
    })};
  });
}
function applyRaidTactics(raids, rawRoot, read = fs.readFileSync, reviewed = auditReviewedBindings(raids,rawRoot,read)) {
  const byVariant = new Map();
  for (const b of reviewed) {
    const values = b.parameters.filter(p => p.status === 'available').map(p => ({label:p.label,value:p.value,seconds:p.unit==='seconds'}));
    if (!values.length) continue;
    if (!byVariant.has(b.variant)) byVariant.set(b.variant,new Map());
    byVariant.get(b.variant).set(b.key,values);
  }
  for (const raid of raids) for (const variant of raid.variants) {
    const entry = tactics[variant.id], bindings = byVariant.get(variant.id) || new Map();
    delete variant.tactics;
    if (!entry && !bindings.size) continue;
    const editorial = entry?.bossIds.length && entry.bossIds.every(id => variant.bossIds.includes(id)) ? entry : null;
    const steps = [];
    for (const {key,digest,action,risk} of editorial?.steps || []) {
      const matching = variant.mechanics.filter(m => m.key === key);
      const current = matching.length === 1 && matching[0].text.en;
      if (key ? !current || digestOf(current) !== digest : variant.mechanics.some(m => m.text.en)) continue;
      const parameters = bindings.get(key) || [];
      if (action || risk || parameters.length) steps.push({key,action,risk,parameters});
      bindings.delete(key);
    }
    for (const [key,parameters] of bindings) steps.push({key,parameters});
    if (steps.length || editorial?.guide) variant.tactics = {guide:editorial?.guide,steps};
  }
  return raids;
}
module.exports = {applyRaidTactics,auditReviewedBindings};
