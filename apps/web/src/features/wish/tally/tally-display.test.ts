import { describe, expect, it } from 'vitest';
import { formatTallyCount } from './tally-display';

describe('Wish Tally counts', () => {
  it.each([
    [0, 'круток', 'профилей'],
    [1, 'крутка', 'профиль'],
    [2, 'крутки', 'профиля'],
    [5, 'круток', 'профилей'],
    [11, 'круток', 'профилей'],
    [21, 'крутка', 'профиль'],
    [22, 'крутки', 'профиля'],
    [25, 'круток', 'профилей'],
    [101, 'крутка', 'профиль'],
  ] as const)('uses the Russian forms for %i', (count, wishes, profiles) => {
    expect(formatTallyCount(count, 'wishes', 'ru')).toBe(`${count} ${wishes}`);
    expect(formatTallyCount(count, 'profiles', 'ru')).toBe(`${count} ${profiles}`);
  });

  it('formats averages and singular English counts', () => {
    expect(formatTallyCount(1.5, 'wishes', 'ru')).toBe('1,5 крутки');
    expect(formatTallyCount(1.5, 'wishes', 'en')).toBe('1.5 wishes');
    expect(formatTallyCount(1, 'wishes', 'en')).toBe('1 wish');
    expect(formatTallyCount(1, 'profiles', 'en')).toBe('1 profile');
  });
});
