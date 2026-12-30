import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cnSeason, globalSeason, projectOow} from '../oow-forecast';

function row(floor: number, hp: number, codeName: string) {
  return {
    floor, maxHp: hp, totalHp: hp + 2 * (hp / 4),
    resistanceInfo: {resistPercent: 50, effectiveMultiplier: 2},
    enemies: [
      {wave: 1, mob: 1, enemyKind: 'elite', codeName: 'first', count: 2, hp: hp / 4},
      {wave: 2, mob: 1, enemyKind: 'boss', codeName, count: 1, hp, imageThumb: 'remote', nameEn: 'remote'},
    ],
  };
}

function fixture() {
  const prior = globalSeason.parse({
    season: 7, startDate: '2027-11-12', endDate: '2028-01-11',
    floors: [row(1, 40, 'a'), row(2, 80, 'a')],
  });
  const base = globalSeason.parse({
    season: 8, startDate: '2028-01-12', endDate: '2028-03-11',
    floors: [row(1, 60, 'b'), row(2, 120, 'b')],
  });
  const china = [row(1, 400, 'A'), row(1, 600, 'B'), row(1, 800, 'next')].map((f, i) =>
    cnSeason.parse({season: i + 12, floors: [f]}));
  return {prior, base, china};
}

test('aligns by complete lineups and scale, carries Global calendar, mirrors and RES, strips CN images', () => {
  const {prior, base, china} = fixture();
  const result = projectOow(prior, base, china, new Map([['next', {nameEn: 'Local'}]]));
  assert.ok(result);
  assert.deepEqual([result.season, result.cnSeason, result.startDate, result.endDate], [9, 14, '2028-03-12', '2028-05-11']);
  assert.deepEqual(result.floors.map(f => [f.sourceFloor, f.maxHp, f.totalHp, f.maxMobEffectiveHp]),
    [[1, 80, 120, 160], [1, 160, 240, 320]]);
  const boss = result.floors[1].enemies[1];
  assert.deepEqual([boss.key, boss.hp, boss.effectiveHp, boss.nameEn, boss.imageThumb], ['s9_f02_w2_1', 160, 320, 'Local', undefined]);
  assert.equal(result.floors[0].enemies[0].nameEn, 'first');
  assert.equal(result.floors[1].effectiveHp, 480);
});

test('rejects gaps, changed wave, scale drift, inconsistent mirrors, irregular dates and already covered seasons', () => {
  for (const change of [
    ({china}) => { china[2].season++; },
    ({china}) => { china[1].floors[0].enemies[0].wave++; },
    ({china}) => { china[0].floors[0].maxHp *= 2; },
    ({base}) => { base.floors[1].maxHp += 4; },
    ({base}) => { base.endDate = '2028-03-12'; },
    ({china}) => { china.pop(); },
  ] as Array<(input: ReturnType<typeof fixture>) => void>) {
    const input = fixture();
    change(input);
    assert.equal(projectOow(input.prior, input.base, input.china, new Map()), null);
  }
  assert.equal(cnSeason.safeParse({season: 1, floors: [{...row(1, 40, 'a'), totalHp: 1}]}).success, false);
});

test('projects CN effect IDs only after alignment and keeps stable Global-only effects separate', () => {
  const {prior, base, china} = fixture();
  for (const season of [prior, base]) {
    const extra = season.floors[1];
    extra.dropBuffs = ['local'];
    extra.stageMutators = [{id: 'local', slot: 'type_3'}];
    for (const enemy of extra.enemies) enemy.inherentBuffs = [{id: 'shared'}];
  }
  const source = china[2].floors[0];
  source.dropBuffs = ['reward'];
  source.stageMutators = [{id: 'reward'}, {id: 'weather'}];
  source.enemies[1].inherentBuffs = [{id: 'debuff'}];
  const result = projectOow(prior, base, china, new Map())!;
  const [common, extra] = result.floors;
  assert.deepEqual(common.stageMutators, ['reward', 'weather']);
  assert.deepEqual(common.dropBuffs, ['reward']);
  assert.deepEqual(common.enemies.map(e => e.inherentBuffs), [[], ['debuff']]);
  assert.deepEqual(extra.stageMutators, ['local']);
  assert.equal(result.effectSlots.local, 'type_3');
  assert.deepEqual(extra.enemies.map(e => e.inherentBuffs), [['shared'], ['shared']]);
  prior.floors[0].dropBuffs.push('mismatch');
  prior.floors[1].enemies[1].inherentBuffs = [];
  const changed = projectOow(prior, base, china, new Map())!;
  assert.deepEqual(changed.floors[0].stageMutators, []);
  assert.deepEqual(changed.floors[1].enemies[0].inherentBuffs, []);
});

test('links a monster name only when both Global seasons consistently pair its floor effect', () => {
  const {prior, base, china} = fixture();
  for (const season of [prior, base, china[0], china[1]]) {
    season.floors[0].stageMutators.push({id: 'guard'});
    season.floors[0].enemies[0].inherentBuffs.push({id: 'guard_Mon'});
  }
  assert.deepEqual(projectOow(prior, base, china, new Map())?.relatedEffects, {guard_Mon: 'guard'});
  prior.floors[0].stageMutators = [];
  assert.deepEqual(projectOow(prior, base, china, new Map())?.relatedEffects, {});
});
