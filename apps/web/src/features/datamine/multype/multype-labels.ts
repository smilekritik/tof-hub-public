import { translateUiText, type Locale } from '@tof-hub/i18n';

// Keep the author's original labels for search and for detecting newer overrides.
export function buffFileLabel(value: string) {
  return value.replace(/\.json\b/gi, "");
}

// Simulacra only needs this small dictionary, not the full file mapping.
type Labels = Record<string, string>;
type CategoryNames = { mainRenames?: Labels; subRenames?: Labels };

export const CATEGORY_RENAMES: Required<CategoryNames> = {
  "mainRenames": {
    "NoModule": "No cathegory",
    "ModuleExtraType_Talent": "Matrix",
    "ModuleExtraType_WeaponActive": "Weapon \"active\"",
    "ModuleExtraType_WeaponPassive": "Weapon \"passive\"",
    "ModuleExtraType_ProfessionPassive": "Class resonance",
    "ModuleExtraType_Pet": "Traits",
    "ModuleExtraType_CardPassive": "Relics",
    "ModuleExtraType_Wormhole": "Bygone + old content"
  },
  "subRenames": {
    "NoModule::FireAtkBeExtraUpMult": "Flame debuff",
    "NoModule::FinalDamageExtraUpMult": "Normal",
    "NoModule::IceAtkBeExtraUpMult": "Frost debuff",
    "NoModule::ThunderAtkBeExtraUpMult": "Volt debuff",
    "NoModule::PhyAtkBeExtraUpMult": "Phys debuff"
  },
};

export const CATEGORY_LABELS_RU: Record<string, string> = {
  NoModule: 'Без модуля',
  ModuleExtraType_Talent: 'Матрицы',
  ModuleExtraType_WeaponActive: 'Активные эффекты оружия',
  ModuleExtraType_WeaponPassive: 'Пассивные эффекты оружия',
  ModuleExtraType_ProfessionPassive: 'Резонанс класса',
  ModuleExtraType_Pet: 'Трейты симулякров',
  ModuleExtraType_CardPassive: 'Реликвии',
  ModuleExtraType_Wormhole: 'Былое и старые режимы',
  ModuleExtraType_CardActive: 'Реликвии (активные)',
  ModuleExtraType_Enchantment: 'Зачарование',
  ModuleExtraType_ProfessionActive: 'Резонанс класса (активный)',
  ModuleExtraType_RedEquip: 'Титановая экипировка',
  ModuleExtraType_SeasonBuff: 'Сезонные баффы',
  ModuleExtraType_Suit: 'Комплект брони',
  ModuleExtraType_WeaponBonus: 'Бонус оружия',
  ModuleExtraType_Nemesis: 'Немезида',
  ModuleExtraType_Whip: 'Кнут',
};

const categories: Labels = {
  NoModule: 'No module',
  ModuleExtraType_Talent: 'Matrices',
  ModuleExtraType_WeaponActive: 'Active weapon effects',
  ModuleExtraType_WeaponPassive: 'Passive weapon effects',
  ModuleExtraType_Wormhole: 'Bygone and older modes',
  ModuleExtraType_CardActive: 'Active relic effects',
  ModuleExtraType_Enchantment: 'Enchantments',
  ModuleExtraType_Nemesis: 'Nemesis',
  ModuleExtraType_ProfessionActive: 'Active class resonance',
  ModuleExtraType_RedEquip: 'Titan gear',
  ModuleExtraType_SeasonBuff: 'Seasonal buffs',
  ModuleExtraType_Suit: 'Gear sets',
  ModuleExtraType_WeaponBonus: 'Weapon bonuses',
  ModuleExtraType_Whip: 'Whip',
};

export function categoryLabel(key: string, locale: Locale, names: CategoryNames = CATEGORY_RENAMES): string {
  const original = CATEGORY_RENAMES.mainRenames[key];
  const override = names.mainRenames?.[key]?.trim();
  if (override && override !== original) return override;
  if (locale === 'ru') return CATEGORY_LABELS_RU[key] || original || key;
  const label = categories[key] || original;
  return label ? translateUiText(label, locale) : key;
}

