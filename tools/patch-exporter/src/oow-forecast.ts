import {z} from 'zod';
import {OowForecastSchema} from '../../../packages/contracts/src/datasets/datamine-datasets';

const effectId = z.string().regex(/^[\w.-]{1,180}$/);
const references = z.array(z.object({id: effectId})).max(256).default([]);
const enemy = z.object({
  inherentBuffs: references,
  wave: z.int().positive(),
  mob: z.int().positive(),
  enemyKind: z.enum(['boss', 'elite', 'normal']),
  count: z.int().positive(),
  codeName: z.string().regex(/^[\w.-]{1,160}$/),
  hp: z.int().positive(),
});
const floor = z.object({
  dropBuffs: z.array(effectId).max(256).default([]),
  stageMutators: references,
  floor: z.int().positive(),
  maxHp: z.int().positive(),
  totalHp: z.int().positive(),
  enemies: z.array(enemy).min(1).max(256),
});
const season = z.object({
  season: z.int().positive(),
  floors: z.array(floor).min(1).max(256),
});
type Floor = z.infer<typeof floor>;
type Season = z.infer<typeof season>;

function consistent(s: Season) {
  return s.floors.every((f, i) => f.floor === i + 1 &&
    f.maxHp === Math.max(...f.enemies.map(e => e.hp)) &&
    f.totalHp === f.enemies.reduce((sum, e) => sum + e.count * e.hp, 0));
}

// Strip all remote presentation fields, paths and links before caching.
export const cnSeason = season.refine(consistent, 'Incomplete CN lineup');
export const cnSnapshot = z.array(cnSeason).min(3).max(4);
const localRefs = z.array(z.object({id: effectId, slot: z.string().nullish()})).default([]);
export const globalSeason = season.extend({
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  floors: z.array(floor.extend({
    stageMutators: localRefs,
    enemies: z.array(enemy.extend({inherentBuffs: localRefs})).nonempty(),
    resistanceInfo: z.object({effectiveMultiplier: z.number().positive(), resistPercent: z.number()}),
  })).nonempty(),
}).refine(consistent, 'Incomplete Global lineup');
type Global = z.infer<typeof globalSeason>;
export type Portrait = {
  nameEn?: string; nameRu?: string;
  imageThumb?: string | null; image?: string | null; lineupPortraitThumb?: string | null;
};

function lineup(f: Floor) {
  return f.enemies.map(e => [e.wave, e.count, e.codeName.toLowerCase()].join(':')).sort().join('|');
}

const effectIds = (items: {id: string}[]) => items.map(item => item.id);
const signature = (ids: string[]) => ids.slice().sort().join('|');

function sameEffects(a: Floor, b: Floor) {
  const affixes = (f: Floor) => signature(f.enemies.map(e =>
    [e.wave, e.mob, e.codeName.toLowerCase(), signature(effectIds(e.inherentBuffs))].join(':')));
  return signature(a.dropBuffs) === signature(b.dropBuffs) &&
    signature(effectIds(a.stageMutators)) === signature(effectIds(b.stageMutators)) && affixes(a) === affixes(b);
}

// A monster variant may have no tooltip of its own. Establish a name
// association only when both Global seasons consistently pair the IDs.
function relatedEffects(previous: Global, base: Global) {
  const pairs = new Map<string, string>();
  const candidates = new Set(base.floors.flatMap(f => f.enemies.flatMap(e => effectIds(e.inherentBuffs))));
  for (const id of candidates) {
    const parent = id.replace(/_Mon$/i, '');
    if (parent === id) continue;
    const paired = [previous, base].every(season => {
      const occurrences = season.floors.filter(f => f.enemies.some(e => e.inherentBuffs.some(b => b.id === id)));
      return occurrences.length > 0 && occurrences.every(f => f.stageMutators.some(b => b.id === parent));
    });
    if (paired) pairs.set(id, parent);
  }
  return Object.fromEntries(pairs);
}

// Extra Global floors reuse enemy lineups, but have their own effect sets.
// Only project stable floor effects and affixes shared by every enemy in both seasons.
function extraEffects(previous: Floor, base: Floor) {
  const stage = effectIds(base.stageMutators);
  const buffs = effectIds(base.enemies[0].inherentBuffs);
  return {
    dropBuffs: signature(previous.dropBuffs) === signature(base.dropBuffs) ? base.dropBuffs : [],
    stageMutators: signature(effectIds(previous.stageMutators)) === signature(stage) ? stage : [],
    inherentBuffs: [...previous.enemies, ...base.enemies].every(e =>
      signature(effectIds(e.inherentBuffs)) === signature(buffs)) ? buffs : [],
  };
}

