import { gameAsset } from '@tof-hub/game-assets';
import { drawChartWatermark } from '../components/chart-branding';
import { downloadBlob } from '@/lib/download';
import { encodeBands } from './png-bands';
import { sourceIconPath } from './buff-source';
import { buffFileLabel } from './multype-labels';
import type { MultypeCopy } from './multype-copy';
import type { MultypeMode, MultypeViewModel } from './multype-types';

const width = 216, gap = 8, padding = 16, heading = 80, top = 46;
const font = '13px Arial, sans-serif';
const bold = 'bold ' + font;
type Options = {mode: MultypeMode; icons?: Record<string, string>; copy: MultypeCopy};
export type PngProgress =
  | {stage: 'exportPreparing' | 'exportEncoding'}
  | {stage: 'exportIcons' | 'exportRendering'; completed: number; total: number};
type Progress = (progress: PngProgress) => void;

export function pngOutput(layout: {width: number; height: number}, bands: boolean, fallback = false) {
  const maxEdge = bands ? 30000 : 16384;
  const budget = bands ? 180_000_000 : fallback ? 16_000_000 : 80_000_000;
  const scale = Math.min(3, maxEdge / Math.max(layout.width, layout.height),
    Math.sqrt(budget / (layout.width * layout.height)));
  return {scale, width: Math.floor(layout.width * scale), height: Math.floor(layout.height * scale)};
}