type Translation = readonly [en: string, ru: string];
const attributes: Record<string, Translation> = {
  FinalDamageExtraUpMult: ['Final damage', 'Итоговый урон'],
  FinalDamageBeExtraUpMult: ['Final damage taken', 'Получаемый итоговый урон'],
  FinalDamageBeExtraDownMult: ['Damage reduction', 'Снижение урона'],
  FinalDamageExtraDownMult: ['Outgoing damage reduction', 'Снижение исходящего урона'],
  BreakDefMult: ['Shatter', 'Разрушение щитов'],
  DamageAggroScale: ['Aggro', 'Агро'],
  EnergyConsumeDownMult: ['Endurance cost', 'Расход выносливости'],
  HealUpMult: ['Outgoing healing', 'Исходящее лечение'],
  SatietyRecoverHPMult: ['Healing from satiety', 'Лечение за сытость'],
  TreatMult: ['Healing coefficient', 'Коэффициент лечения'],
  HealedUpMult: ['Healing received', 'Получаемое лечение'],
  HealedDownMult: ['Healing received reduction', 'Снижение получаемого лечения'],
  ElementDefMult: ['All resistances', 'Все сопротивления'],
  FireAtkAdded: ['Base flame ATK', 'Базовая огненная АТК'],
  PhyAtkAdded: ['Base physical ATK', 'Базовая физическая АТК'],
  MountMoveSpeedMult: ['Vehicle speed', 'Скорость транспорта'],
  ArmorDamageExtraDownMultMult: ['Shield damage reduction ignored', 'Игнор снижения урона щитом'],
  ATField: ['A.T. Field', 'АТ-поле'],
  FinalCrit: ['Crit rate', 'Шанс крита'],
  FinalCritDef: ['Crit resistance', 'Сопротивление криту'],
  CritDam: ['Crit damage', 'Критический урон'],
  Energy: ['Energy', 'Энергия'],
  EnergyRecoverMult: ['Energy recovery', 'Восстановление энергии'],
  MoveSpeedMult: ['Movement speed', 'Скорость передвижения'],
  MaxHealthMult: ['Max HP', 'Макс. HP'],
};
const elements: Record<string, Translation> = {
  Fire: ['Flame', 'Огонь'], Ice: ['Frost', 'Лёд'], Thunder: ['Volt', 'Электро'],
  Phy: ['Physical', 'Физический'], Superpower: ['Altered', 'Аберрация'],
};
const elementalStats: Record<string, Translation> = {
  AtkAdded: ['Flat base ATK', 'Базовая ATK, ед.'],
  AtkExtraUpMult: ['Damage', 'Урон'],
  AtkBeExtraUpMult: ['Damage taken', 'Получаемый урон'],
  AtkBeExtraDownMult: ['Damage taken reduction', 'Снижение получаемого урона'],
  BreakDefBeExtraMultUp: ['Shatter taken', 'Получаемое разрушение щита'],
  AtkMult: ['ATK %', 'Атака, %'],
  DefIgnoreMult: ['RES ignore', 'Игнорирование сопротивления'],
  DefMult: ['Resistance', 'Сопротивление'],
};
const subAliases: Record<string, Translation> = {
  'Normal': ['Normal', 'Нормал'],
  'Flame debuff': ['Flame debuff', 'Огненный дебаф'],
  'Frost debuff': ['Frost debuff', 'Ледяной дебаф'],
  'Volt debuff': ['Volt debuff', 'Электрический дебаф'],
  'Phys debuff': ['Physical debuff', 'Физический дебаф'],
};

const elementAttribute = /^(Fire|Ice|Thunder|Phy|Superpower)([A-Z].*)$/;

/** Only omit the element list when the entire family is present. */
export function buffElementScope(attributes: string[], locale: Locale) {
  const prefixes = new Set(attributes.map(key => elementAttribute.exec(key)?.[1]).filter(Boolean));
  if (prefixes.size === Object.keys(elements).length) return [];
  return Object.entries(elements).filter(([key]) => prefixes.has(key)).map(([, [en, ru]]) => ({
    id: en.toLowerCase(), label: locale === 'ru' ? ru : translateUiText(en, locale),
  }));
}

/** Keep elemental variants together without merging independent stats in one module. */
export function buffAttributeRows(categories: Iterable<[string, Iterable<string>]>) {
  return Array.from(categories).flatMap(([module, attributes]) => {
    const rows = new Map<string, string[]>();
    for (const attribute of attributes) {
      const family = attribute.replace(elementAttribute, 'element:$2');
      const row = rows.get(family) ?? [];
      row.push(attribute);
      rows.set(family, row);
    }
    return Array.from(rows, ([family, attributes]) => ({ module, family, attributes }));
  });
}

export function attributeLabel(module: string, key: string, locale: Locale, names: CategoryNames = CATEGORY_RENAMES): string {
  if (key === 'CritDamAdded') return attributeLabel(module, 'CritDam', locale, names) + ' (+)';
  if (key === 'FinalDamageBeExtraUpMult' && locale !== 'en' && locale !== 'ru')
    return translateUiText('Damage taken by enemy', locale);
  if (key === 'CommonAtkMult') return locale === 'ru' ? 'Базовая универсальная атака' : translateUiText('Universal base ATK', locale);
  const scoped = module + '::' + key;
  const alias = names.subRenames?.[scoped]?.trim() || CATEGORY_RENAMES.subRenames[scoped];
  const local = ([en, ru]: Translation) => locale === 'ru' ? ru : translateUiText(en, locale);
  if (alias) return subAliases[alias] ? local(subAliases[alias]) : alias;
  if (attributes[key]) return local(attributes[key]);
  const match = elementAttribute.exec(key);
  if (!match || !elementalStats[match[2]]) return key;
  return local(elements[match[1]]) + ' · ' + local(elementalStats[match[2]]);
}
