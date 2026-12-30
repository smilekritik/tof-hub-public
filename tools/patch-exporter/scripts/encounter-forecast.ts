import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {FceForecastSchema, RaidForecastSchema, SeqForecastSchema} from '../../../packages/contracts/src/datasets/datamine-datasets';
import {frontier, futureBosses, futureRaids, globalCards, plainText, projectSeq, raidCatalog, sequential} from '../src/encounter-forecast';
import {withGameDataLock} from '../src/game-data-lock';
import {cnBudget, download, fetchCn, read, save, type CnBudget} from './forecast-io';

type Preparation = CnBudget | false;

const mediaPath = /^\/(?:game-assets\/webp|datamine\/shared\/media)\/(Hotta\/Content\/Resources\/(?:UI|Icon)\/(?:[\w-]+\/)+[\w.-]+\.webp)$/;
const root = path.resolve(__dirname, '../../..');
const local = path.join(root, 'ignore/forecasts');
const cache = path.join(local, 'encounter-cn');
const data = path.join(root, 'apps/web/public/game-data');
const cnFile = (name: string) => path.join(cache, name + '.json');
const localImage = (image: string) => {
  const relative = mediaPath.exec(image)?.[1];
  if (!relative || relative.includes('placeholder-boss')) return null;
  const url = '/game-assets/webp/' + relative;
  return fs.existsSync(path.join(data, '..', url)) ? url : null;
};

export async function cleanPicture(buf: Buffer) {
  if (buf.length > 4 * 1024 * 1024 || !buf.subarray(0, 4).equals(Buffer.from('RIFF')) ||
      !buf.subarray(8, 12).equals(Buffer.from('WEBP')) || buf.readUInt32LE(4) + 8 !== buf.length) {
    throw Error('Invalid WebP');
  }
  const sharp = require('../../../scripts/lib/site-paths.cjs').sharp();
  const source = sharp(buf, {limitInputPixels: 4096 * 4096, failOn: 'warning'});
  const meta = await source.metadata();
  if (meta.format !== 'webp' || (meta.pages ?? 1) !== 1) throw Error('Expected one WebP image');
  const result: Buffer = await source.webp({lossless:true}).toBuffer();
  if (result.length > 4 * 1024 * 1024) throw Error('Oversized WebP');
  return result;
}

async function imageFor(image: string, prepare: Preparation, alternative = '') {
  const known = localImage(image) || localImage(alternative);
  if (known) return known;
  const relative = mediaPath.exec(image)?.[1];
  if (!relative || relative.includes('placeholder-boss')) return null;
  const name = createHash('sha256').update(relative).digest('hex') + '.webp';
  const file = path.join(cache, name);
  if (prepare && !fs.existsSync(file)) {
    const jobs = prepare.pictures;
    if (!jobs.has(name)) {
      if (jobs.size >= 32 || !prepare.remaining()) return null;
      const previous = [...jobs.values()][jobs.size - 3];
      jobs.set(name, (async () => {
        await previous;
        const signal = AbortSignal.any([prepare.signal, AbortSignal.timeout(10000)]);
        const buf = await fetchCn('/game-assets/webp/' + relative, signal);
        const clean = await cleanPicture(buf);
        fs.writeFileSync(file, clean);
      })().catch(() => { console.warn('[CN] Skipping unavailable or invalid picture.'); }));
    }
    await jobs.get(name);
  }
  if (!fs.existsSync(file)) return null;
  const url = '/game-assets/webp/forecasts/' + name;
  if (!prepare) {
    const target = path.join(data, '..', url);
    const png = path.join(data, '..', 'game-assets', 'png', 'forecasts', path.parse(name).name + '.png');
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.mkdirSync(path.dirname(png), {recursive: true});
    try {
      const clean = await cleanPicture(fs.readFileSync(file));
      // Imported artwork only has a WebP source. Encode the validated preview for PNG downloads.
      const sharp = require('../../../scripts/lib/site-paths.cjs').sharp();
      await sharp(clean).png().toFile(png);
      fs.writeFileSync(target, clean);
    } catch { return null; }
  }
  return url;
}

