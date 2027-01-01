import { readFileSync } from 'node:fs';
import { ruleSourceKey } from './buff-source';
import { describe, it, expect } from 'vitest';
import { SUPPORTED_LOCALES } from '@tof-hub/i18n';
import {
  BASELINE_MULTYPE_MAPPING,
  BASELINE_MULTYPE_RENAMES,
  mergeMultypeData,
} from './multype-data';
import {
  generateRainbowColors,
  createSubSurfacePalette,
  getAttributeColorMeta,
  stripJsonExtension,
  canonicalizeValueBaseKey,
  composeSubRenameKey,
  composeValueRenameKey,
  composeGroupRenameKey,
  resolveValueRename,
  matchesSingleElementFilter,
  buildMultypeViewModel,
  buildGlobalStats,
} from './multype-domain';
import { MULTYPE_COPY } from './multype-copy';
import type { BuffCatalog } from '@tof-hub/game-domain';
import { linkSourceData, projectMultiplierRules, sourceData } from './source-data';
import type { BuffSource, MultypeSourceCatalog } from './multype-types';
import { attributeLabel, buffAttributeRows, categoryLabel, CATEGORY_LABELS_RU } from './multype-labels';

describe('Multype Datamine Feature', () => {
  it('links Inhabit, Bygone and serum aliases to their exact runtime columns', () => {
    const load = (name: string) => JSON.parse(readFileSync(
      new URL('../../../../public/game-data/runtime/' + name + '.json', import.meta.url), 'utf8'));
    const db: BuffCatalog = load('multiplier');
    const catalog: MultypeSourceCatalog = load('multype-sources');
    const build = load('build-page');
    const source = sourceData(null, null, null, 'en', {});
    const rules = projectMultiplierRules(source, db, catalog, [], build);
    const id = build.weaponMark.simulacrumId;
    const mark = rules['weapon/' + id + '/a0'].find(rule => rule.display?.format === 'mark')!;
    const owners = Object.fromEntries(mark.links!.map(([, , file]) =>
      [file, [{kind: 'simulacra/gacha', id, slot: 'A0', name: 'Nan Yin'}]]));
    const links = linkSourceData(owners, rules, source, catalog);
    for (const [main, sub, file] of mark.links!) {
      const row = links[ruleSourceKey(file, main, sub)].find(x => x.modelPassive === 'build');
      expect(row?.aliases).toEqual(expect.arrayContaining(['Inhabit', 'Касание Тьмы']));
    }
    for (const [weapon, columns] of Object.entries(db.content!.weaponBonuses!.bygone)) {
      for (const [main, sub, file] of columns) {
        expect(links[ruleSourceKey(file, main, sub)].some(row => row.ruleKey === 'encounter/bygone/' + weapon)).toBe(true);
      }
    }
    for (const serum of Object.values(db.content!.mentorGifts!)) {
      for (const [main, sub, file] of serum.links!) {
        expect(links[ruleSourceKey(file, main, sub)].some(row => row.ruleKey === serum.key)).toBe(true);
      }
    }
  });

  it('projects content only onto its scanned Gacha columns, without borrowing another weakness module', () => {
    const source = sourceData(null, null, null, 'en', {});
    const db = {content: {drops: [], mentor: {
      key: 'encounter/mentor', stat: 'atk', pct: 10, en: 'Party required', skillName: {en: 'Mentor', ru: 'Наставник'},
      links: [['NoModule', 'IceAtkMult', 'gift']],
    }}} as unknown as BuffCatalog;
    const rules = projectMultiplierRules(source, db, null, []);
    const links = linkSourceData({}, rules, source);
    const mapping = {NoModule: {IceAtkMult: ['gift']}, Other: {IceAtkMult: ['gift']}};
    const run = (server: 'gacha' | 'mmo') => buildMultypeViewModel(mapping, {}, {
      mode: 'calculator', server, purpose: 'attack', density: 'compact', search: 'Наставник',
      mainFilter: 'all', subFilter: 'all', elementFilter: 'all',
    }, 'en', {}, {}, rules, links).groups.flatMap(g => g.subColumns.flatMap(col => col.values));
    expect(run('gacha')).toMatchObject([{displayLabel: 'Mentor', effectLabel: '+10% Element ATK'}]);
    expect(run('mmo')).toEqual([]);
  });

  it('uses the same short amounts in both crit damage columns without stripping tooltip context', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', slot: 'A1', name: 'Hero', description: 'Crit damage.'};
    const mapping = {NoModule: {CritDam: ['base'], CritDamAdded: ['extra'], FinalCrit: ['rate']}};
    const vm = buildMultypeViewModel(mapping, {}, {
      mode: 'calculator', server: 'gacha', purpose: 'attack', density: 'compact', search: '',
      mainFilter: 'all', subFilter: 'all', elementFilter: 'all',
    }, 'en', {}, {base: [hero], extra: [hero], rate: [hero]}, {'weapon/hero/a1': [
      {stat: 'critDamage', pct: 6, stacks: 4, links: [['NoModule', 'CritDam', 'base'], ['NoModule', 'CritDamAdded', 'extra']]},
      {stat: 'critRate', pct: 10, links: [['NoModule', 'FinalCrit', 'rate']]},
    ]});
    const items = vm.groups[0].subColumns.map(col => col.values[0]);
    expect(items.map(i => i.effectLabel)).toEqual(['+6% × 4', '+6% × 4', '+10% Crit rate']);
    expect(items[1].effectDetails).toBe('Crit damage · +6% × 4');
  });

  it('keeps offensive and defensive attributes of a shared advancement separate from its trigger', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', name: 'Hero'};
    const owners = {wound: [{...hero, slot: 'A6'}, {...hero, slot: 'skill/Hit'}]};
    const mapping = {NoModule: {PhyAtkBeExtraUpMult: ['wound'], PhyBreakDefBeExtraMultUp: ['wound']}};
    const rules: MultypeSourceCatalog['rules'] = {
      'weapon/hero/a3': [
        {stat: 'taken', pct: 10, links: [['NoModule', 'PhyAtkBeExtraUpMult', 'wound']]},
        {stat: 'defense', display: {values: [10]}, links: [['NoModule', 'PhyBreakDefBeExtraMultUp', 'wound']]},
      ],
    };
    const links = linkSourceData(owners, rules, sourceData(null, null, null, 'en', {
      'simulacra/gacha:hero/a3': 'Increase damage and shatter by 10%.',
    }));
    const run = (purpose: 'attack' | 'defense') => buildMultypeViewModel(mapping, {}, {
      mode: 'calculator', server: 'gacha', purpose, density: 'compact', search: '', mainFilter: 'all',
      subFilter: 'all', elementFilter: 'all',
    }, 'en', {}, owners, rules, links).groups[0].subColumns;
    expect(run('attack').map(c => c.subKey)).toEqual(['PhyAtkBeExtraUpMult']);
    expect(run('defense').map(c => c.subKey)).toEqual(['PhyBreakDefBeExtraMultUp']);
    expect(run('defense')[0].values.map(v => [v.displayLabel, v.effectLabel])).toEqual([['Hero · A3', '+10%']]);
  });

  it('keeps all explicit relic ranks without inherited unlocks, foreign triggers or cross-server percentages', () => {
    const relic = {kind: 'relics/gacha', id: 'item', name: 'Item'};
    const owners = {shared: [
      {...relic, slot: 'star/5'}, {...relic, slot: 'star/3'},
      {...relic, kind: 'relics/mmo', slot: 'star/3'},
      {kind: 'simulacra/gacha', id: 'hero', name: 'Hero', slot: 'skill/Burst'},
    ]};
    const mapping = {Module: {FinalDamageExtraUpMult: ['shared', 'unscanned']}};
    const rules: MultypeSourceCatalog['rules'] = {
      'relic/item/initial': [{stat: 'final', pct: 4, links: [['Module', 'FinalDamageExtraUpMult', 'shared']]}],
      'relic/item/star/3': [{stat: 'final', pct: 8, links: [
        ['Module', 'FinalDamageExtraUpMult', 'shared'], ['Module', 'FinalDamageExtraUpMult', 'unscanned'],
        ['Other', 'FinalDamageExtraUpMult', 'shared'],
      ]}],
    };
    const links = linkSourceData(owners, rules, sourceData(null, null, null, 'en', {
      'relics/gacha:item/initial': '4%', 'relics/gacha:item/star/3': '8%', 'relics/gacha:item/star/5': 'Other effect.',
      'simulacra/gacha:hero/skill/burst': 'Discharge.', 'relics/mmo:item/star/3': 'Different bonus.',
    }));
    const run = (mode: 'calculator' | 'linked', server: 'all' | 'mmo' = 'all') =>
      buildMultypeViewModel(mapping, {}, {mode, server, density: 'full', search: '', mainFilter: 'all',
        subFilter: 'all', elementFilter: 'all'}, 'en', {}, owners, rules, links);
    const result = run('calculator');
    expect(result.groups.map(g => g.mainKey)).toEqual(['Module']);
    expect(result.groups[0].subColumns[0].values.flatMap(v => v.sources?.map(s => [s.slot, s.file])))
      .toEqual(expect.arrayContaining([['initial', 'shared'], ['star/3', 'shared'], ['star/3', 'unscanned']]));
    expect(result.totalVisibleValues).toBe(2);
    expect(run('calculator', 'mmo').totalVisibleValues).toBe(0);
    expect(run('linked', 'mmo').groups[0].subColumns[0].values[0].effectLabel).toBe('');
    const scan = run('linked').groups[0].subColumns[0].values;
    expect(scan.flatMap(v => v.sources?.map(s => s.slot))).toEqual(expect.arrayContaining([
      'initial', 'star/5', 'star/3', 'skill/Burst',
    ]));
    expect(scan.flatMap(v => v.allValueKeys)).toContain('unscanned');
  });

  it('keeps unlinked files in every scan column, including files with the same manual label', () => {
    const mapping = {Main: {A: ['one.json', 'two.json', 'hero.json'], B: ['one.json']}};
    const owners = {'hero.json': [{kind: 'simulacra/gacha', id: 'hero', slot: 'A0', name: 'Hero'}]};
    const run = (search = '', server: 'all' | 'gacha' = 'all') => buildMultypeViewModel(mapping, {
      valueRenames: {'Main::A::one.json': 'Common', 'Main::A::two.json': 'Common'},
    }, {mode: 'linked', server, density: 'compact', search, mainFilter: 'all', subFilter: 'all',
      elementFilter: 'all'}, 'en', {}, owners);
    expect(run().groups[0].subColumns.map(col => col.values.flatMap(item => item.allValueKeys)))
      .toEqual([mapping.Main.A, mapping.Main.B]);
    expect(run('one.json').totalVisibleValues).toBe(2);
    expect(run('', 'gacha').totalVisibleValues).toBe(1);
  });

  it('keeps a correction within the scanned attribute and quarantines conflicting values and remote paths', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', name: 'Hero', slot: 'A1'};
    const owners: Record<string, BuffSource[]> = {
      shared: [{...hero, scope: {module: 'Module', attributes: ['FinalCrit']}}],
      mismatch: [hero], remote: [{...hero, depth: 3}],
    };
    const mapping = {Module: {FinalCrit: ['shared', 'mismatch', 'remote'], CritDam: ['shared']}};
    const rules: MultypeSourceCatalog['rules'] = {
      'weapon/hero/a1': [{stat: 'critRate', pct: 5, links: [['Module', 'FinalCrit', 'mismatch']]}],
    };
    const links = linkSourceData(owners, rules, sourceData(null, null, null, 'en', {
      'simulacra/gacha:hero/a1': 'Increase crit rate by 15%.',
    }));
    const run = (mode: 'calculator' | 'linked') => buildMultypeViewModel(mapping, {}, {
      mode, server: 'all', search: '', mainFilter: 'all', subFilter: 'all', elementFilter: 'all',
    }, 'en', {}, owners, rules, links).groups[0].subColumns;
    expect(run('calculator').map(c => c.subKey)).toEqual(['FinalCrit']);
    expect(run('calculator')[0].values[0].allValueKeys).toEqual(['shared']);
    expect(run('linked')[0].values[0].allValueKeys.sort()).toEqual(['mismatch', 'remote', 'shared']);
    expect(run('linked')[0].values[0].effectLabel).toBe('');
  });

  it('separates offensive and defensive links in the same slot and column', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', slot: 'A1', name: 'Hero', description: 'Changes ATK.'};
    const mapping = {NoModule: {FireAtkMult: ['up', 'down'], Energy: ['energy']}};
    const owners = {up: [hero], down: [hero], energy: [hero]};
    const run = (purpose?: 'all' | 'attack' | 'defense') => buildMultypeViewModel(mapping, {}, {
      mode: 'calculator', purpose, server: 'gacha', search: '', mainFilter: 'all', subFilter: 'all',
      elementFilter: 'all',
    }, 'en', {}, owners, {'weapon/hero/a1': [
      {stat: 'atk', pct: 9, links: [['NoModule', 'FireAtkMult', 'up']]},
      {stat: 'enemyAtk', pct: 6, links: [['NoModule', 'FireAtkMult', 'down']]},
      {stat: 'atk', pct: 22, links: [['Other', 'FireAtkMult', 'up']]},
    ]});
    expect(run().subOptions).toEqual(['FireAtkMult']);
    expect(run().groups[0].subColumns[0].values[0]).toMatchObject({allValueKeys: ['up'], effectLabel: '+9% Element ATK'});
    expect(run('defense').groups[0].subColumns[0].values[0]).toMatchObject({allValueKeys: ['down'], effectLabel: '−6% Enemy ATK reduction'});
    expect(run('defense').subOptions).toContain('Energy');
    expect(run('all').groups[0].subColumns[0].values[0].allValueKeys).toEqual(['up','down']);
  });

  it('prefers the matching MMO owner of shared variants only in Calculator', () => {
    const hero = {kind: 'simulacra/gacha', id: 'hero', slot: 'A1', name: 'Hero', description: 'Gain damage.'};
    const mmo = {...hero, kind: 'simulacra/mmo', id: 'hero-mmo'};
    const owners = {'A_Balance_ClientGroup.json': [hero,mmo], 'B_MMO.json': [hero,mmo],
      'C_balance_Start.json': [hero], 'D_Balance.json': [hero]};
    const run = (mode: 'calculator' | 'linked', server: 'gacha' | 'mmo') => buildMultypeViewModel(
      {NoModule: {FinalDamageExtraUpMult: Object.keys(owners)}}, {},
      {mode, server, search: '', mainFilter: 'all', subFilter: 'all', elementFilter: 'all'},
      'en', {}, owners).groups[0].subColumns[0].values[0].allValueKeys;
    expect(run('calculator','gacha')).toEqual(['C_balance_Start.json']);
    expect(run('calculator','mmo')).toEqual(['A_Balance_ClientGroup.json','B_MMO.json']);
    expect(run('linked','gacha')).toEqual(Object.keys(owners));
  });

  it('only offers columns with calculator sources on the selected server, including unmodelled stats', () => {
    const source = {name: 'Example', slot: 'initial', id: 'example', description: 'Relic description.'};
    const owners = {
      relic: [{...source, kind: 'relics/gacha'}],
      other: ['pets', 'pet-modules', 'food', 'items', 'oow/standard', 'relics/mmo'].map(kind => ({...source, kind})),
    };
    const vm = buildMultypeViewModel(
      {NoModule: {Unmodelled: ['relic'], Hidden: ['other']}, Extra: {Hidden: ['other']}}, {},
      {mode: 'calculator', purpose: 'all', server: 'gacha', search: '', mainFilter: 'all', subFilter: 'all', elementFilter: 'all'},
      'en', {}, owners,
    );
    expect(vm.mainOptions).toEqual(['NoModule']);
    expect(vm.subOptions).toEqual(['Unmodelled']);
    expect(vm.totalVisibleValues).toBe(1);
  });

  it('splits Nemesis A6 by stat and repeats its module for the elemental row', () => {
    const module = 'ModuleExtraType_WeaponPassive';
    const elements = ['Fire', 'Ice', 'Phy', 'Superpower', 'Thunder'].map(el => el + 'AtkExtraUpMult');
    const rows = buffAttributeRows(new Map([
      [module, new Set(['FinalDamageExtraUpMult', ...elements])],
      ['NoModule', new Set(['ArmorDamageExtraDownMultMult'])],
    ]));
    expect(rows.map(row => [row.module, row.attributes])).toEqual([
      [module, ['FinalDamageExtraUpMult']],
      [module, elements],
      ['NoModule', ['ArmorDamageExtraDownMultMult']],
    ]);
  });
  it('respects scoped editorial labels, new overrides and unknown game keys', () => {
    expect(categoryLabel('ModuleExtraType_WeaponPassive', 'ru')).toBe('Пассивные эффекты оружия');
    expect(categoryLabel('ModuleExtraType_WeaponPassive', 'ru', {
      mainRenames: { ModuleExtraType_WeaponPassive: 'Custom name' },
    })).toBe('Custom name');
    expect(attributeLabel('NoModule', 'FireAtkBeExtraUpMult', 'ru')).toBe('Огненный дебаф');
    expect(attributeLabel('ModuleExtraType_WeaponPassive', 'FireAtkBeExtraUpMult', 'ru')).toBe('Огонь · Получаемый урон');
    expect(categoryLabel('ModuleExtraType_Unknown', 'en')).toBe('ModuleExtraType_Unknown');
    expect(attributeLabel('NoModule', 'FireNewStat', 'ru')).toBe('FireNewStat');
  });

  it('localizes suggested-name match information for each supported culture', () => {
    const matchLabels = ['sources', 'tiedMatches', 'knowledgeLabel', 'matchScore', 'aiMatchExact', 'aiMatchStrong', 'aiMatchPartial'] as const;
    for (const locale of SUPPORTED_LOCALES) {
      for (const key of matchLabels) {
        expect(MULTYPE_COPY[locale][key], `${locale} ${key}`).not.toBe('');
        if (locale !== 'en') expect(MULTYPE_COPY[locale][key], `${locale} ${key}`).not.toBe(MULTYPE_COPY.en[key]);
      }
    }
    for (const locale of ['zh-Hans', 'zh-Hans-SG'] as const) {
      for (const key of matchLabels) {
        expect(MULTYPE_COPY[locale][key]).toBe(MULTYPE_COPY['zh-CN'][key]);
      }
    }
  });

  describe('Baseline Catalog Integrity', () => {
    it('contains all 16 canonical categories in baseline mapping', () => {
      const categories = Object.keys(BASELINE_MULTYPE_MAPPING);
      expect(categories).toHaveLength(16);
      expect(categories).toContain('NoModule');
      expect(categories).toContain('ModuleExtraType_Talent');
      expect(categories).toContain('ModuleExtraType_WeaponActive');
      expect(categories).toContain('ModuleExtraType_WeaponPassive');
      expect(categories).toContain('ModuleExtraType_Pet');
      expect(categories).toContain('ModuleExtraType_CardPassive');
      expect(categories).toContain('ModuleExtraType_Wormhole');
    });

    it('contains valid rename dictionary structure', () => {
      expect(BASELINE_MULTYPE_RENAMES.version).toBe(1);
      expect(BASELINE_MULTYPE_RENAMES.sourceFile).toBe('module_extra_to_files_mapping3.json');
      expect(Object.keys(BASELINE_MULTYPE_RENAMES.mainRenames || {}).length).toBeGreaterThan(0);
      expect(Object.keys(BASELINE_MULTYPE_RENAMES.subRenames || {}).length).toBeGreaterThan(0);
      expect(Object.keys(BASELINE_MULTYPE_RENAMES.valueRenames || {}).length).toBeGreaterThan(0);
      expect(Object.keys(BASELINE_MULTYPE_RENAMES.groupRenames || {}).length).toBeGreaterThan(0);
    });

    it('merges server payload with baseline cleanly', () => {
      const customPayload = {
        version: 2,
        sourceFile: 'custom_source.json',
        mainRenames: {
          CustomCategory: 'Custom Label',
        },
      };

      const merged = mergeMultypeData(customPayload as any);
      expect(merged.version).toBe(2);
      expect(merged.sourceFile).toBe('custom_source.json');
      expect(merged.renames.mainRenames?.CustomCategory).toBe('Custom Label');
      expect(merged.renames.mainRenames?.NoModule).toBe('No cathegory');
      expect(Object.keys(merged.mapping)).toHaveLength(16);
    });
  });

  describe('Domain Logic & Key Normalization', () => {
    it('strips .json extension correctly', () => {
      expect(stripJsonExtension('Buff_Lan_Level2_1.json')).toBe('Buff_Lan_Level2_1');
      expect(stripJsonExtension('Simple.JSON')).toBe('Simple');
      expect(stripJsonExtension('NoExtension')).toBe('NoExtension');
    });

    it('canonicalizes value base keys removing level indicators', () => {
      expect(canonicalizeValueBaseKey('Buff_Lan_Level2_1')).toBe('Buff_Lan_1');
      expect(canonicalizeValueBaseKey('Buff_Matrix_SSR_4_level1_3')).toBe('Buff_Matrix_SSR_4_3');
    });

    it('composes sub, value, and group rename keys with double colons', () => {
      expect(composeSubRenameKey('NoModule', 'FireAtkBeExtraUpMult')).toBe(
        'NoModule::FireAtkBeExtraUpMult'
      );
      expect(
        composeValueRenameKey('NoModule', 'FireAtkBeExtraUpMult', 'Buff_Lan_1.json')
      ).toBe('NoModule::FireAtkBeExtraUpMult::Buff_Lan_1.json');
      expect(
        composeGroupRenameKey('NoModule', 'FireAtkBeExtraUpMult', 'Buff_Lan_1')
      ).toBe('NoModule::FireAtkBeExtraUpMult::Buff_Lan_1');
    });

    it('generates non-empty rainbow hex colors for categories', () => {
      const colors = generateRainbowColors(16);
      expect(colors).toHaveLength(16);
      colors.forEach((color) => {
        expect(color).toMatch(/^[0-9A-F]{6}$/);
      });
    });

    it('maps attribute names to element colors and treats only Def attributes as defensive', () => {
      const fireMeta = getAttributeColorMeta('FireAtkBeExtraUpMult');
      expect(fireMeta).not.toBeNull();
      expect(fireMeta?.hex).toBe('EC5353');
      expect(fireMeta?.isDarkened).toBe(false);

      const defDownMeta = getAttributeColorMeta('FireDefDownMult');
      expect(defDownMeta).not.toBeNull();
      expect(defDownMeta?.isDarkened).toBe(true);

      expect(getAttributeColorMeta('FireDefFixedAdded')?.isDarkened).toBe(true);
      expect(getAttributeColorMeta('FireDefIgnore')?.isDarkened).toBe(true);
      expect(getAttributeColorMeta('FireAtkBeExtraDownMult')?.isDarkened).toBe(false);
      expect(getAttributeColorMeta('FireAtkExtraUpMult')?.isDarkened).toBe(false);

      const critMeta = getAttributeColorMeta('CritAtkExtraUp');
      expect(critMeta?.hex).toBe('FFFF00');
      expect(getAttributeColorMeta('CritDam')).toEqual(getAttributeColorMeta('CritDamAdded'));
      expect(getAttributeColorMeta('CritDam')?.hex).not.toBe(getAttributeColorMeta('FinalCrit')?.hex);
    });

    it('visibly separates elemental attack buffs from defensive reductions', () => {
      const attack = getAttributeColorMeta('IceAtkExtraUpMult')!;
      const defense = getAttributeColorMeta('IceDefBeExtraDownMult')!;
      expect(attack.hex).toBe(defense.hex);
      expect(attack.isDarkened).toBe(false);
      expect(defense.isDarkened).toBe(true);

      const attackLight = createSubSurfacePalette(attack.hex, attack.isDarkened);
      const defenseLight = createSubSurfacePalette(defense.hex, defense.isDarkened);

      expect(defenseLight.accentPanel).not.toBe(attackLight.accentPanel);
      expect(defenseLight.accentLine).not.toBe(attackLight.accentLine);

      const panelBrightness = (color: string) => {
        const [red, green, blue] = color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        return red * 0.299 + green * 0.587 + blue * 0.114;
      };
      expect(panelBrightness(attackLight.accentPanel)).toBeGreaterThan(
        panelBrightness(defenseLight.accentPanel)
      );
    });

    it('resolves value renames by exact match then group fallback', () => {
      const renames = {
        valueRenames: {
          'NoModule::FireAtkBeExtraUpMult::Buff_Lan_Level2_1.json': 'Lan Trait Exact',
        },
        groupRenames: {
          'ModuleExtraType_Talent::FireAtkBeExtraDownMult::Buff_Lan_1': 'Lan Trait Group',
        },
      };

      const exact = resolveValueRename(
        renames,
        'NoModule',
        'FireAtkBeExtraUpMult',
        'Buff_Lan_Level2_1.json'
      );
      expect(exact.rename).toBe('Lan Trait Exact');
      expect(exact.renameSource).toBe('exact');

      const group = resolveValueRename(
        renames,
        'ModuleExtraType_Talent',
        'FireAtkBeExtraDownMult',
        'Buff_Lan_Level2_1.json'
      );
      expect(group.rename).toBe('Lan Trait Group');
      expect(group.renameSource).toBe('group');
    });

    it('filters elements correctly', () => {
      expect(matchesSingleElementFilter('FireAtkBeExtraUpMult', 'Flame debuff', 'fire')).toBe(true);
      expect(matchesSingleElementFilter('IceAtkBeExtraUpMult', 'Frost debuff', 'fire')).toBe(false);
      expect(matchesSingleElementFilter('ThunderAtkMult', 'Volt buff', 'volt')).toBe(true);
      expect(matchesSingleElementFilter('PhyAtkMult', 'Phys buff', 'phys')).toBe(true);
    });
  });

  describe('View Model Builder & Aggregation', () => {
    it('shows generated candidates only in AI guess mode and keeps evidence', () => {
      const vm = buildMultypeViewModel(
        { ModuleExtraType_CardPassive: { FinalDamageBeExtraUpMult: ['GE_ArtifactSSR005_BeAtkUp.json'] } },
        {},
        {
          mode: 'ai-guess',
          search: '',
          mainFilter: 'all',
          subFilter: 'all',
          elementFilter: 'all',
          scale: 1,
        },
        'en',
        {
          'GE_ArtifactSSR005_BeAtkUp.json': {
            sourceKey: 'GE_ArtifactSSR005_BeAtkUp.json',
            candidates: [{
              label: 'Spacetime Rift',
              entityType: 'relics', entityId: 'ArtifactSSR005',
              confidence: 0.98,
              evidence: ['filename identity “artifactssr005”'],
            }],
          },
        }
      );

      const item = vm.groups[0].subColumns[0].values[0];
      expect(item.displayLabel).toBe('Spacetime Rift');
      expect(item.originalLabel).toBe('GE_ArtifactSSR005_BeAtkUp');
      expect(item.aiGuessConfidence).toBeNull();
      expect(item.tooltipLines).toContain('Name from the site dictionary');
      expect(item.tooltipLines).toContain('Source buff files');

      expect(MULTYPE_COPY.en.aiSourceFiles).toBe('Source buff files');
      expect(MULTYPE_COPY.ru.aiSourceFiles).toBe('Исходные buff-файлы');
      expect(MULTYPE_COPY.en.manualRename).toBe('Manual rename');
      expect(MULTYPE_COPY.ru.manualRename).toBe('Ручной rename');
      expect(MULTYPE_COPY.en.generalCategory).toBe('General / No Category');
      expect(MULTYPE_COPY.ru.generalCategory).toBe('Общее / без категории');
      expect(MULTYPE_COPY.en.aiMatrixSet).toBe('Set');
      expect(MULTYPE_COPY.ru.aiMatrixSet).toBe('Комплект');
    });

    it('does not resolve an equal-scoring filename match by candidate order or shared label', () => {
      const file = 'Buff_example.json';
      const candidate = { label: 'Shared name', entityId: 'buff_1', entityType: 'buffs', confidence: 0.98, evidence: [] };
      const other = { ...candidate, entityId: 'buff_2' };
      for (const order of [[candidate, other], [other, candidate]]) {
        const run = (renames: Record<string, string>, search = '') => buildMultypeViewModel(
          { NoModule: { Mult: [file] } }, { valueRenames: renames },
          { mode: 'ai-guess', search, mainFilter: 'all', subFilter: 'all', elementFilter: 'all', scale: 1 },
          'en', { [file]: { sourceKey: file, candidates: order } }
        ).groups[0].subColumns[0].values[0];
        const value = run({}, 'buff_2');
        expect(value.displayLabel).toBe('Buff_example');
        expect(value.tiedCandidates.map(c => c.entityId).sort()).toEqual(['buff_1', 'buff_2']);
        expect(value.tiedCandidates.every(c => c.score === 0.98)).toBe(true);
        expect(value.aiGuessConfidence).toBeNull();
        expect(run({ [file]: 'Owner name' }).displayLabel).toBe('Owner name');
      }
    });

    it('distinguishes a unique filename match from a file without a suggestion', () => {
      const candidate = { label: 'Candidate', entityId: 'buff_1', entityType: 'buffs', confidence: 0.84, evidence: ['reference buffs.json'] };
      const guesses = { 'A.json': { sourceKey: 'A.json', candidates: [candidate, { ...candidate, entityId: 'buff_2', confidence: 0.8 }] } };
      const state = { mode: 'ai-guess' as const, search: '', mainFilter: 'all', subFilter: 'all', elementFilter: 'all' as const, scale: 1 };
      const mapping = { NoModule: { Sub: ['A.json', 'B.json'] } };
      const values = buildMultypeViewModel(mapping, {}, state, 'en', guesses).groups[0].subColumns[0].values;
      expect(values).toHaveLength(1);
      expect(values[0]).toMatchObject({ displayLabel: 'Candidate', aiGuessConfidence: 0.84, aiGuessEvidence: ['reference buffs.json'], tiedCandidates: [] });
    });

    it('enriches matrix set names into character 2p/4p and retains suit name for tooltip', () => {
      // Test Russian localization
      const vmRu = buildMultypeViewModel(
        {
          ModuleExtraType_Talent: {
            IceAtkExtraUpMult: [
              'Buff_Matrix113_IceAtkUp_Level1.json',
              'Buff_Matrix113_IceAtkUp_Level2.json',
              'Buff_Matrix113_IceAtkUp_Level3.json',
              'Buff_Matrix113_IceAtkUp_Level4.json',
            ],
          },
        },
        {},
        {
          mode: 'ai-guess',
          search: '',
          mainFilter: 'all',
          subFilter: 'all',
          elementFilter: 'all',
          scale: 1,
        },
        'ru'
      );

      const subColRu = vmRu.groups[0].subColumns[0];
      expect(subColRu.values).toHaveLength(1); // All 4 levels deduplicated into 1
      const itemRu = subColRu.values[0];
      expect(itemRu.displayLabel).toBe('Матрицы Линсис 2p');
      expect(itemRu.aiGuessSuitName).toBe('Новое шоу');
      expect(itemRu.allValueKeys).toHaveLength(4);
      expect(itemRu.isDeduped).toBe(true);

      // Test English localization
      const vmEn = buildMultypeViewModel(
        {
          ModuleExtraType_Talent: {
            IceAtkExtraUpMult: [
              'Buff_Matrix113_IceAtkUp_Level1.json',
            ],
          },
        },
        {},
        {
          mode: 'ai-guess',
          search: '',
          mainFilter: 'all',
          subFilter: 'all',
          elementFilter: 'all',
          scale: 1,
        },
        'en'
      );

      const itemEn = vmEn.groups[0].subColumns[0].values[0];
      expect(itemEn.displayLabel).toBe('Lyncis 2p');
      expect(itemEn.aiGuessSuitName).toBe('New Show');
    });

    it('enriches traits, resonances, and relics correctly', () => {
      const vmRu = buildMultypeViewModel(
        {
          ModuleExtraType_Pet: {
            DamageExtraUp: ['Buff_Imitation_74.json'],
          },
          ModuleExtraType_WeaponPassive: {
            PhysicAtkExtraUp: ['Buff_Ace_Physic_Resonance.json'],
          },
          ModuleExtraType_CardPassive: {
            DamageUp: ['Buff_Artifact_SSR_015.json'],
          },
        },
        {},
        {
          mode: 'ai-guess',
          search: '',
          mainFilter: 'all',
          subFilter: 'all',
          elementFilter: 'all',
          scale: 1,
        },
        'ru'
      );

      const traitItem = vmRu.groups.find((g) => g.mainKey === 'ModuleExtraType_Pet')?.subColumns[0]?.values[0];
      expect(traitItem?.displayLabel).toBe('Черта: Линсис');

      const resonanceItem = vmRu.groups.find((g) => g.mainKey === 'ModuleExtraType_WeaponPassive')?.subColumns[0]?.values[0];
      expect(resonanceItem?.displayLabel).toBe('Физ. резонанс (Клаудия)');

      const relicItem = vmRu.groups.find((g) => g.mainKey === 'ModuleExtraType_CardPassive')?.subColumns[0]?.values[0];
      expect(relicItem?.displayLabel).toBe('Мини-пеликан');
    });

    it('keeps all raw keys and files independent of manual names in the datamine', () => {
      const model = buildMultypeViewModel(
        {NoModule: {Atk: ['FileA.json', 'FileB.json']}},
        {mainRenames: {NoModule: 'General'}, valueRenames: {'FileA.json': 'Named'}},
        {mode: 'datamined', search: '', mainFilter: 'all', subFilter: 'all', elementFilter: 'all'},
        'ru'
      );
      const group = model.groups[0];
      expect(group.displayLabel).toBe('NoModule');
      expect(group.subColumns[0].values.map(v => [v.displayLabel, v.hasRename, v.tooltipLines]))
        .toEqual([['FileA', false, []], ['FileB', false, []]]);
    });

    it('hides fully unrenamed keys in AI guess mode', () => {
      const vm = buildMultypeViewModel(
        { ModuleExtraType_CardPassive: { FinalDamageBeExtraUpMult: ['GE_ArtifactSSR005_BeAtkUp.json', 'GE_Unknown_NoGuess.json'] } },
        {},
        {
          mode: 'ai-guess',
          search: '',
          mainFilter: 'all',
          subFilter: 'all',
          elementFilter: 'all',
          scale: 1,
        },
        'en',
        {
          'GE_ArtifactSSR005_BeAtkUp.json': {
            sourceKey: 'GE_ArtifactSSR005_BeAtkUp.json',
            candidates: [{
              label: 'Spacetime Rift',
              entityType: 'relics', entityId: 'ArtifactSSR005',
              confidence: 0.98,
              evidence: ['filename identity'],
            }],
          },
        }
      );

      const labels = vm.groups[0].subColumns[0].values.map((v) => v.displayLabel);
      expect(labels).toContain('Spacetime Rift');
      expect(labels).not.toContain('GE_Unknown_NoGuess');
    });

    it('computes global stats across full dataset', () => {
      const stats = buildGlobalStats(BASELINE_MULTYPE_MAPPING, BASELINE_MULTYPE_RENAMES);
      expect(stats.totalCategories).toBe(16);
      expect(stats.totalSubcategories).toBeGreaterThan(50);
      expect(stats.totalBuffs).toBeGreaterThan(9000);
      expect(stats.renamedValueCount).toBeGreaterThan(50);
    });

    it('localizes categories into Russian', () => {
      expect(CATEGORY_LABELS_RU.NoModule).toBe('Без модуля');
      expect(attributeLabel('NoModule', 'FinalDamageExtraUpMult', 'ru')).toBe('Нормал');
      expect(CATEGORY_LABELS_RU.ModuleExtraType_Talent).toBe('Матрицы');
      expect(CATEGORY_LABELS_RU.ModuleExtraType_Pet).toBe('Трейты симулякров');
      expect(MULTYPE_COPY.ru.title).toBe('Мультипликативные усиления');
    });
  });
});
