export interface SiteAnalyticsConfig {websiteId: string; scriptUrl: string; domains: string;eventsEnabled?:boolean}

export function siteAnalyticsConfig(env: Record<string, string | undefined>): SiteAnalyticsConfig | null {
  if (env.NODE_ENV !== 'production' || !env.UMAMI_WEBSITE_ID || !env.UMAMI_SCRIPT_URL) return null;
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(env.UMAMI_WEBSITE_ID)) return null;
  try {
    const script = new URL(env.UMAMI_SCRIPT_URL), site = new URL(env.SITE_URL ?? 'https://tof.smilekritik.beer');
    if (script.protocol !== 'https:') return null;
    if(env.UMAMI_ENABLED==='false')return null;
    return {websiteId:env.UMAMI_WEBSITE_ID, scriptUrl:script.href, domains:env.UMAMI_DOMAINS ?? site.hostname,eventsEnabled:env.UMAMI_EVENTS_ENABLED!=='false'};
  } catch {return null;}
}

export function analyticsPath(value: string, origin: string) {
  try {
    const url = new URL(value, origin);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return url.pathname.replace(/^(\/tools\/build\/)\d+(?:\/[^/]+)?\/?$/, '$1profile/')
      .replace(/^(\/tools\/wish\/(?:community|history)\/)[^/]+.*$/,'$1detail/')
      .replace(/\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?=\/|$)/gi,'/detail');
  } catch {return '';}
}

const tools=new Set(['ranking','build','optimizer','multiplier','comp','wish','titan','capture','queue','info']);
const actions=new Set(['button','tab','filter','select','download','search','open','submit','change','success','error','abort','players','gear','role','track','region','slot','verified','sort','page','dataset']);
let rankingSlots=new Set(['all']);
export function registerRankingAnalyticsSlots(values:readonly string[]) {rankingSlots=new Set(['all',...values.filter(value=>/^[a-z]{3,16}$/.test(value)).slice(0,64)]);}
let artCategories=new Set<string>();
export function registerArtAnalyticsCategories(values:readonly string[]) {artCategories=new Set(values);}
const fields:Record<string,RegExp>={board:/^(players|gear)$/,role:/^(dps|healer|tank)$/,track:/^(all|(?:Frost|Volt|Flame|Physical|Altered)(?:-(?:Frost|Volt|Flame|Physical|Altered))?)$/,
  region:/^(all|AP|NA|EU|SA|SEA|KR|TW|PS)$/,sort:/^(grv|grv-asc|cs|cs-asc|aug|aug-asc|name-asc|name-desc|updated|updated-asc)$/,dataset:/^(live|pioneer)$/,source:/^(primary|secondary)$/,status:/^(success|error|abort)$/};
/** Drop every unrecognized property rather than trusting callers to redact identifiers. */
export function analyticsEvent(name:unknown,data:unknown) {
  if(typeof name!=='string'||! /^(?:ranking_(?:mode_change|track_change|region_change|slot_change|filter_change|sort_change|page_change|search|query|query_result|details_open)|tool_(?:interaction|query|query_result)|media_fallback)$/.test(name))return null;
  if(!data||typeof data!=='object'||Array.isArray(data))return null;
  const input=data as Record<string,unknown>,result:Record<string,string|number|boolean>={};
  if(typeof input.tool==='string'&&tools.has(input.tool))result.tool=input.tool;
  if(typeof input.action==='string'&&actions.has(input.action))result.action=input.action;
  if(typeof input.slot==='string'&&rankingSlots.has(input.slot))result.slot=input.slot;
  if(input.section==='arts'){result.section='arts';if(typeof input.category==='string'&&artCategories.has(input.category))result.category=input.category;}
  for(const [key,rule] of Object.entries(fields))if(typeof input[key]==='string'&&rule.test(input[key]))result[key]=input[key];
  for(const key of ['verified','search','fallback'])if(typeof input[key]==='boolean')result[key]=input[key];
  for(const key of ['page','limit','duration_ms'])if(typeof input[key]==='number'&&Number.isFinite(input[key]))result[key]=Math.max(0,Math.min(key==='duration_ms'?600_000:100_000,Math.round(input[key])));
  return {name,data:result};
}