function translations(values: string[], prepare: Preparation) {
  const file = cnFile('translations');
  const map = new Map<string,string>(fs.existsSync(file)
    ? z.array(z.tuple([z.string(),z.string()])).parse(read(file)) : []);
  const missing = [...new Set(values)].filter(v => /\p{Script=Han}/u.test(v) && !map.has(v));
  if (prepare && missing.length && process.platform === 'win32' &&
      (process.env.DEEPL_AUTH_KEY || fs.existsSync(path.join(local, 'ai-chat-translation.enabled')))) {
    while (missing.length) {
      const timeout = Math.min(25000, prepare.remaining());
      if (!timeout) break;
      const texts = missing.splice(0, 8);
      const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File',
        path.join(__dirname, 'forecast-translate.ps1')], {
        input: JSON.stringify(texts), encoding: 'utf8', windowsHide: true, timeout,
      });
      try {
        const english = z.array(z.string().trim().min(1)).length(texts.length).parse(JSON.parse(result.stdout));
        texts.forEach((text, i) => map.set(text, english[i]));
        save(file, [...map]);
      } catch {
        console.warn('[CN] Translation unavailable. Keeping original Chinese text.');
        break;
      }
    }
  }
  return (value: string) => plainText(map.get(value) ?? value);
}

const raidNames = z.object({raids: z.array(z.object({bosses: z.array(z.object({
  localizationKey: z.string().nullish(), name: z.string().nullish(),
}))}))});
function namesFor(locale: string) {
  const file = path.join(data, locale, 'team-raids.json');
  const result = new Map<string,string>();
  if (fs.existsSync(file)) {
    for (const raid of raidNames.parse(read(file)).raids) {
      for (const {localizationKey, name} of raid.bosses) {
        if (localizationKey && name) result.set(localizationKey.toLowerCase(), name);
      }
    }
  }
  return result;
}

async function seq(input: unknown, prepare: Preparation) {
  const cn = sequential.parse(input);
  const global = sequential.parse(read(path.join(data, 'en/seq.json')));
  const plan = projectSeq(global, cn);
  if (!plan) return null;
  const cards = globalCards.parse(read(path.join(data, 'fce-cards.json'))).standard;
  const en = namesFor('en'), ru = namesFor('ru');
  const rows = plan.stages.map(stage => {
    const id = stage.enemyCode.toLowerCase();
    const card = cards.find(b => b.boss_id.toLowerCase() === id) ??
      cards.find(b => b.last_phase?.rowId.replace(/_\d+$/, '').toLowerCase() === id);
    const previous = global.find(b => b.enemyCode?.toLowerCase() === id);
    const name = previous?.enemyNameEn || card?.name || en.get(id);
    return {stage, name, ruName: previous?.enemyNameRu || card?.name_ru || ru.get(id),
      art: previous?.portrait || card?.art};
  });
  const english = translations(rows.map(r => r.name || r.stage.cnName || ''), prepare);
  const stages = await Promise.all(rows.map(async ({stage, name, ruName, art}) => {
    const {cnName, ...fields} = stage;
    const enemyNameEn = name || (cnName && english(cnName));
    return {...fields, enemyNameEn, enemyNameRu: ruName || enemyNameEn,
      portrait: await imageFor(stage.portrait || '', prepare, art)};
  }));
  return SeqForecastSchema.parse({...plan, stages});
}

async function fce(input: unknown, prepare: Preparation) {
  const cn = frontier.parse(input);
  const {standard} = globalCards.parse(read(path.join(data, 'fce-cards.json')));
  const future = futureBosses(standard, cn.bosses);
  if (!future.length) return null;
  const base = standard.reduce((a,b) => a.order > b.order ? a : b);
  const english = translations(future.flatMap(b => [b.name, ...b.mechanics.map(m => plainText(m.html))]), prepare);
  const bosses = await Promise.all(future.map(async b => {
    const name = english(b.name);
    const art = await imageFor(b.displayWebpUrl || b.art, prepare);
    const preview = await imageFor(b.cardThumbnail || b.preview, prepare);
    const mechanics = b.mechanics.map(({index, html}) => ({index, html: english(plainText(html))}));
    const translated = name !== b.name || mechanics.some((m,i) => m.html !== plainText(b.mechanics[i].html));
    return {order: b.order, boss_id: b.boss_id, boss_num: b.boss_num, slug: 'cn-' + b.order,
      name, name_ru: name, art: art || preview || '', preview: preview || art || '', mechanics,
      forecast: translated ? 'translated' : 'cn'};
  }));
  return FceForecastSchema.parse({baseOrder: base.order, baseBoss: base.boss_id, bosses});
}

