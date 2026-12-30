import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { extractMultypeBatches, multypeBuildId } from '../multype-batches';
import { generateUnrealExporterConfig } from '../selective-list';

test('a later discovery resumes only the same installed build', () => {
  const info = {version:'1', appVersion:'1', section:'', branch:'a', clientName:'test', clientNameRu:'',
    hash:'abc', sourceFile:'', lastUpdate:'today', lastUpdateIso:'1'};
  const later = {...info, lastUpdate:'tomorrow', lastUpdateIso:'2'};
  assert.equal(multypeBuildId(info), multypeBuildId(later));
  assert.notEqual(multypeBuildId(info), multypeBuildId({...later, hash:'def'}));
});

test('Multype checkpoints only successful partitions and refuses stale or incomplete output', async t => {
  const base = path.resolve('ignore/kr668-tests');
  fs.mkdirSync(base, {recursive:true});
  const temp = fs.mkdtempSync(path.join(base,'batch-'));
  t.after(() => fs.rmSync(temp,{recursive:true,force:true}));
  const root = path.join(temp,'raw');
  fs.mkdirSync(path.join(root,'.config'),{recursive:true});
  const config = generateUnrealExporterConfig({mode:'AdvancedMultype',gamePaksPath:temp,outputPath:root});
  let calls = 0;
  const run = async (file: string) => {
    const {OutputPath,ExportPaths} = JSON.parse(fs.readFileSync(file,'utf8'));
    const folder = path.join(OutputPath,'Hotta/Content');
    fs.mkdirSync(folder,{recursive:true});
    const name = new RegExp(ExportPaths[0].split(':json')[0],'i').test('Hotta/Content/Alpha.uasset') ? 'Alpha' : 'Zulu';
    fs.writeFileSync(path.join(folder,name+'.json'),'[]');
    if (++calls === 2) throw Error('interrupted');
  };
  const start = (v='1') => extractMultypeBatches(config,v,run,2,0);
  await assert.rejects(start(), /interrupted/);
  await assert.rejects(start('2'), /Incompatible/);
  await start();
  assert.equal(calls,3);
  await start();
  assert.equal(calls,3);
  fs.unlinkSync(path.join(root,'Hotta/Content/Alpha.json'));
  await assert.rejects(start(), /Incomplete/);
});
