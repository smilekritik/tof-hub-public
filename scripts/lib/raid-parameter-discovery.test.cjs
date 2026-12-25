'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {applyRaidTactics,auditReviewedBindings} = require('./raid-tactics.cjs');
const {discoverRaidParameters,applyDiscoveredParameters} = require('./raid-parameter-discovery.cjs');

const prefix = 'Hotta/Content/Resources/';
const bpDir = prefix + 'CoreBlueprints/Character/Monster/Boss_hum_777/Team8P/';
const fxDir = prefix + 'Abilities/NPC/Boss_hum_777/Team8P/';
const cfg = prefix + 'CoreBlueprints/DataTable/TeamCloneConfig.json';
const bossId = 'Boss_hum_777_Team8P_II', variantId = 'Team8P_99_D_II';
const bp = bpDir + bossId + '.json', ga = fxDir + 'GA_777.json', fx = fxDir + 'GE_777.json';
const table = bpDir + 'Boss777Curve.json';
const ptr = file => ({ObjectPath:file.replace(/\.json$/,'.0')});
const buff = (sf,policy = 'HasDuration',extra={}) => [{Name:'Default__GE_777_C',Properties:{
  DurationPolicy:'EGameplayEffectDurationType::'+policy,DurationMagnitude:{ScalableFloatMagnitude:sf,...extra}}}];
const scaled = () => ({Value:2,Curve:{CurveTable:ptr(table),RowName:'ElementChangeTime'}});
const curve = (keys=[{Time:1,Value:22.5}]) => [{Type:'CurveTable',Rows:{
  ElementChangeTime:{Keys:keys},FirstChangeTime:{Keys:[{Time:1,Value:5}]}}}];
