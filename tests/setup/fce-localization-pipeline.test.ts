// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {afterEach, expect, it} from 'vitest';
import {addSeasonCards} from '../../scripts/game-processors/processors/parse-fce-mechanics';

const repo = path.resolve(import.meta.dirname, '../..');
const scratch = path.join(repo, 'ignore/fce-localization/pipeline-tests');
const roots: string[] = [];

afterEach(() => {
  for (const directory of roots.splice(0)) {
    if (!path.resolve(directory).startsWith(scratch + path.sep)) throw Error('Fixture outside task scratch');
    fs.rmSync(directory, {recursive: true, force: true});
  }
});

it('generates a new season card once using the exact mechanics and leaves curated bosses alone', async () => {
  fs.mkdirSync(scratch, {recursive:true});
  const root = fs.mkdtempSync(path.join(scratch, 'season-'));
  roots.push(root);
  const table = path.join(root, 'Hotta/Content/Resources/CoreBlueprints/DataTable/BorderWarSeasonDataTable.json');
  fs.mkdirSync(path.dirname(table), {recursive:true});
  fs.mkdirSync(path.join(root, 'bosses'));
  const wave = {AttributeID:'Boss_hum_999_0', BossSkillInfo:[{SkillDec:{Key:'example', TableId:'Voidbuffdes'}}]};
  fs.writeFileSync(table, JSON.stringify([{Rows:{1:{BorderWarAllBossList:[
    {AllChallengeWaves:[wave,wave]}, {AllChallengeWaves:[{...wave, AttributeID:'Boss_hum_998_0'}]},
  ]}}}]));
  fs.writeFileSync(path.join(root,'portrait.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
  const cards = await addSeasonCards({rawDir:root, fceDir:root, registeredNumbers:new Set([998]),
    bossCatalog:{bosses:[998,999].map(id=>({bossId:'Boss_hum_'+id, imageMain:'portrait.png'}))},
    enData:{ST_actorname:{Boss_hum_999:'Future',Boss_hum_998:'Existing'}, Voidbuffdes:{example:'Skill'}},
    ruData:{Voidbuffdes:{example:'Навык'}},
  });
  expect(cards).toMatchObject([{name:'Future', editable:{ru:{mechanics:[{html:'Навык'}]}}}]);
  expect(fs.readdirSync(path.join(root, 'bosses'))).toEqual(['boss-hum-999.json']);
});

it('preserves generated locale and phase data when a patch has no raw inputs', () => {
  fs.mkdirSync(scratch, {recursive: true});
  const directory = fs.mkdtempSync(path.join(scratch, 'case-'));
  roots.push(directory);
  const raw = path.join(directory, 'raw');
  const publicDir = path.join(directory, 'public');
  const output = path.join(publicDir, 'game-data/fce-cards.json');
  fs.mkdirSync(raw, {recursive: true});
  fs.mkdirSync(path.dirname(output), {recursive: true});
  const cachedPhase = {phase: 5, rowPhase: 5, rowId:'Boss_hum_046_5', selection: 'overseas-row', sourcePath: 'Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/DT_MonsterStaticData_Overseas.json'};
  const publishedIndex = path.join(publicDir, 'game-data/en/datamine/fce.json');
  fs.mkdirSync(path.dirname(publishedIndex), {recursive: true});
  fs.writeFileSync(publishedIndex, JSON.stringify({bosses: [{slug: 'laurent', boss_id: 'boss_hum_084', boss_num: 84, ladder_key: 'BorderWar_D128', ladder_level: 100}]}));
  const cachedLocale = {de: {name: 'Zwischengespeicherter Name', mechanics: [{index: '1', html: 'Zwischengespeicherter Text'}]}};
  fs.writeFileSync(output, JSON.stringify({schemaVersion: 1,
    standard: [{slug: 'chaos-armor', boss_id: 'boss_hum_046', ladder_key: 'BorderWar_D', l10n: cachedLocale, last_phase: cachedPhase},
      {slug: 'sweetie', boss_id: 'boss_hum_020', l10n: {ko: {mechanics: [
        {index: '4', html: '원문 <span class="fce-card__text-accent">old</span>'},
      ]}}},
    ],
    mmo: [{slug: 'cached-mmo', encounter: 'border-war'}, {slug: 'oow-entry', encounter: 'oow'}],
  }));

  execFileSync(process.execPath, [path.join(repo, 'scripts/generators/build-fce-cards.cjs')], {cwd: repo, stdio: 'pipe', env: {
    ...process.env,
    TOF_RAW_GAME_DIR: raw,
    TOF_PUBLIC_DIR: publicDir,
    TOF_LEGACY_DIR: path.join(directory, 'legacy'),
    TOF_WEB_DIR: path.join(repo, 'apps/web'),
  }});

  const generated = JSON.parse(fs.readFileSync(output, 'utf8'));
  const card = generated.standard.find((entry: {slug: string}) => entry.slug === 'chaos-armor');
  expect(generated.standard.find((item: {slug: string}) => item.slug === 'laurent')).toMatchObject({
    boss_num: 84, ladder_key: 'BorderWar_D128', ladder_level: 100,
  });
  expect(card.l10n).toEqual(cachedLocale);
  const sweetie = generated.standard.find((entry: {slug: string}) => entry.slug === 'sweetie');
  const note = sweetie.l10n.ko.mechanics.find((row: {index: string}) => row.index === '4').html;
  expect(note).toContain('원문');
  expect(note).toContain('10%');
  expect(note).toContain('아스카');
  expect(note).not.toContain('old');
  expect(note.match(/fce-card__text-accent/g)).toHaveLength(1);
  expect(card.last_phase).toEqual(cachedPhase);
  expect(generated.mmo).toEqual([{slug: 'cached-mmo', encounter: 'border-war'}]);
});

it('publishes only the exact final regional wave, including for a newly indexed curated card', () => {
  fs.mkdirSync(scratch, {recursive: true});
  const root = fs.mkdtempSync(path.join(scratch, 'stats-'));
  roots.push(root);
  const raw = path.join(root, 'raw');
  const stage = path.join(root, 'stage');
  const publicDir = path.join(root, 'public');
  const write = (file: string, data: unknown) => {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, JSON.stringify(data));
  };
  const card = {slug:'fixture', boss_id:'boss_hum_999', en:{name:'Curated', mechanics:[]}};
  const index = path.join(stage, 'datamine/fce/data');
  write(path.join(index,'bosses/fixture.json'), card);
  write(path.join(index,'fce-index.json'), {bosses:[{slug:'fixture', boss_id:card.boss_id, boss_num:999, ladder_key:'FixtureMap', ladder_level:100, name:'Index title'}]});
  const regional = path.join(raw,'Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/DT_MonsterStaticData_Overseas.json');
  const shared = path.join(raw,'Hotta/Content/Resources/CoreBlueprints/DataTable/DT_MonsterStaticData.json');
  const table = (rows: Record<string, number>) => [{Rows:Object.fromEntries(Object.entries(rows).map(([key, hp]) => [key, {MaxHealth:hp}]))}];
  const generate = () => {
    execFileSync(process.execPath, [path.join(repo,'scripts/generators/build-fce-cards.cjs')], {cwd:repo, stdio:'pipe', env:{
      ...process.env, TOF_RAW_GAME_DIR:raw, TOF_PUBLIC_DIR:publicDir, TOF_LEGACY_DIR:stage,
    }});
    return JSON.parse(fs.readFileSync(path.join(publicDir,'game-data/fce-cards.json'),'utf8')).standard.find((record:{slug:string}) => record.slug === card.slug);
  };
  for (const first of [0, 1]) {
    const phases = Array.from({length:5}, (_, i) => 'boss_hum_999_' + (first + i));
    const final = 'Boss_hum_999_' + (first + 4);
    if (first === 0) {
      write(path.join(index,'fce-ladder.json'), [{boss_key:'FixtureMap', attribute_ids:phases}]);
    } else {
      const season = (ids: string[]) => ({BorderWarAllBossList:[{BorderWarMapName:'FixtureMap', AllChallengeWaves:ids.map(AttributeID => ({AttributeID}))}]});
      write(path.join(raw, 'Hotta/Content/Resources/CoreBlueprints/DataTable/BorderWarSeasonDataTable.json'),
        [{Rows:{13:season(['boss_hum_999_9']),14:season(phases)}}]);
    }
    write(shared, table({[final]:5000}));
    write(regional, table({[final]:200, Boss_hum_999_9:900}));
    expect(generate()).toMatchObject({name:'Curated', boss_num:999, ladder_key:'FixtureMap', ladder_level:100,
      last_phase:{phase:5, rowPhase:first + 4, rowId:final, joinMethod:'ladder-attribute-id', selection:'overseas-row', fields:{MaxHealth:200}}});
    fs.unlinkSync(regional);
    expect(generate().last_phase).toMatchObject({rowId:final, fields:{MaxHealth:200}});
    write(regional, table({[phases[3]]:150, Boss_hum_999_9:900}));
    expect(generate().last_phase).toBeUndefined();
  }
});

it('joins MMO base stats by the exact final wave, keeps verified cached stats and never substitutes Gacha rows', () => {
  fs.mkdirSync(scratch, {recursive: true});
  const root = fs.mkdtempSync(path.join(scratch, 'mmo-stats-'));
  roots.push(root);
  const raw = path.join(root, 'raw');
  const publicDir = path.join(root, 'public');
  const output = path.join(publicDir, 'game-data/fce-cards.json');
  const mmoFile = 'Hotta/Content/Resources/CoreBlueprints/DataTable_MMO/DT_MonsterStaticData_MMO.json';
  const write = (file: string, data: unknown) => {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, JSON.stringify(data));
  };
  const ids = ['boss_999_0','boss_999_1','boss_999_2','boss_999_3','boss_999_4'];
  const card = {slug:'s1-fixture', boss_id:'boss_999', ladder_key:'Map1', season:1, ladder_level:29,
    source:{row:'2', map:'Map1', attributeIds:ids, finalLevel:29}};
  write(output, {standard:[],mmo:[card]});
  const fields = {MaxHealth:123456789, CommonAtkBase:2000, PhyDefBase:100, FireDefBase:200, IceDefBase:300, ThunderDefBase:400, SuperpowerDefBase:500, FinalCritDef:0.19};
  const tablePath = path.join(raw,mmoFile);
  write(tablePath,[{Rows:{Boss_999_4:fields,Boss_999_5:{...fields,MaxHealth:999}}}]);
  write(path.join(raw,'Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/DT_MonsterStaticData_Overseas.json'),[{Rows:{Boss_999_4:{...fields,MaxHealth:999}}}]);
  const generate = () => {
    execFileSync(process.execPath,[path.join(repo,'scripts/generators/build-fce-cards.cjs')],{cwd:repo,stdio:'pipe',env:{
      ...process.env, TOF_RAW_GAME_DIR:raw, TOF_PUBLIC_DIR:publicDir, TOF_LEGACY_DIR:path.join(root,'legacy'),
    }});
    return JSON.parse(fs.readFileSync(output,'utf8')).mmo[0];
  };
  const first = generate();
  expect(first.mmo_last_phase).toEqual({phase:5,level:29,rowId:'Boss_999_4',sourcePath:mmoFile,fields});
  expect(first.last_phase).toBeUndefined();
  fs.unlinkSync(tablePath);
  expect(generate().mmo_last_phase).toEqual(first.mmo_last_phase);
  write(tablePath,[{Rows:{Boss_999_3:fields,Boss_999_5:fields}}]);
  expect(generate().mmo_last_phase).toBeUndefined();
});
