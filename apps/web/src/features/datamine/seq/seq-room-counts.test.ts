import { describe, expect, it } from 'vitest';
import { sequentialRoomLabels as labels } from './seq-room-counts';

describe('Sequential room counts on the existing page', () => {
  const name = (s: string) => s;
  it('groups only four known equal counts; Altered stays separate', () => {
    expect(labels({ frost: 38, flame: 38, volt: 38, physical: 38, altered: 21 }, 'Four elements', name))
      .toEqual([['Four elements', 38], ['Altered', 21]]);
    expect(labels({ frost: 38, flame: 37, altered: 0 }, 'Four elements', name))
      .toEqual([['Frost', 38], ['Flame', 37], ['Altered', 0]]);
    expect(labels(undefined, 'Four elements', name)).toEqual([]);
  });
});
