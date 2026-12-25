const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {compareSnapshots} = require('./compare-readable-snapshots.cjs');
function fixture(t, oldBranch='KR', newBranch='KR') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'tof-open-diff-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const old = path.join(root,'old'), next = path.join(root,'new');
  for (const [dir,branch,version] of [[old,oldBranch,'6.6.1'],[next,newBranch,'6.6.2']]) {
    fs.mkdirSync(path.join(dir,'Hotta','Content'),{recursive:true});
    fs.writeFileSync(path.join(dir,'export-version.json'),JSON.stringify({branch,version}));
  }
  return {old,next,write:(dir,name,value)=>fs.writeFileSync(path.join(dir,'Hotta','Content',name),JSON.stringify(value))};
}
test('compares content and row keys; missing input is not a deletion', t => {
  const {old,next,write}=fixture(t);
  const rows = value => [{Rows:value}];
  write(old,'same.json',rows({A:1}));
  write(next,'same.json',rows({A:1}));
  write(old,'table.json',rows({A:1,B:2,C:3}));
  write(next,'table.json',rows({A:2,B:2,D:4}));
  write(old,'missing.json',rows({A:1}));
  write(next,'only-new.json',rows({A:1}));
  fs.writeFileSync(path.join(next,'export-validation.json'),JSON.stringify({valid:false,mode:'Text',passedChecks:4,totalChecks:40,results:[{found:false,label:'Missing table'}]}));
  const r=compareSnapshots(old,next);
  assert.deepEqual(r.summary,{olderFiles:3,newerFiles:3,compared:2,identical:1,formattingOnly:0,changed:1,unreadable:0,olderOnlyNotCompared:1,newerOnlyNotCompared:1});
  assert.deepEqual(r.changed[0].rows,{added:['D'],removed:['C'],changed:['A']});
  assert.equal(r.newerCoverage.valid,false);
  assert.match(r.limitation,/not proof/);
});
test('never treats invalid JSON, or a changed branch, as a confirmed data diff', t => {
  const {old,next,write}=fixture(t);
  write(old,'broken.json',{A:1});
  fs.writeFileSync(path.join(next,'Hotta','Content','broken.json'),'not json');
  assert.deepEqual(compareSnapshots(old,next).unreadable,['Hotta/Content/broken.json']);
  fs.writeFileSync(path.join(next,'export-version.json'),JSON.stringify({branch:'GLOBAL',version:'6.6.2'}));
  assert.throws(()=>compareSnapshots(old,next),/different client branches/);
});
test('ignores file formatting and only compares designated data JSON', t => {
  const {old,next,write}=fixture(t);
  write(old,'same.json',{A:1,B:2});
  fs.writeFileSync(path.join(next,'Hotta','Content','same.json'),'{ "B": 2, "A": 1 }');
  fs.writeFileSync(path.join(next,'config.json'),'{}');
  assert.equal(compareSnapshots(old,next).summary.formattingOnly,1);
  assert.equal(compareSnapshots(old,next).summary.newerFiles,1);
});

test('byte-identical input is unchanged even when the file is not valid UTF-8 JSON', t => {
  const {old,next}=fixture(t);
  for (const dir of [old,next]) fs.writeFileSync(path.join(dir,'MappingItemIdAndName.json'),Buffer.from([0xff,0xfe,0x01]));
  const r=compareSnapshots(old,next);
  assert.deepEqual(r.identical,['MappingItemIdAndName.json']);
  assert.deepEqual(r.unreadable,[]);
});
