import type {PreviewEntity, PreviewManifest} from './routes';

const selectors: Record<string, string[]> = {
  '/info/simulacra/':['char'], '/info/matrices/':['suit'], '/info/relics/':['relic'],
  '/info/pets/':['pet','module'], '/info/food/':['item','dish','potion'],
  '/info/cosmetics/':['outfit','id'], '/info/arts/':['art','id'],
  '/datamine/items/':['item'], '/datamine/fce/':['boss'], '/datamine/oow/':['mob','floor','s','season'],
  '/datamine/bygone/':['floor'],
};
const editionRoutes = new Set(['/info/simulacra/','/info/relics/','/info/pets/','/info/food/',
  '/datamine/items/','/datamine/fce/','/datamine/oow/','/datamine/bygone/']);

type Edition = 'standard' | 'mmo';
const lower = (value: string) => value ? value.toLowerCase() : null;
const exactString = (value: string) => value || null;
const positiveInt = (value: string) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value)>0 ? String(Number(value)) : null;
const edition = (value: string): Edition | null => {
  const mode = value.toLowerCase();
  return mode === 'mmo' ? 'mmo' : mode === 'gacha' || mode === 'standard' ? 'standard' : null;
};

/** Missing selectors are distinct from malformed or contradictory selectors. */
function parameter<T extends string>(params: URLSearchParams, keys: string[], normalize: (value: string)=>T|null) {
  const supplied=keys.flatMap(key=>params.getAll(key));
  if(!supplied.length)return {valid:true,value:null as T|null};
  const values=supplied.map(normalize);
  return {valid:values.every(value=>value!==null&&value===values[0]),value:values[0]};
}

function canonicalSelector(pathname: string, selector: string) {
  if (selector === 'id') return pathname === '/info/arts/' ? 'art' : 'outfit';
  if (selector === 'dish' || selector === 'potion') return 'item';
  return selector === 'season' ? 's' : selector;
}
function candidateEdition(pathname:string, candidate:URL) {
  const value=candidate.searchParams.get('server') || candidate.searchParams.get('mode');
  // Bygone's established Standard canonical links deliberately omit mode.
  return value ? edition(value) : pathname === '/datamine/bygone/' ? 'standard' : null;
}

export function hasEntitySelection(pathname:string, params:URLSearchParams) {
  return selectors[pathname]?.some(key=>params.get(key)) ?? false;
}

