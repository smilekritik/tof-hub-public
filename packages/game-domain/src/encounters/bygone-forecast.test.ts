import {expect, it} from 'vitest';
import {projectBygone} from './bygone-forecast';

function snapshot(last = 27) {
  let hp = 10_000_000, turn = 0;
  return Array.from({length: 34}, (_, index) => {
    const floor = index + 1, repeat = floor > last;
    if (!repeat) hp = Math.round(hp * (floor % 10 === 0 ? 1.5 : 1.08));
    const elements = repeat ? [] : floor % 10 === 7 ? ['A','B','C','D'] :
      turn++ % 2 ? ['A','B'] : ['C','D'];
    return {floor, is_duplicate: repeat, duplicated_from_floor: repeat ? last : null,
      hp_buff_stacks: hp, weakness: elements.map(element => ({element}))};
  });
}

it('continues alternating pairs past a four-weakness room and yields to new data', () => {
  const rows = snapshot();
  const result = projectBygone(rows);
  expect(result.map(r => r.floor)).toEqual([28,29]);
  expect(result[0].hp_buff_stacks).toBe(Math.round(rows[26].hp_buff_stacks * 1.08));
  expect(result[0].weakness).toEqual(rows[24].weakness);
  expect(result[1].weakness).toEqual(rows[25].weakness);
  expect(projectBygone(snapshot(28))).toEqual(result.slice(1));
  expect(projectBygone(snapshot(29))).toEqual([]);
  expect(rows[27].is_duplicate).toBe(true);
});

it('stops before four weaknesses and refuses changed growth, missing history and ambiguous repeats', () => {
  expect(projectBygone(snapshot(24)).map(r => r.floor)).toEqual([25,26]);
  expect(projectBygone(snapshot(26))).toEqual([]);
  const rows = snapshot();
  rows[27].weakness = [{element:'A'}];
  expect(projectBygone(rows)).toEqual([]);
  expect(projectBygone(snapshot().slice(9))).toEqual([]);
  const inconsistent = snapshot();
  inconsistent[25].weakness[0].element = 'E';
  expect(projectBygone(inconsistent)).toEqual([]);
  const changed = snapshot();
  changed[23].hp_buff_stacks *= 2;
  expect(projectBygone(changed)).toEqual([]);
});
