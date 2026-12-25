import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import {
  collectEnemyCosmeticItems,
  normalizeCosmeticsDataset,
} from '../../scripts/normalize-game-data/adapters/cosmetics';
import { useCosmeticsCatalog } from '../../apps/web/src/features/info-sections/cosmetics/use-cosmetics-catalog';
import type { CosmeticsDataset } from '@tof-hub/contracts';

const raid = 'Hotta/Content/Resources/UI/fuben/taofazuozhan';
const roots: string[] = [];
const createRoot = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-raid-portraits-'));
  roots.push(dir);
  return dir;
};
const put = (root: string, name: string) => {
  const file = path.join(root, raid, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'fixture');
};
afterEach(() => {
  cleanup();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('raid boss portrait catalog', () => {
  it('selects the actual title portraits without P1 frames, UI backgrounds, tab strips or thumbs', () => {
    const root = createRoot();
    const mirror = path.join(root, 'game-assets/webp');
    for (const name of [
      'UI_NEWTFZZ_P2_BOSS10.webp', 'UI_NEWTFZZ_P2_boss4.webp',
      'UI_NEWTFZZ_P2_BOSS999.webp', 'bosshd.webp', 'bossjhbgs.webp', 'bosszzsg.webp',
      'UI_NEWTFZZ_P1_BOSS10.webp', 'UI_NEWTFZZ_P1_BOSS_asld.webp',
      'UI_NEWTFZZ_P2_BOSS10.thumb.webp', 'BG.webp', 'Levy_MMO/TFZZ_yeqian_10.webp',
    ]) put(mirror, name);
    const items = collectEnemyCosmeticItems(root);
    expect(items).toHaveLength(6);
    expect(items.find(item => item.id === 'enemy_raid_ui_newtfzz_p2_boss10')).toEqual({
      id: 'enemy_raid_ui_newtfzz_p2_boss10',
      icon: '/datamine/shared/media/' + raid + '/UI_NEWTFZZ_P2_BOSS10.webp',
      name_en: 'Fei Lian', name_ru: 'Фэйлянь',
    });
    expect(items.find(item => item.id.endsWith('boss999'))?.name_en).toBe('UI NEWTFZZ P2 BOSS999');
  });

  it('prioritizes the fresh PNG case and preserves old portraits while projecting both languages', () => {
    const root = createRoot();
    const raw = path.join(root, 'raw');
    const preserved = path.join(root, 'preserved');
    put(raw, 'UI_NEWTFZZ_P2_boss3.png');
    put(raw, 'UI_NEWTFZZ_P1_BOSS3.png');
    put(preserved, 'UI_NEWTFZZ_P2_BOSS3.png');
    put(preserved, 'bossnd.png');
    const data = normalizeCosmeticsDataset(root, { publicDir: root, rawSourceDir: raw, preservedMediaDir: preserved });
    expect(data.counts.enemies).toBe(2);
    for (const locale of ['en', 'ru'] as const) {
      const rows = data.materialized[locale] as CosmeticsDataset;
      const { result, unmount } = renderHook(() => useCosmeticsCatalog({ locale, initialData: rows, initialCategory: 'Enemies' }));
      expect(result.current.filteredCount).toBe(2);
      const portrait = result.current.visibleItems.find(item => item.id.endsWith('boss3'));
      expect(portrait?.icon).toBe('/datamine/shared/media/' + raid + '/UI_NEWTFZZ_P2_boss3.webp');
      expect(portrait?.name).toBe(locale === 'en' ? 'Scarlet Apophis / Apophis' : 'Алый Апофис / Апофис');
      unmount();
    }
  });
});