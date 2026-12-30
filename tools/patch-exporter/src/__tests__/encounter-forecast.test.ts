import assert from 'node:assert/strict';
import {test} from 'node:test';
import {frontier, futureBosses, futureRaids, projectSeq, raidCatalog, sequential} from '../encounter-forecast';
import {raidForecast} from '../../scripts/encounter-forecast';

function levels(hp: number[]) {
  const stages = hp.map((maxHealth, i) => ({
    stage: i + 36, enemyCode: 'enemy_' + i, codename: 'floor_' + i, maxHealth,
    effectiveHp: i === 2 ? 99999 : maxHealth, mechanics: i === 2 ? 'shorter fight' : null,
    critResist: 0.8, def: 7500,
  }));
  return sequential.parse({stages, rows: Object.fromEntries(stages.map(r => [r.codename, r.maxHealth]))});
}

test('Sequential uses matched raw HP despite a dip and adjusted combat time, with no imported stats', () => {
  const cn = levels([1350,1490,1370,1830,2030]);
  const global = levels([54,59.6,54.800003]);
  const result = projectSeq(global, cn)!;
  assert.equal(result.ratio, 0.04);
  assert.deepEqual(result.stages.map(s => [s.stage, s.maxHealth]), [[39,73],[40,81]]);
  assert.ok(result.stages.every(s => !('def' in s || 'mechanics' in s || 'effectiveHp' in s)));
  assert.equal(projectSeq(global, cn.slice(0,3)), null);
  assert.equal(projectSeq(levels([54,59.6,50]), cn), null);
  cn[2].enemyCode = 'another';
  assert.equal(projectSeq(global, cn), null);
});

test('FCE only takes the contiguous new lineup after a matching boss and strips combat data', () => {
  const {bosses} = frontier.parse({bosses: ['one','two','three'].map((boss_id, i) => ({
    order: i+1, boss_id, boss_num: i+1, name: boss_id, art: '', preview: '',
    last_phase: {fields: {MaxHealth: 123}, derived: {resistPct: {fire: 23}}},
    mechanics: [{index:'1', html:'Skill'}],
  }))});
  assert.deepEqual(futureBosses(bosses, bosses), []);
  const [next] = futureBosses(bosses.slice(0,2), bosses);
  assert.equal(next.name, 'three');
  assert.equal(next.mechanics[0].html, 'Skill');
  assert.ok(!('last_phase' in next));
  assert.deepEqual(futureBosses([bosses[0]], [bosses[0], bosses[2]]), []);
  assert.deepEqual(futureBosses([bosses[0]], [{...bosses[0],boss_id:'other'}, bosses[1]]), []);
  assert.deepEqual(futureBosses([bosses[0]], [bosses[0], {...bosses[0],order:2}]), []);
});

test('raids require a matching Challenge lineup and only preview contiguous future raids', async () => {
  const raids = [1,2,3].map(index => {
    const id = 'Team8P_0' + index;
    const name = {en: 'Raid', 'zh-CN': 'Raid-挑战'};
    const bossIds = ['A' + index, 'B' + index];
    return {id, index, bosses: bossIds.map(id => ({id, name: {en: id}, stats: [{MaxHealth: 123}]})),
      variants: [
        {id: id + '_D', name, bossIds: ['heroic'], mechanics: []},
        {id: id + '_D_II', name, bossIds, availability: {timeWindowsRaw: ['tomorrow']},
          mechanics: [{index: 1, text: {en: '<red>Move</>'}, icon: 'https://example.org/icon.webp'}]},
      ]};
  });
  const global = {raids: raids.slice(0,1)};
  const result = await raidForecast({raids}, false, global);
  assert.deepEqual(result?.raids.map(r => r.index), [2,3]);
  const next = result!.raids[0];
  assert.equal(next.title.en, 'Raid');
  assert.deepEqual(next.bosses.map(b => b.en), ['A2','B2']);
  assert.equal(next.mechanics[0].text.en, 'Move');
  assert.equal(next.mechanics[0].icon, null);
  assert.doesNotMatch(JSON.stringify(result), /MaxHealth|availability|stats|heroic/);
  const cn = raidCatalog.parse({raids}), base = raidCatalog.parse(global);
  assert.equal(futureRaids(cn, cn), null);
  assert.equal(futureRaids(base, [cn[0], cn[2]]), null);
  assert.equal(futureRaids(base, [...cn,cn[1]]), null);
  assert.equal(futureRaids(base, [cn[0], {...cn[1], variants: cn[1].variants.slice(0,1)}]), null);
  cn[0].variants[1].bossIds = ['different'];
  assert.equal(futureRaids(base, cn), null);
});