/** Resolve only a real generated identity; changing a filter never creates a new entity. */
export function resolvePreviewEntity(pathname:string, url:URL, entities:PreviewEntity[], defaults?:PreviewManifest['defaultSeasons']) {
  const params=url.searchParams;
  const selector=selectors[pathname]?.find(key=>params.get(key));
  if(!selector)return;
  const key=canonicalSelector(pathname,selector);
  const oow=pathname==='/datamine/oow/', bygone=pathname==='/datamine/bygone/';
  const supplied=selectors[pathname].filter(name=>params.has(name));
  if(!oow&&supplied.some(name=>canonicalSelector(pathname,name)!==key))return;
  const requested=parameter(params,supplied.filter(name=>canonicalSelector(pathname,name)===key),
    key==='floor'||key==='s'?positiveInt:lower);
  if(!requested.valid||!requested.value)return;

  const mode=editionRoutes.has(pathname)?parameter(params,['server','mode'],edition):{valid:true,value:null};
  if(!mode.valid)return;
  // These encounters explicitly default to Standard, independent of shared IDs.
  const requestedMode=mode.value || (oow||bygone?'standard':null);
  const season=oow?parameter(params,['s','season'],positiveInt):{valid:true,value:null};
  const floor=oow?parameter(params,['floor'],positiveInt):{valid:true,value:null};
  const mmoSeason=bygone?parameter(params,['season'],exactString):{valid:true,value:null};
  if(!season.valid||!floor.valid||!mmoSeason.valid)return;
  if(bygone&&mmoSeason.value&&requestedMode!=='mmo')return;

  const candidateRows=entities.flatMap(entity=>{
    if(!entity.path.startsWith(pathname+'?'))return [];
    const candidate=new URL(entity.path,url);
    return candidate.pathname===pathname?[{entity,candidate}]:[];
  });
  const existingSeasons=oow?candidateRows.filter(({candidate})=>candidateEdition(pathname,candidate)===requestedMode)
    .map(({candidate})=>Number(candidate.searchParams.get('s'))).filter(value=>Number.isSafeInteger(value)&&value>0):[];
  // Generated current seasons follow the data; old indexes without defaults remain usable.
  const contextualSeason=oow?(season.value || (requestedMode&&defaults?.oow?.[requestedMode]) ||
    (existingSeasons.length?String(Math.max(...existingSeasons)):null)):null;
  if(oow&&!contextualSeason)return;

  const view=pathname==='/info/food/'?parameter(params,['view'],lower):{valid:true,value:null};
  const aliasView=selector==='dish'?'dishes':selector==='potion'?'potions':null;
  if(!view.valid||view.value&&aliasView&&view.value!==aliasView)return;
  const requestedView=view.value||aliasView;
  const category=pathname==='/info/cosmetics/'?parameter(params,['type'],lower):{valid:true,value:null};
  if(!category.valid)return;

  const matches=candidateRows.flatMap(({entity,candidate})=>{
    const candidateKey=selectors[pathname].find(name=>candidate.searchParams.get(name));
    if(candidateKey!==key)return [];
    const id=candidate.searchParams.get(key)?.toLowerCase();
    const direct=id===requested.value;
    if(!direct&&!entity.aliases?.some(alias=>alias.toLowerCase()===requested.value))return [];
    const candidateMode=candidateEdition(pathname,candidate);
    // Pet modules are a shared dataset, unlike edition-specific pets.
    const sharedModule=pathname==='/info/pets/'&&key==='module'&&!candidateMode;
    if(requestedMode&&candidateMode!==requestedMode&&!sharedModule)return [];
    if(oow&&(candidate.searchParams.get('s')!==contextualSeason||
        floor.value&&candidate.searchParams.get('floor')!==floor.value))return [];
    if(bygone&&candidateMode==='mmo'){
      const candidateSeason=candidate.searchParams.get('season');
      if(mmoSeason.value){
        if((candidateSeason??defaults?.bygoneMmo)!==mmoSeason.value)return [];
      }else if(candidateSeason)return []; // omitted season means the latest edition's season
    }
    if(requestedView&&candidate.searchParams.get('view')!==requestedView)return [];
    if(category.value&&candidate.searchParams.get('type')!==category.value)return [];
    return [{entity,candidate,direct,candidateMode}];
  });
  // An ambiguous old monster alias is not a unique canonical identity. Real explicit
  // occurrence keys take precedence; an alias plus a valid floor can disambiguate it.
  if(oow&&key==='mob'){
    const direct=matches.filter(row=>row.direct);
    const eligible=direct.length?direct:matches;
    return eligible.length===1?eligible[0].entity:undefined;
  }
  const rankSeason=(candidate:URL)=>Number(candidate.searchParams.get('boss')?.match(/^s(\d+)-/)?.[1]||0);
  return matches.sort((a,b)=>Number(b.direct)-Number(a.direct)||
    Number(b.candidateMode==='standard')-Number(a.candidateMode==='standard')||
    rankSeason(b.candidate)-rankSeason(a.candidate))[0]?.entity;
}


/** Validate the generated path shape independently of catalog loading or query filters. */
export function isCanonicalEntityPath(pathname:string, params:URLSearchParams) {
  const shapes:Record<string,string[][]>={
    '/info/simulacra/':[['server','char']], '/info/matrices/':[['suit']], '/info/relics/':[['server','relic']],
    '/info/pets/':[['server','pet'],['category','module']], '/info/food/':[['server','view','item']],
    '/info/cosmetics/':[['type','outfit']], '/info/arts/':[['art']],
    '/datamine/items/':[['mode','item']], '/datamine/fce/':[['mode','boss']],
    '/datamine/oow/':[['mode','s'],['mode','s','floor'],['mode','s','floor','mob']],
    '/datamine/bygone/':[['floor'],['mode','floor'],['mode','season','floor']],
  };
  const keys=[...params.keys()];
  if(!shapes[pathname]?.some(shape=>shape.length===keys.length&&shape.every(key=>params.getAll(key).length===1&&Boolean(params.get(key)))))return false;
  const mode=params.get('server')||params.get('mode');
  if(mode&&!edition(mode))return false;
  if(pathname==='/datamine/bygone/'&&params.has('mode')&&mode!=='mmo')return false;
  for(const key of ['s','floor'])if(params.has(key)&&positiveInt(params.get(key)!)!==params.get(key))return false;
  return true;
}
