import {setTimeout as pause} from 'node:timers/promises';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '@prisma/client';
import type {PoolClient} from 'pg';
import {createPrismaPool} from '../../database/prisma-pool';
import {loadScoringCatalog} from '../../players/scoring-catalog';
import {ProjectionEngine} from './projection-engine';
import {ProjectionBudget} from './projection-budget';
import {projectionConfig,projectionFingerprint} from './projection-config';
import {projectionWatchdog} from './projection-watchdog';

const PROCESS_LOCK=734926;

/** Separate process: a scoring failure cannot crash an HTTP worker. */
async function main() {
  const mode=process.argv[2]??'run';
  if(mode==='protocol'){console.log(JSON.stringify({protocol:'tof-projection-v1',processLock:PROCESS_LOCK}));return;}
  if(!['run','once','status','discard','fingerprint'].includes(mode))throw new Error('Expected run, once, status, fingerprint or discard <generation>');
  if(mode==='fingerprint') {
    const catalog=loadScoringCatalog();
    if(!catalog)throw new Error('Generated scoring catalog is missing');
    console.log(JSON.stringify({fingerprint:projectionFingerprint(catalog)}));return;
  }
  const config=projectionConfig(),catalog=loadScoringCatalog();
  if(!catalog)throw new Error('Generated scoring catalog is missing');
  const localPool=createPrismaPool(config.localUrl,{max:3,connectionTimeoutMillis:5_000,statement_timeout:60_000});
  // statement_timeout bounds work on Core, not the wait for a lost reply.
  const primaryPool=createPrismaPool(config.primaryUrl,{max:1,connectionTimeoutMillis:3_000,statement_timeout:5_000,
    query_timeout:10_000,keepAlive:true,keepAliveInitialDelayMillis:10_000});
  localPool.on('error',()=>console.error('Projection local database connection failed'));
  primaryPool.on('error',()=>console.error('Projection acknowledgement connection failed'));
  const local=new PrismaClient({adapter:new PrismaPg(localPool)}),primary=new PrismaClient({adapter:new PrismaPg(primaryPool)});
  const watchdog=mode==='run'?projectionWatchdog(stage=>{
    console.error('Projection stalled for 180s, exiting for restart',stage);
    // Do not wait for potentially stuck pool shutdown. Disconnecting releases
    // the process lock. Docker restarts the same consumer from durable progress.
    process.exit(1);
  }):undefined;
  const engine=new ProjectionEngine(local,primary,config.consumerId,catalog,projectionFingerprint(catalog),watchdog?.progress);
  const budget=new ProjectionBudget(local,config.diskPath,config.minimumFreeBytes,config.maximumSchemaBytes);
  const stop=new AbortController();
  const shutdown=()=>stop.abort();
  process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
  let lock:PoolClient|undefined,ownsLock=false,lockLost=false,lastMaintenance=0,lastError=0;
  try {
    if(mode==='status') {console.log(JSON.stringify(await engine.status()));return;}
    lock=await localPool.connect();
    lock.on('error',()=>{lockLost=true;shutdown();});
    // 734923–734925 belong to notification delivery/preferences/import archives.
    if(!(await lock.query('SELECT pg_try_advisory_lock($1) AS locked',[PROCESS_LOCK])).rows[0].locked)throw new Error('Another local projection worker is running');
    ownsLock=true;
    if(mode==='discard') {
      await engine.discardUnfinished(process.argv[3]??'');
      console.log('Unfinished generation retired for bounded cleanup');return;
    }
    do {
      try {
        // Verify ownership before each batch; a disconnected session releases
        // its lock, and this process must never continue alongside its successor.
        watchdog?.enter('lock');
        await lock.query('SELECT 1');
        if(stop.signal.aborted)break;
        if(config.replicaContract) {
          watchdog?.enter('replica');
          const [source]=await local.$queryRaw<{ready:boolean;contract:string}[]>`SELECT ready,contract FROM tof_replication.readiness()`;
          if(!source?.ready||source.contract!==config.replicaContract) {
            await engine.heartbeat('paused','ReplicaNotReady');
            if(mode==='once')throw new Error('The local source replica is not ready');
            await pause(5_000,undefined,{signal:stop.signal}).catch(()=>{});
            continue;
          }
        }
        watchdog?.enter('cleanup');
        await engine.cleanupRetired();
        if(Date.now()-lastMaintenance>10_000) {
          await engine.cleanupReceipts();
          try {
            watchdog?.enter('acknowledgements');
            await engine.flushAcknowledgements();
            watchdog?.enter('announce');
            await engine.announceActive();
            if(config.cleanupCore)await engine.cleanupOutbox();
          } catch {
            // A private network outage leaves local receipts pending. Source
            // publication and generation activation use only the local database.
            if(Date.now()-lastError>60_000){console.error('Projection acknowledgements are pending');lastError=Date.now();}
          }
          lastMaintenance=Date.now();
        }
        watchdog?.enter('retirement');
        if(await engine.retirementBlocksTarget()) {
          await engine.heartbeat('running');
          if(mode==='once')throw new Error('Retired generation cleanup precedes allocation');
          await pause(config.pauseMs,undefined,{signal:stop.signal}).catch(()=>{});continue;
        }
        watchdog?.enter('budget');
        await budget.check();
        watchdog?.enter('batch');
        const progress=await engine.tick({events:config.events,scan:config.scan});
        if(progress.activated)await engine.announceActive().catch(()=>{});
        watchdog?.enter('reconcile');
        await engine.reconcile(1);
        watchdog?.enter('heartbeat');
        await engine.heartbeat('running');
        if(mode==='once'||progress.activated)console.log(JSON.stringify(progress));
      } catch(error) {
        if(mode==='once')throw error;
        watchdog?.enter('pause');
        await engine.heartbeat('paused',error instanceof Error?error.name:'ProjectionError').catch(()=>{});
        if(Date.now()-lastError>60_000) {
          console.error('Projection batch paused',error instanceof Error?error.name:'ProjectionError');lastError=Date.now();
        }
        await pause(5_000,undefined,{signal:stop.signal}).catch(()=>{});
      }
      if(mode==='once')break;
      await pause(config.pauseMs,undefined,{signal:stop.signal}).catch(()=>{});
    } while(!stop.signal.aborted);
  } finally {
    watchdog?.enter('shutdown');
    if(lock) {
      if(ownsLock&&!lockLost)await engine.heartbeat('stopped').catch(()=>{});
      await lock.query('SELECT pg_advisory_unlock($1)',[PROCESS_LOCK]).catch(()=>{});lock.release();
    }
    process.removeListener('SIGTERM',shutdown);process.removeListener('SIGINT',shutdown);
    await Promise.allSettled([local.$disconnect(),primary.$disconnect()]);
    await Promise.allSettled([localPool.end(),primaryPool.end()]);
    watchdog?.close();
  }
}
main().catch(error=>{console.error('Projection worker stopped',error instanceof Error?error.name:'ProjectionError');process.exitCode=1;});