export async function raidForecast(input: unknown, prepare: Preparation, catalog = read(path.join(data, 'handbook/team-raids.json'))) {
  const plan = futureRaids(raidCatalog.parse(catalog), raidCatalog.parse(input));
  if (!plan) return null;
  const en = namesFor('en'), ru = namesFor('ru');
  const raids = await Promise.all(plan.raids.map(async r => {
    // Keep recurring names identical across the title and separately translated mechanics.
    const names = [...new Set(r.bosses.map(b => b.name))].sort((a,b) => b.length - a.length);
    const mask = (text: string) => names.reduce((s,n,i) => s.replaceAll(n, 'RAIDBOSS' + i + 'X'), text);
    const known = new Map(r.bosses.map(b => [b.name, b.localizationKey?.toLowerCase() || '']));
    const texts = [...names.filter(n => !en.has(known.get(n)!)), mask(r.title), ...r.mechanics.map(m => mask(m.text))];
    const english = translations(texts, prepare);
    const copy = (text: string) => {
      const key = known.get(text);
      const source = mask(text);
      let value = english(source);
      if (value === source && /\p{Script=Han}/u.test(source)) value = text;
      for (const [i, name] of names.entries()) {
        const token = 'RAIDBOSS' + i + 'X';
        if (source.includes(token) && !value.includes(token)) { value = text; break; }
        value = value.replaceAll(token, () => en.get(known.get(name)!) || english(name));
      }
      return {en: value, ru: (key && ru.get(key)) || value, 'zh-CN': text};
    };
    const art = await imageFor(r.artwork?.title || '', prepare);
    const thumbnail = await imageFor(r.artwork?.thumbnail || '', prepare);
    const mechanics = await Promise.all(r.mechanics.map(async m => ({
      index: m.index, text: copy(m.text), icon: await imageFor(m.icon || '', prepare),
    })));
    return {id: r.id, index: r.index, title: copy(r.title), bosses: r.bosses.map(b => copy(b.name)),
      art: art || thumbnail, thumbnail: thumbnail || art, mechanics,
      translated: texts.some(text => english(text) !== text)};
  }));
  return RaidForecastSchema.parse({...plan, raids});
}

export async function encounterForecasts(prepare: Preparation) {
  let failed = false;
  await Promise.all(Object.entries({seq, fce, raids: raidForecast}).map(async ([name, build]) => {
    const output = path.join(data, name + '-forecast.json');
    try {
      if (prepare) {
        fs.mkdirSync(cache, {recursive:true});
        fs.rmSync(cnFile(name), {force:true});
      } else if (!fs.existsSync(cnFile(name))) return;
      const snapshot = !prepare ? read(cnFile(name)) : name === 'raids'
        ? await download('team-raids.json', prepare.signal, 'handbook')
        : await download(name + '.json', prepare.signal);
      const result = await build(snapshot, prepare);
      if (prepare) save(cnFile(name), snapshot);
      else if (result) save(output, result);
      else fs.rmSync(output, {force:true});
      const count = !result ? 0 : 'stages' in result ? result.stages.length :
        'raids' in result ? result.raids.length : result.bosses.length;
      console.log('[%s] %s: %d future entries', name, prepare ? 'Cached CN' : 'Global preview', count);
    } catch (error) {
      failed = true;
      console.warn('[%s] Optional forecast failed:', name, error instanceof Error ? error.name : 'Error');
    }
  }));
  return !failed;
}

if (require.main === module) {
  withGameDataLock(async () => {
    const action = process.argv[2];
    if (action !== '--prepare' && action !== '--refresh') throw Error('Expected --prepare or --refresh');
    const prepared = await encounterForecasts(cnBudget());
    const applied = action === '--prepare' || await encounterForecasts(false);
    if (!prepared || !applied) process.exitCode = 1;
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
