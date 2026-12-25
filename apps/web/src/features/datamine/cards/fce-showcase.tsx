'use client';
import { useRef, useState } from 'react';
import { LoadingState, ModeSwitcher } from '@tof-hub/ui';
import { gameAsset } from '@tof-hub/game-assets';
import { useEncounterPreview } from './use-encounter-preview';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { SectionHubCard } from '@/components/section-hub';
import { FceBossArticle, FCE_CARD_HEIGHT, FCE_CARD_WIDTH } from '../fce/fce-boss-article';
import type { FceMode } from '../fce/fce-types';
import { ScaledEncounterCard } from '../components/scaled-encounter-card';
import type { DatamineHubCopy } from '../hub-types';
import s from './catalog-encounters.module.css';

export function FceShowcase({ copy }: { copy: DatamineHubCopy }) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const [mode, setMode] = useState<FceMode>('standard');
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useEncounterPreview('fce');
  const statIcons = source.data?.icons;
  const boss = source.data?.[mode === 'mmo' ? 'mmo' : 'gacha'];
  const displayName = boss ? (locale === 'ru' ? boss.name_ru || boss.name : boss.l10n?.[locale]?.name || boss.name) : '';
  const mechanics = !boss ? [] : locale === 'ru' && boss.ru_mechanics?.length ? boss.ru_mechanics
    : boss.mechanics.map(mechanic => boss.l10n?.[locale]?.mechanics?.find(own => own.index === mechanic.index) ?? mechanic);
  const art = boss?.displayWebpUrl || boss?.art;
  const href = '/datamine/fce/' + (boss ? '?' + new URLSearchParams(mode === 'mmo' ? { mode, boss: boss.slug } : { boss: boss.slug }) + '#' + encodeURIComponent(boss.slug.replace(/^s\d+-/, '')) : '');
  const show = () => { setZoom(false); setOpen(true); dialog.current?.showModal(); };
  const scene = (onOpenArt: () => void) => boss && <ScaledEncounterCard width={FCE_CARD_WIDTH} height={FCE_CARD_HEIGHT}>
    <FceBossArticle activeBoss={boss} currentLocale={locale} mode={mode} displayName={displayName} mechanicsList={mechanics}
      bossArtSrc={art ? gameAsset(art) : ''} statIcons={statIcons} statsVisible onOpenArt={onOpenArt} />
  </ScaledEncounterCard>;
  const expand = t('View full card', 'Открыть карточку целиком');
  return <SectionHubCard id="fce" href={href} title={t('FCE boss mechanics','Механики боссов FCE')} description={t('Frontier Clash Evolution: boss mechanics and final-wave stats.','Frontier Clash Evolution: механики и параметры финальной волны.')} actionLabel={t('Open boss','Карточка босса')} actionNote={displayName}>
    <div className={s.fcePanel}>
      <div className={s.fceControls}><ModeSwitcher className={s.mode} value={mode} options={[{ value: 'standard', label: copy.gacha }, { value: 'mmo', label: copy.mmo }]} onChange={setMode} /></div>
      {boss ? <div className={s.fceSlot}>
        <div className={s.cardFrame}><div className={s.fceScene}>{scene(show)}</div><button type="button" className={s.expand} aria-haspopup="dialog" aria-label={expand + ': ' + displayName} onClick={show} /></div>
      </div> : <div role="status">{source.isLoading ? <LoadingState message={t('Loading details…','Загрузка данных…')} /> : t('Could not load details.', 'Не удалось загрузить данные.')}</div>}
    </div>
    <dialog ref={dialog} className={s.fceDialog} data-zoom={zoom} aria-label={displayName} onClose={() => {setOpen(false);setZoom(false);}}>
      <button type="button" className={s.fceClose} aria-label={t('Close','Закрыть')} onClick={() => dialog.current?.close()}>×</button>
      {open && <div className={s.fceDialogSlot} tabIndex={zoom ? 0 : undefined}><div className={s.cardFrame}><div className={s.fceScene}>{scene(() => setZoom(value => !value))}</div><button type="button" className={s.expand} aria-pressed={zoom} aria-label={zoom ? t('Fit to screen','По размеру экрана') : t('Actual size (1:1)','Исходный размер (1:1)')} onClick={() => setZoom(value => !value)} /></div></div>}
    </dialog>
  </SectionHubCard>;
}
