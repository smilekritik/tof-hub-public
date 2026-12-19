// @vitest-environment node
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {Prisma,PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {describe,expect,it} from 'vitest';
import {createPrismaPool} from '../database/prisma-pool';
import {createRankingReadDatabase} from '../ranking/projection/ranking-read-database';
import {LocalRankingReadService} from '../ranking/projection/local-ranking-read.service';
import {BuildProfilesService} from './build-profiles.service';

const url=process.env.TOF_HUB_TEST_DATABASE_URL;
describe.skipIf(!url)('public profile views on disposable PostgreSQL',()=>{
  it('reads profiles through the restricted local client and preserves signed capture text',async()=>{
    if(!/\/[a-z0-9_]+_test(?:\?|$)/.test(url!))throw new Error('Disposable *_test database required');
    const suffix=randomUUID().replaceAll('-',''),role='profile_read_'+suffix,password=randomBytes(20).toString('hex');
    // Use a complete server prefix so UID normalization cannot trim a random digit after it.
    const uid='13021'+randomInt(100000,1000000),capture='{"z":"fixture","a":{"second":2,"first":1}}';
    const pool=createPrismaPool(url!,{max:1}),db=new PrismaClient({adapter:new PrismaPg(pool)});
    const parsed=new URL(url!);parsed.username=role;parsed.password=password;
    const reader=createRankingReadDatabase(parsed.toString());let made=false;
    try {
      await db.$executeRaw(Prisma.sql`CREATE ROLE ${Prisma.raw('"'+role+'"')} LOGIN PASSWORD ${Prisma.raw("'"+password+"'")}`);made=true;
      await db.$executeRaw(Prisma.sql`GRANT USAGE ON SCHEMA ranking_read TO ${Prisma.raw('"'+role+'"')}`);
      await db.$executeRaw(Prisma.sql`GRANT SELECT ON ranking_read.build_profiles,ranking_read.mmo_build_profiles TO ${Prisma.raw('"'+role+'"')}`);
      await db.buildProfile.create({data:{uid,role:'dps',element:'Frost',name:'Local profile fixture',capture,
        digest:'a'.repeat(64),signature:'fixture',capturedAt:new Date()}});
      const authoritative={buildProfile:{findMany:()=>{throw new Error('Public read reached authoritative writer');}}} as unknown as PrismaClient;
      const service=new BuildProfilesService(null,authoritative,new LocalRankingReadService(reader));
      expect((await service.list(uid)).profiles).toHaveLength(1);
      expect((await reader.prisma.buildProfile.findFirstOrThrow({where:{uid}})).capture).toBe(capture);
      await expect(reader.prisma.$queryRaw`SELECT capture FROM public.build_profiles LIMIT 1`).rejects.toThrow();
      await expect(reader.prisma.buildProfile.deleteMany({where:{uid}})).rejects.toThrow();
    } finally {
      await reader.close();await db.buildProfile.deleteMany({where:{uid}});
      if(made){await db.$executeRaw(Prisma.sql`DROP OWNED BY ${Prisma.raw('"'+role+'"')}`);await db.$executeRaw(Prisma.sql`DROP ROLE ${Prisma.raw('"'+role+'"')}`);}
      await db.$disconnect();await pool.end();
    }
  });
});
