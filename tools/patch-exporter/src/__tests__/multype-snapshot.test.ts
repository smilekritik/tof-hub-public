import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import { publishMultype } from '../../scripts/multype-snapshot';

test('published sources preserve package paths, mode and unlock level', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'multype-snapshot-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'scan.sqlite');
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE metadata(version);
    INSERT INTO metadata VALUES ('test');
    CREATE TABLE issues(issue);
    CREATE TABLE skill_texts(kind,id,slot,skill);
    INSERT INTO skill_texts VALUES
      ('simulacra/gacha','one','skill/Parent','OnlyChild'),
      ('simulacra/mmo','one','skill/Parent','First'),
      ('simulacra/mmo','one','skill/Parent','Second');
    CREATE TABLE tip_candidates(asset,source,key,desc_ref);
    INSERT INTO tip_candidates VALUES
      ('A/Friend','Base','Friend','{"TableId":"Game.Tips","Key":"base"}'),
      ('A/Friend','Hotta/Content/ResourcesOverSea/Tips','Friend','{"TableId":"Game.Tips","Key":"override"}'),
      ('A/Buff','Base','Buff','{"TableId":"Game.Tips","Key":"base"}');
    CREATE TABLE package_names(asset,name);
    INSERT INTO package_names VALUES ('A/Buff','Buff'), ('B/Buff','Buff');
    CREATE TABLE modifiers(asset,module,attribute,raw);
    INSERT INTO modifiers(asset,module,attribute) VALUES ('A/Buff','Group','Bonus'),('B/Buff','Group','Bonus');
    INSERT INTO package_names VALUES ('A/Friend','Buff_Test_SSR_Level0_Treat_Friend');
    INSERT INTO modifiers VALUES ('A/Friend','NoModule','IceAtkMult',
      '{"ModifierOp":"EGameplayModOp::Additive","Attribute":{"AttributeName":"IceAtkMult"},"ModifierMagnitude":{"ScalableFloatMagnitude":{"Value":0.067}}}');
    CREATE TABLE catalog(kind,id,name);
    INSERT INTO catalog VALUES ('simulacra/gacha','one','One'),('simulacra/mmo','one','Two');
    CREATE TABLE links(kind,id,slot,asset,depth,delta,module,attribute);
    INSERT INTO links VALUES
      ('simulacra/gacha','one','A1','A/Buff',0,'added','Group','Bonus'),
      ('simulacra/gacha','one','A2','A/Buff',0,'retained','Group','Bonus'),
      ('simulacra/mmo','one','skill/Test','B/Buff',2,NULL,'Group','Bonus');
  `);
  db.close();
  const localization = path.join(dir, 'Hotta/Content/Localization/Game');
  const overseas = path.join(dir, 'Hotta/Content/ResourcesOverSea');
  fs.mkdirSync(overseas, {recursive: true});
  const DescParam = ['fixed', 'variable'].map(RowName => ({
    Value: 100, Curve: {RowName, CurveTable: {ObjectPath: 'Hotta/Content/Figure.0'}},
  }));
  fs.writeFileSync(path.join(overseas, 'Tips.json'), JSON.stringify([{Rows: {Friend: {DescParam}}}]));
  fs.writeFileSync(path.join(dir, 'Hotta/Content/Figure.json'), JSON.stringify([{Rows: {
    fixed: {Keys: [{Value: 0.125}]}, variable: {Keys: [{Value: 0.1}, {Value: 0.2}]},
  }}]));
  for (const [locale, override] of [['en', 'A buff {0}%'], ['ru', 'Effect {1}']]) {
    fs.mkdirSync(path.join(localization, locale), {recursive: true});
    fs.writeFileSync(path.join(localization, locale, 'Game.json'), JSON.stringify({Tips: {base: 'Base', override}}));
  }
  publishMultype(file, dir, dir, 'timestamp', dir);
  const load = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8'));
  const {branches, tips} = load('scan-texts');
  assert.deepEqual(branches, {'simulacra/gacha:one/skill/parent': 'OnlyChild'});
  assert.deepEqual(tips, {en: {'Buff_Test_SSR_Level0_Treat_Friend.json': 'A buff 12.5%'}, ru: {}});
  const { mapping, owners, benediction } = load('snapshot');
  assert.deepEqual(benediction, {'Buff_Test_SSR_Level0_Treat_Friend.json': 6.7});
  assert.deepEqual(mapping.Group.Bonus, ['A/Buff.json', 'B/Buff.json']);
  assert.equal(owners['A/Buff.json'].length, 1);
  assert.equal(owners['A/Buff.json'][0].slot, 'A1');
  assert.equal(owners['B/Buff.json'][0].name, 'Two');
  const { characters } = load('simulacra');
  assert.deepEqual(characters['simulacra/mmo:one'], [
    { slot: 'skill/Test', module: 'Group', attribute: 'Bonus', file: 'B/Buff.json' },
  ]);
  assert.equal(characters['simulacra/gacha:one'].length, 1);
});
