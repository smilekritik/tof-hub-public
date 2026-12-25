import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import type { Locale } from '@tof-hub/i18n';
import type { InfoHubPreview } from '@/features/info-hub/preview-data';
import { loadInfoHubPreview } from '@/features/info-hub/info-preview.server';

// Mock resolveServerLocale so Next.js server components can render outside incoming HTTP request
vi.mock('@/lib/i18n/server', async () => {
  const actual = await vi.importActual<any>('@/lib/i18n/server');
  return {
    ...actual,
    resolveServerLocale: vi.fn(async () => ({ locale: 'en', source: 'fallback' })),
  };
});

// Navigation is tested with a small, typed server projection; catalog and projection
// data are exercised by their own tests and the real-data Playwright suite.
vi.mock('@/features/info-hub/info-preview.server', () => ({
  loadInfoHubPreview: vi.fn(async (locale: Locale): Promise<InfoHubPreview> => {
    const group = <T,>(row: T) => ({ rows: [row], total: 1, unavailable: [] });
    const pair = <G, M>(gacha: G, mmo: M) => ({ gacha: group(gacha), mmo: group(mmo) });
    return {
      locale,
      simulacra: pair(
        { id: 'fixture-character', slug: 'fixture-character', name_en: 'Fixture character', weapon_name_en: 'Fixture weapon', element: 'Frost', role: 'DPS', advancements: [{ star: 1, desc: 'Fixture advancement' }] },
        { id: 'fixture-character-mmo', slug: 'fixture-character-mmo', name_en: 'Fixture MMO character', weapon_name_en: 'Fixture MMO weapon', element: 'Frost', role: 'DPS', server_mode: 'mmo', advancements: [{ star: 3, desc: 'Fixture MMO advancement' }] },
      ),
      matrices: group({ id: 'fixture-matrix', name_en: 'Fixture set', quality: 'SSR', effects: [{ piece_count: 2, stars: [{ star: 0, text_en: 'Fixture set effect' }] }] }),
      relics: pair(
        { id: 'fixture-relic', name_en: 'Fixture relic', quality: 'SSR', property: 'Assist', desc_en: 'Fixture relic effect', cooldown: 30 },
        { id: 'fixture-relic-mmo', name_en: 'Fixture MMO relic', quality: 'SSR', property: 'Assist', desc_en: 'Fixture MMO relic effect' },
      ),
      pets: { modes: pair(
        { id: 'fixture-pet', name_en: 'Fixture pet', category: 'combat', quality: 'SSR', skills: [{ name: 'Fixture skill', description: 'Fixture skill effect' }] },
        { id: 'fixture-pet-mmo', name_en: 'Fixture MMO pet', source_edition: 'mmo', category: 'combat', quality: 'SSR', skills: [] },
      ), modules: [] },
      food: { dishes: group({ id: 'fixture-dish', name_en: 'Fixture dish', rarity: 'SSR', formatted_effects: ['Fixture food effect'] }), ingredients: 1, potions: 1 },
      cosmetics: { records: [{ id: 'fixture-outfit', category: 'Dress', name_en: 'Fixture outfit', image: '/datamine/shared/assets/fixture.webp', version: '6.6.1' }], total: 1, newCount: 1, versions: ['6.6.1'] },
      arts: group({ id: 'fixture-art', title: 'Fixture art', category: 'events', width: 1920, height: 1080, url: '/datamine/shared/assets/fixture.webp' }),
    };
  }),
}));
vi.mock('@/features/info-hub/prepare-preview', async importOriginal => ({
  ...await importOriginal<typeof import('@/features/info-hub/prepare-preview')>(),
  prepareInfoImages: vi.fn(async () => undefined),
}));

// Info App Routes & Views
import InfoLayout from './layout';
import InfoHubPage from './page';
import SimulacraPage from './simulacra/page';
import SimulacraChangelogPage from './simulacra/changelog/page';
import MatricesPage from './matrices/page';
import RelicsPage from './relics/page';
import PetsPage from './pets/page';
import CosmeticsPage from './cosmetics/page';
import ArtsPage from './arts/page';

