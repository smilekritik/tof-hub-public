import { describe, it, expect } from 'vitest';
import { mergeBygoneData } from './bygone-data';
import {
  formatHpG,
  formatPowercreep,
  getFloorPowercreep,
  getEnemyDisplayName,
  getMissingBygoneEnemyName,
  formatNumber,
  getWeaknessGameIcon,
  formatRangeStatus,
} from './bygone-domain';
import { BYGONE_COPY } from './bygone-copy';

describe('Bygone Phantasm Feature Module', () => {
  it('only overlays repeated slots and keeps the original rows for Show repeats', () => {
    const raw = {floor: 590, hp_buff_stacks: 100, is_duplicate: true, is_boss_floor: true, monster_level: 99};
    const snapshot = {totalFloors: 1, floors: [raw], forecast: [
      {floor: 590, hp_buff_stacks: 108, weakness: [{element:'A'}, {element:'B'}]},
    ]};
    expect(mergeBygoneData(snapshot)[0]).toMatchObject({forecast:true, hp_buff_stacks:108,
      monster_level:null, atk_buff_stacks:null, primary_enemy:null, is_duplicate:false});
    expect(mergeBygoneData(snapshot, true)[0]).toMatchObject(raw);
    raw.is_duplicate = false;
    expect(mergeBygoneData(snapshot)[0]).toMatchObject(raw);
  });
  describe('Domain & Mathematical Calculations', () => {
    it('formats HP in G, K, and raw counts', () => {
      expect(formatHpG(1e9)).toBe('1.00T');
      expect(formatHpG(1.64e12, 'hp')).toBe('1.64T');
      expect(formatHpG(100974450)).toBe('100.9G');
      expect(formatHpG(1500000)).toBe('1.5G');
      expect(formatHpG(50000)).toBe('50.0K');
      expect(formatHpG(203)).toBe('203');
      expect(formatHpG(0)).toBe('0');
    });
    it('formats actual MMO health in M/G without applying the Gacha stack-unit conversion', () => {
      expect(formatHpG(5062400202, 'hp')).toBe('5.1G');
      expect(formatHpG(1383998602, 'hp', 2)).toBe('1.38G');
      expect(formatHpG(124146054, 'hp')).toBe('124.1M');
      expect(formatHpG(1605509, 'hp')).toBe('1.6M');
      expect(formatHpG(0, 'hp')).toBe('0');
    });

    it('formats powercreep with 2 decimal places and +/- sign', () => {
      expect(formatPowercreep(15.456)).toBe('+15.46%');
      expect(formatPowercreep(-3.2)).toBe('-3.20%');
      expect(formatPowercreep(0)).toBe('+0.00%');
      expect(formatPowercreep(null)).toBe('—');
      expect(formatPowercreep(undefined)).toBe('—');
    });

    it('computes floor-to-floor powercreep correctly', () => {
      const floors = [
        { floor: 1, hp_buff_stacks: 13, is_duplicate: false },
        { floor: 2, hp_buff_stacks: 15, is_duplicate: false },
      ];
      const pc = getFloorPowercreep(floors, floors[1]);
      expect(pc).not.toBeNull();
      expect(pc?.previousFloor).toBe(1);
      // ((15 - 13) / 13) * 100 = 15.3846%
      expect(pc?.percent).toBeCloseTo(15.38, 1);
    });

    it('resolves localized enemy names properly', () => {
      const enemy = {
        canonicalEnemyId: 'mon_hum_006',
        name_en: 'Minotaur',
        name_ru: 'Минотавр',
        element: 'Physical',
        is_boss: true,
      };
      expect(getEnemyDisplayName(enemy, false)).toBe('Minotaur');
      expect(getEnemyDisplayName(enemy, true)).toBe('Минотавр');
      expect(getEnemyDisplayName(null, false)).toBe('Unknown Monster');
    });

    it('does not mistake an unknown enemy for a scaling template', () => {
      expect(getMissingBygoneEnemyName(500, false)).toBe('Enemy lineup unconfirmed');
      expect(getMissingBygoneEnemyName(501, false)).toBe('');
      expect(getMissingBygoneEnemyName(501, true)).toBe('');
    });

    it('uses Simulacra element icons for floor weaknesses', () => {
      expect(getWeaknessGameIcon('Physical')).toContain('icon_element_wu.webp');
      expect(getWeaknessGameIcon('Flame')).toContain('icon_element_huo.webp');
      expect(getWeaknessGameIcon('Frost')).toContain('icon_element_bing.webp');
      expect(getWeaknessGameIcon('Volt')).toContain('icon_element_lei.webp');
      expect(getWeaknessGameIcon('Altered')).toContain('icon_element_powers.webp');
      expect(getWeaknessGameIcon('Unknown')).toBeNull();
    });

    it('formats numbers with thousand separators', () => {
      expect(formatNumber(10800)).toBe('10,800');
      expect(formatNumber(100974450)).toBe('100,974,450');
    });

    it('interpolates range status strings', () => {
      const tpl = 'Floors {start}–{end} · {count} floors';
      expect(formatRangeStatus(tpl, 565, 584, 20)).toBe('Floors 565–584 · 20 floors');
    });
  });

  describe('Bilingual Copy Tables', () => {
    it('verifies English and Russian string tables contain all necessary keys', () => {
      expect(BYGONE_COPY.en.title).toContain('Bygone Phantasm');
      expect(BYGONE_COPY.ru.title).toContain('Былого фантазма');
      expect(BYGONE_COPY.en.rangeLatest20).toBe('Latest 20');
      expect(BYGONE_COPY.ru.rangeLatest20).toBe('Последние 20');
      expect(BYGONE_COPY.en.downloadPng).toBe('Download PNG');
      expect(BYGONE_COPY.ru.downloadPng).toBe('Скачать PNG');
    });
  });

  describe('Snapshot provenance', () => {
    const row = { floor: 5, is_boss_floor: true, hp_buff_stacks: 99 };

    it('never substitutes archive floors for an empty, missing or ungraphable snapshot', () => {
      for (const dataset of [null, undefined, { totalFloors: 0, floors: [] },
        { totalFloors: 1, floors: [{ floor: 1, is_boss_floor: false }] }]) {
        expect(mergeBygoneData(dataset)).toEqual([]);
      }
    });

    it('retains an explicitly historical reference but never imports archive stats or weaknesses', () => {
      const [f] = mergeBygoneData({ totalFloors: 1, floors: [{ ...row, primary_enemy: { name: '' }, weakness: [] }] });
      expect(f).toMatchObject({ floor: 5, hp_buff_stacks: 99, displayed_difficulty: 199, monster_level: null,
        atk_buff_stacks: null, final_hp: null, weakness: [], enemySource: 'historical',
        primary_enemy: { name_en: 'Minotaur' } });
    });

    it('does not fill a current enemy with old identity or art or resurrect an old repeat', () => {
      const floors = mergeBygoneData({ totalFloors: 3, floors: [
        { ...row, primary_enemy: { canonicalEnemyId: 'current' }, monster_level: 0 },
        { ...row, floor: 585, is_duplicate: false, duplicated_from_floor: null, primary_enemy: null },
        { ...row, floor: 588, is_duplicate: true, duplicated_from_floor: 587 },
      ] });
      expect(floors[0]).toMatchObject({ enemySource: 'snapshot', monster_level: 0,
        primary_enemy: { canonicalEnemyId: 'current', name_en: '', image: null } });
      expect(floors[1]).toMatchObject({ primary_enemy: null, enemySource: null, duplicated_from_floor: null });
      expect(floors[2].duplicated_from_floor).toBe(587);
    });
  });
});
