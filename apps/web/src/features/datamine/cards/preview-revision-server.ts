import 'server-only';
import {statSync} from 'node:fs';
import {FALLBACK_LOCALE,type Locale} from '@tof-hub/i18n';
import {getServerGameDataRoot,resolveServerDatasetPath,resolveServerManifestPath} from '@/lib/game-data-server/config';

function stamp(file:string){
  try {const stat=statSync(file);return `${stat.mtimeMs}:${stat.size}`;}
  catch {return 'missing';}
}

/** Server-only cache identity. A new exporter release or independent Multype scan invalidates
 * compact projections without parsing the release manifest or the full game-data files. */
export function dataminePreviewServerKey(publicKey:string,multypeLocale?:Locale):string{
  const root=getServerGameDataRoot();
  const parts=[root,stamp(resolveServerManifestPath(root)),stamp(resolveServerDatasetPath('','hub-summary',root))];
  if(multypeLocale){
    // The independently versioned scan can be refreshed without a game-wide release.
    for(const locale of new Set([multypeLocale,FALLBACK_LOCALE])){
      parts.push(stamp(resolveServerDatasetPath(locale,'runtime/multype',root)),stamp(resolveServerDatasetPath(locale,'multype',root)));
    }
  }
  return JSON.stringify(parts)+'\0'+publicKey;
}

/** Superseded compact values cannot consume cache space until the TTL expires. */
export function forgetPreviousPreviewRevision<T>(entries:Map<string,T>,key:string,publicKey:string){
  const suffix='\0'+publicKey;
  for(const old of entries.keys())if(old!==key&&old.endsWith(suffix))entries.delete(old);
}