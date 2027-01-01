import {randomUUID} from 'node:crypto';
import {Prisma,type PrismaClient} from '@prisma/client';
import type {ScoringCatalog} from '../../players/scoring-catalog';
import {CoreProjectionOutbox,type ProjectionAcknowledgement} from './core-projection-outbox';
import {LocalProjectionWriter} from './local-projection-writer';
import {computeProjection,ProjectionSourceChanged,ProjectionSourceReader,type ProjectionEvent} from './projection-source';

export interface LocalGeneration {id:string;scoringFingerprint:string;state:'building'|'active'|'retired';scanAfter:string|null;scanComplete:boolean}
const generationColumns=Prisma.sql`id,scoring_fingerprint AS "scoringFingerprint",state,scan_after AS "scanAfter",scan_complete AS "scanComplete"`;

/** One serial, restartable worker per local database. Source writes remain on Core. */
export class ProjectionEngine {
  private readonly source:ProjectionSourceReader;
  private readonly writer:LocalProjectionWriter;
  private readonly outbox:CoreProjectionOutbox;
  private interactiveIds:string[]=[];
  private priorityCheckedAt=0;
  private priorityBatches=0;
  constructor(private readonly local:PrismaClient,primary:PrismaClient,private readonly consumerId:string,
    private readonly catalog:ScoringCatalog,private readonly fingerprint:string,
    private readonly onProgress?:()=>void) {
    if(!/^[a-z][a-z0-9_-]{0,63}$/.test(consumerId))throw new Error('Invalid projection consumer ID');
    this.source=new ProjectionSourceReader(local);this.writer=new LocalProjectionWriter(local,consumerId);this.outbox=new CoreProjectionOutbox(primary);
  }
  async target():Promise<LocalGeneration> {
    return this.local.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(734922)`;
      const consumers=await tx.$queryRaw<{id:string}[]>`SELECT id FROM projection_consumers WHERE id=${this.consumerId}`;
      if(!consumers.length)throw new Error('Projection consumer is not registered in this Core snapshot');
      const [building]=await tx.$queryRaw<LocalGeneration[]>(Prisma.sql`SELECT ${generationColumns} FROM ranking.generations WHERE state='building'`);
      if(building) {
        if(building.scoringFingerprint!==this.fingerprint)throw new Error('An incompatible unfinished generation requires operator reconciliation');
        return building;
      }
      const [active]=await tx.$queryRaw<LocalGeneration[]>(Prisma.sql`SELECT ${generationColumns} FROM ranking.generations WHERE state='active'`);
      if(active?.scoringFingerprint===this.fingerprint)return active;
      const [retired]=await tx.$queryRaw<{exists:boolean}[]>`SELECT EXISTS(SELECT 1 FROM ranking.generations WHERE state='retired') AS exists`;
      if(retired.exists)throw new Error('Clean retired generation before allocating another full projection');
      const [created]=await tx.$queryRaw<LocalGeneration[]>(Prisma.sql`INSERT INTO ranking.generations(id,scoring_fingerprint,state)
        VALUES (${randomUUID()}::uuid,${this.fingerprint},'building') RETURNING ${generationColumns}`);
      return created;
    });
  }
  async retirementBlocksTarget() {
    const [row]=await this.local.$queryRaw<{blocked:boolean}[]>`SELECT
      EXISTS(SELECT 1 FROM ranking.generations WHERE state='retired')
      AND NOT EXISTS(SELECT 1 FROM ranking.generations WHERE state='building')
      AND NOT EXISTS(SELECT 1 FROM ranking.generations WHERE state='active' AND scoring_fingerprint=${this.fingerprint}) AS blocked`;
    return row.blocked;
  }
  private async project(generation:LocalGeneration,playerId:string,event?:ProjectionEvent) {
    for(let attempt=0;attempt<3;attempt++) {
      try {
        const source=await this.source.read(playerId,event);
        const computed=await computeProjection(source,this.catalog);
        await this.writer.publish(generation.id,this.fingerprint,computed,event);
        this.onProgress?.();
        await this.local.$executeRaw`DELETE FROM ranking.failures WHERE generation=${generation.id}::uuid AND player_id=${playerId}::uuid`;
        return true;
      } catch(error) {
        if(error instanceof ProjectionSourceChanged)continue;
        // Store only the error class: parser/SQL messages may contain source values.
        const description=error instanceof Error?error.name:'ProjectionError';
        await this.local.$executeRaw`INSERT INTO ranking.failures(generation,player_id,retry_at,error)
          VALUES (${generation.id}::uuid,${playerId}::uuid,clock_timestamp()+interval '10 seconds',${description.slice(0,128)})
          ON CONFLICT(generation,player_id) DO UPDATE SET attempts=ranking.failures.attempts+1,
            retry_at=clock_timestamp()+make_interval(secs=>least(300,10*ranking.failures.attempts)),error=EXCLUDED.error`;
        return false;
      }
    }
    return false;
  }
  async tick({events=1,scan=1}:{events?:number;scan?:number}={}) {
    for(const limit of [events,scan])if(!Number.isSafeInteger(limit)||limit<1||limit>20)throw new Error('Invalid projection batch');
    const generation=await this.target();let applied=0,scanned=0;
    if(Date.now()-this.priorityCheckedAt>=1000) {
      this.priorityCheckedAt=Date.now();
      try {this.interactiveIds=await this.outbox.interactiveEvents();}catch {this.interactiveIds=[];}
    }
    const fields=Prisma.sql`e.id,e.player_id AS "playerId",e.source_epoch AS "sourceEpoch",e.source_revision AS "sourceRevision",e.kind`;
    const eligible=Prisma.sql`NOT EXISTS(SELECT 1 FROM ranking.applied_events r WHERE r.event_id=e.id AND r.generation=${generation.id}::uuid)
      AND NOT EXISTS(SELECT 1 FROM ranking.failures f WHERE f.generation=${generation.id}::uuid AND f.player_id=e.player_id::uuid AND f.retry_at>clock_timestamp())
      `;
    // Reserve every fourth batch for the oldest bulk event. Priority uses UUID
    // lookups first, avoiding a CASE sort over the entire retained outbox.
    let pending:ProjectionEvent[]=[];
    if(this.interactiveIds.length&&++this.priorityBatches%4!==0) {
      pending=await this.local.$queryRaw<ProjectionEvent[]>(Prisma.sql`SELECT ${fields} FROM core_projection_events e
        WHERE e.id IN (${Prisma.join(this.interactiveIds.map(id=>Prisma.sql`${id}::uuid`))}) AND ${eligible}
        ORDER BY e.sequence LIMIT ${events}`);
    }
    if(!pending.length)pending=await this.local.$queryRaw<ProjectionEvent[]>(Prisma.sql`SELECT ${fields} FROM core_projection_events e
      WHERE ${eligible} ORDER BY e.sequence LIMIT ${events}`);
    // No sequence watermark: a smaller sequence may commit after this batch.
    for(const event of pending)if(await this.project(generation,event.playerId,event))applied++;
    if(generation.state==='building'&&!generation.scanComplete) {
      const players=await this.local.$queryRaw<{id:string}[]>`SELECT id FROM players
        WHERE (${generation.scanAfter}::text IS NULL OR id>${generation.scanAfter}::text) ORDER BY id LIMIT ${scan}`;
      for(const player of players) {
        // Reconciliation and the activation coverage barrier retain failed or
        // changing players; the scan itself can continue past one bad profile.
        await this.project(generation,player.id);
        await this.local.$executeRaw`UPDATE ranking.generations SET scan_after=${player.id} WHERE id=${generation.id}::uuid AND state='building'`;
        scanned++;
      }
      if(!players.length)await this.local.$executeRaw`UPDATE ranking.generations SET scan_complete=true WHERE id=${generation.id}::uuid AND state='building'`;
    }
    const activated=await this.activate(generation.id);
    return {generation:generation.id,applied,scanned,activated};
  }
  async flushAcknowledgements(limit=20) {
    const receipts=await this.local.$queryRaw<ProjectionAcknowledgement[]>`SELECT event_id AS "eventId",consumer_id AS "consumerId",
      generation,player_id::text AS "playerId",source_epoch AS epoch,source_revision AS revision,deleted,outcome
      FROM ranking.applied_events WHERE NOT acknowledged AND consumer_id=${this.consumerId} ORDER BY committed_at LIMIT ${limit}`;
    let done=0;
    for(const receipt of receipts) {
      // Local publication committed before this independent authoritative call.
      // A lost acknowledgement repeats the same receipt, never the source write.
      await this.outbox.acknowledge(receipt);
      await this.local.$executeRaw`UPDATE ranking.applied_events SET acknowledged=true WHERE event_id=${receipt.eventId}::uuid
        AND generation=${receipt.generation}::uuid AND source_epoch=${receipt.epoch}::uuid AND source_revision=${receipt.revision}`;
      this.onProgress?.();
      done++;
    }
    return done;
  }
  async announceActive() {
    const [row]=await this.local.$queryRaw<{id:string;fingerprint:string}[]>`SELECT g.id,g.scoring_fingerprint AS fingerprint
      FROM ranking.generations g JOIN ranking.control c ON c.singleton AND c.active_generation=g.id WHERE g.state='active'`;
    // This authoritative call occurs after the local activation transaction.
    // Only the bound receipt login may refresh its own consumer's announcement.
    await this.outbox.announce(row?.id??null,row?.fingerprint??null);
  }
  async activate(id:string) {
    return this.local.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(734922)`;
      const [generation]=await tx.$queryRaw<LocalGeneration[]>(Prisma.sql`SELECT ${generationColumns} FROM ranking.generations WHERE id=${id}::uuid FOR UPDATE`);
      if(!generation||generation.state!=='building'||!generation.scanComplete||generation.scoringFingerprint!==this.fingerprint)return false;
      const [coverage]=await tx.$queryRaw<{missing:boolean;orphaned:boolean;pending:boolean}[]>`
        SELECT EXISTS(SELECT 1 FROM player_import_versions v WHERE NOT EXISTS(SELECT 1 FROM ranking.player_versions r
          WHERE r.generation=${id}::uuid AND r.player_id=v.player_id::uuid AND r.source_epoch=v.epoch AND r.source_revision=v.source_revision AND NOT r.deleted)) AS missing,
        EXISTS(SELECT 1 FROM ranking.player_versions r WHERE r.generation=${id}::uuid AND NOT r.deleted
          AND NOT EXISTS(SELECT 1 FROM players p WHERE p.id=r.player_id::text)) AS orphaned,
        EXISTS(SELECT 1 FROM core_projection_events e WHERE NOT EXISTS(SELECT 1 FROM ranking.applied_events r
          WHERE r.event_id=e.id AND r.generation=${id}::uuid)) AS pending`;
      if(coverage.missing||coverage.orphaned||coverage.pending)return false;
      await tx.$executeRaw`UPDATE ranking.generations SET state='retired' WHERE state='active'`;
      await tx.$executeRaw`UPDATE ranking.generations SET state='active',activated_at=clock_timestamp() WHERE id=${id}::uuid`;
      await tx.$executeRaw`UPDATE ranking.control SET active_generation=${id}::uuid,revision=revision+1 WHERE singleton`;
      return true;
    },{timeout:30_000,maxWait:15_000});
  }
  async reconcile(limit=1) {
    const generation=await this.target();
    const rows=await this.local.$queryRaw<{id:string}[]>`SELECT v.player_id AS id FROM player_import_versions v
      LEFT JOIN ranking.player_versions r ON r.generation=${generation.id}::uuid AND r.player_id=v.player_id::uuid
      WHERE (r.player_id IS NULL OR r.source_epoch<>v.epoch OR r.source_revision<>v.source_revision OR r.deleted)
      AND NOT EXISTS(SELECT 1 FROM ranking.failures f WHERE f.generation=${generation.id}::uuid AND f.player_id=v.player_id::uuid AND f.retry_at>clock_timestamp())
      ORDER BY v.player_id LIMIT ${limit}`;
    const orphaned=await this.local.$queryRaw<{id:string}[]>`SELECT r.player_id::text AS id FROM ranking.player_versions r
      WHERE r.generation=${generation.id}::uuid AND NOT r.deleted AND NOT EXISTS(SELECT 1 FROM players p WHERE p.id=r.player_id::text)
      AND NOT EXISTS(SELECT 1 FROM ranking.failures f WHERE f.generation=r.generation AND f.player_id=r.player_id AND f.retry_at>clock_timestamp())
      ORDER BY r.player_id LIMIT ${limit}`;
    let done=0;for(const row of [...rows,...orphaned])if(await this.project(generation,row.id))done++;
    return done;
  }
  cleanupOutbox(limit=500){return this.outbox.cleanup(limit);}
  async heartbeat(state:'running'|'paused'|'stopped',error:string|null=null) {
    await this.local.$executeRaw`INSERT INTO ranking.worker_status(consumer_id,fingerprint,state,error)
      VALUES (${this.consumerId},${this.fingerprint},${state},${error?.slice(0,128)??null})
      ON CONFLICT(consumer_id) DO UPDATE SET fingerprint=EXCLUDED.fingerprint,state=EXCLUDED.state,
        heartbeat_at=clock_timestamp(),error=EXCLUDED.error`;
    if(state!=='stopped')this.onProgress?.();
  }
  async discardUnfinished(id:string) {
    if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('Invalid generation ID');
    return this.local.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(734922)`;
      const [occupied]=await tx.$queryRaw<{exists:boolean}[]>`SELECT EXISTS(SELECT 1 FROM ranking.generations WHERE state='retired') AS exists`;
      if(occupied.exists)throw new Error('Finish retired generation cleanup first');
      const count=await tx.$executeRaw`UPDATE ranking.generations SET state='retired' WHERE id=${id}::uuid AND state='building'`;
      if(count!==1)throw new Error('Only an unfinished generation can be discarded');
    });
  }
  /** One player's rows per transaction; never cascade an entire old generation. */
  async cleanupRetired(limit=1) {
    if(!Number.isSafeInteger(limit)||limit<1||limit>20)throw new Error('Invalid retirement batch');
    return this.local.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(734922)`;
      const [retired]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM ranking.generations WHERE state='retired' ORDER BY created_at LIMIT 1 FOR UPDATE`;
      if(!retired)return 0;
      const rows=await tx.$queryRaw<{id:string}[]>`SELECT player_id::text AS id FROM ranking.player_versions WHERE generation=${retired.id}::uuid ORDER BY player_id LIMIT ${limit}`;
      for(const row of rows) {
        await this.writer.removePlayer(tx,retired.id,row.id);
        await tx.$executeRaw`DELETE FROM ranking.player_versions WHERE generation=${retired.id}::uuid AND player_id=${row.id}::uuid`;
      }
      await tx.$executeRaw`DELETE FROM ranking.applied_events WHERE generation=${retired.id}::uuid AND event_id IN
        (SELECT event_id FROM ranking.applied_events WHERE generation=${retired.id}::uuid AND acknowledged LIMIT 500)`;
      await tx.$executeRaw`DELETE FROM ranking.generations WHERE id=${retired.id}::uuid
        AND NOT EXISTS(SELECT 1 FROM ranking.player_versions WHERE generation=${retired.id}::uuid)
        AND NOT EXISTS(SELECT 1 FROM ranking.applied_events WHERE generation=${retired.id}::uuid)`;
      return rows.length;
    },{timeout:30_000,maxWait:15_000});
  }
  async cleanupReceipts() {
    return this.local.$executeRaw`DELETE FROM ranking.applied_events WHERE event_id IN
      (SELECT r.event_id FROM ranking.applied_events r WHERE r.acknowledged
      AND NOT EXISTS(SELECT 1 FROM core_projection_events e WHERE e.id=r.event_id) LIMIT 500)`;
  }
  async status() {
    const generations=await this.local.$queryRaw`SELECT g.id,g.state,g.scoring_fingerprint AS "scoringFingerprint",g.scan_after AS "scanAfter",g.scan_complete AS "scanComplete",
      g.activated_at AS "activatedAt",(SELECT count(*)::int FROM ranking.player_versions r WHERE r.generation=g.id AND NOT r.deleted) AS players,
      (SELECT count(*)::int FROM ranking.failures f WHERE f.generation=g.id) AS failures,
      (SELECT count(*)::int FROM ranking.applied_events e WHERE e.generation=g.id AND NOT e.acknowledged) AS "pendingAcknowledgements"
      FROM ranking.generations g ORDER BY g.created_at`;
    const workers=await this.local.$queryRaw`SELECT consumer_id AS "consumerId",fingerprint,state,heartbeat_at AS "heartbeatAt",error FROM ranking.worker_status`;
    return {generations,workers};
  }
}
