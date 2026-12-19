// @vitest-environment node
import {randomBytes,randomUUID} from 'node:crypto';
import {Prisma,PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {describe,expect,it} from 'vitest';
import {createPrismaPool} from '../database/prisma-pool';
import {withJobUnit} from '../database/job-unit';
import {CoreProjectionOutbox} from '../ranking/projection/core-projection-outbox';
import {PrismaQueueStore} from './job-queue.store';

const url=process.env.TOF_HUB_TEST_DATABASE_URL;
describe.skipIf(!url)('projection-aware queue completion on disposable PostgreSQL',()=>{
  it('retains accepted work until a fresh serving generation covers every event, without blocking the next import',async()=>{
    if(!/\/[a-z0-9_]+_test(?:\?|$)/.test(url!))throw new Error('Disposable *_test database required');
    const suffix=randomUUID().replaceAll('-',''),fingerprint='a'.repeat(64),consumer='completion_'+suffix;
    const appRole='completion_app_'+suffix,receiptRole='completion_ack_'+suffix,password=randomBytes(24).toString('hex');
    const ident=(name:string)=>Prisma.raw('"'+name+'"');
    const connect=(role?:string)=>{const parsed=new URL(url!);if(role){parsed.username=role;parsed.password=password;}
      const pool=createPrismaPool(parsed.toString(),{max:2});return {pool,client:new PrismaClient({adapter:new PrismaPg(pool)})};};
    const owner=connect(),app=connect(appRole),receipt=connect(receiptRole),db=owner.client;
    const jobs:string[]=[],events:string[]=[];let priorConsumer='primary',rolesCreated=false;
    try {
      const [state]=await db.$queryRaw<{consumerId:string}[]>`SELECT consumer_id AS "consumerId" FROM projection_serving_state WHERE singleton`;
      priorConsumer=state.consumerId;
      for(const role of [appRole,receiptRole])await db.$executeRaw(Prisma.sql`CREATE ROLE ${ident(role)} LOGIN PASSWORD ${Prisma.raw("'"+password+"'")}`);
      rolesCreated=true;
      await db.$executeRaw(Prisma.sql`GRANT USAGE ON SCHEMA public TO ${ident(appRole)},${ident(receiptRole)}`);
      await db.$executeRaw(Prisma.sql`GRANT SELECT,INSERT,UPDATE,DELETE ON queue_jobs,queue_job_payload_chunks,queue_job_units,queue_job_controls,queue_projection_requirements TO ${ident(appRole)}`);
      await db.$executeRaw(Prisma.sql`GRANT SELECT ON queue_runtime_policy,queue_worker_controls,queue_worker_presence TO ${ident(appRole)}`);
      await db.$executeRaw(Prisma.sql`GRANT USAGE,SELECT ON SEQUENCE queue_jobs_seq_seq TO ${ident(appRole)}`);
      await db.$executeRaw(Prisma.sql`GRANT SELECT ON core_projection_receipts TO ${ident(appRole)}`);
      await db.$executeRaw(Prisma.sql`GRANT EXECUTE ON FUNCTION lock_projection_serving_publication() TO ${ident(appRole)}`);
      await db.$executeRaw(Prisma.sql`GRANT EXECUTE ON FUNCTION announce_projection_generation(UUID,TEXT) TO ${ident(receiptRole)}`);
      await db.projectionConsumer.create({data:{id:consumer,required:false}});
      await db.projectionConsumerBinding.create({data:{consumerId:consumer,loginName:receiptRole}});
      await db.projectionServingState.update({where:{singleton:true},data:{consumerId:consumer}});
      const store=new PrismaQueueStore(app.client),id=randomUUID(),workerId=randomUUID();jobs.push(id);
      await store.insert({id,kind:'players-import',ipHash:suffix,ip:'192.0.2.11',payload:Buffer.from('accepted encrypted fixture'),
        recoveryVersion:suffix,projectionFingerprint:fingerprint});
      const job=await store.claim(new Date(),{workerId,handlers:{'players-import':suffix}});
      expect(job?.id).toBe(id);
      await store.setTotal(job!.lease!,1);
      const eventId=randomUUID();events.push(eventId);
      await db.$transaction(tx=>withJobUnit(tx,{lease:job!.lease!,key:'profile:0',inputHash:'b'.repeat(64),advance:true},async()=>{
        await tx.coreProjectionEvent.create({data:{id:eventId,playerId:randomUUID(),sourceEpoch:randomUUID(),sourceRevision:1n,
          kind:'changed',createdAt:new Date(Date.now()-3_600_000)}});
        await tx.queueProjectionRequirement.create({data:{jobId:id,eventId}});return {stored:1};
      }));
      const building=randomUUID(),active=randomUUID();
      await db.coreProjectionReceipt.createMany({data:['primary','worker',consumer].map(consumerId=>({consumerId,eventId,
        generationId:building,outcome:'applied'}))});
      expect(await store.finish(id,'complete',{stored:1},{card:'private fixture'},null,new Date(),job!.lease)).toBe('projecting');
      await expect(db.coreProjectionEvent.delete({where:{id:eventId}})).rejects.toThrow('retention');
      expect((await store.get(id))?.state).toBe('projecting');
      expect((await db.queueJob.findUniqueOrThrow({where:{id},select:{payload:true}})).payload).not.toBeNull();
      const nextId=randomUUID();jobs.push(nextId);
      await store.insert({id:nextId,kind:'build-import',ipHash:suffix+'next',ip:'192.0.2.12',payload:Buffer.from('next'),recoveryVersion:suffix});
      const next=await store.claim(new Date(),{workerId,handlers:{'build-import':suffix}});
      expect(next?.id).toBe(nextId); // projection waiting does not own the heavy-job slot
      await store.finish(nextId,'complete',{},null,null,new Date(),next!.lease);
      expect(await store.finalizeProjections(new Date())).toEqual([]); // receipt from building only
      const outbox=new CoreProjectionOutbox(receipt.client);
      await outbox.announce(active,'c'.repeat(64));
      expect(await store.finalizeProjections(new Date())).toEqual([]); // wrong scoring model
      await outbox.announce(active,fingerprint);
      expect(await store.finalizeProjections(new Date())).toEqual([]); // active generation lacks this event
      await db.coreProjectionReceipt.update({where:{consumerId_eventId:{consumerId:consumer,eventId}},data:{generationId:active}});
      await db.coreProjectionPublication.update({where:{consumerId:consumer},data:{announcedAt:new Date(Date.now()-120_000)}});
      expect(await store.finalizeProjections(new Date())).toEqual([]); // stale announcement
      await outbox.announce(active,fingerprint);
      // A fresh store/process can finish the durable phase without reopening the file.
      const completed=await new PrismaQueueStore(app.client).finalizeProjections(new Date());
      expect(completed.map(row=>row.id)).toEqual([id]);
      const finished=await db.queueJob.findUniqueOrThrow({where:{id}});
      expect(finished.state).toBe('complete');expect(finished.payload).toBeNull();expect(finished.ip).toBeNull();
      expect(await db.queueJobUnit.count({where:{jobId:id}})).toBe(0);
      expect(await db.queueProjectionRequirement.count({where:{jobId:id}})).toBe(0);
      expect(await store.takeDelivery(id,suffix,new Date())).toEqual({card:'private fixture'});
      await db.coreProjectionEvent.delete({where:{id:eventId}});
    } finally {
      await db.queueJob.deleteMany({where:{id:{in:jobs}}});
      const retained=await db.coreProjectionEvent.findMany({where:{id:{in:events}},select:{id:true}});
      const required=await db.projectionConsumer.findMany({where:{required:true},select:{id:true}});
      if(retained.length&&required.length)await db.coreProjectionReceipt.createMany({skipDuplicates:true,
        data:retained.flatMap(event=>required.map(item=>({consumerId:item.id,eventId:event.id,generationId:randomUUID(),outcome:'applied'})))});
      await db.coreProjectionEvent.deleteMany({where:{id:{in:events}}});
      await db.projectionServingState.update({where:{singleton:true},data:{consumerId:priorConsumer}});
      await db.coreProjectionPublication.deleteMany({where:{consumerId:consumer}});
      await db.projectionConsumerBinding.deleteMany({where:{consumerId:consumer}});
      await db.projectionConsumer.deleteMany({where:{id:consumer}});
      await app.client.$disconnect();await app.pool.end();await receipt.client.$disconnect();await receipt.pool.end();
      if(rolesCreated)for(const role of [appRole,receiptRole]) {
        await db.$executeRaw(Prisma.sql`DROP OWNED BY ${ident(role)}`);await db.$executeRaw(Prisma.sql`DROP ROLE ${ident(role)}`);
      }
      await db.$disconnect();await owner.pool.end();
    }
  });
});
