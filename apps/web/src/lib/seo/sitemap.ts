import { getSiteOrigin } from './index';
import { PUBLIC_ROUTES } from './routes';
import { isCanonicalEntityPath } from './entity-identity';
import {loadServerGameData} from '@/lib/game-data-server';

const sections=['core','info','items','datamine'] as const;
type Section=typeof sections[number];
const publicRoutes=new Set(PUBLIC_ROUTES);
const xmlHeader='<?xml version="1.0" encoding="UTF-8"?>';
const xmlns='http://www.sitemaps.org/schemas/sitemap/0.9';
const escapeXml=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]!));
const xml=(body:string)=>new Response(xmlHeader+body,{headers:{'Content-Type':'application/xml; charset=utf-8'}});

export function canonicalSitemapSections(origin:string, paths:unknown) {
  const groups:Record<Section,Set<string>>={core:new Set(),info:new Set(),items:new Set(),datamine:new Set()};
  for(const route of PUBLIC_ROUTES)groups.core.add(origin+route);
  for(const path of Array.isArray(paths)?paths:[]){
    if(typeof path!=='string'||!path.startsWith('/')||path.startsWith('//'))continue;
    let url:URL;
    try {url=new URL(path,origin);} catch {continue;}
    // Only known public, entity-specific canonical paths from the generated index
    // are eligible. Do not expose unknown routes or arbitrary filtered URLs.
    if(url.origin!==origin||url.hash||!publicRoutes.has(url.pathname)||!isCanonicalEntityPath(url.pathname,url.searchParams))continue;
    const section:Section=url.pathname==='/datamine/items/'?'items':url.pathname.startsWith('/info/')?'info':'datamine';
    groups[section].add(url.href);
  }
  return groups;
}

async function loadSitemaps() {
  const origin=getSiteOrigin();
  const manifest=await loadServerGameData<{schemaVersion:number;paths:string[]}|null>('', 'link-preview-paths', {throwOnNotFound:false});
  return {origin,groups:canonicalSitemapSections(origin,manifest?.schemaVersion===1?manifest.paths:[])};
}

/** The legacy /sitemap.xml URL remains the entrypoint advertised by robots.txt. */
export async function sitemapIndexResponse() {
  const {origin,groups}=await loadSitemaps();
  const body=sections.filter(section=>groups[section].size)
    .map(section=>'<sitemap><loc>'+escapeXml(origin+'/sitemap/'+section+'.xml')+'</loc></sitemap>').join('');
  return xml('<sitemapindex xmlns="'+xmlns+'">'+body+'</sitemapindex>');
}

export async function sitemapSectionResponse(filename:string) {
  const section=sections.find(value=>filename===value+'.xml');
  if(!section)return new Response(null,{status:404});
  const {groups}=await loadSitemaps();
  // Never invent lastModified from request time. The source index has no modification timestamps.
  const body=[...groups[section]].map(url=>'<url><loc>'+escapeXml(url)+'</loc></url>').join('');
  return xml('<urlset xmlns="'+xmlns+'">'+body+'</urlset>');
}
