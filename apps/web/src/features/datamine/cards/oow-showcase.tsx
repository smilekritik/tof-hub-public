'use client';
import { useState } from 'react';
import { GameRichText, LoadingState, Modal, SortListbox } from '@tof-hub/ui';
import { localized } from '@tof-hub/i18n';
import { gameAsset } from '@tof-hub/game-assets';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { SectionHubCard } from '@/components/section-hub';
import { PillSwitcher } from '@/components/pill-switcher/pill-switcher';
import { formatHpValue, formatResistancePercent } from '../oow/oow-domain';
import { OOW_COPY } from '../oow/oow-copy';
import { EncounterBuffCard } from '../components/encounter-buff-card';
import { EnemyLineupCard } from '../components/enemy-lineup-card';
import { EnemyHealthSummary, EnemyPrimaryStats, EnemyStatBadges } from '../components/enemy-combat-details';
import type { OowPreviewEnemy } from './floor-preview-contract';
import { useFloorMode, useFloorPreview } from './use-floor-preview';
import type { DatamineHubCopy } from '../hub-types';
import native from '../oow/oow.module.css';
import css from './oow-preview.module.css';

function hp(value: number) {const f=formatHpValue(value,'G'); return f.value+' '+f.unitLabel;}
const waveColors=['#ff6b8b','#f5a623','#a855f7','#38bdf8','#34d399'];
export function OowShowcase({ today, copy }: { today: string; copy: DatamineHubCopy }) {
  const { locale }=useI18n(), t=localeText(locale), labels=localized(OOW_COPY,locale);
  const {mode,pendingMode,failedMode,warm,select}=useFloorMode('oow'),source=useFloorPreview('oow',mode);
  const [days,setDays]=useState<Partial<Record<'gacha'|'mmo',number>>>({}),[selectedWaves,setWaves]=useState<Partial<Record<'gacha'|'mmo',number>>>({});
  const chosenDay=days[mode],chosenWave=selectedWaves[mode];
  const [tab,setTab]=useState<'waves'|'difficulty'|'effects'>('waves');
  const [inspect,setInspect]=useState<OowPreviewEnemy|null>(null);
  const season=source.data?.season,floor=source.data?.floor,icons=source.data?.icons;
  const active=season&&season.startDate<=today&&today<=season.endDate;
  const waves=source.data?.waves??[],effects=source.data?.effects??[];
  const wave=waves.find(w=>w.wave===chosenWave)??waves[0],allRows=waves.flatMap(w=>w.enemies);
  const total=allRows.reduce((n,e)=>n+(e.combinedHp||e.hp||0),0);
  const unlock=floor?.difficultySchedule?.unlockDay??floor?.unlockDay??1;
  const duration=season?1+Math.round((Date.parse(season.endDate)-Date.parse(season.startDate))/86400000):0;
  const steps=(floor?.difficultySchedule?.steps??[]).map(s=>({...s,startDay:Math.max(s.startDay,unlock),endDay:Math.min(s.endDay,duration)})).filter(s=>s.startDay<=s.endDay);
  const first=steps[0]?.startDay??1,last=steps.at(-1)?.endDay??1;
  const day=Math.max(first,Math.min(last,chosenDay??(season?1+Math.round((Date.parse(today)-Date.parse(season.startDate))/86400000):first)));
  const selectedStep=steps.find(s=>s.startDay<=day&&s.endDay>=day),maxPct=Math.max(100,...steps.map(s=>s.pct));
  const plotX=(d:number)=>50+(d-first)/(last-first+1)*535,plotY=(v:number)=>101-v/maxPct*88;
  const dateFormat=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'});
  const dates=season?[season.startDate,season.endDate].map(s=>dateFormat.format(new Date(s+'T00:00:00Z'))).join(' — '):'';
  const dayDate=season?dateFormat.format(new Date(Date.parse(season.startDate)+(day-1)*86400000)):'';
  const display=season?.displayNumber??season?.season;
  const name=(e:OowPreviewEnemy)=>e.name;
  const cell=(label:string,value:number,raw:number,style:string)=>{const f=formatHpValue(value,'G');return <div className={style}><small>{label}</small><div>{f.value} <span>{f.unitLabel}</span></div><div className={native.hpSub}>{hp(raw)} ({labels.rawHpTag})</div></div>;};
  return <SectionHubCard id="oow" href={'/datamine/oow/?mode='+(mode==='gacha'?'standard':'mmo')+(season?'&s='+season.season:'')+(floor?'&floor='+floor.floor:'')+'&tab='+(tab==='difficulty'?'difficulty':'table')} title={copy.oowTitle} actionLabel={tab==='difficulty'?t('Open schedule','Расписание сложности'):t('Open floor','Открыть этаж')}>
    <div className={css.oowPreview} aria-busy={source.loading||Boolean(pendingMode)}>
      <div className={css.seasonLine}>{season?<><span className={css.seasonTitle}>{t('Season','Сезон')} {display}{floor?' · F'+floor.floor:''}</span><span className={css.seasonDates}>{dates}</span>{active&&<span className={css.current}>{t('Current','Текущий')}</span>}</>:<small>{copy.oowBody}</small>}</div>
      <div className={css.oowNative}><div className={css.oowNativeTabs} role="group" aria-label={t('View','Раздел')}>{(['waves','difficulty','effects'] as const).map(v=><button type="button" key={v} aria-pressed={tab===v} onClick={()=>setTab(v)}>{v==='waves'?t('Floor & waves','Этаж и волны'):v==='difficulty'?t('Difficulty','Сложность'):t('Effects','Эффекты')}</button>)}<div className={css.oowNativeMode} onPointerEnter={()=>warm(mode==='gacha'?'mmo':'gacha')} title={failedMode?t('Could not load details.','Не удалось загрузить данные.'):undefined}><PillSwitcher mode={mode==='gacha'?'standard':'mmo'} onChange={m=>{setInspect(null);select(m==='standard'?'gacha':'mmo');}} originalLabel={t('Gacha','Gacha')} mmoLabel={t('MMO','MMO')}/></div></div>
      {floor?<>{tab==='waves'&&<div className={css.oowNativeLineup}>
        <div className={css.oowNativeFloorRow}><div><span className={native.floorBadge+(floor.floor>=(mode==='mmo'?33:26)?' '+native.challengeFloorBadge:'')}>F{floor.floor}</span></div>{cell(labels.totalHpLabel,floor.effectiveHp,floor.totalHp,native.hpCell)}{cell(labels.maxMobLabel,floor.maxMobEffectiveHp,floor.maxHp,native.maxHpCell)}<div className={native.mobsCell}><small>{labels.mobsLabel}</small><b>{floor.mobCount}</b></div><div className={css.oowNativeDistribution}><small>{labels.waveDistributionLabel}</small><div className={native.waveDistributionBar}>{allRows.map((e,i)=><div key={i} className={native.waveSegment} style={{width:Math.max(1,total?(e.combinedHp||e.hp||0)/total*100:0)+'%',background:waveColors[i%waveColors.length]}} title={name(e)}/>)}</div></div></div>
        {wave?<><div className={css.oowWaveHead}><div className={native.waveGroupTitle}>{labels.waveHeader} {wave.wave}<span>·</span>{wave.wave===waves.at(-1)?.wave?labels.waveFinalBoss:wave.wave===1?labels.waveVanguard:labels.waveAssault}</div>{waves.length>1&&<SortListbox presentation="field" id="oow-preview-wave" ariaLabel={labels.waveHeader} label={null} value={String(wave.wave)} onChange={v=>setWaves(old=>({...old,[mode]:Number(v)}))} options={waves.map(w=>({value:String(w.wave),label:labels.waveHeader+' '+w.wave}))}/>}<span className={css.oowNativeRes}><small>{labels.resistsLabel}</small> {Number.isFinite(floor.resistPercent)?formatResistancePercent(floor.resistPercent)+'%':'—'}</span></div>
        <div className={css.enemies} data-native-enemies>{wave.enemies.map((e,i)=>{const kind=e.kind,f=formatHpValue(e.effectiveHp,'G');return <EnemyLineupCard key={e.key+':'+i} name={name(e)} nameColor={e.nameColor||undefined} portrait={e.artwork} quantity={e.count>1?String(e.count):undefined} kind={kind} kindLabel={kind==='boss'?labels.kindBoss:kind==='elite'?labels.kindElite:labels.kindCreep} badges={e.level>0?<span className={native.mobLevelTag}>{t('Lv.','Lv.')} {e.level}</span>:undefined} onInspect={()=>setInspect(e)} hint={labels.deepStatsHint} aside={<EnemyHealthSummary label={labels.effectiveHpLabel} value={f.value} unit={f.unitLabel} icon={icons?.hp}><span>({labels.rawHpTag}) </span>{hp(e.hp)}</EnemyHealthSummary>}><EnemyStatBadges icons={icons} items={e.badges}/></EnemyLineupCard>;})}</div></>:<p>{t('Wave lineup unavailable in this snapshot.','Состав волны отсутствует в снимке.')}</p>}
      </div>}
      {tab==='difficulty'&&<div className={css.difficulty}>{steps.length?<><div className={css.curveHead}><strong>{selectedStep?.pct??'—'}%</strong><span>{t('Scheduled','По расписанию')} · {dayDate}</span></div><div className={css.scheduleChart}><svg role="img" aria-label={labels.diffFloorTitle} viewBox="0 0 600 115" preserveAspectRatio="none">{[0,.5,1].map(k=><g key={k}><path d={'M50 '+plotY(maxPct*k)+'H585'} stroke="#ffffff19" strokeWidth={1} vectorEffect="non-scaling-stroke"/><text x={3} y={plotY(maxPct*k)+3} fill="#a9aebe" fontSize={10}>{Math.round(maxPct*k)}%</text></g>)}<path fill="none" stroke="#f5d97a" strokeWidth={1.8} vectorEffect="non-scaling-stroke" d={steps.map((s,i)=>(i?'L':'M')+plotX(s.startDay)+' '+plotY(s.pct)+' H'+plotX(s.endDay+1)).join(' ')}/>{selectedStep&&<><line x1={plotX(day+.5)} x2={plotX(day+.5)} y1={10} y2={103} stroke="#f5d97a80" strokeDasharray="3 3" vectorEffect="non-scaling-stroke"/><circle cx={plotX(day+.5)} cy={plotY(selectedStep.pct)} r={3.5} fill="#f5d97a" stroke="#101218" vectorEffect="non-scaling-stroke"/></>}</svg><div className={css.scheduleAxis}><span>{t('Day','День')} {first}</span><label>{t('Season days','Дни сезона')}<input className={css.dayRange} aria-label={t('Season day','День сезона')} type="range" min={first} max={last} value={day} onChange={e=>setDays(old=>({...old,[mode]:Number(e.target.value)}))}/></label><span>{t('Day','День')} {last}</span></div></div><div className={css.difficultyMetrics}><div><small>{t('Unlock day','Доступ с дня')}</small><strong>{unlock}</strong></div><div><small>{t('Reaches 100% on day','До 100% на дне')}</small><strong>{floor.difficultySchedule?.finalPct===100?floor.difficultySchedule.daysToMin??'—':'—'}</strong></div></div><p>{t('The difficulty curve does not recalculate HP in the published snapshot.','Кривая сложности не пересчитывает HP из опубликованного снимка.')}</p></>:<p>{t('No confirmed difficulty schedule for this floor.','Для выбранного этажа нет подтверждённого расписания.')}</p>}</div>}
      {tab==='effects'&&<div className={css.oowNativeEffects}><div className={css.oowWaveHead}><b>{labels.affixesLabel} · {effects.length}</b></div><div className={css.oowNativeAffixes}>{effects.length?effects.map(e=><EncounterBuffCard key={e.id} name={e.name} icon={e.icon?gameAsset(e.icon):undefined} accent={e.kind==='drop'?'#f5d97a':'#ff6b8b'} badge={e.badge} marker={e.slot&&<span className={native.slotMark+' '+(native['slotMarkType'+e.slot]||'')} role="img" aria-label={e.slotLabel} title={e.slotLabel}>{Array.from({length:6},(_,i)=><span key={i} className={native.slotMarkDot+' '+(native['slotMarkDot'+(i+1)]||'')}/>)}</span>} description={<GameRichText text={e.description}/>}/>):<p>{t('No effects in the floor data.','Нет эффектов в данных этажа.')}</p>}</div></div>}</>:!source.failed?<LoadingState message={t('Loading details…','Загрузка данных…')}/>:<div className={css.previewUnavailable} role="status"><span>{t('Could not load details.','Не удалось загрузить данные.')}</span><button type="button" onClick={source.retry}>{t('Retry','Повторить')}</button></div>}</div>
    </div>
    {inspect && <Modal isOpen onClose={()=>setInspect(null)} size="md" ariaLabel={name(inspect)}><Modal.Header onClose={()=>setInspect(null)}>{name(inspect)}</Modal.Header><Modal.Body><div className={css.oowNativeDialogSurface}><EnemyPrimaryStats heading={labels.primaryStatsLabel} stats={[{label:'HP',value:hp(inspect.hp),sub:inspect.hp.toLocaleString(locale),tone:'hp',icon:icons?.hp},{label:labels.effectiveHpLabel,value:hp(inspect.effectiveHp),tone:'hp',icon:icons?.hp},{label:'ATK',value:inspect.atk.toLocaleString(locale),tone:'atk',icon:icons?.atk},{label:'DEF',value:inspect.def.toLocaleString(locale),tone:'armor',icon:icons?.armor},{label:labels.resistsLabel,value:floor&&Number.isFinite(floor.resistPercent)?formatResistancePercent(floor.resistPercent)+'%':'—',tone:'armor',icon:icons?.armor},{label:labels.defenseCritResPrefix,value:inspect.critResist!=null?Math.round(inspect.critResist*100)+'%':'—',tone:'crit',icon:icons?.crit}]}/></div></Modal.Body></Modal>}
  </SectionHubCard>;
}