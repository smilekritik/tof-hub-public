import type {TrackedBranch} from '@tof-hub/contracts';

// Synthetic observations exercise source validation and the history dialog
// without publishing a live version-monitor snapshot. No fixture URL is fetched.
type History = TrackedBranch['history'];
function branchFixture(id:string,label:string,branch:string,count:number,dayIndex=-1,launcher=false):TrackedBranch {
  const checkedAt='2024-02-08T10:00:00Z';
  const history:History=Array.from({length:count},(_,i)=>{
    const day=i===dayIndex;
    const observedAt='2024-02-'+String(8-i).padStart(2,'0')+(day?'T00:00:00Z':'T09:00:00Z');
    const olderBranch=launcher&&i>=3;
    return {id:'fixture-'+id+'-'+i,version:'9.0.'+(count-i),observedAt,precision:day?'day':'instant',
      origin:day?'legacy':'monitor',resourceBranch:olderBranch?'QA_ARCHIVE':branch,
      launcherVersion:launcher&&!olderBranch?'0.0.0.0001':null};
  });
  return {id,label,branch,sourceUrl:'https://htkrydpatch1.wmupd.com/clientRes/'+branch+'/Version/Windows/config.xml',
    version:history[0]!.version,checkedAt,attemptedAt:checkedAt,changedAt:history[0]!.observedAt,error:false,
    launcherVersion:launcher?'0.0.0.0001':null,history};
}

export const historyFixtures:TrackedBranch[]=[
  branchFixture('live-global','Global Live','QA_LIVE',8),
  branchFixture('global','Global Pioneer','QA_PIONEER',4,2),
  branchFixture('cn','China CBT','QA_CBT',6,-1,true),
];
