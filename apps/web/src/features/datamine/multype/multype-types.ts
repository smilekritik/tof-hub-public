import type { Locale } from '@tof-hub/i18n';
import type { MultypeRenamesDataset } from '@tof-hub/contracts';
import type { BuffRule } from '@tof-hub/game-domain';

export type MultypeSourceCatalog = {
  roles?: Record<string, {name: Record<string, string>; description: Record<string, string>}>;
  weapons?: {id: string; elements: string[]; selectableElements?: {elements: string[]}[]}[];
  scanAttributes?: Record<string, string[]>;
  relicDescriptions?: Record<string, {en: string; ru: string}>;
  markName?: {en:string; ru:string};
  verified?: {key:string; pct:number; attributes:string[]}[];
  icons: Record<string, string>;
  panels?: Record<string, string>;
  traits: Record<string, number>;
  skills: Record<string, {en: string; ru?: string; icon?: string; passive?: boolean}>;
  rules: Record<string, (Pick<BuffRule, 'partyPct' | 'flatAmount' | 'flatCap' | 'stacks' | 'stackTotals' | 'links' | 'composition' | 'hpScale'> & {
    stat: BuffRule['stat'] | 'incomingDamage' | 'defense';
    display?: {format?: string; values: number[]};
    pct?: number;
    seconds?: number;
    conversionCap?: number;
  })[]>;
};

export type MultypeMode = 'calculator' | 'datamined' | 'linked' | 'ai-guess';
export type MultypeElementFilter =
  | 'all'
  | 'final'
  | 'fire'
  | 'ice'
  | 'volt'
  | 'phys'
  | 'super';
export type MultypeServer = 'gacha' | 'mmo' | 'all';
export type MultypeDensity = 'compact' | 'full';
export type MultypePurpose = 'all' | 'attack' | 'defense';

export interface MultypeTiedCandidate {
  label: string;
  entityType: string;
  entityId: string;
  score: number;
  evidence: string[];
}

export interface MultypeValueItem {
  sharedPassive?: boolean;
  effectLabel?: string;
  effectDetails?: string;
  sourceKey?: string;
  sources?: (BuffSource & { file: string })[];
  primaryValueKey: string;
  allValueKeys: string[];
  valueBaseKey: string;
  canonicalValueBaseKey: string;
  hasRename: boolean;
  displayLabel: string;
  originalLabel: string;
  renameLabel: string;
  manualRenameLabels: string[];
  renameSource: 'exact' | 'group' | '';
  tooltipTitle: string;
  tooltipLines: string[];
  isDeduped: boolean;
  aiGuessLabel: string;
  aiGuessConfidence: number | null;
  aiGuessEvidence: string[];
  tiedCandidates: MultypeTiedCandidate[];
  aiGuessSuitName?: string;
}

export interface MultypeSubColumnSurface {
  accent: string;
  accentSoft: string;
  accentLine: string;
  accentWash: string;
  accentPanel: string;
  accentInk: string;
}

export interface MultypeSubColumn {
  subKey: string;
  subRenameKey: string;
  displayLabel: string;
  surface: MultypeSubColumnSurface;
  values: MultypeValueItem[];
}

export interface MultypeMainGroup {
  mainKey: string;
  displayLabel: string;
  accent: string;
  accentSoft: string;
  accentLine: string;
  accentWash: string;
  accentPanel: string;
  accentInk: string;
  subColumns: MultypeSubColumn[];
}

export interface MultypeViewModel {
  groups: MultypeMainGroup[];
  totalGroups: number;
  totalVisibleSubs: number;
  totalVisibleValues: number;
  mainOptions: string[];
  subOptions: string[];
}

export interface MultypeGlobalStats {
  totalCategories: number;
  totalSubcategories: number;
  totalBuffs: number;
  renamedMainCount: number;
  renamedSubCount: number;
  renamedValueCount: number;
}

export interface MultypeFilterState {
  purpose?: MultypePurpose;
  server?: MultypeServer;
  density?: MultypeDensity;
  mode: MultypeMode;
  search: string;
  mainFilter: string;
  subFilter: string;
  elementFilter: MultypeElementFilter;
  scale?: number;
}

export interface BuffSource {
  modelNote?: string;
  modelPassive?: 'multiplier' | 'build';
  ruleKey?: string;
  description?: string;
  scanDescription?: string;
  rankBase?: {slot: string; text: string};
  weapon?: string;
  aliases?: string[];
  traitLevel?: number;
  skillName?: string;
  skillIcon?: string;
  simulacrumHref?: string;
  passive?: boolean;
  carrier?: { en: string; ru?: string; weaponNames: string[] };
  family?: { id: string; level: number; name: string };
  kind: string;
  id: string;
  slot: string;
  name: string;
  ru?: string;
  depth?: number;
  needsReview?: boolean;
  scanAttributes?: string[];
  scope?: {module: string; attributes: string[]; trigger?: string};
}

export type MultypeRuleSources = Record<string, BuffSource[]>;

export interface MultypeViewProps {
  fileTips?: Record<string, string>;
  ruleSources?: MultypeRuleSources;
  initialPurpose?: MultypePurpose;
  rules?: MultypeSourceCatalog['rules'];
  icons?: Record<string, string>;
  initialServer?: MultypeServer;
  initialDensity?: MultypeDensity;
  owners?: Record<string, BuffSource[]>;
  initialData?: MultypeRenamesDataset | null;
  initialLocale?: Locale;
  initialMode?: MultypeMode;
  initialSearch?: string | null;
  initialMainFilter?: string | null;
  initialSubFilter?: string | null;
  initialElementFilter?: MultypeElementFilter | null;
}