// Keep the familiar horizontal grid for ordinary tables. For a full scan, pack
// the same cells top to bottom, then left to right, repeating both headers.
export function positionColumns<T extends {height: number}>(columns: T[][]) {
  const heights = columns.map(rows => rows.reduce((sum, row) => sum + row.height, heading));
  const max = Math.max(...heights);
  const fullWidth = columns.length * (width + gap);
  const wrap = fullWidth > 18000 || max > 7000 || fullWidth * max > 76_000_000;
  const limit = wrap ? Math.max(1000, Math.ceil(Math.sqrt(heights.reduce((s, h) => s + h, 0) * (width + gap) / 1.4))) : max;
  const blocks: {index: number; rows: T[]; x: number; y: number; height: number}[] = [];
  let x = padding, y = top, bottom = top;
  columns.forEach((rows, index) => {
    let start = 0;
    do {
      if (y > top && (!wrap || y + heading + (rows[start]?.height ?? 0) > top + limit)) {
        x += width + gap;
        y = top;
      }
      let end = start, height = heading;
      while (end < rows.length && (end === start || y + height + rows[end].height <= top + limit)) {
        height += rows[end++].height;
      }
      blocks.push({index, rows: rows.slice(start, end), x, y, height});
      bottom = Math.max(bottom, y + height);
      y += height + gap;
      start = end;
    } while (start < rows.length);
  });
  return {blocks, wrap, width: x + width + padding, height: bottom + padding + 24};
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/(?<=\s|_)|(?<=[a-z])(?=[A-Z])/u)) {
    if (line && ctx.measureText(line + word).width > max) {
      lines.push(line.trimEnd());
      line = '';
    }
    if (ctx.measureText(word).width <= max) line += word;
    else for (const char of word) {
      if (ctx.measureText(line + char).width > max) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

async function loadIcons(paths: Set<string>, progress: Progress) {
  let completed = 0;
  if (paths.size) progress({stage: 'exportIcons', completed, total: paths.size});
  const images = new Map<string, HTMLImageElement>();
  const queue = paths.values();
  await Promise.all(Array.from({length: 8}, async () => {
    for (const path of queue) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = gameAsset(path);
      try {
        await image.decode();
        images.set(path, image);
      } catch {
        // A missing thumbnail must not prevent downloading the data.
      }
      progress({stage: 'exportIcons', completed: ++completed, total: paths.size});
    }
  }));
  return images;
}

export function prepareMultypePng(model: MultypeViewModel, {mode, icons, copy}: Options) {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const paths = new Set<string>();
  let characters = 0, iconCount = 0;
  const columns = model.groups.flatMap(group => group.subColumns.map(sub => ({group, sub})));
  const layout = positionColumns(columns.map(({sub}) => sub.values.map(value => {
    const source = value.sources?.[0];
    const icon = source && icons && sourceIconPath(source, icons, value.sharedPassive);
    if (icon) paths.add(icon);
    const max = width - 26 - (icon ? 32 : 0);
    const label = buffFileLabel(value.displayLabel);
    const split = source ? label.indexOf(' · ') : -1;
    const badge = mode !== 'calculator' && value.allValueKeys.length > 1 ? '  ×' + value.allValueKeys.length : '';
    ctx.font = value.sourceKey ? bold : font;
    const title = wrapText(ctx, (split < 0 ? label : label.slice(0, split)) + badge, max);
    const slot = split >= 0 ? label.slice(split + 3) : value.sourceKey && !source ? copy.unlinked : '';
    ctx.font = font;
    const details = wrapText(ctx, [slot, value.effectLabel].filter(Boolean).join('   '), max);
    characters += title.join('').length + details.join('').length;
    if (icon) iconCount++;
    return {title, icon, details, strong: !!value.sourceKey, height: Math.max(icon ? 42 : 0, 16 * (title.length + details.length) + 16)};
  })));
  const high = pngOutput(layout, true);
  const bands = typeof CompressionStream !== 'undefined' && high.width * high.height > 8_000_000;
  const output = bands ? high : pngOutput(layout, false);
  // A sparse table compresses much better than an equally wide full scan.
  // Approximate text, thumbnails, borders and the flat background separately.
  const pixels = output.width * output.height;
  const occupied = layout.blocks.reduce((area, block) => area + block.height * width, 0) * output.scale ** 2;
  const bytes = Math.round((characters * 69 + iconCount * 1700 + layout.blocks.length * 2300
    + model.totalVisibleValues * 200) * output.scale ** 1.4 + pixels * .005 + (pixels - occupied) * .016);
  return {columns, layout, paths, output, bands, bytes};
}

export async function exportMultypeTableToPng(
  plan: ReturnType<typeof prepareMultypePng>, progress: Progress,
) {
  const {columns, layout, paths, output, bands} = plan;
  const images = await loadIcons(paths, progress);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: bands});
  if (!ctx) return;
  const rect = (x: number, y: number, w: number, h: number, fill: string, border: string) => {
    ctx.fillStyle = fill;
    ctx.strokeStyle = border;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.stroke();
  };
  const draw = (scale: number, offset: number, rows: number) => {
    ctx.setTransform(scale, 0, 0, scale, 0, -offset);
    ctx.imageSmoothingQuality = 'high';
    const start = offset / scale - 2, end = (offset + rows) / scale + 2;
    ctx.fillStyle = '#0d0a14';
    ctx.fillRect(0, 0, layout.width, layout.height);
    ctx.fillStyle = '#f4f0f6';
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.fillText('Tower of Fantasy · Multype', padding, 28, layout.width - padding * 2);
    drawChartWatermark(ctx, padding, layout.height - padding, '#cbc4d4', 14);
    for (const {index, rows, x, y, height} of layout.blocks) {
      if (y + height < start || y > end) continue;
      const {group, sub} = columns[index];
      const {accentSoft, accentPanel, accentLine, accentInk} = sub.surface;
      ctx.font = bold;
      if (layout.wrap || columns[index - 1]?.group !== group) {
        const groupWidth = layout.wrap ? width : group.subColumns.length * (width + gap) - gap;
        rect(x, y, groupWidth, 30, group.accentWash, group.accentLine);
        ctx.fillStyle = '#f4f0f6';
        ctx.fillText(group.displayLabel, x + 8, y + 20, groupWidth - 16);
      }
      rect(x, y + 36, width, height - 36, accentSoft, accentLine);
      rect(x, y + 36, width, 34, accentPanel, accentLine);
      ctx.fillStyle = accentInk;
      ctx.fillText(sub.displayLabel + ' (' + sub.values.length + ')', x + 8, y + 58, width - 16);
      let cursor = y + heading - 4;
      for (const row of rows) {
        if (cursor > end) break;
        if (cursor + row.height < start) {
          cursor += row.height;
          continue;
        }
        rect(x + 5, cursor, width - 10, row.height - 4, '#ffffff70', '#00000024');
        const img = row.icon && images.get(row.icon);
        if (img) ctx.drawImage(img, x + 8, cursor + (row.height - 34) / 2, 30, 30);
        const left = x + (row.icon ? 45 : 13);
        let baseline = cursor + 17;
        ctx.font = row.strong ? bold : font;
        ctx.fillStyle = '#15101a';
        for (const line of row.title) {
          ctx.fillText(line, left, baseline);
          baseline += 16;
        }
        ctx.font = font;
        ctx.fillStyle = '#383143';
        for (const line of row.details) {
          ctx.fillText(line, left, baseline);
          baseline += 16;
        }
        cursor += row.height;
      }
    }
  };

  // Keep the native encoder for small tables and as a lower-resolution fallback.
  const attempts = bands ? [output, pngOutput(layout, false)] : [output];
  if (layout.width * layout.height * output.scale ** 2 > 16_000_000) attempts.push(pngOutput(layout, false, true));
  for (const size of attempts) {
    let blob: Blob | null = null;
    try {
      canvas.width = size.width;
      progress({stage: 'exportRendering', completed: 0, total: size.height});
      if (bands && size === output) {
        blob = await encodeBands(size.width, size.height, (y, rows) => {
          if (y === 0) canvas.height = rows;
          draw(size.scale, y, rows);
          const pixels = ctx.getImageData(0, 0, size.width, rows).data;
          if (!pixels[3] || ctx.isContextLost?.()) throw new Error('Canvas unavailable');
          progress(y + rows === size.height ? {stage: 'exportEncoding'} :
            {stage: 'exportRendering', completed: y + rows, total: size.height});
          return pixels;
        });
      } else {
        canvas.height = size.height;
        draw(size.scale, 0, size.height);
        progress({stage: 'exportEncoding'});
        blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
      }
    } catch {
      // Some devices expose canvas and zlib but cannot allocate the requested width.
    } finally {
      canvas.width = canvas.height = 0;
    }
    if (blob) {
      downloadBlob(blob, 'image/png', 'tof-multype-table.png');
      return {...size, bytes: blob.size};
    }
  }
}
