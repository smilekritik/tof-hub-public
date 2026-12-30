'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { LoadingState } from '@tof-hub/ui';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { SectionHubCard } from '@/components/section-hub';
import { formatHpG, formatPowercreep, getWeaknessGameIcon } from '../bygone/bygone-domain';
import { formatCompact, formatCritResist, formatInteger, getVisibleSequentialRows } from '../seq/seq-domain';
import type { BygonePreviewFloor, SeqPreviewRoom } from './floor-preview-contract';
import { useFloorMode, useFloorPreview } from './use-floor-preview';
import type { DatamineHubCopy } from '../hub-types';
import css from './floor-preview.module.css';

const EMPTY_FLOORS:BygonePreviewFloor[]=[];
const EMPTY_ROOMS:SeqPreviewRoom[]=[];
type Point = { key: number; value: number; icons?: readonly string[] };
type Window = 'ten' | 'late' | 'all';
function clip<T>(rows: T[], index: number, size: number) {
  const first = Math.max(0, Math.min(index - Math.floor(size / 2), rows.length - size));
  return rows.slice(first, first + size);
}
function chartKey(event: ReactKeyboardEvent, points: readonly Point[], active: number, change: (key: number) => void) {
  const i = points.findIndex(p => p.key === active);
  const point = event.key === 'Home' ? points[0] : event.key === 'End' ? points.at(-1) : ['ArrowRight','ArrowUp'].includes(event.key) ? points[Math.min(i+1,points.length-1)] : ['ArrowLeft','ArrowDown'].includes(event.key) ? points[Math.max(i-1,0)] : undefined;
  if(point){event.preventDefault();change(point.key);}
}
function chartPointer(event: ReactPointerEvent<SVGSVGElement>, points: readonly Point[], margin: number, change: (key: number) => void) {
  if(event.type==='pointermove' && event.pointerType==='touch')return;
  const rect=event.currentTarget.getBoundingClientRect();if(!rect.width)return;
  const first=points[0]!.key,last=points.at(-1)!.key;
  const ratio=Math.max(0,Math.min(1,((event.clientX-rect.left)/rect.width-margin)/(1-2*margin)));
  const key=first+(last-first)*ratio;
  change(points.reduce((best,p)=>Math.abs(p.key-key)<Math.abs(best.key-key)?p:best).key);
}
function BygoneChart({ points, active, change, format, title, gacha, zoomed }: {
  points: Point[]; active: number; change: (key: number) => void; format: (value: number) => string; title: string; gacha: boolean; zoomed: boolean;
}) {
  const first=points[0]!.key,last=points.at(-1)!.key,max=Math.max(...points.map(p=>p.value)),min=Math.min(...points.map(p=>p.value));
  let lo=0,hi=Math.max(1,max*1.1);
  if(!gacha){const spread=Math.max(max-min,max===min?Math.max(1,Math.abs(max)*.15):1),unit=10**Math.floor(Math.log10(spread/5));const tick=([1,2,5,10].find(v=>v*unit>=spread/5)??10)*unit;lo=Math.max(0,Math.floor((min-(max===min?spread/2:0))/tick)*tick);hi=Math.max(lo+tick,Math.ceil((max+(max===min?spread/2:0))/tick)*tick);}
  const x=(key:number)=>10+(key-first)/Math.max(1,last-first)*580,y=(n:number)=>190-(n-lo)/Math.max(1,hi-lo)*180;
  const selected=points.find(p=>p.key===active),ticks=zoomed?points:[points[0]!,points[Math.floor(points.length/2)]!,points.at(-1)!];
  const axis=Array.from({length:6},(_,i)=>hi-(hi-lo)*i/5);
  const selectClass=(p:Point)=>p.key===active?' '+css['is-selected']:'';
  return <div className={css.byChartPanel}>
    <div className={css.byChartHeading}><b>{title}</b><span>F{first}–F{last}</span></div>
    <div className={css.byChartPlot}><div className={css.byChartAxis}>{axis.map((v,i)=><span key={i} className={[1,4].includes(i)?css.byAxisMinor:undefined}>{format(v)}</span>)}</div>
      <div className={css.byPlotCanvas}><svg role="slider" tabIndex={0} aria-label={title} aria-valuemin={first} aria-valuemax={last} aria-valuenow={active} aria-valuetext={selected?'F'+active+' · '+format(selected.value):String(active)} viewBox="0 0 600 200" preserveAspectRatio="none" onPointerDown={e=>chartPointer(e,points,1/60,change)} onPointerMove={e=>chartPointer(e,points,1/60,change)} onKeyDown={e=>chartKey(e,points,active,change)}>
        <g className={css.byChartGrid}>{[10,46,82,118,154,190].map((v,i)=><line key={v} className={[1,4].includes(i)?css.byAxisMinor:undefined} x1={10} x2={590} y1={v} y2={v}/>)}</g>
        <polyline className={css.byChartLine} points={points.map(p=>x(p.key)+','+y(p.value)).join(' ')}/>
        {zoomed&&points.map(p=><circle key={p.key} className={css.byPoint} cx={x(p.key)} cy={y(p.value)} r={3.2}/>)}
        {selected&&<><line className={css.byChartGuide} x1={x(active)} x2={x(active)} y1={10} y2={190}/><circle className={css.byChartSelected} cx={x(active)} cy={y(selected.value)} r={4.6}/></>}
        <rect width={600} height={200} fill="transparent"/>
      </svg><div className={css.byPointAnnotations} aria-hidden="true">{zoomed&&points.map((p,i)=><span key={p.key} className={css.byPointLabel+(i!==0&&i!==points.length-1?' '+css.byPointMinor:'')+selectClass(p)} style={{left:x(p.key)/6+'%',top:y(p.value)/2+'%'}}>{format(p.value)}</span>)}</div></div>
    </div>
    <div className={css.byChartLabels}><div>{ticks.map((p,i)=><span key={p.key+':'+i} className={css.byChartTick+(zoomed&&i!==0&&i!==Math.floor(ticks.length/2)&&i!==ticks.length-1?' '+css.byTickMinor:'')+selectClass(p)} style={{left:x(p.key)/6+'%'}}><b>F{p.key}</b>{zoomed&&gacha&&<span className={css.byTickWeak}>{p.icons?.map((icon,j)=><img key={icon+':'+j} src={icon} alt=""/>)}</span>}</span>)}</div></div>
  </div>;
}
export function BygoneShowcase({ copy }: { copy: DatamineHubCopy }) {
  const { locale } = useI18n(); const t = localeText(locale);
  const {mode,pendingMode,failedMode,warm,select}=useFloorMode('bygone');
  const source=useFloorPreview('bygone',mode);
  const [picked, setPicked] = useState<Partial<Record<'gacha'|'mmo',number>>>({}), [anchor,setAnchor] = useState<Partial<Record<'gacha'|'mmo',number>>>({}), [all,setAll] = useState(false);
  const g=mode==='gacha';
  const floors=source.data?.floors??EMPTY_FLOORS;
  const curve=useMemo(()=>floors.map(f=>({key:f.key,value:f.value,icons:f.weakness.flatMap(w=>w.icon?[w.icon]:[])})),[floors]);
  const point=curve.find(p=>p.key===picked[mode])??curve.at(-1), floor=point?.key??0;
  const original=floors.find(f=>f.key===floor),delta=original?.growth;
  const format=(hp:number)=>formatHpG(hp,g?'stacks':'hp',g?1:2);
  const i=curve.findIndex(p=>p.key===floor), ai=curve.findIndex(p=>p.key===anchor[mode]);
  const visible=all?curve:clip(curve,ai<0?curve.length-1:ai,10);
  const choose=(n:number)=>{setPicked(old=>old[mode]===n?old:{...old,[mode]:n});if(!visible.some(p=>p.key===n))setAnchor(old=>({...old,[mode]:n}));};
  const [edit,setEdit]=useState<string|null>(null);
  const commitFloor=()=>{if(edit?.trim()&&curve.length&&Number.isFinite(Number(edit))){choose(curve.reduce((best,p)=>Math.abs(p.key-Number(edit))<Math.abs(best.key-Number(edit))?p:best).key);}setEdit(null);};
  const lineup=original?.lineup??[];
  const itemName=original?.enemy?.name??'';
  const measure=g?t('HP scaling','Усиление HP'):t('Max enemy HP','Макс. HP врага');
  const weakness=original?.weakness??[];
  return <SectionHubCard id="bygone" href={'/datamine/bygone/?'+(g?'':'mode=mmo&season='+encodeURIComponent(source.data?.seasonId??'')+'&')+'floor='+floor} title={copy.bygoneTitle} description={t('Floor scaling, enemy weaknesses and lineups.', 'Рост сложности, слабости и противники на каждом этаже.')} actionLabel={t('Open floor','Открыть этаж')} actionNote={g?t('1G = 1M HP scaling stacks, not enemy health.','1G = 1 млн стаков усиления HP; не здоровье врага.'):t('Chart: highest known HP of one enemy, not wave total.','На графике максимум HP одного врага, не сумма волны.')}>
    <div className={css.bygonePreview} aria-busy={source.loading||Boolean(pendingMode)}><div className={css.controls+' '+css.bygoneControls}><div className={css.controlsGroup}><div className={css.seg}>{(['gacha','mmo'] as const).map(m=><button type="button" key={m} aria-pressed={mode===m} onPointerEnter={()=>warm(m)} onFocus={()=>warm(m)} title={failedMode===m?t('Could not load details.','Не удалось загрузить данные.'):undefined} onClick={()=>{select(m);setEdit(null);}}>{m==='gacha'?t('Gacha','Gacha'):t('MMO','MMO')}</button>)}</div><div className={css.seg}>{[false,true].map(a=><button type="button" key={String(a)} aria-pressed={a===all} onClick={()=>{setAnchor(old=>({...old,[mode]:floor}));setAll(a);}}>{a?t('All','Все'):t('10 floors','10 этажей')}</button>)}</div></div>
    {point && <div className={css.byFloorJump}><button type="button" aria-label={t('Previous floor','Предыдущий этаж')} disabled={!curve[i-1]} onClick={()=>choose(curve[i-1]!.key)}>‹</button><label><span>F</span><input className={css.byFloorInput} aria-label={t('Floor number','Номер этажа')} type="number" inputMode="numeric" min={curve[0]?.key} max={curve.at(-1)?.key} value={edit??String(floor)} onFocus={event=>event.currentTarget.select()} onChange={event=>setEdit(event.target.value)} onBlur={commitFloor} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape'){setEdit(null);}}}/></label><button type="button" aria-label={t('Next floor','Следующий этаж')} disabled={!curve[i+1]} onClick={()=>choose(curve[i+1]!.key)}>›</button></div>}</div>
    {point?<><div className={css.bygoneBoard}><div className={css.bygoneHeadline}><div className={css.byFloorFocus}><small>{t('Floor','Этаж')}</small><div><strong>{floor}</strong><span> / {curve.length}</span></div></div><div className={css.byMeasureFocus}><small>{measure}</small><strong>{format(point.value)}</strong></div><div className={css.byGrowthFocus}><small>{t('vs floor ','К этажу ')}{i>0?'F'+curve[i-1]!.key:'—'}</small><strong className={delta!=null&&delta<0?css.byNeg:undefined}>{formatPowercreep(delta)}</strong></div></div>
    <BygoneChart points={visible} active={floor} change={choose} title={measure+' '+t('by floor','по этажам')} format={format} gacha={g} zoomed={!all}/></div>
    <div className={css.bygoneContext+' '+(g?css.byGachaContext:css.byMmoContext)}>{g?<><div className={css.byContextBlock}><div className={css.byContextHead}><b>{t('Weaknesses','Слабости')}</b></div>{weakness.length?<div className={css.byWeakIcons}>{weakness.map((weak,j)=>{const label=weak.name,icon=weak.icon;return <span key={j} title={label}>{icon&&<img className={css.byWeakIcon} src={icon} alt=""/>}<span>{label}</span></span>;})}</div>:<span className={css.byContextNote}>{t('Not specified','Не указаны')}</span>}</div><div className={css.byContextEnemy}>{itemName&&original?.enemy?.art&&<img className={css.byEnemyArt} src={original.enemy.art} alt=""/>}<div><b>{itemName||t('Enemy lineup','Состав противников')}</b><small>{itemName?(original?.enemy?.reference?t('Historical estimate, not a confirmed lineup','Архивная оценка, состав не подтверждён'):t('From game data','Из данных клиента')):floor>500?t('Lineup unavailable above floor 500.','Выше 500-го состав врагов не выгружен.'):t('No lineup available.','Состав не указан.')}</small></div></div></>:<><div className={css.byContextHead}><b>{t('Enemies','Противники')} · {lineup.reduce((n,e)=>n+e.count,0)}</b><small>{t('Level curve','Кривая уровня')} {original?.level??'—'} · {original?.boss?t('Boss floor','Этаж с боссом'):t('Regular floor','Обычный этаж')}</small></div><div className={css.byEnemyCards}>{lineup.map((e,j)=>{const kind=e.kind;return <div key={j} className={css.byEnemyCard} data-kind={kind}>{e.art?<img className={css.byEnemyArt} src={e.art} alt=""/>:<span className={css.byEnemyUnknown}>?</span>}<div><b>{e.name}</b><small>{kind==='boss'?t('Boss','Босс'):kind==='elite'?t('Elite','Элитный'):t('Regular','Обычный')} · ×{e.count}</small></div><strong>{e.hp==null?'—':format(e.hp)}</strong></div>;})}</div></>}</div>
    </>:source.failed?<div className={css.previewUnavailable} role="status"><span>{t('Could not load details.','Не удалось загрузить данные.')}</span><button type="button" onClick={source.retry}>{t('Retry','Повторить')}</button></div>:<LoadingState message={t('Loading details…','Загрузка данных…')}/>}</div>
  </SectionHubCard>;
}

/* Collision-aware labels are placed in CSS pixels, never stretched with the SVG. */
function positionSequentialLabels(plot: HTMLElement, tickRow: HTMLElement) {
  const w=plot.clientWidth,h=plot.clientHeight;if(!w||!h)return;
  const labels=[...plot.querySelectorAll<HTMLElement>('[data-seq-point]')], selected=labels.find(x=>x.dataset.selected==='true');
  const points=labels.map(el=>({x:Number(el.dataset.px)*w,y:Number(el.dataset.py)*h}));
  const occupied:{l:number;r:number;t:number;b:number}[]=[],seen=new Set<HTMLElement>();
  const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
  const order=[selected,labels[0],labels.at(-1)];
  const spaced=(lo:number,hi:number)=>{if(hi-lo<2)return;const m=(lo+hi)>>1;order.push(labels[m]);spaced(lo,m);spaced(m,hi);};spaced(0,labels.length-1);
  for(const el of labels)el.style.visibility='hidden';
  for(const el of order){if(!el||seen.has(el))continue;seen.add(el);const px=Number(el.dataset.px)*w,py=Number(el.dataset.py)*h,ew=el.offsetWidth,eh=el.offsetHeight;if(!ew||!eh||ew>w-4||eh>h-4)continue;for(const [x,y] of [[px-ew/2,py-eh-7],[px-ew/2,py+7],[px-ew-7,py-eh/2],[px+7,py-eh/2]]){const l=clamp(x!,2,w-ew-2),t=clamp(y!,2,h-eh-2),r=l+ew,b=t+eh;if(occupied.some(q=>!(r+3<=q.l||l>=q.r+3||b+2<=q.t||t>=q.b+2)))continue;if(points.some(p=>p.x>l-3&&p.x<r+3&&p.y>t-3&&p.y<b+3))continue;el.style.left=l+'px';el.style.top=t+'px';el.style.visibility='visible';occupied.push({l,r,t,b});break;}}
  const ticks=[...tickRow.querySelectorAll<HTMLElement>('[data-seq-tick]')],tw=tickRow.clientWidth,accepted:{l:number;r:number}[]=[];
  for(const el of ticks)el.style.visibility='hidden';
  for(const el of new Set([ticks.find(x=>x.dataset.selected==='true'),ticks[0],ticks.at(-1),...ticks])){if(!el)continue;const width=el.offsetWidth,center=Number(el.dataset.px)*tw,l=clamp(center-width/2,0,Math.max(0,tw-width)),r=l+width;if(accepted.some(q=>r+3>q.l&&l<q.r+3))continue;el.style.transform='translateX('+(l-center)+'px)';el.style.visibility='visible';accepted.push({l,r});}
}
function SequentialChart({ rows, item, count, range, onRange, choose }: {rows:SeqPreviewRoom[]; item:SeqPreviewRoom; count:number; range:Window; onRange:(v:Window)=>void; choose:(key:number)=>void}) {
  const {locale}=useI18n(),t=localeText(locale);
  const hi=Math.max(1,Math.max(...rows.map(r=>r.maxHealth))*1.1),x=(i:number)=>rows.length===1?500:16+i/(rows.length-1)*968,y=(n:number)=>290-n/hi*280;
  const current=rows.findIndex(r=>r.stage===item.stage),axis=Array.from({length:6},(_,i)=>hi*(5-i)/5),points=rows.map(r=>({key:r.stage,value:r.maxHealth}));
  const ticks=range==='ten'?rows.map((_,i)=>i):[0,Math.round((rows.length-1)/3),Math.round((rows.length-1)*2/3),rows.length-1];
  const plot=useRef<HTMLDivElement>(null),tickRow=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{const a=plot.current,b=tickRow.current;if(!a||!b)return;const place=()=>positionSequentialLabels(a,b);place();const observer=new ResizeObserver(place);observer.observe(a);observer.observe(b);return()=>observer.disconnect();},[rows,item.stage,range]);
  return <div className={css.seqChartArea}><div className={css.seqChartHeader}><strong>{t('Boss HP','Чистое HP босса')}</strong><span className={css.seqCurrentValue}>#{item.stage} · <b>{formatCompact(item.maxHealth)}</b></span><div className={css.seqRangeRow}><div className={css.seqRangeSwitch} role="group" aria-label={t('Room range','Диапазон комнат')}>{(['ten','late','all'] as const).map(v=><button type="button" key={v} aria-pressed={v===range} onClick={()=>onRange(v)}>{v==='all'?t('All','Все'):v==='late'?t('Latest 20'):t('10 rooms','10 комнат')}</button>)}</div><span className={css.seqRangeText}>#{rows[0]!.stage}–{rows.at(-1)!.stage}</span></div></div>
    <div className={css.seqPlotGrid}><div className={css.seqY}>{axis.map((n,i)=><span key={i}>{formatCompact(n)}</span>)}</div><div className={css.seqPlot} ref={plot} role="slider" tabIndex={0} aria-label={t('Boss HP by room','HP босса по комнатам')} aria-valuemin={rows[0]!.stage} aria-valuemax={rows.at(-1)!.stage} aria-valuenow={item.stage} aria-valuetext={'#'+item.stage+' · '+formatCompact(item.maxHealth)} onKeyDown={e=>chartKey(e,points,item.stage,choose)}>
      <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" onPointerMove={e=>chartPointer(e,points,.016,choose)} onPointerDown={e=>chartPointer(e,points,.016,choose)}>{axis.map((n,i)=><path key={i} className={css.seqGridLine} d={'M16 '+y(n)+'H984'}/>)}<polyline className={css.seqHp} points={rows.map((r,i)=>x(i)+','+y(r.maxHealth)).join(' ')}/>{current>=0&&<path className={css.seqGuide} d={'M'+x(current)+' 4V296'}/>}<rect width={1000} height={300} fill="transparent"/></svg>
      <div className={css.seqChartMarkers} aria-hidden="true">{rows.map((r,i)=><i key={r.stage} className={css.seqPoint+(r.stage===item.stage?' '+css['is-selected']:'')} style={{left:x(i)/10+'%',top:y(r.maxHealth)/3+'%'}}/>)}</div><div className={css.seqPointLabels} aria-hidden="true">{rows.map((r,i)=><span key={r.stage} className={css.seqPointLabel+(r.stage===item.stage?' '+css['is-selected']:'')} data-seq-point={r.stage} data-selected={r.stage===item.stage} data-px={x(i)/1000} data-py={y(r.maxHealth)/300}>{formatCompact(r.maxHealth)}</span>)}</div>
    </div></div><div className={css.seqXAxis}><div ref={tickRow}>{ticks.map(i=><span key={i} className={css.seqXTick+(rows[i]?.stage===item.stage?' '+css['is-selected']:'')} data-seq-tick={rows[i]?.stage} data-selected={rows[i]?.stage===item.stage} data-px={x(i)/1000} style={{left:x(i)/10+'%'}}>{rows[i]?.stage}</span>)}</div></div><div className={css.seqCompare}><span>{t('Room','Комната')} {item.stage} / {count}</span><span className={css.seqGrowth}>{item.stage===1?t('First room','Первая комната'):<><b className={item.powercreep>=0?css.seqRise:css.seqFall}>{formatPowercreep(item.powercreep)}</b> {t('eff. HP vs prev.','эфф. HP к пред.')}</>}</span></div>
  </div>;
}
export function SeqShowcase({ copy }: { copy: DatamineHubCopy }) {
  const { locale }=useI18n(), t=localeText(locale);const source=useFloorPreview('seq');
  const records=source.data??EMPTY_ROOMS;
  const [picked,setPicked]=useState<number|null>(null), [anchor,setAnchor]=useState<number|null>(null),[range,setRange]=useState<Window>('ten'),[open,setOpen]=useState(false);
  const item=records.find(r=>r.stage===picked)??records.at(-1), index=records.findIndex(r=>r===item), ai=records.findIndex(r=>r.stage===anchor);
  const latestStart=getVisibleSequentialRows(records)[0]?.stage??0;
  const visible=useMemo(()=>range==='ten'?clip(records,ai<0?records.length-1:ai,10):getVisibleSequentialRows(records,range==='late'?'latest20':'all'),[records,ai,range]);
  const picker=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(!open)return;
    picker.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
    const away=(e:PointerEvent)=>{if(!picker.current?.contains(e.target as Node))setOpen(false);};
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();setOpen(false);toggle.current?.focus({preventScroll:true});}};
    document.addEventListener('pointerdown',away);document.addEventListener('keydown',esc);
    return()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',esc);};
  },[open]);
  const [mobileTab,setMobileTab]=useState<'data'|'chart'>('data');
  const choose=(key:number)=>{setPicked(key);if(!visible.some(r=>r.stage===key)){setAnchor(key);if(range==='late'&&key<latestStart)setRange('all');}};
  const toName=(row:SeqPreviewRoom)=>row.name;
  return <SectionHubCard id="seq" href={'/datamine/seq/?stageView='+(range==='late'||range==='ten'&&(item?.stage??0)>=latestStart?'latest20':'all')+'&chartTheme=dark#pure'} title={copy.seqTitle} description={t('Boss stats and HP scaling across the four elemental rooms.', 'Параметры боссов и рост HP по комнатам четырёх стихий.')} actionLabel={t('Open Sequential','Открыть справочник')} actionNote={t('4 elements: shared boss stats.','4 стихии: общие параметры боссов.')}>
    {item?<div className={css.seqPreview} data-view={mobileTab} aria-busy={source.loading}><div className={css.controls+' '+css.seqControls}><div className={css.seqSharedElements}><span className={css.seqElementIcons}>{['Frost','Flame','Volt','Physical'].map(el=><img key={el} className={css.seqElementIcon} src={getWeaknessGameIcon(el)!} alt={el}/>)}</span><span>{t('4 elements','4 стихии')} · {records.length} {t('rooms','комнат')}</span></div><div ref={picker} className={css.seqPicker} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))setOpen(false);}}><button type="button" ref={toggle} className={css.seqPickerToggle} onClick={()=>setOpen(v=>!v)} aria-haspopup="dialog" aria-expanded={open}><span>{t('Room','Комната')}</span><b>#{item.stage}</b><svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg></button>{open&&<div className={css.seqPickerPopover} role="dialog" aria-label={t('Choose room','Выбрать комнату')}><div className={css.seqPickerHead}><strong>{t('Rooms','Комнаты')} 1–{records.at(-1)?.stage}</strong><span>{t('Room number','Номер комнаты')}</span></div><div className={css.seqPickerGrid}>{records.map(r=><button type="button" aria-label={'#'+r.stage+' '+toName(r)} aria-pressed={r===item} key={r.stage} onClick={()=>{choose(r.stage);setOpen(false);toggle.current?.focus({preventScroll:true});}}>{r.stage}</button>)}</div></div>}</div></div>
    <div className={css.seg+' '+css.seqMobileSwitch}>{(['data','chart'] as const).map(v=><button type="button" key={v} aria-pressed={v===mobileTab} onClick={()=>setMobileTab(v)}>{v==='data'?t('Stats','Параметры'):t('HP chart','График HP')}</button>)}</div><div className={css.seqContent}><div className={css.seqDetail+' '+css.seqRegular}><div className={css.seqRoomIdentity+(item.portrait?'':' '+css.seqIdentityNoArt)}>{item.portrait&&<img className={css.seqBossPortrait} src={item.portrait} data-fit="auto" alt="" onLoad={e=>{e.currentTarget.dataset.wide=String(e.currentTarget.naturalWidth>e.currentTarget.naturalHeight);}}/>}<div><div className={css.seqKicker}>{t('Room','Комната')} {item.stage} / {records.length}</div><h3>{toName(item)}</h3></div></div><div className={css.seqStatGrid}>{[[t('Base HP','Базовое HP'),formatCompact(item.maxHealth)],[t('Effective HP','Эфф. HP'),formatCompact(item.effectiveHp)],['ATK',formatInteger(item.atk)],['DEF',formatInteger(item.def)]].map(([label,v])=><div key={label} className={css.seqStat}><small>{label}</small><strong>{v}</strong></div>)}</div><div className={css.seqDetailNote}><span>{t('Crit resistance','Крит. сопротивление')}: <b>{formatCritResist(item.critResist)}</b></span><small>{item.isMechanicsAdjusted?t('Effective HP includes the boss mechanics.','Эффективное HP учитывает механику босса.'):t('Effective HP accounts for resistance.','Эффективное HP учитывает сопротивление.')}</small></div></div>
    <SequentialChart rows={visible} item={item} count={records.length} range={range} choose={choose} onRange={v=>{setAnchor(item.stage);if(v==='late'&&item.stage<latestStart)setPicked(latestStart);setRange(v);}}/></div>
    <div className={css.seqRoomStrip} role="group" aria-label={t('Nearby rooms','Ближайшие комнаты')}>{clip(records,index,5).map(r=><button type="button" key={r.stage} aria-pressed={r===item} onClick={()=>choose(r.stage)} title={toName(r)}><b>#{r.stage}</b><small>{formatCompact(r.maxHealth)}</small></button>)}</div>
    </div>:source.failed?<div className={css.previewUnavailable} role="status"><span>{t('Could not load details.','Не удалось загрузить данные.')}</span><button type="button" onClick={source.retry}>{t('Retry','Повторить')}</button></div>:<LoadingState message={t('Loading details…','Загрузка данных…')}/>}
  </SectionHubCard>;
}