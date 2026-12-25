import {createHash} from 'node:crypto';

const UI_ROOT = 'Hotta/Content/Resources/UI';
const excludedFolder = /\/(?:LeisureRoom|Dorms|MLESushe|skill_button)(?:\/|$)/i;
const backgroundName = /(?:bgk?|bkg|background|wallpaper|beijing|huodongzh[12]|(?:^|[_-])bj)/i;
const controlName = /(?:button|btn|frame|_icon(?:_|$)|_tab(?:_|$)|instruction|_task(?:_|\d|$)|_tip(?:_|$)|_logo(?:_|$)|(?:^|[_-])(?:mask|noise|normal|depth|font)(?:_|\d|$))/i;

export interface BackgroundFamily {
  root: string;
  subCategory: 'events' | 'gashapon' | 'others';
  automatic: boolean;
}

export interface BackgroundClassification {
  subCategory: 'events' | 'gashapon' | 'others';
  themeTag: string;
  title: {en: string; ru: string};
  automatic: boolean;
  reason: string;
}

/** Game package identities are case-insensitive; served files keep exact source case. */
export function canonicalArtworkPath(value: unknown): string {
  const clean = String(value || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const source = /^Content\//i.test(clean) ? 'Hotta/' + clean : clean;
  if (!/^(?:Hotta|Engine)\/Content\//i.test(source) || source.split('/').some(part => !part || /^\.{1,2}$/.test(part) || /[\x00-\x1f:<>|?*]/.test(part))) return '';
  return source;
}

export function artworkPackageKey(sourcePath: string) {
  return canonicalArtworkPath(sourcePath).toLowerCase();
}

export function backgroundArtworkId(sourcePath: string) {
  const key = artworkPackageKey(sourcePath);
  const slug = key.replace(/^.*?\/resources\/ui\//, '').replace(/[^a-z0-9_-]+/g, '_').slice(0, 100);
  return 'art_bg_' + slug + '_' + createHash('sha256').update(key).digest('hex').slice(0, 10);
}

/** The selective extractor gets background-like textures from additional, bounded families;
 * separately traced UI assets keep their own established rules. */
export const ARTWORK_BACKGROUND_EXPORT_PATTERNS = [
  `${UI_ROOT}/Activity/(?:[^/]+/)*[^/]*(?:bg|bkg|bgk|background|wallpaper|beijing|huodongZH[12])[^/]*\\.uasset:png`,
  `${UI_ROOT}/GWZJ/renwu/beijing/[^/]+\\.uasset:png`,
  `${UI_ROOT}/fuben/taofazuozhan/BG(?:[_-][a-z0-9]+|[0-9]+)?\\.uasset:png`,
] as const;

export function artworkFamilyExportPatterns(families: readonly BackgroundFamily[]): string[] {
  const patterns = new Set<string>(ARTWORK_BACKGROUND_EXPORT_PATTERNS);
  for (const family of families) {
    const safe = canonicalArtworkPath(family.root);
    if (!safe || excludedFolder.test(safe)) continue;
    const root = safe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    patterns.add(`${root}/(?:[^/]+/)*[^/]*(?:bg|bkg|bgk|background|wallpaper|beijing|huodongZH[12]|_bj)[^/]*\\.uasset:png`);
  }
  return [...patterns].sort();
}

export function exactArtworkExportPattern(sourcePath: string): string | null {
  const clean = canonicalArtworkPath(sourcePath);
  return clean ? clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.uasset:png' : null;
}

/** Future unrecognised wide textures enter review, not the public catalog. A ratio
 * alone cannot differentiate a clean illustration from a promotional UI screenshot. */
export function classifyArtworkBackground(sourcePath: string, width: number, height: number, families: readonly BackgroundFamily[] = []): BackgroundClassification | null {
  const source = canonicalArtworkPath(sourcePath);
  if (!source || excludedFolder.test(source)) return null;
  if (width < 960 || height < 540 || width / height < 1.4 || width / height > 3.1) return null;
  const key = source.toLowerCase(), base = source.split('/').at(-1)!;
  const family = families.filter(row => key.startsWith(row.root.toLowerCase() + '/')).sort((a, b) => b.root.length - a.root.length)[0];
  if (!key.startsWith(UI_ROOT.toLowerCase() + '/') && !family) return null;
  if (controlName.test(base) || /\/activitygroup\/icon\//i.test(source)) return null;
  // The reviewed 1502x722 / 1504x736 BKG/Hd panels contain a white fade, branding or labels.
  if ((width === 1502 && height === 722 || width === 1504 && height === 736) && /(?:bkg|bgk)/i.test(base)) return null;

  if (/\/ui\/fuben\/taofazuozhan\/[^/]+$/.test(key)) {
    if (!/^bg(?:[_-][a-z0-9]+|\d+)?$/i.test(base)) return null;
    return {subCategory: 'others', themeTag: 'raid_background', title: {en: 'Raid Background — ' + base, ru: 'Фон рейда — ' + base}, automatic: false, reason: 'Raid folder shares UI panels; check the actual artwork.'};
  }
  const gacha = key.includes('/ui/advancedgashapon/');
  const wish = key.includes('/ui/chouka/') || key.includes('/ui/activity/choujiangup/');
  const event = key.includes('/ui/activity/');
  const characterBackground = key.includes('/ui/gwzj/renwu/beijing/');
  if (!gacha && !wish && !event && !characterBackground && !family) return null;
  if (!gacha && !characterBackground && !backgroundName.test(base) && !/\/(?:bg|beijing|background)\//i.test(source)) return null;

  if (gacha || key.includes('/ui/chouka/')) {
    const cleanGacha = gacha && (/^T_BackgroundTexture_\d+$/i.test(base) || /\/niudan_jihe_bg\//i.test(source));
    return {subCategory: 'gashapon', themeTag: 'gashapon_background', title: {en: 'Gashapon Wallpaper — ' + base, ru: 'Фон гасяпона — ' + base},
      automatic: cleanGacha, reason: cleanGacha ? 'Known background texture family.' : 'Wide gashapon image; review for promotional interface or character card.'};
  }

  const version = key.match(/\/newggy\/(\d+(?:_\d+)+)\//)?.[1];
  const knownSeason = /\/activity\/huodong\/newggy\/saiji\/\d+\//i.test(source) && /^huodongZH2_.*bg/i.test(base);
  const cleanIntro = /\/activity\/huodong\/newggy\/xinren\/huodongzh1_\d+$/i.test(source);
  const roadmap = Boolean(version) && /^UI_BBJHHD_Bkg\d+$/i.test(base);
  const explicitTextureName = /^(?:bg|bkg|bgk|background|wallpaper|beijing)/i.test(base) || /[_-](?:bg|bj|beijing)\d*$/i.test(base);
  const automatic = !wish && (knownSeason || cleanIntro || roadmap || (family?.automatic === true && explicitTextureName));
  const label = version?.replaceAll('_', '.');
  return {subCategory: event ? 'events' : family?.subCategory ?? 'others', themeTag: version ? 'version_' + version : 'event_background',
    title: label && roadmap ? {en: 'Version ' + label + ' — Event Background', ru: 'Версия ' + label + ' — Фон события'}
      : {en: 'Event Background — ' + base, ru: 'Фон события — ' + base},
    automatic, reason: automatic ? 'Verified event background family.' : wish ? 'Special Order UI often has branding and fade overlays.' : 'Potential game background; review the artwork.'};
}