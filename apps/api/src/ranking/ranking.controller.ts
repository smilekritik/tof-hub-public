import {BadRequestException,Body,Controller,ForbiddenException,Get,Header,Headers,Inject,Ip,Optional,Post,Query,ServiceUnavailableException} from '@nestjs/common';
import {checkAdminKey as compareAdminKey} from '../security/admin-key';
import {RankingService,parseRankingQuery} from './ranking.service';
import {InspectImportService} from './inspect-import.service';

import {RankingCacheService} from './cache/ranking-cache.service';
import {RankingCacheWarmupService} from './cache/ranking-cache-warmup.service';
import {RaidCurrentNamesRequestSchema, RaidNameHistoryRequestSchema} from '@tof-hub/contracts';
import {LocalRankingReadService} from './projection/local-ranking-read.service';
import {RankingComputeClient} from './compute/ranking-compute-client';
import {RankingGatewayService} from './compute/ranking-gateway.service';
import {DistributedWarmupService} from './compute/distributed-warmup.service';
import {hubRankingQueries, readHubRankingBoards} from './hub-ranking-preview';
import type {HubRankingPreview} from '@tof-hub/contracts';

function checkAdminKey(providedKey: string | undefined): boolean {
  const expectedKey = process.env.RANKING_CACHE_STATUS_KEY || process.env.ADMIN_KEY;
  return compareAdminKey(providedKey, expectedKey);
}

@Controller('ranking')
export class RankingController {
  private hubPreviewFlight: Promise<HubRankingPreview> | null = null;
  private previewTimer?: NodeJS.Timeout;
  onApplicationBootstrap() {
    if (!process.env.REDIS_URL || process.env.RANKING_RESULT_CACHE_ENABLED === 'false' || process.env.RANKING_COMPUTE_ROLE === 'compute') return;
    const prime = () => { if (this.cache?.isReady()) void this.sharedHubPreview(true).catch(() => undefined); };
    prime();
    this.previewTimer = setInterval(prime, 105_000);
    this.previewTimer.unref();
  }
  onModuleDestroy() { clearInterval(this.previewTimer); }
  constructor(
    @Inject(RankingService) private readonly ranking:RankingService,
    @Inject(InspectImportService) private readonly inspect:InspectImportService,
    @Optional() @Inject(RankingCacheService) private readonly cache:RankingCacheService|null=null,
    @Optional() @Inject(RankingCacheWarmupService) private readonly warmup:RankingCacheWarmupService|null=null,
    @Optional() @Inject(LocalRankingReadService) private readonly localRead:LocalRankingReadService|null=null,
    @Optional() @Inject(RankingComputeClient) private readonly compute:RankingComputeClient|null=null,
    @Optional() @Inject(RankingGatewayService) private readonly gateway:RankingGatewayService|null=null,
    @Optional() @Inject(DistributedWarmupService) private readonly distributedWarmup:DistributedWarmupService|null=null,
  ) {}

  @Get('status') @Header('Cache-Control','no-store')
  projectionStatus(){return this.localRead?.status()??{mode:'legacy',state:'legacy'};}

  @Get('cache/status') @Header('Cache-Control','no-store')
  async cacheStatus(
    @Headers('x-admin-key') adminHeader?: string,
  ) {
    if (process.env.NODE_ENV === 'production') {
      const isAuthorized = checkAdminKey(adminHeader);
      if (!isAuthorized) {
        throw new ForbiddenException('Ranking cache status is restricted in production');
      }
    }

    const metrics = await this.cache?.getMetrics() ?? { connected: false, revision: '1' };
    const lastWarmup = this.warmup?.getLastSummary() ?? null;
    return { ...metrics, lastWarmup, compute:this.compute?.getMetrics()??null,gateway:this.gateway?.getMetrics()??null,distributedWarmup:this.distributedWarmup?.getMetrics()??null };
  }

