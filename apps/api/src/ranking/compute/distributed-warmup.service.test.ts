import {afterEach,expect,it,vi} from 'vitest';
import {DistributedWarmupService} from './distributed-warmup.service';

afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();vi.useRealTimers();});

function setup() {
  vi.stubEnv('PROJECTION_CONSUMER_ID','worker');
  vi.stubEnv('RANKING_NIGHTLY_WARMUP_ENABLED','true');
  vi.stubEnv('RANKING_WARMUP_BATCH','4');
  const warm=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('accepted');
  const state={revision:null,cursor:0,retry_indices:[],last_daily:null,completed_revision:null,pass_day:null};
  const core={
    $queryRaw:vi.fn(async()=>[state]),
    $executeRaw:vi.fn(async(sql:TemplateStringsArray,...values:unknown[])=>{
      if(sql[0].includes('SET revision=')){
        const [revision,cursor,retry_indices,pass_day,done]=values;
        Object.assign(state,{revision,cursor,retry_indices,pass_day,last_daily:done?pass_day:state.last_daily,
          completed_revision:done?revision:state.completed_revision});
      }
      return 1;
    }),
  };
  const service=new DistributedWarmupService({warm} as never,core as never,{enabled:true} as never);
  Object.assign(service,{
    idle:async()=>true,version:async()=>({revision:'1'}),
    targets:()=>[{track:'all'},{track:'all',verified:true},{board:'gear',track:'all'}],
  });
  return {service,state,warm};
}

it('keeps a completed pass across releases until the data changes',async()=>{
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
  const {service,warm}=setup();
  const snapshot={release:'first',revision:'1'};
  Object.assign(service,{version:async()=>snapshot});
  warm.mockReset().mockResolvedValue('accepted');
  await service['tick']();
  expect(warm).toHaveBeenCalledTimes(3);
  snapshot.release='second';
  await service['tick']();
  expect(warm).toHaveBeenCalledTimes(3);
  snapshot.revision='2';
  await service['tick']();
  expect(warm).toHaveBeenCalledTimes(6);
});

it('restarts at the first board at the 03:01 UTC boundary despite a permanent failure',async()=>{
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-20T03:00:59Z'));
  const {service,state,warm}=setup();
  warm.mockReset().mockImplementation(async(_board,query)=>query.verified?'unavailable':'accepted');
  await service['tick']();
  expect(state).toMatchObject({cursor:3,retry_indices:[1],pass_day:'2026-12-19'});
  await service['tick']();
  expect(warm).toHaveBeenCalledTimes(4);
  vi.setSystemTime(new Date('2026-12-20T03:01:00Z'));
  await service['tick']();
  expect(warm.mock.calls.slice(4)).toEqual(warm.mock.calls.slice(0,3));
  expect(state).toMatchObject({cursor:3,retry_indices:[1],pass_day:'2026-12-20',last_daily:null});
});

it('continues past a failed target and marks the day complete only after its retry',async()=>{
  const {service,state,warm}=setup();
  await service['tick']();
  expect(warm).toHaveBeenCalledTimes(3);
  expect(state).toMatchObject({cursor:3,retry_indices:[0],last_daily:null});
  await service['tick']();
  expect(warm).toHaveBeenCalledTimes(4);
  expect(warm.mock.calls[3]).toEqual(warm.mock.calls[0]);
  expect(state).toMatchObject({cursor:0,retry_indices:[],last_daily:expect.any(String)});
});
