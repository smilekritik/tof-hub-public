import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildBygoneDataset } from '../game-processors/processors/build-bygone';
import { normalizeBygoneDataset } from '../normalize-game-data/adapters/bygone';

test('Bygone never substitutes sample floors or default levels for missing input', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-bygone-fixture-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const input = path.join(root, 'raw');
  const stage = path.join(root, 'datamine/bygone/data/bygone.json');
  fs.mkdirSync(input);
  assert.throws(() => normalizeBygoneDataset(root), { code: 'ENOENT' });
  fs.mkdirSync(path.dirname(stage), { recursive: true });
  fs.writeFileSync(stage, '{');
  assert.throws(() => normalizeBygoneDataset(root), SyntaxError);
  fs.writeFileSync(stage, '{"floors":[]}');
  assert.throws(() => normalizeBygoneDataset(root), /No floor data/);

  const table = (name: string, Rows: object) =>
    fs.writeFileSync(path.join(input, name), JSON.stringify([{ Rows }]));
  table('DT_MonsterStaticData_Overseas.json', {
    BigSecret_Boss: { MaxHealth: 710, CommonAtkBase: 7, PhyDefBase: 7500, FireDefBase: 7500,
      ThunderDefBase: 7500, IceDefBase: 7500, SuperpowerDefBase: 7500, ArmorBase: 750 },
  });
  const argv = process.argv;
  t.after(() => { process.argv = argv; });
  process.argv = [...argv, '--project-root=' + root, '--raw-dir=' + input];
  for (const Keys of [undefined, [{ Time: 1, Value: 0 }, { Time: 3, Value: 30 }]]) {
    table('BigSecretBuffCount_Overseas.json', {
      HpBuffCount: { Keys: [{ Time: 1, Value: 2 }, { Time: 3, Value: 10 }] },
      AtkBuffCount: { Keys: [{ Time: 1, Value: 1 }] },
      ...(Keys ? { MonsterLevel: { Keys } } : {}),
    });
    buildBygoneDataset();
    const data = normalizeBygoneDataset(root);
    for (const locale of ['en', 'ru'] as const) {
      const { floors } = data.materialized[locale] as { floors: Array<{
        hp_buff_stacks: number; monster_level?: number; primary_enemy: unknown; duplicated_from_floor: number | null;
      }> };
      assert.deepEqual(floors.slice(0, 3).map(f => f.monster_level), Keys ? [0, 15, 30] : [undefined, undefined, undefined]);
      assert.deepEqual(floors.slice(0, 3).map(f => f.hp_buff_stacks), [2, 6, 10]);
      assert.equal(floors[0].primary_enemy, null);
      assert.equal(floors[3].duplicated_from_floor, 3);
    }
  }
});