  @Post('cache/warmup') @Header('Cache-Control','no-store')
  async warmupCache(@Headers('x-admin-key') key?: string, @Body() body?: {mode?: string}) {
    if (process.env.NODE_ENV === 'production' && !checkAdminKey(key)) throw new ForbiddenException();
    const mode = body?.mode ?? 'minimal';
    if (mode !== 'minimal' && mode !== 'full') throw new BadRequestException('Invalid warmup mode');
    return this.warmup?.triggerWarmup('manual-api', mode, true) ?? null;
  }

  @Get('gear') @Header('Cache-Control','no-store')
  gear(@Query() query:Record<string,unknown>) {return this.ranking.gear(parseRankingQuery(query));}
  @Get('hub-preview') @Header('Cache-Control','no-store')
  hubPreview(): Promise<HubRankingPreview> {
    return this.sharedHubPreview(false);
  }
  private sharedHubPreview(refresh: boolean): Promise<HubRankingPreview> {
    if (!this.hubPreviewFlight) this.hubPreviewFlight = this.readHubPreview(refresh).finally(() => { this.hubPreviewFlight = null; });
    return this.hubPreviewFlight;
  }
  private async readHubPreview(refresh: boolean): Promise<HubRankingPreview> {
    const queries = hubRankingQueries();
    if (this.gateway?.enabled) return this.gateway.readHubPreview(queries, refresh);
    if (!this.cache?.isReady()) return {tracks: queries.map(query => query.track), boards: {}};
    const revision = await this.cache.getRevision();
    const preview = await this.cache.compactHubPreview(['standalone', revision], queries.map(query => query.track),
      () => readHubRankingBoards(queries, query => this.cache!.get(query, revision)), refresh);
    if (await this.cache.getRevision() !== revision) throw new ServiceUnavailableException('Ranking cache changed');
    return preview;
  }
  @Get('players') @Header('Cache-Control','no-store')
  players(@Query() query:Record<string,unknown>) {return this.ranking.players(parseRankingQuery(query));}
  /** Read-only batched identity lookup; historical raid observations are never rewritten. */
  @Post('player-names') @Header('Cache-Control','no-store')
  currentPlayerNames(@Body() body: unknown) {
    if (body && typeof body === 'object' && 'historyFor' in body) {
      const history = RaidNameHistoryRequestSchema.safeParse(body);
      if (!history.success) throw new BadRequestException('Invalid player identifier');
      return this.ranking.playerNameHistory(history.data.historyFor);
    }
    const parsed = RaidCurrentNamesRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid player identifiers');
    return this.ranking.currentPlayerNames(parsed.data.identifiers, parsed.data.uids);
  }
  /** Place a score (`score`, percent) would take on a board: a build's full-Titan potential, an item's Titan maximum. */
  @Get('players/rank') @Header('Cache-Control','public, max-age=60')
  playerRank(@Query() query:Record<string,unknown>) {return this.ranking.boardRank('players',parseRankingQuery(query),Number(query.score));}
  /** Places of stored pieces (`ids`, comma separated) on their own slot's gear board: a player's build. */
  @Get('gear/ranks') @Header('Cache-Control','public, max-age=60')
  gearRanks(@Query() query:Record<string,unknown>) {return this.ranking.gearRanks(parseRankingQuery(query),String(query.ids??'').split(',').filter(Boolean));}
  @Get('gear/rank') @Header('Cache-Control','public, max-age=60')
  gearRank(@Query() query:Record<string,unknown>) {return this.ranking.boardRank('gear',parseRankingQuery(query),Number(query.score));}
  /** `players-<date>.tofplayers` from the capture app, sent as application/octet-stream; answers with its queue job. */
  @Post('inspect') @Header('Cache-Control','no-store')
  importInspect(@Body() body:Buffer,@Ip() ip:string,@Headers('idempotency-key') key?:string) {return this.inspect.enqueue(body,ip,key);}
}