describe('Route Smoke Tests: Every /info Route', () => {
  beforeEach(() => {
    cleanup();
    if (typeof document !== 'undefined') {
      document.body.innerHTML = '';
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/info');
      window.localStorage.clear();
    }
  });

  afterEach(() => {
    cleanup();
    if (typeof document !== 'undefined') {
      document.body.innerHTML = '';
    }
  });

  describe('1. Root Info Layout', () => {
    it('renders layout container and preserves children', () => {
      render(
        <InfoLayout>
          <div data-testid="test-child">Child Content</div>
        </InfoLayout>
      );

      expect(screen.getByTestId('test-child')).toBeDefined();
      expect(screen.getByText('Child Content')).toBeDefined();
    });
  });

  describe('2. Route: /info (Info Hub)', () => {
    it('opens each encyclopedia preview from the A2 navigation with a valid catalog link', async () => {
      const pageUi = await InfoHubPage();
      render(pageUi);

      expect(loadInfoHubPreview).toHaveBeenCalledWith('en');
      expect(screen.getByRole('heading', { level: 1, name: 'Info' })).toBeDefined();

      const tabs = within(screen.getByRole('tablist', { name: 'Info' })).getAllByRole('tab');
      const sections = [
        ['simulacra', 'char', 'fixture-character'], ['matrices', 'suit', 'fixture-matrix'],
        ['relics', 'relic', 'fixture-relic'], ['pets', 'pet', 'fixture-pet'],
        ['food', 'item', 'fixture-dish'], ['cosmetics', 'outfit', 'fixture-outfit'],
        ['arts', 'art', 'fixture-art'],
      ] as const;
      expect(tabs).toHaveLength(sections.length);
      for (const [index, [section, param, id]] of sections.entries()) {
        fireEvent.click(tabs[index]);
        await waitFor(() => expect(tabs[index].getAttribute('aria-selected')).toBe('true'));
        const article = screen.getByRole('tabpanel').querySelector(`article[data-hub-card="${section}"]`);
        expect(article).not.toBeNull();
        const links = within(article as HTMLElement).getAllByRole('link').map(link => new URL(link.getAttribute('href')!, 'http://localhost'));
        const sectionLinks = links.filter(link => link.pathname.replace(/\/$/, '') === `/info/${section}`);
        expect(sectionLinks.length).toBeGreaterThan(0);
        expect(sectionLinks.some(link => link.searchParams.get(param) === id)).toBe(true);
      }
    });
  });

  describe('3. Route: /info/simulacra (Simulacra & Weapons Catalog)', () => {
    it('renders simulacra catalog with controls, filters, and character grid', async () => {
      const pageUi = await SimulacraPage();
      const { container } = render(pageUi);
      const controls = within(container.querySelector('#sim-controls-bar')!);

      // Main heading
      expect(
        screen.getByRole('heading', { level: 1, name: /Character & Weapon Profiles/i })
      ).toBeDefined();

      // Search input
      const searchInput = controls.getByPlaceholderText(/Search/i);
      expect(searchInput).toBeDefined();

      // Mode toggle (Gacha / MMO)
      expect(controls.getAllByRole('radiogroup', { name: /Server Mode/i }).length).toBeGreaterThan(0);

      // Element filter buttons
      expect(controls.getByRole('button', { name: /Frost/i })).toBeDefined();
      expect(controls.getByRole('button', { name: /Flame/i })).toBeDefined();
      expect(controls.getByRole('button', { name: /Volt/i })).toBeDefined();
      expect(controls.getByRole('button', { name: /Phys/i })).toBeDefined();
      expect(controls.getByRole('button', { name: /Altered/i })).toBeDefined();

      // Sort listbox trigger
      expect(controls.getByRole('button', { name: /Sort by/i })).toBeDefined();

      // Character cards must be rendered (with h3 name headings)
      expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
    }, 15_000);

    it('smoke test interactive search filtering on /info/simulacra', async () => {
      const pageUi = await SimulacraPage();
      render(pageUi);

      const searchInput = screen.getByPlaceholderText(/Search/i);
      fireEvent.change(searchInput, { target: { value: 'Saki' } });

      // Saki Fuwa card must be visible
      expect(screen.getByText(/Saki Fuwa/i)).toBeDefined();
    });
  });

  describe('4. Route: /info/simulacra/changelog (Simulacra Weapon Changelog)', () => {
    it('renders the simulacra changelog feed and client version comparison', async () => {
      const pageUi = await SimulacraChangelogPage();
      render(pageUi);

      // Heading
      expect(
        screen.getByRole('heading', { level: 1, name: /Simulacra Changelogs/i })
      ).toBeDefined();

      // Navigation back link to simulacra
      const backLink = screen.getByRole('link', { name: /Back to Simulacra/i });
      expect(backLink).toBeDefined();
      const destination = new URL(backLink.getAttribute('href')!, 'http://localhost');
      expect(destination.pathname.replace(/\/$/, '')).toBe('/info/simulacra');
      expect(destination.searchParams.get('server')).toBe('gacha');

      // Server / Game mode controls
      expect(screen.getByRole('radiogroup', { name: /Game Mode/i })).toBeDefined();
    });
  });

  describe('5. Route: /info/matrices (Matrices Catalog)', () => {
    it('renders matrices catalog with search, rarity filters, and set bonus cards', async () => {
      const pageUi = await MatricesPage({});
      render(pageUi);

      // Heading
      expect(
        screen.getByRole('heading', { level: 1, name: /Matrix Sets & Set Effects/i })
      ).toBeDefined();

      // Search
      expect(screen.getByPlaceholderText(/Search/i)).toBeDefined();

      // Element filters
      expect(screen.getByRole('button', { name: /Frost/i })).toBeDefined();
      expect(screen.getByRole('button', { name: /Flame/i })).toBeDefined();

      // Sort control
      expect(screen.getByRole('button', { name: /Sort by/i })).toBeDefined();

      // Matrix cards must be present (rendered with h3 title headings)
      expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
    }, 15_000); // Render the full generated catalog even on a busy CI worker.
  });

  describe('6. Route: /info/relics (Relics Catalog)', () => {
    it('renders relics catalog with mode toggle, grade filters, and relic cards', async () => {
      const pageUi = await RelicsPage({});
      render(pageUi);

      // Heading
      expect(
        screen.getByRole('heading', { level: 1, name: /Relics & Artifacts/i })
      ).toBeDefined();

      // Search & Server Mode Switcher
      expect(screen.getByPlaceholderText(/Search/i)).toBeDefined();
      expect(screen.getAllByRole('radiogroup', { name: /Server Mode/i }).length).toBeGreaterThan(0);

      // Property filter buttons
      expect(screen.getByRole('button', { name: /Attack/i })).toBeDefined();
      expect(screen.getByRole('button', { name: /Defense/i })).toBeDefined();

      // Relic cards rendered
      expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
    });
  });

  describe('7. Route: /info/pets (Smart Servants Catalog)', () => {
    it('renders smart servants catalog with category tabs and servant cards', async () => {
      const pageUi = await PetsPage({});
      render(pageUi);

      // Heading
      expect(
        screen.getByRole('heading', { level: 1, name: /Smart Servants Database/i })
      ).toBeDefined();

      // Category tabs: Smart Servants & Skill Modules
      expect(screen.getByRole('tab', { name: /Smart Servants/i })).toBeDefined();
      expect(screen.getByRole('tab', { name: /Skill Modules/i })).toBeDefined();

      // Search input
      expect(screen.getByPlaceholderText(/Search/i)).toBeDefined();

      // Servant cards rendered
      expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
    });
  });

  describe('9. Route: /info/cosmetics (Cosmetics & Fashion Gallery)', () => {
    it('renders cosmetics catalog with category filters and items grid', async () => {
      const pageUi = await CosmeticsPage({});
      render(pageUi);

      // Heading
      expect(
        screen.getByRole('heading', { level: 1, name: /Cosmetics & Fashion Gallery/i })
      ).toBeDefined();

      // Search
      expect(screen.getByPlaceholderText(/Search/i)).toBeDefined();

      // Category filters (Outfits, Headwear, Mounts, etc.)
      const controlsBar = document.getElementById('cosmetics-controls-bar')!;
      expect(within(controlsBar).getByRole('button', { name: /Cosmetics/i })).toBeDefined();
      expect(within(controlsBar).getByRole('button', { name: /Mounts/i })).toBeDefined();

      // Cosmetic cards rendered
      expect(document.querySelectorAll('article').length).toBeGreaterThan(0);
    });
  });

  describe('10. Route: /info/arts (Wallpapers & Media Gallery)', () => {
    it('renders artworks gallery with category filter buttons and artwork cards', async () => {
      const pageUi = await ArtsPage({});
      render(pageUi);

      // Heading
      expect(
        screen.getByRole('heading', { level: 1, name: /Artworks & Wallpapers Gallery/i })
      ).toBeDefined();

      // Search
      expect(screen.getByPlaceholderText(/Search/i)).toBeDefined();

      // Category filter buttons scoped to controls bar
      const controlsBar = document.getElementById('arts-controls-bar')!;
      expect(within(controlsBar).getByRole('button', { name: /^All/i })).toBeDefined();
      expect(within(controlsBar).getByRole('button', { name: /^Loading Screens/i })).toBeDefined();

      // Artwork cards rendered
      expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
    });
  });
});
