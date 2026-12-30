import {z} from 'zod';

const bossId = z.string().regex(/^[\w-]+$/).max(128);
export function plainText(value: string) {
  return value.replace(/<[^<>]*>/g, '').replace(/[<>\p{Cc}\p{Cf}]/gu, ' ').trim();
}
const raidText = z.object({en: z.string().max(8000).nullish(), 'zh-CN': z.string().max(8000).nullish()})
  .transform(value => plainText(value['zh-CN'] || value.en || ''));
export const raidCatalog = z.object({raids: z.array(z.object({
  id: z.string().regex(/^Team8P_\d+$/), index: z.int().positive(),
  bosses: z.array(z.object({id: bossId, name: raidText, localizationKey: z.string().max(256).nullish()})).max(64),
  variants: z.array(z.object({
    id: bossId, name: raidText, bossIds: z.array(bossId).max(64),
    artwork: z.object({thumbnail: z.string().nullish(), title: z.string().nullish()}).nullish(),
    mechanics: z.array(z.object({index: z.int(), text: raidText, icon: z.string().nullish()})).max(64),
  })).max(32),
})).min(1).max(500)}).transform(({raids}) => raids.sort((a,b) => a.index - b.index));

type RaidCatalog = z.infer<typeof raidCatalog>;
export function futureRaids(global: RaidCatalog, china: RaidCatalog) {
  const base = global.at(-1)!;
  const challenge = (r: RaidCatalog[number]) => r.variants.find(v => v.id === r.id + '_D_II');
  const anchor = china.find(r => r.index === base.index);
  const baseBossIds = challenge(base)?.bossIds.slice().sort();
  if (!anchor || anchor.id !== base.id || !baseBossIds?.length ||
      challenge(anchor)?.bossIds.slice().sort().join(',') !== baseBossIds.join(',') ||
      new Set(china.map(r => r.index)).size !== china.length) return null;
  const seen = new Set(global.map(r => r.id));
  const raids = [];
  for (const raid of china.filter(r => r.index > base.index)) {
    const variant = challenge(raid);
    if (raid.index !== base.index + raids.length + 1 || seen.has(raid.id) ||
        !variant?.bossIds.length || !variant.name || raids.length >= 10) break;
    const bosses = variant.bossIds.flatMap(id => raid.bosses.filter(b => b.id === id && b.name));
    if (bosses.length !== variant.bossIds.length) break;
    seen.add(raid.id);
    raids.push({id: raid.id, index: raid.index, bosses, title: variant.name.replace(/\s*[-–—]\s*挑战$/, ''),
      artwork: variant.artwork, mechanics: variant.mechanics.filter(m => m.text)});
  }
  return raids.length ? {baseId: base.id, baseIndex: base.index, baseBossIds, raids} : null;
}

const floor = z.object({
  stage: z.int().positive(), codename: bossId, enemyCode: bossId.nullish(),
  maxHealth: z.number().positive(), portrait: z.string().max(512).nullish(), name_en: z.string().max(256).nullish(),
  enemyNameEn: z.string().max(256).nullish(), enemyNameRu: z.string().max(256).nullish(),
});
export const sequential = z.object({
  rows: z.record(z.string(), z.number()), stages: z.array(floor).min(1).max(500),
}).transform(({rows, stages}) => {
  const sorted = stages.sort((a,b) => a.stage - b.stage);
  if (new Set(sorted.map(s => s.stage)).size !== stages.length ||
      new Set(sorted.map(s => s.codename)).size !== stages.length ||
      sorted.some(s => rows[s.codename] !== s.maxHealth)) throw Error('Inconsistent Sequential raw HP');
  return sorted;
});

type Stages = z.infer<typeof sequential>;

/** Compare only raw HP on consecutive matching floors. Ignore mechanics, combat time and EHP. */
export function projectSeq(global: Stages, china: Stages) {
  const base = global.at(-1)!;
  const byStage = new Map(china.map(s => [s.stage, s]));
  const ratios = [];
  for (const stage of global.slice(-5).reverse()) {
    const cn = byStage.get(stage.stage);
    if (!cn || stage.stage !== base.stage - ratios.length || cn.codename !== stage.codename ||
        !stage.enemyCode || stage.enemyCode.toLowerCase() !== cn.enemyCode?.toLowerCase()) break;
    ratios.push(stage.maxHealth / cn.maxHealth);
  }
  if (ratios.length < 3) return null;
  ratios.sort((a,b) => a-b);
  const mid = Math.floor(ratios.length / 2);
  const ratio = (ratios[mid] + ratios[ratios.length - 1 - mid]) / 2;
  if (ratios.some(r => Math.abs(r / ratio - 1) > 0.005)) return null;
  const stages = [];
  for (const cn of china.filter(s => s.stage > base.stage)) {
    if (cn.stage !== base.stage + stages.length + 1 || stages.length >= 20) break;
    stages.push({
      forecast: true as const, stage: cn.stage, codename: cn.codename, enemyCode: cn.enemyCode || cn.codename,
      cnName: plainText(cn.enemyNameEn || cn.name_en || '') || null, portrait: cn.portrait ?? null,
      cnMaxHealth: cn.maxHealth, maxHealth: Math.round(cn.maxHealth * ratio),
    });
  }
  return stages.length ? {baseStage: base.stage, baseMaxHealth: base.maxHealth, ratio,
    sampleFrom: base.stage - ratios.length + 1, stages} : null;
}

const position = z.object({order: z.int().positive(), boss_id: bossId});
export const frontier = z.object({bosses: z.array(position.extend({
  boss_num: z.int(), name: z.string().max(200).transform(plainText).pipe(z.string().min(1)),
  art: z.string(), preview: z.string(), displayWebpUrl: z.string().optional(), cardThumbnail: z.string().optional(),
  mechanics: z.array(z.object({index: z.string().max(12).transform(plainText), html: z.string().max(4000)})).max(32),
})).min(1).max(500)});

export const globalCards = z.object({standard: z.array(position.extend({
  name: z.string(), name_ru: z.string(), art: z.string(),
  last_phase: z.object({rowId: z.string()}).nullish(),
})).min(1)});

export function futureBosses(global: z.infer<typeof position>[], china: z.infer<typeof frontier>['bosses']) {
  const base = global.reduce((a,b) => a.order > b.order ? a : b);
  const ordered = [...china].sort((a,b) => a.order - b.order);
  const ids = new Set(global.map(b => b.boss_id.toLowerCase()));
  if (new Set(ordered.map(b => b.order)).size !== ordered.length ||
      ordered.find(b => b.order === base.order)?.boss_id.toLowerCase() !== base.boss_id.toLowerCase()) return [];
  const future = [];
  for (const boss of ordered.filter(b => b.order > base.order)) {
    const id = boss.boss_id.toLowerCase();
    if (boss.order !== base.order + future.length + 1 || ids.has(id) || future.length >= 10) break;
    ids.add(id);
    future.push(boss);
  }
  return future;
}
