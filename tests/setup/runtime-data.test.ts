// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {buildRuntimeData,buildRaidRankingRuntime,buildSimulacraBuffs} from '../../scripts/generators/build-runtime-data.cjs';
import {loadServerGameData,loadServerSimulacra,resolveServerDatasetPath} from '../../apps/web/src/lib/game-data-server';
import {buildDatasetUrl} from '../../apps/web/src/lib/game-data-client/loader';
import {adaptCompCatalog} from '../../packages/game-domain/src/adapters/comp-adapter';
import {RaidRankingDatasetSchema} from '../../packages/contracts/src/raid-rankings';
import {buildRankingCatalog} from '../../apps/web/src/features/ranking/catalog';
import type {BuildCatalog} from '../../apps/web/src/features/build/types';
import type {BuffCatalog} from '../../packages/game-domain/src/build/multiplier';

const roots:string[]=[];
afterEach(()=>{for(const root of roots.splice(0)) fs.rmSync(root,{recursive:true,force:true});});
function fixture() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'tof-runtime-'));roots.push(root);
  const write=(file:string,value:unknown)=>{const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,JSON.stringify(value));};
  const read=(file:string)=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  return {root,write,read};
}

describe('generated runtime data',()=>{
  it('resolves a shared modifier to every granting panel without moving other columns or provisional rules',()=>{
    const {root,write,read}=fixture();
    const hero = {id:'hero',advancements:[{star:1},{star:6}],traits:[{affinity:4000}],
      weapon:{skillsByCategory:{skill:[{id:'Action_MixedCase'}]}}};
    write('en/simulacra.json',{gacha:[hero]});
    const file = 'Buff_NoraFire_AtkAndDamUp.json';
    const link = ['ModuleExtraType_WeaponActive','FinalDamageExtraUpMult',file];
    const rule = {key:'weapon/hero/A1',stat:'final',pct:5,links:[link]};
    const rules = [
      rule, {...rule,key:'weapon/hero/A6'}, {...rule,key:'weapon/hero/skill/action_mixedcase'},
      {...rule,key:'weapon/hero/A2'}, {...rule,key:'trait/hero/trait/4000',conflict:true},
      {...rule,key:'trait/hero/trait/4000',links:[['NoModule','CritDamAdded',file]]},
    ];
    buildSimulacraBuffs(root,{rules:{'weapon/hero':rules}},{weapons:[]});
    const sources = read('runtime/simulacra-buffs.json').sources;
    const column = {ModuleExtraType_WeaponActive:['FinalDamageExtraUpMult']};
    expect(sources['simulacra/gacha:hero']).toEqual({A1:column,A6:column,'skill/Action_MixedCase':column});
    expect(sources['simulacra/gacha:nora'].A0.NoModule).toContain('FireAtkAdded');
    expect(sources['simulacra/gacha:nora'].A0.ModuleExtraType_WeaponActive ?? []).not.toContain('FinalDamageExtraUpMult');
    expect(()=>buildSimulacraBuffs(root,{version:'stale',rules:{}},{})).toThrow(/matching Multype snapshot/);
  });

  it('keeps Dev Data aligned with every resolved Gacha rule in the published snapshot',()=>{
    const data = (file:string)=>JSON.parse(fs.readFileSync(path.resolve(file+'.json'),'utf8'));
    const root = 'apps/web/public/game-data/runtime/';
    const {sources} = data(root+'simulacra-buffs');
    const {mapping} = data('apps/web/src/features/datamine/multype/generated/snapshot');
    const missing:string[] = [];
    const catalog:BuffCatalog = data(root+'multiplier');
    for (const rules of Object.values(catalog.rules)) {
      for (const rule of rules) {
        const [type,id,...parts] = rule.key.split('/');
        if (!['weapon','trait','synthesis'].includes(type) || rule.conflict || rule.stat==='unknown') continue;
        const slot = sources['simulacra/gacha:'+id]?.[parts.join('/')];
        for (const [module,attribute,file] of rule.links ?? []) {
          if (!mapping[module]?.[attribute]?.includes(file) || !slot?.[module]?.includes(attribute)) {
            missing.push([rule.key,module,attribute,file].join(' · '));
          }
        }
      }
    }
    expect(missing).toEqual([]);
    const roslyn = sources['simulacra/gacha:roslyn'];
    expect(roslyn['trait/4000'].NoModule).toContain('CritDamAdded');
    expect(roslyn['skill/GA_FPlayerLoslynChangeSkill'].NoModule).not.toContain('CritDamAdded');
  });

  it('retains the exact Simulacra panel IDs for Multype after character details are split out',()=>{
    const {root,write,read}=fixture();
    const character = {
      id:'hero', server_mode:'gacha', advancements:[{star:3}], traits:[{affinity:1200}],
      matrix:{suit_id:'Suit_One', set4:{}},
      weapon:{skillsByCategory:{
        skill:[{id:'Action_MixedCase', name_en:'First hit', category:'Skill'}],
        passive:[{id:'reaction_b_a', name_en:'Shared effect', category:'Passive'}],
      }},
    };
    write('en/simulacra.json',{items:[character],gacha:[character],mmo:[]});
    write('build-page.json',{weapons:[],matrices:[]});
    write('multiplier.json',{
      rules:{'weapon/hero':[{key:'weapon/hero/skill/Action_MixedCase',stat:'final',pct:1,links:[['module','stat','file']]}]},
      fusion:[{key:'reaction_a_b',reaction:{en:'Shared effect'}}],
    });
    buildRuntimeData(root);
    expect(read('en/runtime/simulacra.json').gacha[0].advancements).toBeUndefined();
    expect(read('runtime/multype-sources.json').panels).toMatchObject({
      'hero/a3':'advancement-3', 'hero/trait/1200':'trait-1200', 'hero/matrix/suit_one/4pc':'matrix-set4',
      'hero/skill/action_mixedcase':'skill-Action_MixedCase', 'hero/skill/reaction_a_b':'passive-reaction_b_a',
    });
  });

  it('matches an unfamiliar weapon by clause even if the file order and translated sentence order differ',()=>{
    const {root,write,read}=fixture();
    const rule={key:'weapon/test/A6',pct:7,stat:'taken',
      original:{en:'7% damage to targets and increase frost damage by 7%.',ru:'Урон от холода выше на 7%, а еще 7% урона по целям.'}};
    write('multiplier.json',{rules:{'weapon/test':[
      {...rule,group:'ice',elements:['Frost'],links:[['NoModule','IceAtkBeExtraUpMult','skill.json']]},
      {...rule,group:'general',links:[['NoModule','FinalDamageBeExtraUpMult','skill.json']]},
    ]}});
    write('build-page.json',{weapons:[],matrices:[]});
    buildRuntimeData(root);
    const plan=read('runtime/simulacra-buffs.json').hints['weapon/test/a6'].positions[7];
    expect(plan.en[0].columns.taken).toEqual(['FinalDamageBeExtraUpMult']);
    expect(plan.ru[0].columns.taken).toEqual(['IceAtkBeExtraUpMult']);
    expect(plan.ru).toEqual([...plan.en].reverse());
  });

  it('distinguishes shared percentage bonuses from coincidental repeats and different modules',()=>{
    const {root,write,read}=fixture();
    const rule={key:'weapon/test/A3', group:'base', pct:2, stat:'final', en:'Gain 2% and an extra 2% per copy.',
      links:[['special','damage','buff.json']]};
    const copy={...rule, group:'copies', stat:'unknown', previewCopies:true,
      links:[...rule.links,['other','ignore','buff.json']]};
    write('multiplier.json',{rules:{'weapon/test':[
      copy, rule,
      {...rule,key:'weapon/test/A1',en:'Gain 2% damage and a 2% shield.'},
      {...rule,key:'weapon/test/A2'}, {...rule,key:'weapon/test/A2',group:'other',links:[['special','element','buff.json']]},
      {...rule,key:'weapon/test/A5'}, {...rule,key:'weapon/test/A5',group:'other',links:[['other','damage','buff.json']]},
      {...rule,key:'weapon/test/A6'}, {...copy,key:'weapon/test/A6',links:[['special','damage','unrelated.json']]},
    ]}});
    write('build-page.json',{weapons:[], matrices:[]});
    buildRuntimeData(root);
    const {hints}=read('runtime/simulacra-buffs.json');
    expect(hints['weapon/test/a3']).toEqual({2:{special:{final:['damage']}},repeats:{2:2}});
    for (const key of ['a1','a2','a5','a6']) expect(hints['weapon/test/'+key].repeats).toBeUndefined();
  });

  it('keeps linked Simulacra multipliers by source and excludes conflicts and unsupported stats',()=>{
    const {root,write,read}=fixture();
    const key='weapon/example/A1';
    const rule={key, pct:10, links:[['passive','damage','source.json']]};
    write('multiplier.json',{rules:{'weapon/example':[
      {...rule,stat:'final'}, {...rule,stat:'elemental'},
      {...rule,stat:'unknown'}, {...rule,stat:'atk',conflict:true},
      {...rule,stat:'critDamage',links:[]},
    ]},matrixAttackLinks:{'matrix/Suit_Test/2pc/0':[['base','attack','matrix.json']]}});
    write('build-page.json',{weapons:[],matrices:[{id:'Suit_Test',effects:[
      {level:2,attackPercentBonuses:[{values:[0.07]}]},
    ]}]});
    buildRuntimeData(root);
    expect(read('runtime/simulacra-buffs.json').hints).toEqual({
      'weapon/example/a1':{10:{passive:{final:['damage'],elemental:['damage']}}},
      'matrix/suit_test/2pc/0':{7:{base:{atk:['attack']}}},
    });
  });

  it('projects the ranking source without changing any displayed catalog or scoring reference',()=>{
    const {root,write,read}=fixture();
    const data={schemaVersion:1,reference:{},statTypeIcons:{},displayIcons:{},elementIcons:{},resistanceIcons:{},
      gear:[{id:'slot',allowedStats:[],baseStats:{large:'only Build needs this'}}],
      weapons:[{elements:['Frost','Volt'],description:'not used',selectableElements:[{elements:['Flame','Physical'],name:'not used'}]}],
      pets:[{description:'not used'}],matrices:[{description:'not used'}],
      demoDraft:{profile:{name:'Example',uid:'1',server:'EU / Server'},gear:[{equipped:true}]}} as unknown as BuildCatalog;
    write('build-page.json',data);
    buildRuntimeData(root);
    const projected=read('runtime/ranking-page.json');
    expect(buildRankingCatalog(projected)).toEqual(buildRankingCatalog(data));
    expect(projected.pets).toBeUndefined();
    expect(projected.gear[0].baseStats).toBeUndefined();
    expect(projected.weapons[0]).toEqual({elements:['Frost','Volt'],selectableElements:[{elements:['Flame','Physical']}]});
  });
  it('keeps raid source provenance out of SSR and restores only a selected immutable observation',async()=>{
    const {root,write,read}=fixture();
    const entry=(rank:number,nickname:string)=>({id:`entry-${rank}`,rank,duration:{raw:'1:00:00',milliseconds:60000},recordedAt:null,
      members:[{nickname,identifier:String(rank),resonance:null}],raw:{provenance:'not for the browser'.repeat(200)}});
    const board={id:'board',seasonId:'season',sourceId:'source',scope:{kind:'region',region:'EU',serverId:null,serverName:null},
      coverage:'complete',capturedAt:'2026-10-01T00:00:00Z',entries:[entry(1,'First'),entry(2,'Second')],raw:{provenance:'archive only'}};
    const dataset={schemaVersion:1,sources:[{id:'source',kind:'capture',title:'Fixture',url:null,author:null,observedAt:'2026-10-01',sha256:'a'.repeat(64)}],
      seasons:[{id:'season',label:'S1',bossLabel:null,raidId:null,raidJoin:'unresolved'}],boards:[board,
        {...board,id:'empty-partial',coverage:'partial',capturedAt:'2026-10-02T00:00:00Z',entries:[]}]};
    write('handbook/raid-rankings.json',dataset);
    buildRuntimeData(root);
    const index=RaidRankingDatasetSchema.parse(read('handbook/runtime/raid-rankings.json'));
    expect(index.boards.map(board=>board.id)).toEqual(['board']);
    expect(index.boards[0]).toMatchObject({entryCount:2,entries:[{rank:1,members:[{nickname:'First'}]}]});
    expect(JSON.stringify(index)).not.toContain('provenance');
    const detail=index.boards[0]._detail!;
    expect(()=>buildRaidRankingRuntime(root,{check:true})).not.toThrow();
    expect(read(`handbook/${detail}.json`).entries.map((row:{rank:number})=>row.rank)).toEqual([1,2]);
    const reading=vi.spyOn(fs.promises,'readFile');
    expect(await loadServerGameData('handbook','raid-rankings',{dataRoot:root})).toEqual(index);
    expect(reading.mock.calls.every(([file])=>!String(file).endsWith('handbook/raid-rankings.json'))).toBe(true);
    reading.mockRestore();
    dataset.boards[0].entries[1].members[0].nickname='Renamed';
    write('handbook/raid-rankings.json',dataset);
    expect(()=>buildRaidRankingRuntime(root,{check:true})).toThrow();
    buildRaidRankingRuntime(root);
    expect(read('handbook/runtime/raid-rankings.json').boards[0]._detail).not.toBe(detail);
    expect(fs.existsSync(path.join(root,'handbook',`${detail}.json`))).toBe(false);
    expect(read('handbook/raid-rankings.json').boards[0].raw).toEqual(board.raw);
  });
  it('preserves unchanged files and updates a file when Windows denies rename',()=>{
    const {root,write,read}=fixture();
    write('link-previews.json',{version:1});
    buildRuntimeData(root);
    const rename=vi.spyOn(fs,'renameSync').mockImplementation(()=>{
      throw Object.assign(new Error('Windows file lock'),{code:'EPERM'});
    });
    try {
      buildRuntimeData(root);
      expect(rename).not.toHaveBeenCalled();
      write('link-previews.json',{version:2});
      buildRuntimeData(root);
      expect(rename).toHaveBeenCalledOnce();
      expect(read('runtime/link-previews.json')).toEqual({version:2});
      expect(fs.readdirSync(path.join(root,'runtime'))).toEqual(['link-previews.json']);
    } finally { rename.mockRestore(); }
  });

  it('reads compact catalogs without opening the original, and restores only the selected entity losslessly',async()=>{
    const {root,write,read}=fixture();
    const item={id:'test',slug:'alias',canonical_id:'canonical',name_en:'Test',name_ru:'Тест',weapon_id:'weapon',server_mode:'gacha',weapon:{skills:[{description:'full detail'}]},sources:{original:'kept'},assets:{art:'original.webp'}};
    const mmo={...item,id:'test-mmo',canonical_id:'canonical',server_mode:'mmo',weapon:{skills:[{description:'MMO detail'}]}};
    write('en/simulacra.json',{items:[item],gacha:[item],mmo:[mmo]});
    write('ru/simulacra.json',{items:[item],gacha:[item],mmo:[mmo]});
    write('weapon-growth.json',{weapons:{weapon:{levels:[1,2]}}});
    buildRuntimeData(root);
    const catalog=read('en/runtime/simulacra.json');
    expect(catalog.items).toBeUndefined();expect(catalog.gacha[0].sources).toBeUndefined();
    expect(catalog.gacha[0]._detail).toMatch(/^runtime\/details\/simulacra\/[a-f0-9]{24}$/);
    expect(catalog._locale).toBe('en');
    fs.writeFileSync(path.join(root,'en/simulacra.json'),'broken original: must not be read');
    const compact=await loadServerSimulacra('en',{dataRoot:root});
    expect(compact.gacha?.[0].name_en).toBe('Test');
    const full=await loadServerSimulacra('en',{dataRoot:root,selectedId:'ALIAS'});
    expect(full.gacha?.[0]).toEqual({...item,growth:{levels:[1,2]}});
    expect((full.mmo?.[0] as any)._detail).toBeTruthy();
    const mmoFull=await loadServerSimulacra('en',{dataRoot:root,selectedId:'canonical',selectedCollection:'mmo'});
    expect(mmoFull.mmo?.[0]).toEqual({...mmo,growth:{levels:[1,2]}});
    expect((mmoFull.gacha?.[0] as any)._detail).toBeTruthy();
    expect((compact.gacha?.[0] as any)._detail).toBeTruthy();
  });

  it('keeps list search, passive-star text, recipes and matrix pieces, while sharding heavy relic/pet fields',()=>{
    const {root,write,read}=fixture();
    const relic={id:'r',stars:[{star:4,desc_en:'searchable passive'}],variants:[{description:'full variant'}],property:'Assist'};
    const pet={id:'p',category:'combat',stats_progression:{levels:{'1':{hp:10}}},skills:[{description:'full skill'}]};
    const matrix={id:'m',pieces:[{name_en:'searchable piece'}],effects:[{desc_ru:'эффект'}],carriers:[{role:'Tank'}]};
    const food={id:'f',recipe:{ingredients:[{name:'searchable ingredient'}]}};
    write('en/relics.json',{items:[relic],relics:[relic],gacha:[relic],mmo:[]});
    write('en/pets.json',{items:[pet],pets:[pet],module_families:[],modules:[]});
    write('en/matrices.json',{items:[matrix],suits:[matrix]});
    write('en/food.json',{items:[food],dishes:[food],ingredients:[],potions:[]});
    buildRuntimeData(root);
    const r=read('en/runtime/relics.json').gacha[0];expect(r.stars).toEqual(relic.stars);expect(r.variants).toBeUndefined();
    expect(read(`en/${r._detail}.json`)).toEqual(relic);
    const p=read('en/runtime/pets.json').items[0];expect(p.skills).toEqual([{}]);expect(p.stats_progression).toBeUndefined();expect(read(`en/${p._detail}.json`)).toEqual(pet);
    expect(read('en/runtime/matrices.json').items[0]).toEqual(matrix);
    expect(read('en/runtime/food.json').items[0]).toEqual(food);
  });

  it('prepares Comp once, preserves the adapter output and includes both MMO rosters',()=>{
    const {root,write,read}=fixture();
    const sim={id:'sim',name_en:'Sim',name_ru:'Сим',weapon_id:'w',element:'frost',role:'dps',rarity:'SSR',release_order:5,weapon:{unused:'large detail'}};
    const mmo={...sim,id:'sim-mmo',server_mode:'mmo',icon:'mmo.webp'};
    const relic={id:'relic-mmo',server_mode:'mmo',name_en:'Relic',quality:'SSR',property:'Attack',item_icon:'relic.webp',stars:[]};
    const raw={simulacra:[sim],roles:[],matrices:[],relics:[],pets:[]};
    write('en/comp.json',raw);write('en/simulacra.json',{gacha:[sim],mmo:[mmo]});write('en/relics.json',{gacha:[],mmo:[relic]});
    buildRuntimeData(root);
    const runtime=read('en/runtime/comp.json');
    expect(adaptCompCatalog(runtime)).toEqual(adaptCompCatalog({...raw,simulacra:[sim,{...mmo,weapon_icon:mmo.icon}],relics:[{...relic,icon:relic.item_icon}]}));
    expect(runtime.simulacra[0].weapon).toBeUndefined();
  });

  it('preserves small page datasets, reload freshness and safe nested paths',async()=>{
    const {root,write}=fixture();
    write('en/items.json',{'1':{id:'item',description_en:'visible table text'}});
    write('build-page.json',{schemaVersion:1,gear:[{id:'slot'}]});
    buildRuntimeData(root);
    expect(await loadServerGameData('en','items',{dataRoot:root})).toEqual({'1':{id:'item',description_en:'visible table text'}});
    expect(await loadServerGameData('','build-page',{dataRoot:root})).toEqual({schemaVersion:1,gear:[{id:'slot'}]});
    write('en/runtime/items.json',{'2':{id:'fresh'}});
    expect(await loadServerGameData('en','items',{dataRoot:root})).toEqual({'2':{id:'fresh'}});
    expect(buildDatasetUrl('ru','simulacra')).toBe('/game-data/ru/runtime/simulacra.json');
    expect(buildDatasetUrl('en','runtime/details/pets/0123456789abcdef01234567')).toBe('/game-data/en/runtime/details/pets/0123456789abcdef01234567.json');
    expect(()=>resolveServerDatasetPath('en','../../secret',root)).toThrow('Invalid game dataset path');
    expect(()=>resolveServerDatasetPath('en','runtime\\..\\secret',root)).toThrow();
  });
});
