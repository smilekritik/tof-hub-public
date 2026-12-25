'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { formatGameRichText, LoadingState, Modal, ModeSwitcher } from '@tof-hub/ui';
import { gameAsset } from '@tof-hub/game-assets';
import { useEncounterPreview } from './use-encounter-preview';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import { SectionHubCard } from '@/components/section-hub';
import { BossDefenses } from '../components/boss-defenses';
import type { DatamineHubCopy } from '../hub-types';
import s from './catalog-encounters.module.css';

function mechanicTitle(text: string, fallback: string) {
  const clean = text.replace(/<[^>]*>/g, '').trim();
  return /^([^:：\n]{1,60})[:：]/.exec(clean)?.[1] || fallback;
}

// Keep the native rich formatting when a mechanic needs a shorter excerpt.
function richPrefix(root: HTMLElement, limit: number) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  range.selectNodeContents(root);
  let count = 0;
  for (let current = walk.nextNode(); current; current = walk.nextNode()) {
    const length = current.textContent?.length ?? 0;
    if (count + length >= limit) { range.setEnd(current, Math.max(0, limit-count)); break; }
    count += length;
  }
  const holder = document.createElement('span');
  holder.append(range.cloneContents());
  return holder.innerHTML;
}

export function RaidsShowcase({ copy }: { copy: DatamineHubCopy }) {
  const { locale } = useI18n();
  const t = localeText(locale);
  const [mode, setMode] = useState<'original' | 'mmo'>('original');
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [excerpt, setExcerpt] = useState(false);
  const slot = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const source=useEncounterPreview('raids');
  const icons=source.data?.icons;
  const isMmo=mode==='mmo';
  const selected=source.data?.[isMmo?'mmo':'gacha'];
  const title=selected?.title??'';
  const art=selected?.art;
  const defenses=selected?.defenses;
  const rows=selected?.mechanics??[];
  const row=rows[index];
  const raw=row?.text??'';
  const fallback = t('Mechanic','Механика');
  const heading = mechanicTitle(raw, fallback + ' ' + (index + 1));
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const description = raw.replace(new RegExp('^((?:<[^>]+>)*)' + escaped + '[:：]\\s*'), '$1');
  const lvl=selected?.level;
  const bossNames=selected?.bossNames;
  const bossTitle=[...new Set(bossNames??[])].join(' · ');
  const floor = selected?.floor?.match(/_(\d+)$/)?.[1];
  const stageLabel = [t('Stage','Этап')+' '+(selected?.index ?? '—'), floor && t('Floor','Этаж')+' '+floor, bossTitle !== title && bossTitle].filter(Boolean).join(' · ');
  const terms = [title,...(bossNames ?? [])];
  const fmt = new Intl.NumberFormat(locale,{style:'unit',unit:'second',unitDisplay:'short'});
  const params = row?.parameters.length ? <div className={s.parameters}>{row.parameters.map(p => <div key={p.label}><small>{p.label}{p.declaredFirstChange ? '*' : ''}</small><b>{p.seconds ? fmt.format(p.value) : p.value.toLocaleString(locale)}</b></div>)}{row.parameters.some(p => p.declaredFirstChange) && <small className={s.paramNote}>{t('* Countdown start is unconfirmed.', '* Момент начала отсчёта не установлен.')}</small>}</div> : null;
  const action = row?.action;
  const html = formatGameRichText(description+(action?'\n\n'+t('Tactics: ','Тактика: ')+action:''), {plainTerms:terms});
  const fullHtml = formatGameRichText(raw, {plainTerms:terms});
  const href='/datamine/raids/'+(selected?'?'+new URLSearchParams(isMmo?{server:'mmo',stage:selected.id}:{server:'original',raid:selected.id}):'');
  useLayoutEffect(() => {
    const box = slot.current, text = bodyRef.current;
    if (!box || !text || !html) return;
    const fit = () => {
      const card = text.parentElement;
      if (!card || !box.clientHeight) return;
      const cs = getComputedStyle(text);
      const reserve = Array.from(card.children).filter(el=>el!==text).reduce((sum,el)=>sum+(el as HTMLElement).offsetHeight,0)+parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom)+4;
      text.style.maxHeight = Math.max(18,box.clientHeight-reserve)+'px';
      text.innerHTML = html;
      const fits = () => text.scrollHeight <= text.clientHeight+1 && text.scrollWidth <= text.clientWidth+1;
      if (fits()) {setExcerpt(false);return;}
      const source = document.createElement('div'); source.innerHTML=html;
      const full = source.textContent ?? '';
      const offsets = Array.from(new Intl.Segmenter(locale,{granularity:'sentence'}).segment(full)).map(x=>x.index+x.segment.trimEnd().length).filter(x=>x>0&&x<full.length);
      const best = (ends:number[]) => {
        let lo=0, hi=ends.length-1, found=-1;
        while(lo<=hi){const m=(lo+hi)>>1;text.innerHTML=richPrefix(source,ends[m])+' …';if(fits()){found=m;lo=m+1;}else hi=m-1;}
        if(found<0)return false;
        text.innerHTML=richPrefix(source,ends[found])+' …';return true;
      };
      if(!best(offsets)&&!best(Array.from(full.matchAll(/\S+/gu),m=>m.index!+m[0].length).filter(end=>end<full.length))) text.textContent='…';
      setExcerpt(true);
    };
    fit();const observer=new ResizeObserver(fit);observer.observe(box);return()=>observer.disconnect();
  },[html,locale]);
  return <SectionHubCard id="raids" href={href} title={copy.raidsTitle} description={t('Encounter mechanics and parameters for the selected raid.','Механики испытаний и параметры выбранного рейда.')} actionLabel={t('Open raid','Открыть рейд')} actionNote={isMmo ? t('MMO · Stage data','MMO · данные этапа') : t('Challenge · G = 10⁷ HP','Challenge · G = 10⁷ HP')}>
    <div className={s.raidPanel}>
      <div className={s.raidTop}><div className={s.raidTitle}><h3 title={title}>{title}</h3>{selected && <span>{isMmo ? stageLabel : t('Raid','Рейд')+' '+selected?.index}</span>}</div><div className={s.raidMode}><ModeSwitcher className={s.mode} value={mode} options={[{ value: 'original', label:copy.gacha }, { value: 'mmo', label:copy.mmo }]} onChange={next => {setMode(next);setIndex(0);setOpen(false);}} /><span className={s.difficulty}>{t('Challenge','Испытание')}</span></div></div>
      {selected ? <div className={s.raidMain}><div className={s.hero}>
        <div className={s.raidArt}>{art && <img src={gameAsset(art)} alt={bossTitle || title} />}</div>
        {defenses && <BossDefenses className={s.raidPlate} label={title} data={defenses} hpIcon={icons?.hp} critIcon={icons?.crit} />}
        {isMmo && selected && <div className={s.stats}>{[[t('Min. level','Ур. от'),lvl ?? '—'],[t('Players','Игроки'),selected.team ? selected.team.minPlayers+'–'+selected.team.maxPlayers : '—'],[t('Roles A/F/B','Слоты А/С/Б'),selected.team ? ['attack','defense','assist'].map(k => selected.team!.roleCounts[k] ?? '—').join(' / ') : '—']].map(([label,v])=><div key={label}><small>{label}</small><strong>{v}</strong></div>)}</div>}
      </div><div className={s.mechanics}><div className={s.mechNav}><span>{t('Mechanics','Механики')} · {rows.length}</span><div role="group" aria-label={t('Mechanics','Механики')} className={s.mechTabs}>
        {rows.map((entry,i) => {const label=mechanicTitle(entry.text,fallback+' '+(i+1));return <button key={entry.index} type="button" aria-label={label} title={label} aria-pressed={i===index} onClick={()=>setIndex(i)}>{entry.icon ? <img src={gameAsset(entry.icon)} alt="" /> : <b>{i+1}</b>}</button>;})}</div></div>
        <div className={s.cardSlot} ref={slot}>{row ? <article className={s.mechCard}><div className={s.titleBar}><h4>{heading}</h4><button type="button" className={s.detailLink} aria-haspopup="dialog" onClick={()=>setOpen(true)}>{excerpt?t('Full text','Полный текст'):t('Details','Подробнее')} →</button></div><div ref={bodyRef} className={s.mechCopy+' game-rich-text'} dangerouslySetInnerHTML={{__html:html}} />{params}</article> : <p>{t('No mechanics are configured in the available client data.','В доступных данных клиента механики не заданы.')}</p>}</div>
      </div></div> : source.isLoading ? <LoadingState message={t('Loading details…','Загрузка данных…')} /> : <p role="status">{t('Could not load details.','Не удалось загрузить данные.')}</p>}
    </div>
    <Modal isOpen={open} onClose={()=>setOpen(false)} ariaLabel={heading}><Modal.Header><div><small>{fallback} {index+1}</small><Modal.Title>{heading}</Modal.Title></div></Modal.Header><Modal.Body><div className={s.fullMechanic+' game-rich-text'} dangerouslySetInnerHTML={{__html:fullHtml}} />{action && <p>{t('Tactics tip','Совет по тактике')}: {action}</p>}{params}</Modal.Body><Modal.Footer><button type="button" className={s.detailLink} onClick={()=>setOpen(false)}>{t('Close','Закрыть')}</button></Modal.Footer></Modal>
  </SectionHubCard>;
}
