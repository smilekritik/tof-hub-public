import {rankingResultKey} from './result-version';
import {Inject,Injectable,Logger,Optional} from '@nestjs/common';
import type {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {readFile,statfs} from 'node:fs/promises';
import {PRISMA} from '../../database/database.module';
import {LocalRankingReadService} from '../projection/local-ranking-read.service';
import {projectionInteger} from '../projection/projection-config';
import type {RankingQuery} from '../ranking.service';
import {RankingComputeClient} from './ranking-compute-client';

type Target=RankingQuery&{board?:'players'|'gear'};
type State={revision:string|null;completed_revision:string|null;cursor:number;last_daily:string|null;retry_indices:number[];pass_day:string|null};
@Injectable()
export class DistributedWarmupService {
  private readonly logger=new Logger(DistributedWarmupService.name);
  private nextWarning=0;
  private warn(message:string) {
    if(Date.now()<this.nextWarning)return;
    this.nextWarning=Date.now()+300_000;
    this.logger.warn(message);
  }
  private timer:NodeJS.Timeout|null=null;
  private busy=false;
  private stopped=false;
  private forced=false;
  private targets:((mode:string)=>Target[])|null=null;
  private readonly lease=randomUUID();
  private readonly consumer=process.env.PROJECTION_CONSUMER_ID;
  private readonly batch=projectionInteger(process.env,'RANKING_WARMUP_BATCH',4,1,20);
  private readonly maxTargets=projectionInteger(process.env,'RANKING_WARMUP_MAX_TARGETS',1400,1,2000);
  private readonly timeBudget=projectionInteger(process.env,'RANKING_WARMUP_BUDGET_MS',30_000,1000,60_000);
  private readonly stats={completed:0,failed:0,paused:0,lastRevision:'',cursor:0};
  constructor(@Inject(RankingComputeClient) private readonly client:RankingComputeClient,
    @Optional() @Inject(PRISMA) private readonly core:PrismaClient|null=null,
    @Optional() @Inject(LocalRankingReadService) private readonly local:LocalRankingReadService|null=null) {}
  start(targets:(mode:string)=>Target[]) {
    this.targets=targets;
    if(this.timer||!this.core||!this.consumer)return;
    this.stopped=false;
    this.timer=setInterval(()=>void this.tick(),projectionInteger(process.env,'RANKING_WARMUP_POLL_MS',5000,1000,60_000));
    this.timer.unref();void this.tick();
  }
  request(){this.forced=true;void this.tick();}
  stop(){this.stopped=true;if(this.timer)clearInterval(this.timer);this.timer=null;}
  getMetrics(){return {...this.stats,running:this.busy};}
  private async resources() {
    try {
      const [mem,pressure,io,cpu,used,maximum,disk]=await Promise.all([readFile('/proc/meminfo','utf8'),readFile('/proc/pressure/memory','utf8'),readFile('/proc/pressure/io','utf8'),readFile('/proc/pressure/cpu','utf8'),
        readFile('/sys/fs/cgroup/memory.current','utf8'),readFile('/sys/fs/cgroup/memory.max','utf8'),statfs('/app/.data')]);
      const available=Number(/MemAvailable:\s+(\d+)/.exec(mem)?.[1]??0)*1024;
      const minimum=projectionInteger(process.env,'RANKING_WARMUP_MIN_FREE_MIB',512,128,65536)*1024*1024;
      const psi=(text:string)=>Number(/some avg10=([\d.]+)/.exec(text)?.[1]??100);
      const limit=maximum.trim()==='max'?Infinity:Number(maximum);
      return available>=minimum&&Number(used)<limit*0.85&&psi(pressure)<5&&psi(io)<20&&psi(cpu)<70&&disk.bavail*disk.bsize>768*1024*1024;
    } catch {return false;}
  }
  private async idle() {
    if(!this.core||!await this.resources())return false;
    const [row]=await this.core.$queryRaw<{busy:boolean}[]>`SELECT EXISTS(SELECT 1 FROM queue_jobs WHERE state IN ('queued','processing','projecting')) AS busy`;
    return row&&!row.busy;
  }
  private async version() {
    const rows=await this.core!.scoringRevision.findMany({where:{id:{in:['ranking:pioneer','ranking:completed-jobs']}},select:{id:true,fingerprint:true}});
    const version=await this.local!.versionedSnapshot(async(_tx,v)=>v);
    return {...version,pioneerRevision:rows.find(r=>r.id==='ranking:pioneer')?.fingerprint??'0',completionRevision:rows.find(r=>r.id==='ranking:completed-jobs')?.fingerprint??'0'};
  }
  private async tick() {
    if(this.stopped||this.busy||!this.core||!this.local?.enabled||!this.targets||!this.consumer)return;
    this.busy=true;
    const started=Date.now();
    try {
      if(!await this.idle()){this.stats.paused++;return;}
      await this.core.$executeRaw`INSERT INTO ranking_warmup_state(consumer_id) VALUES (${this.consumer}) ON CONFLICT DO NOTHING`;
      const [state]=await this.core.$queryRaw<State[]>`UPDATE ranking_warmup_state SET lease_id=${this.lease}::uuid,lease_until=clock_timestamp()+interval '300 seconds'
        WHERE consumer_id=${this.consumer} AND (lease_until IS NULL OR lease_until<clock_timestamp() OR lease_id=${this.lease}::uuid)
        RETURNING revision,completed_revision,cursor,last_daily,retry_indices,pass_day`;
      if(!state)return;
      const version=await this.version();
      const revision=rankingResultKey(version);
      const now=new Date();
      if(now.getUTCHours()<3||(now.getUTCHours()===3&&now.getUTCMinutes()<1))now.setUTCDate(now.getUTCDate()-1);
      const today=now.toISOString().slice(0,10);
      // A missed night leaves last_daily unchanged. One current pass replaces all missed nights.
      const daily=process.env.RANKING_NIGHTLY_WARMUP_ENABLED!=='false'&&state.last_daily!==today;
      const opportunity=process.env.RANKING_OPPORTUNISTIC_WARMUP_ENABLED!=='false'&&state.completed_revision!==revision;
      if(!daily&&!opportunity&&!this.forced)return;
      const planned=this.targets('full').filter(q=>!q.q);
      if(planned.length>this.maxTargets)this.warn(`Ranking warmup capped at ${this.maxTargets} of ${planned.length} targets`);
      const targets=planned.slice(0,this.maxTargets);
      const resume=state.revision===revision&&(!daily||state.pass_day===today);
      let cursor=resume?state.cursor:0;
      const retries=resume?state.retry_indices.filter(i=>i>=0&&i<targets.length):[];
      const attempts=Math.min(this.batch,Math.max(0,targets.length-cursor)+retries.length);
      this.forced=false;
      for(let n=0;n<attempts&&Date.now()-started<this.timeBudget;n++) {
        if(this.stopped||!await this.idle()){this.stats.paused++;break;}
        const current=await this.version();
        if(rankingResultKey(current)!==revision)break;
        const index=cursor<targets.length?cursor++:retries.shift()!;
        const {board='players',...query}=targets[index]!;
        const outcome=await this.client.warm(board,query,version).catch(()=>'unavailable');
        if(outcome==='accepted'){this.stats.completed++;continue;}
        retries.push(index);
        if(outcome==='paused')this.stats.paused++;else this.stats.failed++;
        this.warn(`Ranking warmup deferred target ${index} (${board}, ${outcome}), last daily pass ${state.last_daily??'none'}`);
      }
      const done=cursor>=targets.length&&!retries.length;
      await this.core.$executeRaw`UPDATE ranking_warmup_state SET revision=${revision},cursor=${done?0:cursor},
        retry_indices=${retries}::integer[],pass_day=${today},
        completed_revision=CASE WHEN ${done} THEN ${revision} ELSE completed_revision END,
        last_daily=CASE WHEN ${done&&daily} THEN ${today} ELSE last_daily END,updated_at=clock_timestamp()
        WHERE consumer_id=${this.consumer} AND lease_id=${this.lease}::uuid`;
      this.stats.lastRevision=revision;this.stats.cursor=cursor;
    } catch {this.stats.failed++;this.warn('Ranking warmup could not advance its checkpoint');}
    finally {
      await this.core.$executeRaw`UPDATE ranking_warmup_state SET lease_until=NULL WHERE consumer_id=${this.consumer} AND lease_id=${this.lease}::uuid`.catch(()=>undefined);
      this.busy=false;
    }
  }
}
