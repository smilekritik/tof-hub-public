const fs = require('node:fs');
const path = require('node:path');
const attackPercentBonuses=require('./build-attack-percent.cjs');

// Reuse the capture policy's item -> gameplay effect bindings. Food text can
// supply SetByCaller amounts, but only the recipient modifier defines the stat.
function attachCombatEffects(groups, pub, raw) {
  const {allowed, effects}=JSON.parse(fs.readFileSync(path.join(pub,'game-data/temporary-attack-effects.json'),'utf8'));
  const bindings=new Map();
  for(const [name,{rows}] of Object.entries(allowed)) {
    const source=effects[name]?.source;
    if(!source)continue;
    for(const id of rows) {
      const entries=bindings.get(id)??[];
      entries.push({name,source});
      bindings.set(id,entries);
    }
  }
  const cache=new Map();
  for(const group of groups) for(const item of group.items) {
    if(!item.attackPercentBonuses.length&&!item.flatAttackBonuses.length)continue;
    const entries=bindings.get(item.id);
    if(entries?.length!==1)throw Error('Review consumable effect binding: '+item.id);
    const {name,source}=entries[0];
    if(!cache.has(name)) {
      const objects=JSON.parse(fs.readFileSync(path.join(raw,source),'utf8'));
      const props=objects.find(o=>o.Name===name)?.Properties;
      const links={};
      const combat={links};
      for(const m of props.Modifiers) {
        const attr=m.Attribute.AttributeName;
        if(/DefFixedAdded$/.test(attr))combat.fixedDefense=true;
        const stat=/AtkMult$/.test(attr)?'atk':/AtkFixedAdded$/.test(attr)?'postAtk':
          attr==='FinalDamageExtraUpMult'?'final':null;
        if(!stat)continue;
        if(m.ModifierOp!=='EGameplayModOp::Additive'||m.SourceTags?.RequireTags?.length||
          m.SourceTags?.IgnoreTags?.length||m.TargetTags?.RequireTags?.length||m.TargetTags?.IgnoreTags?.length)
          throw Error('Review conditional food modifier: '+source);
        (links[stat]??=[]).push(['NoModule',attr,path.basename(source)]);
        if(stat==='final') {
          const magnitude=m.ModifierMagnitude.ScalableFloatMagnitude;
          if(combat.finalPct!==undefined||!m.ModifierMagnitude.MagnitudeCalculationType.endsWith('::ScalableFloat')||
            magnitude.Curve?.CurveTable||!Number.isFinite(magnitude.Value)||props.StackLimitCount!==1)
            throw Error('Review final damage from food: '+source);
          combat.finalPct=Number((100*magnitude.Value).toFixed(6));
        }
      }
      cache.set(name,combat);
    }
    const combat=cache.get(name);
    if(item.flatAttackBonuses.length&&!combat.links.postAtk) {
      if(!combat.fixedDefense)throw Error('Review missing fixed ATK: '+item.id);
      item.flatAttackBonuses=[];
      item.foodBuff.flat=0;
    }
    item.combat=combat;
  }
  return groups;
}

