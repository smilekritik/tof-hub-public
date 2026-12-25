'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { LoadingState, Modal, ModeSwitcher } from '@tof-hub/ui';
import { useEncounterPreview } from './use-encounter-preview';
import type { ItemEncounterRow } from './encounter-preview-contract';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { SectionHubCard } from '@/components/section-hub';
import { FRAGMENT_BADGE_ICON, getRarityBorderColor, resolveMediaUrl } from '../items/items-domain';
import { ITEMS_COPY } from '../items/items-copy';
import type { ItemsMode } from '../items/items-types';
import type { HubSummary } from '@/lib/hub-summary';
import type { DatamineHubCopy } from '../hub-types';
import s from './catalog-encounters.module.css';

export function ItemsShowcase({ copy }: { copy: DatamineHubCopy; summary: HubSummary | null }) {
  const { locale } = useI18n();
  const t = localeText(locale), labels = ITEMS_COPY[locale];
  const [mode, setMode] = useState<ItemsMode>('gacha');
  const [picked, setPicked] = useState('');
  const [open, setOpen] = useState(false);
  const descPanel = useRef<HTMLDivElement>(null);
  const source=useEncounterPreview('items');
  const result=source.data?.[mode]??{count:0,examples:[]};
  const item = result.examples.find(x=>x.id===picked) ?? result.examples[0];
  const base = '/datamine/items/';
  const href = item ? base+'?'+new URLSearchParams(mode === 'mmo' ? {mode,q:item.id} : {q:item.id}) : base;
  const name = item?.name || item?.id || '';
  const desc = item?.description || '';
  const trade = mode === 'mmo' ? item?.trade : null;
  const num = new Intl.NumberFormat(locale);
  const trait = (x:ItemEncounterRow) => ({color:getRarityBorderColor(x.rarity),borderColor:getRarityBorderColor(x.rarity)});
  const tags = (x:ItemEncounterRow) => <><b className={s.rarity} style={trait(x)}>{x.rarity}</b>{x.shard && <span className={s.shardTag}>{labels.shard}</span>}</>;
  const icon = (x:ItemEncounterRow,large=false) => <div className={s.itemIcon+(large?' '+s.largeIcon:'')} style={{borderColor:getRarityBorderColor(x.rarity)}}><img src={resolveMediaUrl(x.icon)} alt="" />{x.shard && <img className={s.fragment} src={FRAGMENT_BADGE_ICON} alt={labels.shard} />}</div>;
  const noDesc = t('Not provided in the dataset.','В выгрузке отсутствует.');
  const observed = trade?.observedAt && new Date(trade.observedAt);
  const tradeDate = observed && Number.isFinite(observed.getTime()) ? observed.toLocaleDateString(locale,{day:'numeric', month:'short',year:'numeric',timeZone:'UTC'}) : trade?.observedAt;
  useLayoutEffect(()=>{
    const panel=descPanel.current,text=panel?.querySelector('p'),button=panel?.querySelector('button');
    if(!panel||!text||!button)return;
    const full=desc||noDesc;
    const fit=()=>{
      if(!panel.clientHeight)return;
      button.hidden=true;text.textContent=full;
      const fits=(value:string)=>{text.textContent=value;return panel.scrollHeight<=panel.clientHeight+1&&panel.scrollWidth<=panel.clientWidth+1;};
      if(fits(full)||!desc)return;
      button.hidden=false;
      const end=(p:number)=>full.slice(0,p).trimEnd()+' …';
      const best=(ends:number[])=>{let lo=0,hi=ends.length-1,found=-1;while(lo<=hi){const m=(lo+hi)>>1;if(fits(end(ends[m]))){found=m;lo=m+1;}else hi=m-1;}if(found<0)return false;fits(end(ends[found]));return true;};
      const offsets=Array.from(new Intl.Segmenter(locale,{granularity:'sentence'}).segment(full), x=>x.index+x.segment.trimEnd().length).filter(x=>x<full.length);
      if(!best(offsets)&&!best(Array.from(full.matchAll(/\S+/gu),m=>m.index!+m[0].length).filter(x=>x<full.length)))text.textContent='…';
    };
    fit();const observer=new ResizeObserver(fit);observer.observe(panel);return()=>observer.disconnect();
  },[desc,noDesc,item?.id,locale]);
  return <SectionHubCard id="items" href={href} title={copy.itemsTitle} description={t('Exact game names, IDs and item data.','Точные игровые названия, ID и данные предметов.')} actionLabel={t('Find by ID','Найти по ID')} actionNote={result.count ? t('In catalog','В каталоге')+' · '+num.format(result.count)+' ('+(mode==='mmo'?'MMO':'Gacha')+')' : undefined}>
    <div className={s.itemsPanel}>
      <div className={s.itemsTop}><ModeSwitcher className={s.mode} value={mode} options={[{ value:'gacha',label:copy.gacha },{ value:'mmo',label:copy.mmo }]} onChange={next=>{setMode(next);setPicked('');setOpen(false);}} />
        <form className={s.search} action={base} method="get" target="_blank" rel="noopener noreferrer" role="search">
          {mode==='mmo' && <input type="hidden" name="mode" value="mmo" />}
          <input type="search" name="q" required placeholder={t('Name or ID in catalog','Название или ID в каталоге')} aria-label={t('Search full catalog','Поиск по всему каталогу')} />
          <button type="submit">{t('Search','Найти')} <span aria-hidden="true">→</span></button>
        </form></div>
      {item ? <div className={s.itemGrid}><div className={s.exampleList}>
        <div className={s.listLabel}>{t('Catalog examples','Примеры из каталога')}</div>
        <div className={s.exampleRows} role="group" aria-label={t('Item examples','Примеры предметов')}>{result.examples.map(x=><button type="button" className={s.example} key={x.id} aria-pressed={x.id===item.id} onClick={()=>setPicked(x.id)}>{icon(x)}<div className={s.exampleInfo}><strong>{x.name}</strong><span className={s.tags}>{tags(x)}</span></div></button>)}</div></div>
        <article className={s.itemDetail+(trade&&!item.original&&!desc?' '+s.tradeOnly:!trade?' '+s.textOnly:'')} data-item-id={item.id}><header className={s.identity}>{icon(item,true)}<div className={s.identityText}><div className={s.tags}>{tags(item)}</div><h3>{name}</h3></div></header>
          <dl className={s.fields}><div><dt>{t('Game ID','Игровой ID')}</dt><dd><code>{item.id}</code></dd></div>{item.original && <div><dt>{t('Original (CN)','Оригинал (CN)')}</dt><dd lang="zh">{item.original}</dd></div>}</dl>
          {(desc || !trade) && <div className={s.descPanel} ref={descPanel}><h4>{t('Description','Описание')}</h4>{' '}<p>{desc || noDesc}</p>{' '}<button className={s.fullDescription} type="button" aria-haspopup="dialog" hidden onClick={()=>setOpen(true)}>{t('Full description','Полное описание')}</button></div>}
          {trade && <div className={s.trade}><h4>{t('Trade Station','Торговая станция')}</h4><div className={s.listing} data-listable={trade.canList}>{trade.canList===true ? t('Listing allowed','Разрешено выставлять') : trade.canList===false ? t('Listing prohibited','Выставлять нельзя') : t('Not known','Неизвестно')}</div><div className={s.band}><span>{t('Listing band','Диапазон')}</span><strong>{trade.canList===true && Number.isFinite(trade.minPrice)&&Number.isFinite(trade.maxPrice)?num.format(trade.minPrice)+'–'+num.format(trade.maxPrice):'—'}{trade.canList===true&&trade.currency?.icon && <img src={resolveMediaUrl(trade.currency.icon)} alt={trade.currency.name} />}</strong></div><p>{t('Limits, not market prices.','Лимиты, не рыночная цена.')}{tradeDate && ' · '+tradeDate}</p>{!desc&&!item.original&&<p>{t('CN and description unavailable.','CN и описание отсутствуют.')}</p>}</div>}
        </article></div> : source.isLoading ? <LoadingState message={t('Loading details…','Загрузка данных…')} /> : <p role="status">{labels.noRows}</p>}
    </div>
    <Modal isOpen={open} onClose={()=>setOpen(false)} ariaLabel={name}><Modal.Header><Modal.Title>{name}</Modal.Title></Modal.Header><Modal.Body><div className={s.fullLabel}>{t('Full description','Полное описание')}</div><p className={s.fullText}>{desc}</p><a className={s.catalogLink} href={href}>{t('In the item catalog','В каталоге предметов')} →</a></Modal.Body></Modal>
  </SectionHubCard>;
}
