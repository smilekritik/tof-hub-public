// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {expect,it} from 'vitest';

it('regenerates link previews from changed normalized data in an isolated public tree', () => {
  const parent = path.resolve('ignore');
  fs.mkdirSync(parent,{recursive:true});
  const root = fs.mkdtempSync(path.join(parent,'seo-pipeline-'));
  const dataRoot = path.join(root,'game-data');
  fs.mkdirSync(path.join(dataRoot,'en'),{recursive:true});
  const write = (name:string, value:unknown) => fs.writeFileSync(path.join(dataRoot,name),JSON.stringify(value));
  const run = () => {
    execFileSync(process.execPath,['scripts/generators/build-link-previews.cjs'],{cwd:process.cwd(),env:{...process.env,TOF_PUBLIC_DIR:root},windowsHide:true});
    const manifest = JSON.parse(fs.readFileSync(path.join(dataRoot,'link-previews.json'),'utf8'));
    const entities = Object.values(manifest.datasets).flatMap(dataset => JSON.parse(fs.readFileSync(path.join(dataRoot,`${dataset}.json`),'utf8')).entities);
    return {...manifest,entities};
  };
  try {
    const character = {id:'sample',name_en:'Sample',name_ru:'Русское имя',rarity:'SSR',element:'Frost',role:'DPS',detail_art:'/generated/sample.webp'};
    write('en/simulacra.json',{gacha:[character],mmo:[]});
    write('en/food.json',{items:[{id:'dish',name_en:'Dish',effect_text:'<blue>Restores</blue> 5 Satiety &amp; energy.',icon:'/generated/dish.webp'}]});
    const first = run();
    expect(first.entities).toHaveLength(2);
    expect(first.entities.find((r:{section:string})=>r.section==='Simulacra')).toMatchObject({title:'Sample',image:'/generated/sample.webp'});
    expect(first.entities.find((r:{section:string})=>r.section==='Food').description).toBe('Restores 5 Satiety & energy.');
    expect(JSON.stringify(first)).not.toContain('Русское');
    write('en/simulacra.json',{gacha:[{...character,name_en:'Updated',detail_art:'/generated/new.webp'}],mmo:[]});
    expect(run().entities.find((r:{section:string})=>r.section==='Simulacra')).toMatchObject({title:'Updated',image:'/generated/new.webp'});
    expect(run()).toEqual(run());
  } finally {
    if(path.dirname(path.resolve(root))!==parent)throw new Error('Unexpected fixture root');
    fs.rmSync(root,{recursive:true,force:true});
  }
});

it('indexes only real Bygone floors in both editions and exact OoW seasons and occurrences',()=>{
  const parent=path.resolve('ignore');
  fs.mkdirSync(parent,{recursive:true});
  const root=fs.mkdtempSync(path.join(parent,'seo-identity-'));
  const data=path.join(root,'game-data');
  const write=(file:string,value:unknown)=>{
    const target=path.join(data,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,JSON.stringify(value));
  };
  const read=(file:string)=>JSON.parse(fs.readFileSync(path.join(data,file),'utf8'));
  try{
    write('en/bygone.json',{floors:[{floor:1},{floor:2},{floor:3,is_duplicate:true,duplicated_from_floor:2}]});
    write('handbook/mmo-bygone.json',{rounds:[{id:'old',rounds:[{index:1}]},{id:'new',rounds:[{index:1},{index:2},{index:null}]}]});
    write('en/oow.json',{currentSeason:{season:4},mmoCurrentSeason:{season:5}});
    for(const [file,season] of [['s04.json',4],['mmo_s05.json',5]] as const){
      write('en/oow/seasons/'+file,{season,floors:[{floor:2,enemies:[{key:'encounter-'+season,nameEn:'Boss',codeName:'legacy-key',bossId:'legacy-id'}]}]});
    }
    execFileSync(process.execPath,['scripts/generators/build-link-previews.cjs'],{env:{...process.env,TOF_PUBLIC_DIR:root},windowsHide:true});
    const manifest=read('link-previews.json');
    expect(manifest.defaultSeasons).toEqual({oow:{standard:'4',mmo:'5'},bygoneMmo:'new'});
    const entries=read('link-previews-datamine-bygone.json').entities;
    expect(entries.map((row:{path:string})=>row.path)).toEqual([
      '/datamine/bygone/?floor=1','/datamine/bygone/?floor=2',
      '/datamine/bygone/?mode=mmo&floor=1','/datamine/bygone/?mode=mmo&floor=2','/datamine/bygone/?mode=mmo&season=old&floor=1'
    ]);
    expect(entries.every((entry:{title:string})=>entry.title.startsWith('Bygone Phantasm · Floor '))).toBe(true);
    expect(read('link-previews-datamine-oow.json').entities).toContainEqual(expect.objectContaining({
      path:'/datamine/oow/?mode=mmo&s=5&floor=2&mob=encounter-5',aliases:['legacy-key','legacy-id']
    }));
    const paths=read('link-preview-paths.json').paths;
    expect(paths).not.toContain('/datamine/bygone/?floor=3');
    expect(paths).toContain('/datamine/bygone/?mode=mmo&floor=2');
  }finally{
    if(path.dirname(path.resolve(root))!==parent)throw new Error('Unexpected fixture root');
    fs.rmSync(root,{recursive:true,force:true});
  }
});
