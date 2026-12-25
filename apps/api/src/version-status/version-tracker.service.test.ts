import {afterEach, expect, it, vi} from 'vitest';
import {VersionTrackerService} from './version-tracker.service';
import type {TrackedBranch, VersionTracker} from '@tof-hub/contracts';
const now = new Date('2026-01-01T00:00:00Z');
const branch = (id: string): TrackedBranch => ({id,label:id,branch:id,sourceUrl:'https://fixture.test/version',version:'archive',changedAt:now.toISOString(),checkedAt:now.toISOString(),attemptedAt:now.toISOString(),error:false,history:[]});
function fixture() {
  const source: VersionTracker = {schemaVersion:1,mode:'archive',branches:[branch('one'),branch('missing')]};
  const row = {id:'one',version:'live-1',resourceBranch:'one',sourceUrl:'https://fixture.test/version',launcherVersion:null,changedAt:now,checkedAt:now,attemptedAt:now,error:false,events:[]};
  const prisma = {gameVersionBranch:{findMany:vi.fn(async()=>[{...row}])}};
  const tracker = new VersionTrackerService(prisma as never);
  Object.assign(tracker,{seed:source});
  return {tracker,prisma,row};
}
afterEach(()=>vi.useRealTimers());
it('coalesces simultaneous reads, uses only current database observations, expires after 30 seconds', async()=>{
  vi.useFakeTimers();vi.setSystemTime(now);
  const {tracker,prisma}=fixture();const a=tracker.getTracker(),b=tracker.getTracker();expect(a).toBe(b);
  const result=await a;expect(result.branches[0].version).toBe('live-1');
  expect(result.branches[1]).toMatchObject({version:null,checkedAt:null,changedAt:null,attemptedAt:null,history:[],error:true});
  expect(await tracker.getTracker()).toEqual(result);expect(prisma.gameVersionBranch.findMany).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(30_001);await tracker.getTracker();expect(prisma.gameVersionBranch.findMany).toHaveBeenCalledTimes(2);
});
it('invalidates and preloads after a real monitor pass, including a failed branch check', async()=>{
  const {tracker,prisma,row}=fixture();
  expect((await tracker.getTracker()).branches[0].version).toBe('live-1');
  vi.spyOn(tracker as any,'initialize').mockResolvedValue(undefined);
  vi.spyOn(tracker,'checkBranch').mockImplementation(async source => {if(source.id==='one'){row.version='live-2';row.error=true;}});
  await tracker.tick();
  expect((await tracker.getTracker()).branches[0]).toMatchObject({version:'live-2',error:true});
  expect(prisma.gameVersionBranch.findMany).toHaveBeenCalledTimes(2);
});
it('does not republish an earlier pending read after scan invalidation',async()=>{
  const {tracker,prisma,row}=fixture();let finish:(data:any[])=>void=()=>{};
  prisma.gameVersionBranch.findMany.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=tracker.getTracker();
  vi.spyOn(tracker as any,'initialize').mockResolvedValue(undefined);
  vi.spyOn(tracker,'checkBranch').mockImplementation(async()=>{row.version='live-2';});
  await tracker.tick();finish([{...row,version:'live-1'}]);
  expect((await pending).branches[0].version).toBe('live-2');
  expect((await tracker.getTracker()).branches[0].version).toBe('live-2');
  expect(prisma.gameVersionBranch.findMany).toHaveBeenCalledTimes(2);
});