function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'tof-raid-parameters-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const raw = path.join(tmp,'raw');
  const write = (file,obj) => {
    const p = path.join(raw,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(obj));
  };
  const entry = {WeakDesc:{Key:'life'},WeakImage:ptr(fx)};
  const setEntries = (list,ids=[bossId]) => write(cfg,[{Rows:{[variantId]:{SettleBossId:ids,MonsterInfoList:list}}}]);
  setEntries([entry]);
  write(bp,[{Name:'Default__BP',Properties:{ConfigID:bossId,Skill:ptr(ga)}}]);
  write(ga,[{Name:'Default__GA',Properties:{ElementTimer:ptr(fx),OtherAbility:ptr(ga)}}]);
  write(fx,buff(scaled()));write(table,curve());
  const variant = {id:variantId,bossIds:[bossId],source:{configPath:cfg,configRow:variantId},mechanics:[{key:'life',text:{en:'First change'}}]};
  const raids = [{id:'Team8P_99',variants:[variant]}];
  const run = () => discoverRaidParameters(raids,raw);
  return {tmp,raw,write,entry,variant,raids,setEntries,run};
}
test('an unseen boss is discovered through a cyclic class/ability graph, not an ID allowlist',t=>{
  const {run,raids} = fixture(t),report=run(),v=report.variants[0];
  assert.deepEqual(v.roots,[bp]);assert.deepEqual(v.automatic,[]);
  assert.equal(v.candidates.length,1);
  assert.deepEqual(v.candidates[0].chain,[bp,ga,fx]);
  assert.equal(v.candidates[0].value,45);assert.equal(v.candidates[0].multiplier,2);
  assert.equal(v.candidates[0].consumers[0].property,'Default__GA.Properties.ElementTimer');
  assert.equal(report.reviewQueue[0].priority,1);
  assert.deepEqual(v.declarations.map(d=>[d.row,d.value]),[['ElementChangeTime',22.5],['FirstChangeTime',5]]);
  applyDiscoveredParameters(raids,report);
  assert.equal(raids[0].variants[0].tactics,undefined);
  assert.deepEqual(run(),report);
});
test('only an explicit typed effect on the exact variant/mechanic can produce a new display value',t=>{
  const {setEntries,entry,raids,variant,run,write}=fixture(t);
  setEntries([{...entry,GameplayEffectClass:ptr(fx)}]);
  let r=run();assert.equal(r.variants[0].automatic[0].key,'life');
  assert.equal(r.variants[0].automatic[0].mechanicField,'MonsterInfoList[0].GameplayEffectClass');
  applyDiscoveredParameters(raids,r);applyDiscoveredParameters(raids,r);
  assert.deepEqual(variant.tactics.steps.map(s=>s.parameters.map(p=>p.value)),[[45]]);
  variant.tactics.steps[0].parameters[0].label.en='Reviewed';applyDiscoveredParameters(raids,r);
  assert.equal(variant.tactics.steps[0].parameters[0].label.en,'Reviewed');
  write(table,curve([{Time:1,Value:24}]));assert.equal(run().variants[0].automatic[0].value,48);
  setEntries([{...entry,GameplayEffectClass:ptr(fx)}],['AnotherBoss']);
  assert.deepEqual(run().variants[0].automatic,[]);
});
test('ambiguous effects, duplicate localization keys and unproven durations cannot be published',t=>{
  const {setEntries,entry,write,run}=fixture(t);
  const direct={...entry,GameplayEffectClass:ptr(fx)};
  const none=()=>assert.equal(run().variants[0].automatic.length,0);
  setEntries([direct,direct]);none();
  setEntries([{...direct,EffectClass:ptr(fxDir+'different.json')}]);none();
  setEntries([direct]);write(fx,buff({Value:45},'Infinite'));none();
  write(fx,buff(scaled(),'HasDuration',{MagnitudeCalculationType:'EGameplayEffectMagnitudeCalculation::CustomCalculationClass'}));none();
  write(fx,buff(scaled()));write(table,curve([{Time:1,Value:12},{Time:2,Value:15}]));none();
  write(table,[]);none();write(table,[...curve(),...curve()]);none();
});
test('period and stacks have their own guards, units and labels; subobjects do not bind',t=>{
  const {setEntries,entry,raids,write,run}=fixture(t);
  const effect=buff({Value:20},'Infinite');
  Object.assign(effect[0].Properties,{Period:{Value:4},StackLimitCount:3,StackingType:'EGameplayEffectStackingType::AggregateByTarget'});
  write(fx,effect);setEntries([{...entry,GameplayEffectClass:ptr(fx)}]);
  let r=run();assert.deepEqual(r.variants[0].automatic.map(p=>[p.kind,p.unit,p.value]).sort(),[['period','seconds',4],['stackLimit','count',3]]);
  applyDiscoveredParameters(raids,r);assert.deepEqual(raids[0].variants[0].tactics.steps[0].parameters.map(p=>p.value).sort(),[3,4]);
  setEntries([{...entry,GameplayEffectClass:{ObjectPath:ptr(fx).ObjectPath.replace(/\.0$/,'.7')}}]);assert.equal(run().variants[0].automatic.length,0);
  effect[0].Properties.StackingType='EGameplayEffectStackingType::None';write(fx,effect);assert.deepEqual(run().variants[0].candidates.map(p=>p.kind),['period']);
});
test('mode isolation includes ability filenames, curve packages and variants; missing exports degrade to diagnostics',t=>{
  const {raw,tmp,raids,setEntries,entry,write,run}=fixture(t);
  const balance=fxDir+'GE_777_Team8P_Balance_Timer.json';
  write(balance,buff({Value:12}));
  setEntries([{...entry,GameplayEffectClass:ptr(balance)}]);
  raids[0].variants.push({...raids[0].variants[0],id:'Team8P_99_D'},{...raids[0].variants[0],id:'MMO_99_D_II'});
  const r=run();assert.equal(r.variants.length,1);assert.equal(r.variants[0].candidates.length,1);assert.equal(r.variants[0].automatic.length,0);
  const mmo=bpDir+'Stats_MMO.json';write(mmo,curve());
  write(fx,buff({Value:1,Curve:{CurveTable:ptr(mmo),RowName:'ElementChangeTime'}}));
  assert.deepEqual(run().variants[0].candidates,[]);
  fs.unlinkSync(path.join(raw,fx));const gap=run();assert.deepEqual(gap.variants[0].candidates,[]);
  const absent=discoverRaidParameters(raids,path.join(tmp,'absent'));
  assert.ok(absent.issues.includes('missing-raw-export'));assert.deepEqual(absent.variants[0].automatic,[]);
});
test('ambiguous exact class identities do not imply a class-to-effect chain',t=>{
  const {run,write}=fixture(t);write(bpDir+'Fire.json',[{Name:'Default__Fire',Properties:{ConfigID:bossId}}]);
  const v=run().variants[0];assert.deepEqual(v.roots,[]);assert.ok(v.issues.includes('ambiguous-class-root: '+bossId));
  assert.equal(v.candidates[0].scope,'raid-folder');
});
test('existing raid 23 curated parameters survive discovery without a new binding',t=>{
  const {raw,write}=fixture(t);
  const known='CoreBlueprints/Character/Monster/boss_hum_091/Team8P/Boss091Team8PEffectFigure';
  const key='DCA6998C46DA4D79EA1215A528E361A7';
  const rows=Object.fromEntries([['Boss091_Act11_FirstChangeElementTime',5],['Boss091_Act11_ChangeElementTime',45]].map(([field,Value])=>[field,{Keys:[{Time:1,Value}]}]));
  write(prefix+known+'.json',[{Type:'CurveTable',Rows:rows}]);
  const text='<LblRed14>Life Decomposition: Brain in a Vat periodically changes forms, separating its elements to summon clones. Defeat them one by one to collect elemental cores.</>';
  const variant={id:'Team8P_23_D_II',bossIds:['Boss_hum_091_Team8P_II'],mechanics:[{key,text:{en:text}}]};
  const raids=[{variants:[variant]}];applyRaidTactics(raids,raw);applyDiscoveredParameters(raids,discoverRaidParameters(raids,raw));
  assert.deepEqual(variant.tactics.steps[0].parameters.map(p=>p.value),[5,45]);
});
test('a newly reviewed curve maps an unknown raid without source changes, but never survives identity drift',t=>{
  const {variant,raw,raids,write}=fixture(t);
  const d=require('node:crypto').createHash('sha256').update(variant.mechanics[0].text.en).digest('hex').slice(0,16);
  const parameter={source:table.slice(prefix.length),kind:'curve',row:'FirstChangeTime',unit:'seconds',label:{en:'First change',ru:'Первая смена'}};
  const spec={variant:variant.id,bossIds:[bossId],key:'life',digest:d,parameters:[parameter]};
  const registry={schemaVersion:1,bindings:[spec]};
  const audit=()=>auditReviewedBindings(raids,raw,fs.readFileSync,registry);
  assert.equal(audit()[0].parameters[0].value,5);applyRaidTactics(raids,raw,fs.readFileSync,audit());
  assert.equal(variant.tactics.steps[0].parameters[0].value,5);
  variant.mechanics[0].text.en+=' changed';assert.equal(audit()[0].status,'description-changed');
  applyRaidTactics(raids,raw,fs.readFileSync,audit());assert.equal(variant.tactics,undefined);
  variant.bossIds=['Other'];assert.equal(audit()[0].status,'boss-set-changed');
  variant.mechanics[0].text.en='First change';variant.bossIds=[bossId];write(table,[]);
  assert.equal(audit()[0].parameters[0].status,'missing-or-unresolved');
  assert.throws(()=>auditReviewedBindings(raids,raw,fs.readFileSync,{schemaVersion:1,bindings:[spec,spec]}),/duplicate/);
  assert.throws(()=>auditReviewedBindings(raids,raw,fs.readFileSync,{schemaVersion:1,bindings:[{...spec,parameters:[{...parameter,source:'../other.json'}]}]}),/Invalid/);
});
test('Handbook report CLI writes outside public and leaves the catalog unchanged',t=>{
  const {tmp,raw,raids}=fixture(t),site=path.join(tmp,'public');
  const file=path.join(site,'game-data/handbook/team-raids.json'),before=JSON.stringify({raids});
  fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,before);
  const cli=path.join(__dirname,'../generators/build-handbook.cjs');
  const invoke=flags=>spawnSync(process.execPath,[cli,'--raid-parameters-only',...flags],{env:{...process.env,TOF_PUBLIC_DIR:site,TOF_RAW_GAME_DIR:raw},encoding:'utf8'});
  const report=path.join(tmp,'pre-release/raid-parameter-discovery.json'),check=invoke(['--check']);
  assert.equal(check.status,0,check.stderr);assert.ok(!fs.existsSync(report));
  const result=invoke([]);assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(fs.readFileSync(report)).variants[0].candidates[0].value,45);
  assert.equal(fs.readFileSync(file,'utf8'),before);
});
