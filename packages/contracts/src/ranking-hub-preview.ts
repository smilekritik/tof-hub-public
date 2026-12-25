import {z} from 'zod';

const elements = ['Physical', 'Flame', 'Frost', 'Volt', 'Altered'] as const;
const order = new Map<string, number>(elements.map((element, index) => [element, index]));
const defaultTracks = [...elements.map(element => [element]), ['Physical', 'Flame'], ['Frost', 'Volt']];

/** Match the hub's unordered element buttons to the existing 100-row ranking cache keys. */
export function hubRankingTracks(tracks: readonly (readonly string[])[] = defaultTracks): string[] {
  const known = new Set<string>(['all']);
  for (const track of tracks) {
    if (!track.length || track.length > 2 || track.some(element => !order.has(element)) || new Set(track).size !== track.length) continue;
    known.add([...track].sort((a, b) => order.get(a)! - order.get(b)!).join('-'));
  }
  return [...known];
}
const stat = z.object({type: z.string(), value: z.number()});
// Only public fields needed to render and score the five displayed rows. Never copy capture metadata or private IDs.
const gear = z.object({slot: z.string(), stars: z.number(), enhancement: z.number(), titan: z.boolean(), augmented: z.boolean(),
  rareId: z.string().nullable(), rareLevel: z.number().nullable(), stats: z.array(stat), statsBeforeTitan: z.array(z.number().nullable()).nullable(),
  augments: z.array(stat), augmentCount: z.number().nullable().optional()});
const row = z.object({rank: z.number().int().positive(), score: z.number(), maxScore: z.number(), track: z.string(), verified: z.boolean().optional(),
  player: z.object({nickname: z.string().nullable(), uid: z.string().nullable(), region: z.string().nullable(), serverId: z.string().nullable()}),
  gear: z.array(gear).max(32)});
export const hubRankingBoardSchema = z.object({rows: z.array(row).max(5), total: z.number().int().nonnegative().optional(),
  snapshotAt: z.iso.datetime().optional(), updating: z.boolean().optional()});
const track = z.string().refine(value => value === 'all' || hubRankingTracks([value.split('-')]).includes(value));
export const hubRankingPreviewSchema = z.object({tracks: z.array(track).min(1).max(16), boards: z.record(track, hubRankingBoardSchema)})
  .refine(value => new Set(value.tracks).size === value.tracks.length && Object.keys(value.boards).every(key => value.tracks.includes(key)));
export type HubRankingBoard = z.infer<typeof hubRankingBoardSchema>;
export type HubRankingEntry = z.infer<typeof row>;
export type HubRankingPreview = z.infer<typeof hubRankingPreviewSchema>;
