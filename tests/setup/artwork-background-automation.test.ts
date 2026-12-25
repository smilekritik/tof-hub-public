// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {afterEach, expect, it} from 'vitest';
import {artworkFamilyExportPatterns, backgroundArtworkId, classifyArtworkBackground, exactArtworkExportPattern} from '../../scripts/game-processors/processors/artwork-background-selection';
import {appendArtworkExportRules} from '../../tools/patch-exporter/scripts/generate-export-rules';
import {rememberPublishedArtworks, stagePublishedArtworks} from '../../tools/patch-exporter/src/artwork-archive';

const repo = path.resolve(import.meta.dirname, '../..');
const ui = 'Hotta/Content/Resources/UI';
const intro = ui + '/Activity/huodong/NewGgy/XinRen';
const roots: string[] = [];
const createRoot = () => {const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-art-pipeline-')); roots.push(root); return root;};
afterEach(() => {for (const root of roots.splice(0)) fs.rmSync(root,{recursive:true,force:true});});
const write = (file: string, value: unknown) => {fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value));};
const hash = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const requireRuntime = createRequire(import.meta.url);

it('uses judged background families, rejects branded cards and excludes dorms, without broad UI extraction', () => {
  expect(classifyArtworkBackground(intro+'/huodongZH1_06',1920,1080)).toMatchObject({subCategory:'events',automatic:true});
  expect(classifyArtworkBackground(ui+'/Activity/huodong/NewGgy/Oversea/UI_Week97_BKG',1502,722)).toBeNull();
  expect(classifyArtworkBackground(ui+'/LeisureRoom/Room_BG',1920,1080)).toBeNull();
  expect(classifyArtworkBackground(ui+'/Dorms/Room_BG',1920,1080)).toBeNull();
  expect(classifyArtworkBackground(ui+'/chouka/Newchouka/UP99/UI_UP99_bg',1920,1080)).toMatchObject({subCategory:'gashapon',automatic:false});
  const family = {root: 'Hotta/Content/SevenForest/Blueprint/UI/ChessboardGame', subCategory:'events' as const, automatic:false};
  const candidate=family.root+'/future/Bg_scene';
  expect(classifyArtworkBackground(candidate,1200,675,[family])).toMatchObject({subCategory:'events',automatic:false});
  const patterns=artworkFamilyExportPatterns([family]).map(value=>new RegExp('^'+value+'$','i'));
  expect(patterns.some(value=>value.test(candidate+'.uasset:png'))).toBe(true);
  expect(patterns.some(value=>value.test(ui+'/ArbitraryModule/SomeButton.uasset:png'))).toBe(false);
  expect(new RegExp('^'+exactArtworkExportPattern(candidate.replace('scene','scene(2)'))+'$','i').test(candidate.replace('scene','scene(2)')+'.uasset:png')).toBe(true);
  expect(backgroundArtworkId(candidate)).toBe(backgroundArtworkId(candidate.toUpperCase()));
});

it('ships the bounded family extraction rules and accepts explicit local approvals', () => {
  const config=JSON.parse(fs.readFileSync(path.join(repo,'tools/patch-exporter/config/export-rules.json'),'utf8'));
  const families=JSON.parse(fs.readFileSync(path.join(repo,'scripts/game-processors/curated/info/arts/artwork-background-families.json'),'utf8')).families;
  expect(artworkFamilyExportPatterns(families).filter(pattern => !config.rules.some((rule:any)=>rule.pattern===pattern))).toEqual([]);
  // A local decision may name an exact package without requiring a game-derived review registry in source control.
  const approved='Hotta/Content/Resources/FixtureArea/illustrative_scene';
  appendArtworkExportRules(config.rules, {paths:[approved],patterns:[]});
  const patterns=config.rules.filter((rule:any)=>rule.type==='png').map((rule:any)=>new RegExp('^'+rule.pattern+'$','i'));
  expect(patterns.some((rule:RegExp)=>rule.test(approved+'.uasset:png'))).toBe(true);
  expect(patterns.some((rule:RegExp)=>rule.test('Hotta/Content/Resources/FixtureArea/unapproved_scene.uasset:png'))).toBe(false);
});

