'use client';

import React, { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { EditorialHeader } from '@tof-hub/ui';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { EXPORTER_DOWNLOAD_URL, GITHUB_ISSUES_URL } from '@/lib/project-links';
import { CONTRIBUTE_COPY } from '@/app/contribute/contribute-copy';
import styles from './contribute.module.css';

type Workflow = 'corrections' | 'regular' | 'multype';
const WORKFLOWS: Workflow[] = ['corrections', 'regular', 'multype'];
const FEEDBACK_HREF = '/feedback/';
const SCANNER_HREF = 'https://github.com/smilekritik/Tower-of-fantasy-exporter-scanner';

function initialWorkflow(): Workflow {
  if (typeof window === 'undefined') return 'corrections';
  const hash = window.location.hash.toLowerCase();
  return hash === '#regular' ? 'regular' : hash === '#multype' ? 'multype' : 'corrections';
}
function Arrow(){return <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M4 12 12 4M5 4h7v7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
function FeedbackMark(){return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none"><path d="M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5h-9l-5 3.75v-3.75H4A1.5 1.5 0 0 1 2.5 16V6A1.5 1.5 0 0 1 4 4.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M7 9h10M7 13h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>}
function GitHubMark(){return <svg viewBox="0 0 16 16" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>}
function ExternalLink({href,children,primary=false}:{href:string;children:ReactNode;primary?:boolean}){return <a href={href} target="_blank" rel="noopener noreferrer" className={`editorial-button${primary?' editorial-button--primary':''}`}>{children}<Arrow/></a>}
function FeedbackLink({children,primary=true}:{children:ReactNode;primary?:boolean}){return <Link href={FEEDBACK_HREF} className={`editorial-button${primary?' editorial-button--primary':''}`}>{children}</Link>}

export function ContributeView(){
 const {locale}=useI18n(),t=CONTRIBUTE_COPY[locale]||CONTRIBUTE_COPY.en;
 const [active,setActive]=useState<Workflow>('corrections');
 const [copied,setCopied]=useState<{key:string;ok:boolean}|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),tabRefs=useRef<Partial<Record<Workflow,HTMLButtonElement|null>>>({});
 const sync=useCallback(()=>setActive(initialWorkflow()),[]);
 useEffect(()=>{sync();window.addEventListener('hashchange',sync);window.addEventListener('popstate',sync);return()=>{window.removeEventListener('hashchange',sync);window.removeEventListener('popstate',sync);if(timer.current)clearTimeout(timer.current)}},[sync]);
 function select(id:Workflow){setActive(id);setCopied(null);if(typeof window!=='undefined')window.history.replaceState(null,'','#'+id)}
 function keyNav(e:KeyboardEvent<HTMLButtonElement>,id:Workflow){const i=WORKFLOWS.indexOf(id),index=({ArrowLeft:(i+2)%3,ArrowUp:(i+2)%3,ArrowRight:(i+1)%3,ArrowDown:(i+1)%3,Home:0,End:2} as Record<string,number>)[e.key];if(index===undefined)return;e.preventDefault();const next=WORKFLOWS[index];select(next);tabRefs.current[next]?.focus()}
 async function copy(text:string,key:string){let ok=false;try{await navigator.clipboard.writeText(text);ok=true}catch{const focus=document.activeElement as HTMLElement|null;const area=document.createElement('textarea');area.value=text;area.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0';document.body.appendChild(area);area.select();try{ok=document.execCommand('copy')}catch{}finally{area.remove();focus?.focus({preventScroll:true})}}if(timer.current)clearTimeout(timer.current);setCopied({key,ok});timer.current=setTimeout(()=>setCopied(null),2500)}
 const codeLine=(value:string,key:string,label?:string)=><div className={styles.codeWrap}><div className={`editorial-code ${styles.code}`}><code>{label&&<span className="editorial-code__label">{label}</span>}{value}</code><button type="button" className={`editorial-copy ${styles.copy}`} onClick={()=>void copy(value,key)} aria-label={label?`${t.copy}: ${label}`:undefined}>{copied?.key===key&&copied.ok?t.copied:t.copy}</button></div><div role="status" className={styles.copyMessage} data-copy-failed={copied?.key===key&&!copied.ok}>{copied?.key===key?(copied.ok?t.copied:t.copyFailed):''}</div></div>;
 const tabs=[{id:'corrections' as const,label:t.reportTab},{id:'regular' as const,label:t.tabRegular},{id:'multype' as const,label:t.tabMultype}];
 const contact=(message:string)=><div className={styles.contact}><h3>{message}</h3><p>{t.transferDesc}</p><div className={styles.actions}><FeedbackLink>{t.channelFeedbackButton}</FeedbackLink><ExternalLink href={GITHUB_ISSUES_URL}>{t.submitButton}</ExternalLink></div></div>;
 return <div className={`editorial-page editorial-layout ${styles.page}`}>
  <EditorialHeader title={t.heroTitle} description={t.subtitle}/>
  <div role="tablist" aria-label={t.tabsAria} className={`editorial-tabs ${styles.tabs}`}>
   {tabs.map(({id,label})=><button type="button" key={id} role="tab" ref={el=>{tabRefs.current[id]=el}} id={`contribute-${id}-tab`} aria-controls={id} aria-selected={active===id} tabIndex={active===id?0:-1} className={`editorial-tab ${styles.tab}`} onClick={()=>select(id)} onKeyDown={e=>keyNav(e,id)}>{label}</button>)}
  </div>
  {active==='corrections'&&<section id="corrections" aria-labelledby="contribute-corrections-tab" role="tabpanel" className={`editorial-panel ${styles.content}`}>
    <h2>{t.correctionsTitle}</h2>
    <p className={styles.lead}>{t.reportIntro}</p>
    <div className={styles.channels} aria-label={t.correctionsTitle}>
     <div className={styles.channel} data-channel="feedback"><span className={styles.channelIcon}><FeedbackMark/></span><div className={styles.channelInfo}><h3>{t.channelFeedbackTitle}</h3><p>{t.noAccount}</p></div><FeedbackLink>{t.channelFeedbackButton}</FeedbackLink></div>
     <div className={styles.channel} data-channel="github"><span className={styles.channelIcon}><GitHubMark/></span><div className={styles.channelInfo}><h3>{t.channelGithubTitle}</h3><p>{t.githubAccount}</p></div><ExternalLink href={GITHUB_ISSUES_URL}>{t.submitButton}</ExternalLink></div>
    </div>
    <div className={styles.checklist} aria-labelledby="contribute-checklist">
      <h3 id="contribute-checklist">{t.checklistTitle}</h3>
      <ul>{[t.pageUrl,t.version,t.evidence,t.identity,t.expected].map(item=><li key={item}>{item}</li>)}</ul>
    </div>
    <details className={styles.guidance}><summary>{t.moreGuidance}</summary>
      <p>{t.feedbackHow}</p>
      {[[t.guidance1Q,t.statsGuidance],[t.guidance2Q,t.itemGuidance],[t.guidance3Q,t.bossGuidance]].map(([q,a])=><div key={q}><h3>{q}</h3><p>{a}</p></div>)}
    </details>
   </section>}
  {active==='regular'&&<section id="regular" aria-labelledby="contribute-regular-tab" role="tabpanel" className={`editorial-panel ${styles.content}`}>
    <h2>{t.regularTitle}</h2><p className={styles.lead}>{t.updateNeeds}</p>
    {EXPORTER_DOWNLOAD_URL?<div className={styles.availability}><ExternalLink href={EXPORTER_DOWNLOAD_URL} primary>{t.exporterDownload}</ExternalLink></div>:<p className={styles.availability} data-pending="true">{t.noExporter}</p>}
    <ol className={`editorial-steps ${styles.steps}`}>
     <li><div><h3>{t.regularStep1Title}</h3><p>{t.regularStep1}</p></div></li>
     <li><div><h3>{t.regularStep2Title}</h3><p>{t.regularStep2}</p>{codeLine('.\\'+t.regularStep2Code,'regular')}</div></li>
     <li><div><h3>{t.releaseTitle}</h3><p>{t.regularStep3}</p>{codeLine('.\\ToFExporter.exe --zip','zip',t.zipLabel)}{codeLine('.\\ToFExporter.exe --full','full',t.fullLabel)}</div></li>
    </ol>{contact(t.transfer)}
   </section>}
  {active==='multype'&&<section id="multype" aria-labelledby="contribute-multype-tab" role="tabpanel" className={`editorial-panel ${styles.content}`}>
    <h2>{t.multypeTitle}</h2><p className={styles.lead}>{t.scanNeeds} <Link href="/datamine/multype/">Multype</Link>.</p>
    <ol className={`editorial-steps ${styles.steps}`}>
     <li><div><h3>{t.multypeStep1Title}</h3><p>{t.scanExport.split(/(FModel|UnrealExporter)/).map((part,i)=>part==='FModel'?<a key={i} href="https://fmodel.app/" target="_blank" rel="noopener noreferrer">FModel</a>:part==='UnrealExporter'?<a key={i} href="https://github.com/luk-gg/UnrealExporter" target="_blank" rel="noopener noreferrer">UnrealExporter</a>:part)}</p>{t.multypeAesKey ? codeLine(t.multypeAesKey,'aes',t.aesLabel) : null}</div></li>
     <li><div><h3>{t.multypeStep2Title}</h3><p>{t.multypeStep2Desc}</p><div className={styles.actions}><ExternalLink href={SCANNER_HREF}>{t.multypeStep2Link}</ExternalLink></div></div></li>
     <li><div><h3>{t.multypeStep3Title}</h3><p>{t.scanRun}</p>{codeLine('directory = r"D:\\Tower of Fantasy\\Exports"','scan-path',t.scanPath)}{codeLine('python main_scanning_files.py','scanner',t.scanCommand)}</div></li>
     <li><div><h3>{t.multypeStep4Title}</h3><p>{t.scanFiles}</p></div></li>
    </ol>{contact(t.scanOutput)}
  </section>}
 </div>
}