/** Aggregate pageviews and strictly allowlisted tool events, without identity or raw query strings. */
export function analyticsPageview(type: string, payload: Record<string, unknown>, origin: string) {
  if (type !== 'event' || typeof payload.url !== 'string') return false;
  const event=payload.name?analyticsEvent(payload.name,payload.data):null;
  if(payload.name&&!event)return false;
  const path = analyticsPath(payload.url, origin);
  if (!path) return false;
  let referrer = '';
  if (typeof payload.referrer === 'string' && payload.referrer) {
    try {
      const source = new URL(payload.referrer, origin);
      if (['http:', 'https:'].includes(source.protocol)) referrer = source.origin === origin ? source.origin + analyticsPath(source.href, origin) : source.origin;
    } catch { /* invalid referrer is omitted */ }
  }
  return {website:payload.website, hostname:payload.hostname, screen:payload.screen, language:payload.language,
    url:path, referrer, title:path, tag:'tof-hub',...(event??{})};
}

let sent=0,windowStarted=0;
export function trackToolEvent(name:string,data:Record<string,unknown>) {
  if(typeof window==='undefined'||!window.tofHubAnalytics)return;
  if(navigator.doNotTrack==='1'||(navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl)return;
  const event=analyticsEvent(name,data);
  if(!event)return;
  if(Date.now()-windowStarted>60_000){windowStarted=Date.now();sent=0;}
  if(sent>=90)return;
  const tracker=(window as Window&{umami?:{track:(name:string,data:Record<string,unknown>)=>unknown}}).umami;
  if(!tracker)return;
  sent++;
  try {void Promise.resolve(tracker.track(event.name,event.data)).catch(()=>undefined);} catch {/* Analytics never blocks a tool. */}
}

export function toolFromPath(path:string) {
  const match=/^\/tools\/([^/]+)/.exec(path)?.[1];
  return match&&tools.has(match)?match:path.startsWith('/info/')?'info':null;
}
export function rankingAnalyticsQuery(value:string) {
  const url=new URL(value,'https://local.invalid'),params=url.searchParams;
  return {tool:'ranking',board:url.pathname.endsWith('/gear')?'gear':'players',role:params.get('role')??'dps',track:params.get('track')??'all',
    region:params.get('region')??'all',slot:params.get('slot')??'all',verified:params.get('verified')==='1',sort:params.get('sort')??'grv',
    dataset:params.get('dataset')??'live',page:Math.floor(Number(params.get('offset')??0)/Math.max(1,Number(params.get('limit')??100))),limit:Number(params.get('limit')??100),search:params.has('q')};
}
/** One closure per logical operation; callers can reuse it across technical retries. */
export function beginToolQuery(tool:string,properties:Record<string,unknown>={}) {
  const started=Date.now();let finished=false;
  trackToolEvent(tool==='ranking'?'ranking_query':'tool_query',{...properties,tool});
  return (status:'success'|'error'|'abort')=>{if(finished)return;finished=true;trackToolEvent(tool==='ranking'?'ranking_query_result':'tool_query_result',{...properties,tool,status,duration_ms:Date.now()-started});};
}

/** Instrument known tool operations, never payloads, polling, health checks or arbitrary fetches. */
export function installToolQueryAnalytics() {
  const previous=window.fetch;
  const active=new Map<string,{pending:number;ok:boolean;finish:ReturnType<typeof beginToolQuery>}>();
  const wrapped:typeof fetch=async(input,init)=>{
    let url:URL;
    try {url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.origin);} catch {return previous.call(window,input,init);}
    const method=(init?.method??(input instanceof Request?input.method:'GET')).toUpperCase();
    const tool=toolFromPath(location.pathname);
    const read=method==='GET'&&/^\/api\/v1\/(?:wish\/(?:analytics|community)|build\/(?:profiles|catalog)|players)(?:\/|$)/.test(url.pathname);
    const submit=method==='POST'&&/^\/api\/v1\/(?:build\/(?:import(?:\/ranking)?|profiles)|ranking\/inspect|wish\/import\/jobs)\/?$/.test(url.pathname);
    // Ranking read events are emitted after JSON validation by the ranking feature itself.
    if(!tool||url.origin!==location.origin||(!read&&!submit)||active.size>=32)return previous.call(window,input,init);
    const key=method+' '+url.href;
    let operation=active.get(key);
    if(!operation){operation={pending:0,ok:false,finish:beginToolQuery(tool,{action:submit?'submit':'open'})};active.set(key,operation);}
    operation.pending++;
    try {const response=await previous.call(window,input,init);operation.ok||=response.ok;return response;}
    finally {operation.pending--;if(!operation.pending){operation.finish(operation.ok?'success':'error');active.delete(key);}}
  };
  window.fetch=wrapped;
  return()=>{if(window.fetch===wrapped)window.fetch=previous;for(const entry of active.values())entry.finish('abort');active.clear();};
}
