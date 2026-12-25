'use client';

import { useMemo, useState, type ComponentProps } from 'react';
import Link from 'next/link';
import { adaptCompCatalog, type CompCatalogView } from '@tof-hub/game-domain';
import { Button, LoadingState } from '@tof-hub/ui';
import { gameAsset } from '@tof-hub/game-assets';
import { useGameData } from '@/lib/game-data-client';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import type { HubSummaryStripItem } from '@/lib/hub-summary';
import { CompSlot } from '@/features/comp/components/CompSlot';
import { resolveCompTraitIcon, resolveCompWeaponIcon, resolveCompMatrixIcon, resolveCompRelicIcon } from '@/features/comp/data';
import { createInitialSquadState, getPlayerActiveRole, loadSquadPreset } from '@/features/comp/state';
import { previewCompPresets, type CompPreviewCatalog } from './comp-preview-catalog';
import { serializeSquadState } from '@/features/comp/codecs';
import type { ToolsHubCopy } from './copy';
import { ToolPanel } from './panel';
import styles from './roster.module.css';
import { warmPreviewImages } from './preview-assets';

const presets = previewCompPresets;
const presetOrder = (name: string) => presets.findIndex(p => p.name_en === name);
const noPicker = () => undefined;
function Slot(props: Omit<ComponentProps<typeof CompSlot>, 'onOpenPicker'>) {
  return <div className={styles.slotFrame}><div className={styles.slot} data-type={props.type} inert><CompSlot {...props} onOpenPicker={noPicker}/></div></div>;
}
function Arrow() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>;
}
const route = (state: ReturnType<typeof loadSquadPreset>) => '/tools/comp/?c=' + encodeURIComponent(serializeSquadState(state));

export function prepareCompAssets(catalog: CompCatalogView | null, presetId = 'frost-4p') {
  if (!catalog) return Promise.resolve();
  const players = loadSquadPreset(presetId).players;
  const traits = players.flatMap(player => {
    const item = catalog.simulacra.find(row => row.id === player.trait);
    return item ? [resolveCompTraitIcon(item)] : [];
  });
  const first = players[0];
  const weapons = first?.weapons.flatMap(slot => {
    const item = catalog.weapons?.find(row => row.id === slot.id);
    return item ? [resolveCompWeaponIcon(item)] : [];
  }) ?? [];
  const matrix = first?.weapons[0]?.matrix?.id;
  const set = catalog.matrices.find(row => row.id === matrix);
  const relic = catalog.relics.find(row => row.id === first?.relics[0]?.id);
  return warmPreviewImages([...traits, ...weapons, set && resolveCompMatrixIcon(set), relic && resolveCompRelicIcon(relic)]);
}
export function LiveCompPreview({ copy, elements, initial }: { copy: ToolsHubCopy; elements: readonly HubSummaryStripItem[]; initial?: CompPreviewCatalog | null }) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const [size, setSize] = useState<4|8>(4);
  const [element, setElement] = useState('Frost');
  const readyCatalog = initial?.locale === locale ? initial.catalog : null;
  const source = useGameData<unknown>('comp', { locale, enabled: !readyCatalog });
  const catalog = useMemo(() => readyCatalog ?? (source.data ? adaptCompCatalog(source.data) : null), [source.data, readyCatalog]);
  const list = presets.filter(p => p.mode === size).sort((a,b) => presetOrder(a.name_en) - presetOrder(b.name_en));
  const preset = list.find(p => p.name_en === element) ?? list[0];
  const state = useMemo(() => preset && loadSquadPreset(preset.id), [preset]);
  const own = useMemo(() => route(createInitialSquadState(size, localeText(locale)('Squad composition', 'Состав отряда'))), [size, locale]);
  const ids = ['role','trait','weapon','matrix','relic'] as const;
  const headings = [t('Role','Роль'), t('Trait','Черта'), t('Weapons','Оружие'), t('Matrices','Матрицы'), t('Relics','Реликвии')];
  return <ToolPanel id="comp" title={t('Comp showcase','Конструктор отряда')}
    description={t('Plan a team for an activity and show everyone what to bring. Share the lineup as a link or PNG.','Спланируй отряд для прохождения контента и покажи каждому участнику, с чем играть. Поделись составом по ссылке или в PNG.')}
    className={styles.team} footer={<div className={styles.footer}><Link href={own} prefetch={false} className={styles.action}>{t('Create your own squad','Собрать свой отряд')}<Arrow/></Link>{state && <Link href={route(state)} prefetch={false} className={styles.example}>{t('Open example','Открыть пример')}<Arrow/></Link>}</div>}>
    <div className={styles.controls}>
      <div className={styles.choices} role="group" aria-label={t('Party size','Размер группы')}>{([4,8] as const).map(n => <button key={n} type="button" aria-pressed={size===n} onClick={() => setSize(n)}>{n===4?t('Party · 4','Группа · 4'):t('Raid · 8','Рейд · 8')}</button>)}</div>
      <select className={styles.presetSelect} aria-label={t('Squad element','Стихия отряда')} value={preset?.name_en ?? element} onChange={event => setElement(event.target.value)}>{list.map(p => <option key={p.id} value={p.name_en}>{locale==='ru'?p.name_ru:p.name_en}</option>)}</select>
      <div className={styles.elements} role="group" aria-label={t('Example squads by element','Примеры состава по стихиям')}>{list.map(p => {
        const image=elements.find(e=>e.id===p.name_en)?.image;
        return <button key={p.id} type="button" aria-pressed={p.id===preset?.id} onClick={()=>setElement(p.name_en)}>{image && <img src={gameAsset(image)} alt=""/>}<span>{locale==='ru'?p.name_ru:p.name_en}</span></button>;
      })}</div>
    </div>
    <div className={styles.rosterWrap}>
      {catalog && state ? <table className={styles.roster} data-size={size} aria-label={t('Team roles and equipment','Состав и снаряжение отряда')}>
        <caption>{t('Example squad','Пример состава')}</caption><colgroup>{ids.map(id=><col key={id} className={styles[id]}/>)}</colgroup>
        <thead><tr>{headings.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{state.players.slice(0,size).map((player,i)=>{
          const role=getPlayerActiveRole(player,catalog);
          const sim=catalog.simulacra.find(v=>v.id===player.trait);
          const name=sim?.name?.[locale] ?? sim?.name?.en ?? '';
          const slot={playerIndex:i,locale,catalog};
          return <tr key={player.id}><th scope="row"><span className={styles.roleLabel} data-role={role}>{copy.roles[role]}</span></th>
            <td><div className={styles.cells}><Slot {...slot} type="trait" traitId={player.trait}/><span className={styles.name} title={name}>{name}</span></div></td>
            <td><div className={styles.cells}>{player.weapons.map((w,j)=><Slot key={j} {...slot} type="weapon" slotIndex={j} weaponSlot={w}/>)}</div></td>
            <td><div className={styles.cells}>{player.weapons.map((w,j)=><Slot key={j} {...slot} type="matrix" slotIndex={j} matrixSlot={w.matrix}/>)}</div></td>
            <td><div className={styles.cells}>{player.relics.map((r,j)=><Slot key={j} {...slot} type="relic" slotIndex={j} relicSlot={r}/>)}</div></td></tr>;
        })}</tbody>
      </table> : source.isLoading?<LoadingState message={t('Loading details…','Загрузка данных…')}/>:<div role="status"><p>{t('Data unavailable.', 'Данные недоступны.')}</p><Button onClick={()=>void source.reload().catch(()=>undefined)}>{t('Retry','Повторить')}</Button></div>}
    </div>
  </ToolPanel>;
}
