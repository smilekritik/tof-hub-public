import fs from 'node:fs';
import path from 'node:path';
import {z} from 'zod';
import {withGameDataLock} from '../src/game-data-lock';
import {cnSeason, cnSnapshot, globalSeason, projectOow, type Portrait} from '../src/oow-forecast';

import {read, save, download} from './forecast-io';
const item = z.object({season: z.int().positive()});
const summary = z.object({recentSeasons: z.array(item), currentSeason: item.nullish()});

function seasonNumbers(input: unknown) {
  const {recentSeasons, currentSeason} = summary.parse(input);
  const items = currentSeason ? [...recentSeasons, currentSeason] : recentSeasons;
  return [...new Set(items.map(s => s.season))].sort((a, b) => a - b);
}

const shard = (s: number) => 'oow/seasons/s' + String(s).padStart(2, '0') + '.json';

export async function prepareOow(cache: string, signal = AbortSignal.timeout(30_000)) {
  fs.rmSync(cache, {force:true});
  const numbers = seasonNumbers(await download('oow.json', signal)).slice(-4);
  const seasons = await Promise.all(numbers.map(async number => {
    const data = cnSeason.parse(await download(shard(number), signal));
    if (data.season !== number) throw Error('CN season index mismatch');
    return data;
  }));
  save(cache, cnSnapshot.parse(seasons));
  console.log('[OoW] CN seasons cached:', numbers.join(', '));
}

const portraits = z.object({floors: z.array(z.object({enemies: z.array(z.object({
  codeName: z.string(), nameEn: z.string().optional(), nameRu: z.string().optional(),
  imageThumb: z.string().nullish(), image: z.string().nullish(), lineupPortraitThumb: z.string().nullish(),
}))}))});

export function updateOowForecast(dataRoot: string, localDeploy: string) {
  const cache = path.join(localDeploy, 'oow-cn.json');
  const output = path.join(dataRoot, 'oow-forecast.json');
  const root = path.join(dataRoot, 'en');
  const numbers = seasonNumbers(read(path.join(root, 'oow.json')));
  const [previous, base] = numbers.slice(-2);
  if (!fs.existsSync(cache) || !previous) {
    console.warn('[OoW] No CN snapshot or insufficient Global history. Forecast skipped.');
    return;
  }
  const china = cnSnapshot.parse(read(cache));
  const load = (number: number) => {
    const data = globalSeason.parse(read(path.join(root, shard(number))));
    if (data.season !== number) throw Error('Global season index mismatch');
    return data;
  };
  const catalog = new Map<string, Portrait>();
  for (const number of numbers.reverse()) {
    const file = path.join(root, shard(number));
    if (!fs.existsSync(file)) continue;
    for (const floor of portraits.parse(read(file)).floors) {
      for (const {codeName, ...portrait} of floor.enemies) {
        const key = codeName.toLowerCase();
        if (!catalog.has(key)) catalog.set(key, portrait);
      }
    }
  }
  const result = projectOow(load(previous), load(base), china, catalog);
  if (!result) {
    fs.rmSync(output, {force: true});
    console.warn('[OoW] No unique matching season pair, stable calendar or new CN lineup. Forecast omitted.');
    return;
  }
  save(output, result);
  console.log('[OoW] Global S%d from CN S%d, %s to %s, %d floors.',
    result.season, result.cnSeason, result.startDate, result.endDate, result.floors.length);
}

if (require.main === module) {
  const root = path.resolve(__dirname, '../../..');
  const localDeploy = path.join(root, 'ignore/forecasts');
  withGameDataLock(async () => {
    const action = process.argv[2];
    if (action !== '--prepare' && action !== '--refresh') throw Error('Expected --prepare or --refresh');
    const snapshot = path.join(localDeploy, 'oow-cn.json');
    await prepareOow(snapshot);
    if (action === '--refresh') updateOowForecast(path.join(root, 'apps/web/public/game-data'), localDeploy);
  }).catch(error => {
    console.error('[OoW]', error.message);
    process.exitCode = 1;
  });
}
