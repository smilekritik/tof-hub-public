'use client';
import React from 'react';
import {EditorialHeader} from '@tof-hub/ui';
import {PRIVACY_COPY} from '@/app/privacy/privacy-copy';
import {GITHUB_ISSUES_URL} from '@/lib/project-links';
import {useI18n} from '@/lib/i18n';
import {localeText} from '@/lib/i18n/text';
import styles from './privacy.module.css';
import reviewedCopy from './privacy-reviewed-copy.json';

export function PrivacyView(){
 const {locale}=useI18n();
 const t=PRIVACY_COPY[locale]||PRIVACY_COPY.en;
 const translations:Record<string,{analytics:string,build:string,wish:string}>=reviewedCopy;
 const reviewed=translations[locale.startsWith('zh-')?'zh-CN':locale]||translations.en;
 const glance=[
  {key:'device',title:t.glanceDeviceTitle,items:t.glanceDevice},
  {key:'server',title:t.glanceServerTitle,items:t.glanceServer},
 ];
 const inventory=[
  {id:'privacy-preferences',title:t.invCookiesTitle,text:t.invCookiesDesc},
  {id:'privacy-analytics',title:t.invAnalyticsTitle,text:t.invAnalyticsDesc},
  {id:'privacy-errors',title:t.invLogsTitle,text:t.invLogsDesc},
 ];
 const links=[
  ['privacy-import',t.invSessionTitle],...inventory.map(({id,title})=>[id,title]),
  ['privacy-external',t.secExternalTitle],['privacy-independence',t.secSummaryTitle],
  ['privacy-contact',t.secContactTitle],
 ];
 // Move the original public-visibility sentence into the server summary without
 // replacing or adding policy wording. If a translation doesn't use this
 // punctuation, retain the complete original paragraph as plain text.
 const end=t.invSessionDesc.lastIndexOf('. ');
 const emphasis=(locale==='en'||locale==='ru')&&end>0&&end+2<t.invSessionDesc.length;
 const visibility=emphasis?t.invSessionDesc.slice(end+2):'';
 const importDetails=emphasis?t.invSessionDesc.slice(0,end+1):t.invSessionDesc;
 const onPage=localeText(locale)('On this page','На этой странице');

 return <article className={'editorial-page editorial-layout '+styles.privacy}>
  <EditorialHeader title={t.heroTitle} description={t.heroSubtitle}>
   <p className={styles.updated}>{t.lastUpdated}</p>
  </EditorialHeader>

  <section className={styles.overview} aria-labelledby="privacy-overview">
   <h2 id="privacy-overview" className={styles.overviewHeading}>{t.glanceTitle}</h2>
   <div className={styles.comparison}>
    {glance.map(({key,title,items})=><div key={key} className={styles.column} data-glance={key}>
     <h3>{title}</h3>
     <ul>{items.map((item,index)=><React.Fragment key={item}><li>{item}</li>{key==='server'&&index===0&&visibility&&<li className={styles.visibility}><strong>{visibility}</strong></li>}</React.Fragment>)}</ul>
    </div>)}
   </div>
  </section>

  <section aria-labelledby="privacy-inventory" className={styles.document}>
   <div className={styles.reading}>
    <h2 id="privacy-inventory" className={styles.sectionTitle}>{t.secInventoryTitle}</h2>
    <section className={styles.import} aria-labelledby="privacy-import">
     <h3 id="privacy-import">{t.invSessionTitle}</h3>
     <p>{importDetails}</p>
     <p>{reviewed.build}</p>
     <p>{reviewed.wish}</p>
    </section>
    {inventory.map(({id,title,text})=><section key={id} className={styles.entry} aria-labelledby={id}>
     <h3 id={id}>{title}</h3>
     <p>{text}</p>{id==="privacy-analytics"&&<p>{reviewed.analytics}</p>}
    </section>)}
    <section className={styles.secondary} aria-labelledby="privacy-external">
     <h2 id="privacy-external">{t.secExternalTitle}</h2>
     <p>{t.externalDesc}</p>
    </section>
    <section className={styles.secondary} aria-labelledby="privacy-independence">
     <h2 id="privacy-independence">{t.secSummaryTitle}</h2>
     <p>{t.summaryIntro}</p>
    </section>
    <section className={styles.contact} aria-labelledby="privacy-contact">
     <h2 id="privacy-contact">{t.secContactTitle}</h2>
     <p>{t.contactDesc}</p>
     <a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer" className="editorial-button editorial-button--primary">
      {t.contactButton} <span aria-hidden="true">↗</span>
     </a>
    </section>
   </div>
   <nav className={styles.contents} aria-labelledby="privacy-contents-heading">
    <h2 id="privacy-contents-heading">{onPage}</h2>
    <ul>{links.map(([id,label])=><li key={id}><a href={'#'+id}>{label}</a></li>)}</ul>
   </nav>
  </section>
 </article>
}
