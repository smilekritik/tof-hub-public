import fs from 'node:fs';
import path from 'node:path';
import {readGameSourceFileSync} from './game-source-reader';

/** Unreal row IDs are case insensitive. Never derive a portrait filename from an actor number. */
export function createBossGuide(raw: string) {
  const tables = [
    'Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Extra/SurvivalGuideDataTable_Overseas.json',
    'Hotta/Content/Resources/CoreBlueprints/DataTable/SurvivalGuideDataTable.json',
  ].map(file => {
    const full = path.join(raw, file);
    if (!fs.existsSync(full)) return [];
    const data = JSON.parse(readGameSourceFileSync(full, 'utf8').replace(/^\uFEFF/, ''));
    return Object.entries<any>(data[0]?.Rows ?? data.Rows ?? {}).map(([id, row]) => ({file, id, row}));
  });
  return (guideId?: string, actorKey?: string) => {
    if (!guideId && !actorKey) return;
    for (const table of tables) {
      const matches = table.filter(({id, row}) => guideId
        ? id.toLowerCase() === guideId.toLowerCase()
        : row.GuideName?.Key?.toLowerCase() === actorKey.toLowerCase());
      if (!matches.length) continue;
      if (matches.length !== 1) return;
      const {file, id, row} = matches[0];
      const key = row.GuideName?.Key;
      if (!key || (actorKey && key.toLowerCase() !== actorKey.toLowerCase())) return;
      const image = row.PictureNodeArray?.find(node => node.Title?.Key?.toLowerCase() === key.toLowerCase());
      const asset = image?.Photo?.AssetPathName;
      const png = asset?.startsWith('/Game/') && !asset.includes('..')
        ? asset.split('.')[0].replace(/^\/Game\//, 'Hotta/Content/') + '.png' : undefined;
      return {file, id, name: row.GuideName, png: png && fs.existsSync(path.join(raw, png)) ? png : undefined};
    }
  };
}
