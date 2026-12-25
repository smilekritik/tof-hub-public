import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {computeVersionKey,type ComputeVersion} from './compute-contract';

// Materialization and scoring are covered by version.fingerprint. Include the
// reader, ranking SQL, cache format and response builders independently.
let resultCode:string|undefined;
function resultFingerprint() {
  if(resultCode)return resultCode;
  const root=path.resolve(__dirname,'..');
  const ext=path.extname(__filename);
  const files=readdirSync(root,{recursive:true,encoding:'utf8'})
    .filter(file=>file.endsWith(ext)&&!/(?:\.test|\.spec|\.d)\.[jt]s$/.test(file));
  files.push('../players/player-search'+ext,'../players/test-accounts.service'+ext);
  const hash=createHash('sha256').update('ranking-results-v1');
  for(const file of files.map(f=>f.replaceAll('\\','/')).sort()) {
    hash.update('\0'+file+'\0').update(readFileSync(path.resolve(root,file)));
  }
  resultCode=hash.digest('hex');
  return resultCode;
}

/** Only for persisted board results and warmup progress. RPCs still require the exact release. */
export function rankingResultKey(version:ComputeVersion) {
  return computeVersionKey({...version,release:resultFingerprint()});
}
