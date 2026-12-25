import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {RankingGatewayService} from './ranking-gateway.service';
import {RankingCacheService} from '../cache/ranking-cache.service';
import {COMPUTE_PROTOCOL,type ComputeResponse} from './compute-contract';
vi.mock('../../players/scoring-catalog',()=>({loadScoringCatalog:()=>({allowedStats:{helmet:[]}})}));
const version={consumer:'worker',release:'test',fingerprint:'a'.repeat(64),generation:'a3d96c1f-f0dd-467e-9299-2ed6ff8dbd68',revision:'3',coreRevision:'2',pioneerRevision:'0',completionRevision:'0'};
const query={role:'dps' as const,track:'all',limit:50};
describe('gateway cache and fallback',()=>{
  beforeEach(()=>{vi.stubEnv('RANKING_COMPUTE_ROLE','gateway');vi.stubEnv('APP_RELEASE','test');vi.stubEnv('PROJECTION_CONSUMER_ID','primary');});
  afterEach(()=>vi.unstubAllEnvs());
  function setup() {
    const authority={visibilityRevision:'1',consumer:version.consumer,generation:version.generation,fingerprint:version.fingerprint,coreRevision:'2',pioneerRevision:'0',completionRevision:'0'};
    const reserves=new Map<string,{payload:Uint8Array,visibility:string}>();
    const core={
      $queryRaw:vi.fn(async(sql:TemplateStringsArray,key:string)=>{
        if(sql[0].includes('FROM ranking_reserve'))return reserves.get(key)?.visibility === authority.visibilityRevision
          ? [{payload:reserves.get(key)!.payload,saved_at:new Date('2026-12-20T01:00Z')}] : [];
        return [{...authority}];
      }),
      $executeRaw:vi.fn(async(_sql:TemplateStringsArray,key:string,_fp:string,_rev:string,payload:Uint8Array)=>{
        reserves.set(key,{payload,visibility:authority.visibilityRevision});return 1;
      }),
    };
    const values=new Map<string,string|Buffer>();
    const cache=new RankingCacheService(core as never);
    Object.assign(cache,{isConnected:true,redis:{getBuffer:vi.fn(async(key:string)=>values.has(key)?Buffer.from(values.get(key)!):null),
      set:vi.fn(async(key:string,value:string|Buffer)=>{values.set(key,value);}),info:vi.fn(async()=> 'used_memory:100\r\nmaxmemory:67108864\r\n')}});
    const client={version:vi.fn(async()=>({...version})),compute:vi.fn(async()=>({protocol:COMPUTE_PROTOCOL,board:'players',version,result:{available:true,entries:[],total:1}}))};
    const localVersion={...version,consumer:'primary'};
    const local={enabled:true,expectedFingerprint:version.fingerprint,versionedSnapshot:vi.fn(async(work:(_tx:unknown,v:typeof version)=>unknown)=>work({},localVersion)),revision:vi.fn(async()=>`local:${version.generation}:3:${localVersion.coreRevision}`)};
    const gateway=new RankingGatewayService(cache,client as never,core as never,local as never);
    const fallback=vi.fn(async():Promise<ComputeResponse>=>({protocol:COMPUTE_PROTOCOL,board:'players',version:{...localVersion},result:{available:true,entries:[],total:2}}));
    return {authority,core,cache,client,local,localVersion,gateway,fallback,values,reserves};
  }
  it('hub reads only warm Redis or the visibility-checked reserve, never runs either compute',async()=>{
    const x=setup(), previewQuery={...query,limit:100};
    expect((await x.gateway.readHubPreview([previewQuery])).boards).toEqual({});
    expect(x.client.compute).not.toHaveBeenCalled();
    expect(await x.gateway.warm('players',previewQuery,version)).toEqual({accepted:true});
    expect((await x.gateway.readHubPreview([previewQuery])).boards.all).toMatchObject({rows:[],total:1});
    const boards = vi.spyOn(x.cache,'get');
    expect((await x.gateway.readHubPreview([previewQuery])).boards.all).toMatchObject({rows:[],total:1});
    expect(boards).not.toHaveBeenCalled();
    x.values.clear();
    expect((await x.gateway.readHubPreview([previewQuery])).boards.all).toMatchObject({rows:[],total:1,updating:true,snapshotAt:'2026-12-20T01:00:00.000Z'});
    expect(x.client.compute).toHaveBeenCalledOnce(); expect(x.client.version).not.toHaveBeenCalled();
    expect(x.local.versionedSnapshot).not.toHaveBeenCalled();expect(x.fallback).not.toHaveBeenCalled();
    const read=x.cache.readReserve.bind(x.cache);
    vi.spyOn(x.cache,'readReserve').mockImplementation(async(...args)=>{
      const result=await read(...args); x.authority.visibilityRevision='2'; x.authority.coreRevision='3'; return result;
    });
    await expect(x.gateway.readHubPreview([previewQuery], true)).rejects.toThrow('visibility changed');
    expect((await x.gateway.readHubPreview([previewQuery])).boards).toEqual({});
  });
  it('never returns a previously visible player from the warmed reserve after visibility changes',async()=>{
    const x=setup(),previewQuery={...query,limit:100};
    const row={rank:1,score:42,maxScore:100,track:'all',player:{nickname:'moderation-fixture',uid:null,region:null,serverId:null},gear:[]};
    x.client.compute.mockResolvedValueOnce({protocol:COMPUTE_PROTOCOL,board:'players',version,result:{available:true,entries:[row],total:1}} as never);
    expect(await x.gateway.warm('players',previewQuery,version)).toEqual({accepted:true});
    x.values.clear();
    const saved=await x.gateway.readHubPreview([previewQuery]);
    expect(saved.boards.all).toMatchObject({rows:[row],updating:true});
    const reserve=vi.spyOn(x.cache,'readReserve');
    const redisBoards=vi.spyOn(x.cache,'get');
    expect(await x.gateway.readHubPreview([previewQuery])).toEqual(saved);
    expect(reserve).not.toHaveBeenCalled();
    expect(redisBoards).not.toHaveBeenCalled();
    // The old compact bytes still exist in Redis; their previous visibility key
    // must be unreachable, independently of TTL and the next forced warmup.
    expect(x.values.size).toBeGreaterThan(0);
    x.authority.visibilityRevision='2';x.authority.coreRevision='3';
    expect((await x.gateway.readHubPreview([previewQuery])).boards).toEqual({});
    expect(x.client.compute).toHaveBeenCalledOnce();
    expect(x.local.versionedSnapshot).not.toHaveBeenCalled();
    expect(x.fallback).not.toHaveBeenCalled();
  });
  it('reuses Redis after a site release, while checking the new worker and invalidating on a fresh revision',async()=>{
    const x=setup();
    await x.gateway.read('players',query,x.fallback);
    vi.stubEnv('APP_RELEASE','site-update');
    const next={...version,release:'site-update'};
    x.client.version.mockResolvedValue(next);
    const gateway=new RankingGatewayService(x.cache,x.client as never,x.core as never,x.local as never);
    expect((await gateway.read('players',query,x.fallback))?.total).toBe(1);
    expect(x.client.compute).toHaveBeenCalledOnce();
    const changed={...next,coreRevision:'3'};
    x.authority.coreRevision='3';
    x.client.version.mockResolvedValue(changed);
    x.client.compute.mockResolvedValue({protocol:COMPUTE_PROTOCOL,board:'players',version:changed,result:{available:true,entries:[],total:4}});
    expect((await gateway.read('players',query,x.fallback))?.total).toBe(4);
    expect(x.client.compute).toHaveBeenCalledTimes(2);
  });
  it('serves a HIT without a remote probe, remote calculation or projection query',async()=>{
    const x=setup();
    expect((await x.gateway.read('players',query,x.fallback))?.total).toBe(1);
    expect((await x.gateway.read('players',query,x.fallback))?.total).toBe(1);
    expect(x.client.version).toHaveBeenCalledOnce();expect(x.client.compute).toHaveBeenCalledOnce();
    expect(x.local.versionedSnapshot).not.toHaveBeenCalled();expect(x.fallback).not.toHaveBeenCalled();
  });
  it('never computes on primary when secondary-only mode loses the peer',async()=>{
    vi.stubEnv('RANKING_SECONDARY_ONLY','true');
    const x=setup();x.client.compute.mockResolvedValue(null as never);
    await expect(x.gateway.read('players',query,x.fallback)).rejects.toThrow('Secondary ranking compute is unavailable');
    expect(x.local.versionedSnapshot).not.toHaveBeenCalled();expect(x.fallback).not.toHaveBeenCalled();
  });
  it('keeps serving a validated cache HIT in secondary-only mode without calculating locally',async()=>{
    vi.stubEnv('RANKING_SECONDARY_ONLY','true');
    const x=setup();await x.gateway.read('players',query,x.fallback);x.client.compute.mockResolvedValue(null as never);
    expect((await x.gateway.read('players',query,x.fallback))?.total).toBe(1);
    expect(x.client.compute).toHaveBeenCalledOnce();expect(x.fallback).not.toHaveBeenCalled();
    x.authority.coreRevision='4';
    expect(await x.gateway.read('players',query,x.fallback)).toMatchObject({total:1,updating:true,snapshotAt:'2026-12-20T01:00:00.000Z'});
    expect(x.fallback).not.toHaveBeenCalled();
  });
  it('keeps verified results after Redis loss, isolating all filters and preferring live recovery',async()=>{
    vi.stubEnv('RANKING_SECONDARY_ONLY','true');
    const x=setup(),verified={...query,verified:true};
    expect(await x.gateway.warm('players',verified,version)).toEqual({accepted:true});
    x.values.clear();
    x.client.compute.mockResolvedValue(null as never);
    expect(await x.gateway.read('players',verified,x.fallback)).toMatchObject({updating:true,total:1});
    for(const filter of [{verified:false},{region:'EU'},{dataset:'pioneer' as const},{q:'test'},{offset:50},{role:'tank' as const}]) {
      await expect(x.gateway.read('players',{...verified,...filter},x.fallback)).rejects.toThrow('unavailable');
    }
    await expect(x.gateway.read('gear',verified,x.fallback)).rejects.toThrow('unavailable');
    expect(x.fallback).not.toHaveBeenCalled();
    x.client.compute.mockResolvedValue({protocol:COMPUTE_PROTOCOL,board:'players',version,result:{available:true,entries:[],total:2}});
    expect(await x.gateway.read('players',verified,x.fallback)).toEqual({available:true,entries:[],total:2});
    expect(x.reserves.size).toBe(1);
  });
  it('fills an empty reserve from current Redis without recomputing after migration',async()=>{
    vi.stubEnv('RANKING_SECONDARY_ONLY','true');
    const x=setup(),filtered={...query,track:'Volt',role:'healer' as const,region:'PS',verified:true};
    await x.gateway.read('players',filtered,x.fallback);
    x.reserves.clear();
    x.client.compute.mockResolvedValue(null as never);
    expect(await x.gateway.warm('players',filtered,version)).toEqual({accepted:true});
    expect(x.client.compute).toHaveBeenCalledOnce();
    x.values.clear();
    expect(await x.gateway.read('players',filtered,x.fallback)).toMatchObject({available:true,updating:true,total:1});
  });
  it('does not return a reserve if visibility changes while it is being decoded',async()=>{
    vi.stubEnv('RANKING_SECONDARY_ONLY','true');
    const x=setup();
    await x.gateway.read('players',query,x.fallback);
    x.values.clear(); x.client.compute.mockResolvedValue(null as never);
    const read=x.cache.readReserve.bind(x.cache);
    vi.spyOn(x.cache,'readReserve').mockImplementation(async(...args)=>{
      const result=await read(...args);
      x.authority.visibilityRevision='2'; x.authority.coreRevision='3';
      return result;
    });
    await expect(x.gateway.read('players',query,x.fallback)).rejects.toThrow('visibility changed');
  });
  it('cannot reuse an old source version after an import; requires caught-up fallback',async()=>{
    const x=setup();await x.gateway.read('players',query,x.fallback);x.authority.coreRevision='4';
    await expect(x.gateway.read('players',query,x.fallback)).rejects.toThrow('Local ranking is catching up');
    expect(x.fallback).toHaveBeenCalledWith(expect.objectContaining({coreRevision:'4'}));
    x.localVersion.coreRevision='4';
    expect((await x.gateway.read('players',query,x.fallback))?.total).toBe(2);
  });
  it('does not probe the secondary on a local cache HIT after authoritative failover',async()=>{
    const x=setup();x.authority.consumer='primary';
    await x.gateway.read('players',query,x.fallback);await x.gateway.read('players',query,x.fallback);
    expect(x.client.version).not.toHaveBeenCalled();expect(x.client.compute).not.toHaveBeenCalled();expect(x.fallback).toHaveBeenCalledOnce();
  });
  it('never falls back to primary calculations for a failed background warmup',async()=>{
    const x=setup();x.client.compute.mockResolvedValue(null as never);
    await expect(x.gateway.warm('players',query,version)).rejects.toThrow();
    expect(x.local.versionedSnapshot).not.toHaveBeenCalled();expect(x.fallback).not.toHaveBeenCalled();
  });
  it('invalidates a partial cached snapshot when an import completes without another source change',async()=>{
    const x=setup();await x.gateway.read('players',query,x.fallback);
    x.authority.completionRevision='1';x.localVersion.completionRevision='1';
    expect((await x.gateway.read('players',query,x.fallback))?.total).toBe(2);
    expect(x.fallback).toHaveBeenCalledOnce();
  });
  it('stores an advancing compute response under its actual published version',async()=>{
    const x=setup();x.client.compute.mockResolvedValue({protocol:COMPUTE_PROTOCOL,board:'players',version:{...version,revision:'4'},result:{available:true,entries:[],total:1}});
    await x.gateway.read('players',query,x.fallback);await x.gateway.read('players',query,x.fallback);
    expect(x.client.compute).toHaveBeenCalledOnce();
  });
});
