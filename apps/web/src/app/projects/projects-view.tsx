'use client';
import React from 'react';
import {EditorialHeader, EditorialSectionHeading} from '@tof-hub/ui';
import {localizedUi,createLocaleCopies} from '@tof-hub/i18n';
import {useI18n} from '@/lib/i18n';
import {GITHUB_REPO_URL} from '@/lib/project-links';
import {PROJECTS_DATA} from './projects-data';
import icons from './resource-icons.json';
import reviewed from './resource-reviewed-copy.json';
import styles from './projects.module.css';

const descriptions:Record<string,{en:string,ru:string}>=reviewed.descriptions;
const groupTitles:Record<string,{en:string,ru:string}>=reviewed.titles;
const COPY=createLocaleCopies({
 en:{title:'Tower of Fantasy resources',intro:'A curated directory of community databases, wikis, maps, spreadsheets and calculators that pair well with ToF Hub.',external:'opens in a new tab',disclaimer:'All external projects belong to their respective creators. Links are provided for community convenience.',externalNote:'External links open in a new tab.',
 types:{Web:'Database',Wiki:'Wiki',Tool:'Tool',Sheet:'Spreadsheet',Code:'Source code',Social:'Social',Community:'Community',Video:'Video'}},
 ru:{title:'Ресурсы по Tower of Fantasy',intro:'Подборка баз данных, вики, карт, таблиц и калькуляторов сообщества, которые хорошо дополняют ToF Hub.',external:'откроется в новой вкладке',disclaimer:'Все сторонние проекты принадлежат их создателям. Ссылки предоставлены для удобства сообщества.',externalNote:'Внешние ссылки открываются в новой вкладке.',
 types:{Web:'База данных',Wiki:'Вики',Tool:'Инструмент',Sheet:'Таблица',Code:'Исходный код',Social:'Соцсеть',Community:'Сообщество',Video:'Видео'}}});

// Visual directory metadata only: real site icon URLs are preserved in the
// local allowlist manifest, not requested from other websites by the browser.
const iconByHost:Record<string,string>={
 'toweroffantasy.info':'index','toweroffantasy.fandom.com':'wiki',
 'tower-of-fantasy-map.hotgames.gg':'map','toweroffantasytools.com':'tools',
 'docs.google.com':'sheets','tof-odougubako.raindrop.jp':'toolbox','github.com':'github',
 'x.com':'x','reddit.com':'reddit','space.bilibili.com':'bilibili',
};
function getIcon(url:string){
 const key=url===GITHUB_REPO_URL?'hub':iconByHost[new URL(url).hostname.replace(/^www\./,'')];
 return icons.find(x=>x.id===key&&x.file);
}
// Unbranded semantic category shapes for headings and missing site icons.
function CategoryIcon({kind}:{kind:string}){
 const paths:Record<string,React.ReactNode>={
  wikis:<><path d="M12 5.5C9.5 3.9 6.2 4.1 3 5.1v14.2c3.2-1 6.5-1.2 9 .4 2.5-1.6 5.8-1.4 9-.4V5.1c-3.2-1-6.5-1.2-9 .4Z"/><path d="M12 5.5v14.2"/></>,
  calculators:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2m4 0h2m-8 4h2m4 0h2m-8 3h8"/></>,
  author:<><path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16"/></>,
  official:<><circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7m7-7a5 5 0 0 1 0 7M5 5a10 10 0 0 0 0 14m14-14a10 10 0 0 1 0 14"/></>,
  external:<><path d="M13 5h6v6m0-6-9 9"/><path d="M10 5H5v14h14v-5"/></>,
 };
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]||paths.external}</svg>
}
function ResourceDescription({text}:{text:string}){
 // Emphasize source-backed language/version caveats. Only reviewed descriptions override the source copy.
 const pattern=/(game versions up to 3\.0|версий игры до 3\.0|Older-version reference|Справочник по старым версиям|version 4\.0|версии 4\.0|English wiki|Англоязычная вики|Japanese raid guides|Японские гайды по рейдам|standard server|обычного сервера|WARP|in English|на английском)/gi;
 return <p className={styles.description}>{text.split(pattern).map((part,i)=>i%2?<strong className={styles.caveat} key={i}>{part}</strong>:part)}</p>;
}
export function ProjectsView(){
 const {locale}=useI18n();
 const t=localizedUi(COPY,locale)||COPY.en;
 return <div className={'editorial-page editorial-layout '+styles.directory}>
  <EditorialHeader title={t.title} description={t.intro}/>
  <div className={styles.groups}>
   {PROJECTS_DATA.map(category=><section key={category.id} id={category.id} aria-labelledby={category.id+'-heading'} className={styles.group} data-author={category.id==='author'||undefined}>
     <div className={styles.groupHeading}>
       <EditorialSectionHeading title={localizedUi(groupTitles[category.id]||category.title,locale)} id={category.id+'-heading'}/>
     </div>
     <ul className={styles.links}>
      {category.resources.map(item=>{
       const icon=getIcon(item.url),domain=new URL(item.url).hostname.replace(/^www\./,'');
       return <li key={item.url}>
        <a className={styles.link} href={item.url} target="_blank" rel="noopener noreferrer" aria-label={item.name+' ('+t.external+')'}>
         <div aria-hidden="true" className={styles.iconFrame} data-icon-kind={icon?'verified':'fallback'} data-site-icon={icon?.id||'generic'}>
          {icon?.file?<img src={'/resource-icons/'+icon.file} alt="" width="32" height="32" decoding="async"/>:<CategoryIcon kind={item.type==='Wiki'?'wikis':category.id}/>}
         </div>
         <div className={styles.identity}>
          <h3>{item.name}</h3>

         </div>
         <ResourceDescription text={localizedUi(descriptions[item.url]||item.description,locale)}/>
         <div className={styles.meta}><span className={styles.type}>{t.types[item.type as keyof typeof t.types]||item.type}</span><span className={styles.sep} aria-hidden="true">·</span><span className={styles.domain} title={item.displayUrl}>{domain}</span></div>
         <span aria-hidden="true" className={styles.arrow}>↗</span>
        </a>
       </li>})}
     </ul>
   </section>)}
  </div>
  <div className={styles.disclaimer}><p>{t.disclaimer}</p><p><span aria-hidden="true">↗</span> {t.externalNote}</p></div>
 </div>
}
