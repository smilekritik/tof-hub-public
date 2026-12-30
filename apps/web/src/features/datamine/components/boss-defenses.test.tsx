import {cleanup, render, screen, within} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {BossBaseStats, BossDefenses} from './boss-defenses';

vi.mock('../handbook/sections/handbook-ui', () => ({useHandbookText: () => ({
  locale: 'en', t: (en: string) => en,
})}));
afterEach(cleanup);

const fields = {MaxHealth:12731288000, CommonAtkBase:2942687, PhyDefBase:10847.046,
  FireDefBase:10847.046, IceDefBase:10847.046, ThunderDefBase:10847.046, SuperpowerDefBase:10847.046, FinalCritDef:.19};

it.each([
  [591_000_000_000, '591 G'],
  [1_370_000_000_000, '1.37 T'],
  [1_510_000_000_000, '1.51 T'],
  [12_700_000_000, '12.7 G'],
] as const)('shows raw phase HP %i without OoW season scaling', (maxHealth, label) => {
  render(<BossDefenses label="Boss" data={{maxHealth, resistPct: {}, finalCritDefPct: null}} />);
  const hp = screen.getByTitle(maxHealth.toLocaleString('en'));
  expect(within(hp).getByText(label)).toBeTruthy();
});

it('shows MMO base values with exact underlying numbers, without Gacha resistance or HP conversion', () => {
  render(<BossBaseStats data={{phase:5,level:83,fields}} label="Fixture boss" />);
  const plate = within(screen.getByRole('list', {name:'Fixture boss'}));
  expect(plate.getByText('Phase 5 · Lv. 83')).toBeTruthy();
  expect(plate.getByTitle('12,731,288,000')).toBeTruthy();
  expect(plate.getByTitle('10,847.046')).toBeTruthy();
  expect(plate.getByText('Base HP')).toBeTruthy();
  expect(plate.getByText('Base ATK')).toBeTruthy();
  expect(plate.getByText('Base DEF')).toBeTruthy();
  expect(plate.getByText('19%')).toBeTruthy();
  expect(plate.queryByText('Resists')).toBeNull();
  expect(plate.queryByText('1273.13 G')).toBeNull();
});

it('does not combine distinct elemental base defense values', () => {
  render(<BossBaseStats data={{phase:5,level:83,fields:{...fields, FireDefBase:1000}}} label="Fixture boss" />);
  const plate = within(screen.getByRole('list', {name:'Fixture boss'}));
  expect(plate.getAllByRole('listitem')).toHaveLength(9);
  expect(plate.getByTitle(/Base DEF.*1,000/)).toBeTruthy();
});