// Allow roundoff in the exported large HP values, never a change of scale.
function close(a: number, b: number) {
  return Math.abs(a / b - 1) < 0.00001;
}
function matches(gl: Global, cn: Season, scale: number) {
  return cn.floors.every((f, i) => {
    const g = gl.floors[i];
    return g && lineup(g) === lineup(f) && close(g.maxHp / f.maxHp, scale) && close(g.totalHp / f.totalHp, scale);
  });
}

function shift(date: string, months: number, days = 0) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function nextDates(previous: Global, base: Global) {
  const a = new Date(previous.startDate);
  const b = new Date(base.startDate);
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  const startDate = shift(base.startDate, months);
  if (months <= 0 || shift(previous.startDate, months) !== base.startDate ||
      shift(previous.endDate, 0, 1) !== base.startDate || shift(base.endDate, 0, 1) !== startDate) return null;
  return {startDate, endDate: shift(startDate, months, -1)};
}

export function projectOow(previous: Global, base: Global, china: Season[], catalog: Map<string, Portrait>) {
  const dates = nextDates(previous, base);
  if (!dates || previous.season + 1 !== base.season || previous.floors.length !== base.floors.length) return null;
  const candidates = china.filter((cn, i) => {
    const prior = china[i - 1];
    const next = china[i + 1];
    const scale = base.floors[0].maxHp / cn.floors[0].maxHp;
    return prior && next && prior.season + 1 === cn.season && next.season === cn.season + 1 &&
      prior.floors.length === cn.floors.length && next.floors.length === cn.floors.length &&
      matches(previous, prior, scale) && matches(base, cn, scale);
  });
  if (candidates.length !== 1) return null;
  const anchor = candidates[0];
  const next = china[china.indexOf(anchor) + 1];
  const prior = china[china.indexOf(anchor) - 1];
  const slots = new Map<string, string>();
  for (const season of [previous, base]) {
    for (const f of season.floors) {
      for (const ref of [...f.stageMutators, ...f.enemies.flatMap(e => e.inherentBuffs)]) {
        if (ref.slot && /^type_[1-6]$/.test(ref.slot)) slots.set(ref.id, ref.slot);
      }
    }
  }
  const floors = [];
  for (const [i, gl] of base.floors.entries()) {
    // Global-only floors must uniquely repeat the same floor in BOTH seasons.
    let index = i;
    if (!anchor.floors[i]) {
      const mirrors = anchor.floors.filter((_, j) =>
        lineup(gl) === lineup(base.floors[j]) && lineup(previous.floors[i]) === lineup(previous.floors[j]) &&
        close(gl.maxHp / base.floors[j].maxHp, previous.floors[i].maxHp / previous.floors[j].maxHp));
      if (mirrors.length !== 1) return null;
      index = mirrors[0].floor - 1;
    }
    const source = next.floors[index];
    const extra = i !== index ? extraEffects(previous.floors[i], gl) : null;
    const matched = !extra && sameEffects(previous.floors[i], prior.floors[i]) && sameEffects(gl, anchor.floors[i]);
    const ratio = gl.maxHp / anchor.floors[index].maxHp;
    const {effectiveMultiplier, resistPercent} = gl.resistanceInfo;
    const enemies = source.enemies.map(e => {
      const local = catalog.get(e.codeName.toLowerCase());
      const hp = Math.round(e.hp * ratio);
      return {
        ...e, ...local, hp, floor: gl.floor,
        inherentBuffs: extra?.inherentBuffs ?? (matched ? effectIds(e.inherentBuffs) : []),
        key: `s${base.season + 1}_f${String(gl.floor).padStart(2, '0')}_w${e.wave}_${e.mob}`,
        nameEn: local?.nameEn || e.codeName, nameRu: local?.nameRu || local?.nameEn || e.codeName,
        combinedHp: hp * e.count, effectiveHp: Math.round(hp * effectiveMultiplier),
        resistanceInfo: {resistPercent},
      };
    });
    const maxHp = Math.max(...enemies.map(e => e.hp));
    const totalHp = enemies.reduce((sum, e) => sum + e.combinedHp, 0);
    floors.push({
      floor: gl.floor, sourceFloor: source.floor, baseMaxHp: gl.maxHp, maxHp, enemies,
      dropBuffs: extra?.dropBuffs ?? (matched ? source.dropBuffs : []),
      stageMutators: extra?.stageMutators ?? (matched ? effectIds(source.stageMutators) : []),
      mobCount: enemies.reduce((sum, e) => sum + e.count, 0),
      totalHp, resistPercent, effectiveHp: Math.round(totalHp * effectiveMultiplier),
      maxMobEffectiveHp: Math.round(maxHp * effectiveMultiplier),
    });
  }
  return OowForecastSchema.parse({
    season: base.season + 1, baseSeason: base.season, baseEndDate: base.endDate,
    cnSeason: next.season, ...dates, floors, effectSlots: Object.fromEntries(slots),
    relatedEffects: relatedEffects(previous, base),
  });
}