// Selection groups requested for the build card; facts and media come from Food.
module.exports = function buildConsumables({pub,media,raw=require('../lib/site-paths.cjs').rawDir}) {
  const data=JSON.parse(fs.readFileSync(path.join(pub,'en','food.json'),'utf8'));
  const translated=JSON.parse(fs.readFileSync(path.join(pub,'ru','food.json'),'utf8'));
  const supplementFile=path.join(pub,'game-data/capture-food.json');
  const supplement=fs.existsSync(supplementFile)?JSON.parse(fs.readFileSync(supplementFile,'utf8')).items:[];
  // Capture rows are fallbacks. Food also resolves SetByCaller amounts and localized labels.
  const meals=[...data.items,...data.potions.filter(item=>['nutripastes','mushrooms'].includes(item.subcategory))];
  const knownMeals=new Set(meals.map(item=>item.id));
  const groups=[
    {id:'food',name:{en:'Food',ru:'Еда'},items:meals,translations:[...translated.items,...translated.potions]},
    {id:'attack',name:{en:'Attack shot',ru:'Шприц атаки'},names:['Blade Shot','Enhanced Blade Shot']},
    {id:'enhancement',name:{en:'Enhancement Shot',ru:'Усиливающий заряд'},names:['Enhancement Shot']},
    {id:'piercing',name:{en:'Piercing Shot',ru:'Пробивающий заряд'},names:['Piercing Shot']},
  ];
  const choices=groups.map(group=>({id:group.id,name:group.name,items:[...(group.items||data.potions.filter(item=>group.names.includes(item.name_en||item.name))).map(item=>{
    const ru=(group.translations||translated.potions).find(value=>value.id===item.id)||item;
    const effects=(value,locale)=> (value[`formatted_effects_${locale}`]||value.formatted_effects||[]).join('<br>')||value[`effect_text_${locale}`]||value.effect_text||'';
    const percentBonuses=attackPercentBonuses(effects(item,'en'));
    const elements=Object.entries({PhyAtk:'Physical',FireAtk:'Flame',IceAtk:'Frost',ThunderAtk:'Volt',AlteredAtk:'Altered'}).filter(([category])=>item.categories?.some(value=>value===category||value===category.replace(/Atk$/,'Def'))).map(([,element])=>element);
    const clauses=[...effects(item,'en').replace(/<[^>]+>/g,'').matchAll(/(?:Attack|Resistance|Defense)\s*\+?\s*([\d.]+)%\s*\+\s*([\d,]+)/gi)];
    const foodBuff={percentage:Math.max(item.atk_percent||0,...clauses.map(match=>Number(match[1])))/100,flat:Math.max(item.atk_flat||0,...clauses.map(match=>Number(match[2].replace(/,/g,''))))};
    const flatScope=elements.length?elements:percentBonuses[0]?.elements;
    const flatAttackValue=Number.isFinite(item.atk_flat)?item.atk_flat:percentBonuses.length?foodBuff.flat:0;
    const flatAttackBonuses=flatAttackValue>0&&flatScope?[{elements:flatScope,value:flatAttackValue}]:[];
    return {id:item.id,name:{en:item.name_en||item.name,ru:ru.name_ru||ru.name||item.name_ru||item.name_en||item.name},icon:media(item.icon),quality:item.rarity,
      elements,foodBuff,attackPercentBonuses:percentBonuses,flatAttackBonuses,description:{en:effects(item,'en'),ru:effects(ru,'ru')}};
  }),...(group.id==='food'?supplement.filter(item=>!knownMeals.has(item.id)).map(item=>({...item,icon:media(item.icon)})):[])]}));
  return attachCombatEffects(choices,pub,raw);
};

// Refresh combat fields and promote fallback records that now have full Food entries.
if(require.main===module) {
  const {publicDir:pub}=require('../lib/site-paths.cjs');
  const {writeRuntimeJson}=require('./build-runtime-data.cjs');
  const dir=path.join(pub,'game-data');
  const catalog=JSON.parse(fs.readFileSync(path.join(dir,'build-page.json'),'utf8'));
  const {buildMedia}=require('./build-page-catalog.cjs');
  const updated=module.exports({pub,media:url=>buildMedia(pub,url)});
  const promoted=[];
  for(const group of catalog.consumables) {
    const items=new Map(updated.find(g=>g.id===group.id).items.map(i=>[i.id,i]));
    for(const item of group.items) {
      const next=items.get(item.id);
      if(!next)throw Error('Rebuild Build catalog: '+item.id);
      if(item.name.en===item.id && next.name.en!==item.id && next.combat) {
        Object.assign(item,next);
        promoted.push(item);
      }
      for(const key of ['attackPercentBonuses','flatAttackBonuses','foodBuff','combat'])item[key]=next[key];
    }
  }
  if(promoted.length) {
    require('./build-page-locales.cjs').localizeBuildPage({consumables:[{items:promoted}]},pub);
  }
  for(const file of ['build-page.json','runtime/build-page.json'])writeRuntimeJson(path.join(dir,file),catalog);
}
