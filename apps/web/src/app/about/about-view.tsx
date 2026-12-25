'use client';
import React,{useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {EditorialHeader,EditorialMetadata,EditorialSectionHeading,type EditorialMetadataItem} from '@tof-hub/ui';
import {useI18n} from '@/lib/i18n';
import {useVersionStatus} from '@/lib/version-status';
import {scrollToSection} from '@/lib/scroll-to-section';
import {GITHUB_ISSUES_URL,GITHUB_REPO_URL} from '@/lib/project-links';
import {ABOUT_COPY} from './about-copy';

// Layout-only redesign of apps/web/src/app/about/about-view.tsx.
// Copy, actual status hook, editorial primitives, destinations and anchor IDs stay native.
// The reading line normally follows the sticky header. In the last viewport,
// short sections may never reach that line: distribute only those unreachable
// activation points through the remaining real scroll range, ending at Sources.
function measureAboutScrollRail(ids:readonly string[]){
 const scrolling=document.scrollingElement??document.documentElement;
 const top=scrolling.scrollTop;
 const height=scrolling.clientHeight;
 const max=Math.max(0,scrolling.scrollHeight-height);
 const header=Math.max(0,document.querySelector('[data-site-header]')?.getBoundingClientRect().bottom??0);
 const readingLine=Math.min(header+100,Math.max(0,height-1));
 const edge=Math.max(2,1/(window.devicePixelRatio||1));
 const items=ids.flatMap(id=>{const node=document.getElementById(id);if(!node)return[];const start=top+node.getBoundingClientRect().top;return[{id,start,threshold:start-readingLine}];});
 const tail=items[items.length-1];
 if(tail&&max>edge&&tail.threshold>max-edge){
  const end=tail.threshold;
  // Avoid leaving a penultimate chapter active for just a few pixels when its
  // ordinary reading line barely fits. Reserve a small, viewport-proportional
  // tail so every visible ending chapter has a meaningful reading interval.
  const runway=Math.min(140,Math.max(32,height*.15));
  let pivot=-1;for(let i=0;i<items.length-1;i++)if(items[i].threshold<max-runway)pivot=i;
  const origin=Math.max(0,pivot<0?0:items[pivot].threshold);
  const span=end-origin;
  if(span>0){for(let i=pivot+1;i<items.length;i++){items[i].threshold=origin+(items[i].threshold-origin)*(max-origin)/span;}}
 }
 return {items,top,max,header,edge};
}
function activeAboutSection(rail:ReturnType<typeof measureAboutScrollRail>,top=rail.top){
 const {items,max,edge}=rail;
 if(max>0&&max-top<=edge)return items[items.length-1]?.id??'snapshot';
 let active=items[0]?.id??'snapshot';
 for(const item of items)if(top>=item.threshold)active=item.id;
 return active;
}
function scrollToAboutSection(id:string,ids:readonly string[]){
 const section=document.getElementById(id);if(!section)return;
 const rail=measureAboutScrollRail(ids);
 const owner=section.closest<HTMLElement>('.about-section')?.id??id;
 const index=rail.items.findIndex(item=>item.id===owner);
 if(index>=0&&index<rail.items.length-1){
  const item=rail.items[index],next=rail.items[index+1];
  const aligned=Math.min(rail.max,Math.max(0,rail.top+section.getBoundingClientRect().top-rail.header));
  // Use native header alignment whenever it can show the intended chapter.
  // Otherwise scroll within its reachable range, not all the way to the footer.
  if(activeAboutSection(rail,aligned)!==owner){
   const from=Math.max(0,item.threshold+1);
   const to=Math.min(rail.max-rail.edge-1,next.threshold-1);
   if(to>=from){window.scrollTo({top:(from+to)/2,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});return;}
  }
 }
 scrollToSection(section);
}
export function AboutView(){
 const {locale:lang}=useI18n();const t=ABOUT_COPY[lang];
 const {status,isLoading}=useVersionStatus();
 const fallback=isLoading?'…':t.unavailable;
 const snapshot:EditorialMetadataItem[]=[
  {label:t.version,value:status.datasetVersion||fallback,emphasis:status.datasetVersion?'primary':undefined},
  {label:t.client,value:status.sources.length?status.sourceBranch[lang]:fallback},
  {label:t.exported,value:status.exportedAt?status.formattedExportDate[lang]:fallback},
  {label:t.live,value:status.globalVersion||fallback},
 ];
 const nav=useMemo(()=>[
  ['snapshot',t.snapshot],['overview',t.navLinks.overview],['datasets',t.navLinks.datasets],['pipeline',t.navLinks.pipeline],['live-capture',t.navLinks['live-capture']],['validation',t.navLinks.validation],['terminology',t.glossaryTitle],['sources',t.navLinks.sources],
 ],[t]);
 const [open,setOpen]=useState(false),[active,setActive]=useState('snapshot');
 const sectionIds=useMemo(()=>nav.map(([id])=>id),[nav]);
 useEffect(()=>{
  let frame=0;const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>setActive(activeAboutSection(measureAboutScrollRail(sectionIds))));};
  const onHash=()=>{const id=decodeURIComponent(location.hash.slice(1));if(id)scrollToAboutSection(id,sectionIds);update();};
  const observer=new ResizeObserver(update);const article=document.querySelector('.about-reference');const header=document.querySelector('[data-site-header]');if(article)observer.observe(article);if(header)observer.observe(header);
  window.addEventListener('scroll',update,{passive:true});window.addEventListener('scrollend',update);window.addEventListener('resize',update);window.visualViewport?.addEventListener('resize',update);window.addEventListener('popstate',onHash);window.addEventListener('hashchange',onHash);update();
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('scroll',update);window.removeEventListener('scrollend',update);window.removeEventListener('resize',update);window.visualViewport?.removeEventListener('resize',update);window.removeEventListener('popstate',onHash);window.removeEventListener('hashchange',onHash);};
 },[sectionIds]);
 useEffect(()=>{if(isLoading||!window.location.hash)return;const frame=requestAnimationFrame(()=>scrollToAboutSection(decodeURIComponent(window.location.hash.slice(1)),sectionIds));return()=>cancelAnimationFrame(frame);},[isLoading,sectionIds]);
 function jump(e:React.MouseEvent<HTMLAnchorElement>,id:string){if(e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;e.preventDefault();history.pushState(null,'','#'+id);setOpen(false);requestAnimationFrame(()=>requestAnimationFrame(()=>{scrollToAboutSection(id,sectionIds);requestAnimationFrame(()=>setActive(activeAboutSection(measureAboutScrollRail(sectionIds))));}));}
 const terms=(items:readonly {title:string;text:string}[])=><dl className="about-terms">{items.map(item=><div key={item.title}><dt>{item.title}</dt><dd>{item.text}</dd></div>)}</dl>;
 const steps=(items:readonly {title:string;text:string}[])=><ol className="editorial-steps about-steps">{items.map(step=><li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>)}</ol>;
 return <article className="editorial-page editorial-layout about-reference">
  <div className="about-top"><EditorialHeader title={t.title} description={t.subtitle}/></div>
  <EditorialMetadata id="snapshot" title={t.snapshot} items={snapshot} note={t.snapshotNote}/>
  <aside className="about-toc">
   <nav aria-label={t.nav}>
    <div className="about-toc-label"><span>{t.nav}</span></div>
    <button className="about-toc-toggle" type="button" aria-expanded={open} aria-controls="about-toc-links" onClick={()=>setOpen(!open)}>{t.nav}<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg></button>
    <div id="about-toc-links" className={'about-toc-links'+(open?' about-toc-open':'')}>{nav.map(([id,label])=><a href={'#'+id} key={id} aria-current={active===id?'location':undefined} onClick={e=>jump(e,id)}>{label}</a>)}</div>
   </nav>
  </aside>
  <div className="about-content">
   <section id="overview" className="editorial-section about-section">
    <EditorialSectionHeading title={t.overview} lead={t.intro}/>
    {terms(t.origins)}
   </section>
   <section id="datasets" className="editorial-section about-section">
    <EditorialSectionHeading title={t.sectionsTitle} lead={t.sectionsIntro}/>
    <div className="about-groups">{t.groups.map(group=><section key={group.href} className="about-group"><h3><Link href={group.href}>{group.title} <span aria-hidden="true">↗</span></Link></h3><div>{group.entries.map(entry=><div key={entry.id} id={entry.id} className="about-entry">{entry.id==='bygone'&&<span id="seq" className="about-anchor"/>}<h4><Link href={entry.href}>{entry.title} <span aria-hidden="true">↗</span></Link></h4><p>{entry.text}</p></div>)}</div></section>)}</div>
   </section>
   <section id="pipeline" className="editorial-section about-section">
    <span id="discovery" className="about-anchor"/>
    <EditorialSectionHeading title={t.pipelineTitle} lead={t.pipelineIntro}/>
    {steps(t.steps)}
   </section>
   <section id="live-capture" className="editorial-section about-section">
    <EditorialSectionHeading title={t.captureTitle} lead={t.captureIntro}/>
    {steps(t.captureSteps)}
    <div className="about-capture-files"><h3>{t.captureFilesTitle}</h3><ul>{t.captureFiles.map(file=><li key={file.ext}><code>{file.ext}</code><Link href={file.href}>{file.text} <span aria-hidden="true">↗</span></Link></li>)}</ul></div>
    <p className="editorial-callout about-note">{t.captureNote}</p>
   </section>
   <section id="validation" className="editorial-section about-section">
    <span id="principles" className="about-anchor"/>
    <EditorialSectionHeading title={t.principlesTitle}/>
    {terms(t.principles)}
   </section>
   <section id="terminology" className="editorial-section about-section">
    <EditorialSectionHeading title={t.glossaryTitle}/>
    <dl className="about-terms about-glossary">{t.glossary.map(item=><div key={item.title}><dt><code>{item.title}</code></dt><dd>{item.text}</dd></div>)}</dl>
   </section>
   <section id="sources" className="editorial-section about-section about-sources">
    <span id="reproduce" className="about-anchor"/>
    <EditorialSectionHeading title={t.reproduceTitle} lead={t.reproduceText}/>
    <div className="editorial-actions about-actions">
     <Link href="/contribute/" className="editorial-button editorial-button--primary">{t.help} <span aria-hidden="true">→</span></Link>
     <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className="about-inline-action">{t.code} <span aria-hidden="true">↗</span></a>
     <a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer" className="about-inline-action">{t.source} <span aria-hidden="true">↗</span></a>
    </div>
    <p className="about-disclaimer">{t.disclaimer}</p>
   </section>
  </div>
 </article>;
}
