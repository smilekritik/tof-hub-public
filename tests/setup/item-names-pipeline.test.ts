import {describe, expect, it} from 'vitest';
import {clientItemName} from '../../scripts/game-processors/processors/build-items-json';

describe('client item names', () => {
  const refs = {general: {TableId: '/Game/Text/ST_item.ST_Item', Key: 'shared'}};
  const game = {
    ST_Item: {shared: 'Standard'},
    ST_Item_MMO: {sample_name: 'Alternate', shared: 'Specific'},
    Other: {shared: 'Unrelated'},
  };

  it('looks up the exact object and key even when the asset casing differs', () => {
    expect(clientItemName('sample', 'gacha', refs, game)).toBe('Standard');
    expect(clientItemName('sample', 'gacha', refs, {Other: game.Other})).toBe('');
  });

  it('keeps MMO overrides and references separate from standard items', () => {
    expect(clientItemName('sample', 'mmo', refs, game)).toBe('Alternate');
    const both = {...refs, mmo: {Namespace: 'ST_Item_MMO', Key: 'shared'}};
    expect(clientItemName('sample', 'mmo', both, game)).toBe('Specific');
    expect(clientItemName('sample', 'gacha', both, game)).toBe('Standard');
  });
});
