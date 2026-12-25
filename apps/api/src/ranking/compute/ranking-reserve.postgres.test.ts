// @vitest-environment node
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {Module,type INestApplication} from '@nestjs/common';
import {InspectImportService} from '../inspect-import.service';
import {NestFactory} from '@nestjs/core';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '@prisma/client';
import {Pool} from 'pg';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {RankingCacheService} from '../cache/ranking-cache.service';
import {RankingController} from '../ranking.controller';
import {RankingService} from '../ranking.service';
import {RankingGatewayService} from './ranking-gateway.service';
import type {ComputeVersion} from './compute-contract';

const url=process.env.TOF_HUB_TEST_DATABASE_URL;
describe.skipIf(!url)('public ranking routes with a PostgreSQL reserve',()=>{
  const schema='reserve_test_'+randomUUID().replaceAll('-','');
  const admin=new Pool({connectionString:url}),pool=new Pool({connectionString:url,options:`-c search_path=${schema}`});
  const prisma=new PrismaClient({adapter:new PrismaPg(pool,{schema})});
  const generation=randomUUID(),fingerprint='a'.repeat(64);
  const version:ComputeVersion={consumer:'secondary',generation,fingerprint,coreRevision:'0',revision:'1',release:'test'};
  const params='region=PS&role=healer&track=Volt&limit=100&verified=1';
  let origin:string,app:INestApplication|undefined,online=true,ranking:RankingService;
  @Module({controllers:[RankingController],providers:[
    {provide:RankingService,useFactory:()=>ranking},{provide:InspectImportService,useValue:{}},
  ]}) class TestApp {}
  beforeAll(async()=>{
    vi.stubEnv('RANKING_COMPUTE_ROLE','gateway');
    vi.stubEnv('RANKING_SECONDARY_ONLY','true');
    vi.stubEnv('APP_RELEASE','test');
    vi.stubEnv('PROJECTION_CONSUMER_ID','primary');
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await pool.query(`CREATE TABLE scoring_revisions(id text PRIMARY KEY,fingerprint text,updated_at timestamptz);
      CREATE TABLE players(id int PRIMARY KEY,hidden boolean); INSERT INTO players VALUES (1,false);
      CREATE TABLE ranking_warmup_state(consumer_id text PRIMARY KEY);
      CREATE TABLE projection_serving_state(singleton boolean,consumer_id text);
      INSERT INTO projection_serving_state VALUES(true,'secondary');
      CREATE TABLE core_projection_publications(consumer_id text,generation_id uuid,fingerprint text);`);
    await pool.query('INSERT INTO core_projection_publications VALUES($1,$2,$3)',['secondary',generation,fingerprint]);
    const migrationRoot=resolve(__dirname,'../../../prisma/migrations');
    for(const dir of ['20261127000000_player_ranking_invalidation','20261220000000_ranking_reserve'])
      await pool.query(await readFile(resolve(migrationRoot,dir,'migration.sql'),'utf8'));
    const client={version:async()=>online?{...version}:null,compute:async(board:string)=>online?
      {version:{...version},result:{available:true,total:1,entries:[{marker:board}]}}:null};
    const cache=new RankingCacheService(prisma);
    const gateway=new RankingGatewayService(cache,client as never,prisma,{expectedFingerprint:fingerprint} as never);
    ranking=new RankingService(prisma,null,null,cache,null,gateway);
    app=await NestFactory.create(TestApp,{logger:false,abortOnError:false});
    app.setGlobalPrefix('api/v1'); await app.listen(0,'127.0.0.1'); origin=await app.getUrl();
  });
  afterAll(async()=>{
    try {await app?.close(); await prisma.$disconnect(); await pool.end();}
    finally {await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await admin.end();vi.unstubAllEnvs();}
  });
  const read=(board:string,qs=params)=>fetch(`${origin}/api/v1/ranking/${board}?${qs}`);
  it('survives score changes and outages, but never substitutes another board or a hidden/deleted player',async()=>{
    for(const board of ['players','gear']){
      const response=await read(board);
      expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({available:true,total:1,entries:[{marker:board}]});
    }
    online=false;
    await pool.query("INSERT INTO scoring_revisions VALUES('ranking:players','1',now())");
    for(const board of ['players','gear']){
      const response=await read(board);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({entries:[{marker:board}],updating:true,snapshotAt:expect.any(String)});
      for(const [from,to] of [['verified=1','verified=0'],['PS','EU'],['healer','tank'],['Volt','Frost'],['limit=100','limit=100&offset=100']])
        expect((await read(board,params.replace(from,to))).status).toBe(503);
    }
    const tx=await pool.connect();
    try {await tx.query('BEGIN');await tx.query('UPDATE players SET hidden=true');await tx.query('ROLLBACK');}
    finally {tx.release();}
    expect((await read('players')).status).toBe(200);
    await pool.query('UPDATE players SET hidden=true');
    for(const board of ['players','gear'])expect((await read(board)).status).toBe(503);
    await pool.query('UPDATE players SET hidden=false');
    online=true;version.coreRevision='3';
    expect((await read('players')).status).toBe(200);
    online=false;
    await pool.query("UPDATE ranking_reserve SET saved_at=now()-interval '8 days'");
    expect((await read('players')).status).toBe(503);
    online=true;expect((await read('players')).status).toBe(200);online=false;
    const cache=new RankingCacheService(prisma);
    await cache.pruneReserve();
    expect((await pool.query('SELECT board_key FROM ranking_reserve')).rows).toHaveLength(1);
    expect((await read('players')).status).toBe(200);
    await pool.query('DELETE FROM players');
    expect((await read('players')).status).toBe(503);
    await cache.pruneReserve();
    expect((await pool.query('SELECT board_key FROM ranking_reserve')).rows).toHaveLength(0);
  });
});
