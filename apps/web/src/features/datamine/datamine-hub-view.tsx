'use client';

import { localizedUi } from '@tof-hub/i18n';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { SectionHubLayout } from '@/components/section-hub';
import type { HubSummary } from '@/lib/hub-summary';
import { DATAMINE_HUB_COPY } from './hub-copy';
import { OowShowcase } from './cards/oow-showcase';
import { HandbookCard } from './cards/handbook-card';
import { MultypeShowcase } from './cards/multype-showcase';
import { ReferencePreviewProvider, prepareReferencePreview } from './cards/use-reference-preview';
import type { ReferencePreviewSeed } from './cards/reference-preview-contract';

import { FceShowcase } from './cards/fce-showcase';
import { BygoneShowcase, SeqShowcase } from './cards/floor-showcase';
import { RaidsShowcase } from './cards/raids-showcase';
import { ItemsShowcase } from './cards/items-showcase';
import { EncounterPreviewProvider, prefetchEncounterPreview } from './cards/use-encounter-preview';
import type { EncounterPreviewSeed } from './cards/encounter-preview-contract';
import { FloorPreviewProvider, prepareFloorPreview } from './cards/use-floor-preview';
import type { FloorPreviewSeed } from './cards/floor-preview-contract';
export interface DatamineHubViewProps {
  summary: HubSummary | null;
  referencePreviews?: ReferencePreviewSeed | null;
  encounterPreviews?: EncounterPreviewSeed | null;
  floorPreviews?: FloorPreviewSeed | null;
  /** Server date (YYYY-MM-DD) used to mark the running Origin of War season. */
  today: string;
}

export function DatamineHubView({ summary, today, referencePreviews, encounterPreviews, floorPreviews }: DatamineHubViewProps) {
  const { locale } = useI18n();
  const copy = localizedUi(DATAMINE_HUB_COPY, locale);
  const t = localeText(locale);
  return <ReferencePreviewProvider seed={referencePreviews}><EncounterPreviewProvider seed={encounterPreviews}><FloorPreviewProvider seed={floorPreviews}><SectionHubLayout title={copy.title} gridLabel={copy.datasetsAria} kind="datamine" showcase={[
    { id: 'oow', prepare:()=>prepareFloorPreview(locale,'oow',floorPreviews), title: t('Origin of War', 'Истоки войны'), shortTitle: t('OoW', 'Истоки'), description: t('Seasons, bosses and difficulty.', 'Сезоны, боссы и сложность.') },
    { id: 'fce', prepare:()=>prefetchEncounterPreview('fce',locale), title: t('Bosses', 'Боссы'), shortTitle: t('Bosses', 'Боссы'), description: t('Mechanics and final-phase stats.', 'Механики и статы финальных фаз.') },
    { id: 'bygone', prepare:()=>prepareFloorPreview(locale,'bygone',floorPreviews), title: t('Bygone', 'Былой фантазм'), shortTitle: t('Bygone', 'Былой'), description: t('Scaling and enemies by floor.', 'Рост сложности по этажам.') },
    { id: 'seq', prepare:()=>prepareFloorPreview(locale,'seq',floorPreviews), title: t('Sequential', 'Последовательность'), shortTitle: t('Sequential', 'Сиквентал'), description: t('Regular room scaling.', 'Параметры обычных комнат.') },
    { id: 'raids', prepare:()=>prefetchEncounterPreview('raids',locale), title: t('Raids', 'Рейды'), shortTitle: t('Raids', 'Рейды'), description: t('Bosses, modes and team mechanics.', 'Боссы, режимы и механики отряда.') },
    { id: 'handbook', prepare:()=>prepareReferencePreview(locale,'handbook',referencePreviews), title: t('Handbook', 'Пособие'), shortTitle: t('Handbook', 'Пособие'), description: t('Game systems and reference stats.', 'Игровые системы и справочные статы.') },
    { id: 'multype', prepare:()=>prepareReferencePreview(locale,'multype',referencePreviews), title: t('Multype', 'Multype'), shortTitle: t('Multype', 'Multype'), description: t('Buff groups from game files.', 'Группы бафов из файлов игры.') },
    { id: 'items', prepare:()=>prefetchEncounterPreview('items',locale), title: t('Items', 'Предметы'), shortTitle: t('Items', 'Предметы'), description: t('Names, icons and game IDs.', 'Имена, иконки и игровые ID.') },
  ]}>
    <OowShowcase today={today} copy={copy} />
    <FceShowcase copy={copy} />
    <BygoneShowcase copy={copy} />
    <SeqShowcase copy={copy} />
    <RaidsShowcase copy={copy} />
    <HandbookCard copy={copy} />
    <MultypeShowcase copy={copy} />
    <ItemsShowcase copy={copy} summary={summary} />
  </SectionHubLayout></FloorPreviewProvider></EncounterPreviewProvider></ReferencePreviewProvider>;
}