it('keeps reviewed old bytes, skips identical PNGs, admits a genuinely new named family and holds ambiguous wish art for review', async () => {
  const root=createRoot(), raw=path.join(root,'raw'), stage=path.join(root,'stage'), art=path.join(stage,'info/arts');
  const sharp=requireRuntime(requireRuntime.resolve('sharp',{paths:[path.join(repo,'apps/web')]}));
  sharp.cache(false);
  const png=async(file:string,seed:number)=>{fs.mkdirSync(path.dirname(file),{recursive:true});const w=960,h=540,bytes=Buffer.alloc(w*h*3);for(let y=0;y<h;y++){for(let x=0;x<w;x++){let color=(Math.imul(Math.floor(x/32)+37*Math.floor(y/32)+seed,2654435761)>>>0);color^=color>>>13;const i=(y*w+x)*3;bytes[i]=seed?(color>>>16)&255:72;bytes[i+1]=seed?(color>>>8)&255:72;bytes[i+2]=seed?color&255:72;}}await sharp(bytes,{raw:{width:w,height:h,channels:3}}).png().toFile(file);};
  const oldPath=intro+'/huodongZH1_04';
  const archived=path.join(stage,'datamine/shared/media',oldPath+'.png');
  await png(archived,0);
  const changed=path.join(raw,oldPath+'.png'); await png(changed,7);
  const duplicate=intro+'/huodongZH1_08'; const duplicateFile=path.join(raw,duplicate+'.png');fs.copyFileSync(archived,duplicateFile);
  const fresh=intro+'/huodongZH1_06';await png(path.join(raw,fresh+'.png'),42);
  const wish=ui+'/chouka/Newchouka/UP999/UI_UP999_bg';await png(path.join(raw,wish+'.png'),99);
  write(path.join(art,'artworks-catalog.json'),{items:[{id:'known-old',sourcePath:oldPath,title:{en:'Old artwork',ru:'Старый арт'},category:'wallpapers',subCategory:'events',sourceVersion:'6.6.1',sourceFingerprint:hash(archived)}]});
  write(path.join(stage,'export-version.json'),{version:'6.6.3'});
  execFileSync(process.execPath,['--import','tsx',path.join(repo,'scripts/game-processors/processors/build-artworks.ts'),'--project-root='+stage,'--raw-dir='+raw],{env:{...process.env,TOF_RUN_CACHE_DIR:'',TOF_ARTWORK_DECISIONS:''}});
  const data=JSON.parse(fs.readFileSync(path.join(art,'data/artworks.json'),'utf8'));
  expect(data.items.map((x:any)=>x.id)).toEqual(['known-old',backgroundArtworkId(fresh)]);
  expect(data.items[0]).toMatchObject({sourceOrigin:'archive',sourceVersion:'6.6.1',sourceFingerprint:hash(archived)});
  expect(data.items[1]).toMatchObject({sourceOrigin:'current',sourceVersion:'6.6.3'});
  const report=JSON.parse(fs.readFileSync(path.join(art,'data/artworks-new.json'),'utf8'));
  expect(report.preserved).toContainEqual(expect.objectContaining({sourcePath:oldPath,preferArchive:true}));
  expect(report.duplicates).toContainEqual(expect.objectContaining({sourcePath:duplicate,duplicateOf:oldPath}));
  const review=JSON.parse(fs.readFileSync(path.join(art,'data/artworks-review.json'),'utf8')).review;
  expect(review.find((x:any)=>x.sourcePath===wish)?.status).toBeUndefined();
  expect(review.find((x:any)=>x.sourcePath===oldPath)?.fingerprint).toBe(hash(changed));
},30000);

it('keeps a previous automatic publication and original across output replacement, without writing to raw', () => {
  const root=createRoot(),publicDir=path.join(root,'public'),raw=path.join(root,'raw'),archive=path.join(root,'work/artwork-archive'),stage=path.join(root,'stage');
  fs.mkdirSync(raw,{recursive:true});
  const sourcePath=intro+'/huodongZH1_05';
  const original=path.join(publicDir,'game-assets/png',sourcePath+'.png');
  fs.mkdirSync(path.dirname(original),{recursive:true});fs.writeFileSync(original,'previous original bytes');
  const row={id:'existing-auto-id',sourcePath,title:'English title',category:'wallpapers',subCategory:'events',sourceFingerprint:hash(original),sourceVersion:'6.6.1'};
  write(path.join(publicDir,'game-data/en/arts.json'),{items:[row]});
  write(path.join(publicDir,'game-data/ru/arts.json'),{items:[{...row,title:'Русское название'}]});
  rememberPublishedArtworks(publicDir,raw,archive);
  stagePublishedArtworks({siteInputs:path.join(root,'packaged'),publicDir:path.join(root,'next-public'),workDir:path.join(root,'work'),raw,stage});
  const published=JSON.parse(fs.readFileSync(path.join(stage,'info/arts/published-artworks.json'),'utf8'));
  expect(published.items).toEqual([expect.objectContaining({id:row.id,title:{en:'English title',ru:'Русское название'}})]);
  expect(hash(path.join(stage,'datamine/shared/media',sourcePath+'.png'))).toBe(hash(original));
  expect(fs.readdirSync(raw)).toEqual([]);
});