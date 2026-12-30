import { seqLostSeconds } from './seq-domain';
import type { SeqChartRow, SeqChartKey } from './seq-types';

/**
 * Generates and downloads a CSV export for Sequential stages.
 */
export interface SeqRequiredDamageExport {
  /** Required cactus damage by stage number; missing stages export empty cells. */
  requiredDamage: Map<number, number>;
  resistIgnore: number;
  damageBonus: number;
  supportLevel: number;
  baseDamagePercent: number;
}

// Some names originate in external forecasts. Keep them text in spreadsheets.
function csvText(value: string | undefined | null) {
  const text = (value ?? '').replace(/[\r\n]+/g, ' ');
  const prefix = /^[\s\p{Cf}]*[=+@-]/u.test(text) ? "'" : '';
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}

export function buildSeqCsv(
  input: SeqChartRow[],
  chartKey: SeqChartKey,
  required?: SeqRequiredDamageExport
): string {
  let headers: string[] = [];
  let rows: string[] = [];

  if (chartKey === 'effective') {
    const percent = (value: number | undefined) =>
      value === undefined ? '' : `${Math.round(value * 100)}%`;
    headers = [
      'Stage',
      'Codename',
      'MaxHealth',
      'Def',
      'ResistIgnore',
      'SpaceSupportSequentialLevel',
      'SequentialDamageBonus',
      'BaseDamagePercent',
      'LostCombatSeconds',
      'RequiredCactusDamage150s',
      'Forecast', 'AssumedDef',
    ];
    rows = input.map((s) => {
      const value = required?.requiredDamage.get(s.stage);
      return [
        s.stage,
        csvText(s.enemyNameEn || s.codename),
        s.maxHealth,
        s.forecast ? '' : s.def ?? '',
        percent(required?.resistIgnore),
        required?.supportLevel ?? '',
        percent(required?.damageBonus),
        percent(required?.baseDamagePercent),
        seqLostSeconds(s.stage),
        value === undefined ? '' : Math.round(value),
        s.forecast ? 'CN' : '', s.forecast ? s.assumedDef : '',
      ].join(',');
    });
  } else if (chartKey === 'pure') {
    headers = ['Stage', 'Codename', 'MaxHealth', 'Atk', 'Def', 'CritResist', 'Powercreep', 'Forecast'];
    rows = input.map((s) =>
      [
        s.stage,
        csvText(s.enemyNameEn || s.codename),
        s.maxHealth,
        ...(s.forecast ? ['', '', '', s.powercreep.toFixed(2) + '%', 'CN'] : [s.atk ?? '', s.def ?? '', s.critResist, s.powercreep.toFixed(2) + '%', '']),
      ].join(',')
    );
  } else {
    // powercreep
    headers = ['Stage', 'Codename', 'EffectiveHp', 'PowercreepPercent', 'MechanicsNote', 'Forecast'];
    rows = input.map((s) =>
      [
        s.stage,
        csvText(s.enemyNameEn || s.codename),
        s.effectiveHp,
        s.powercreep.toFixed(2) + '%',
        s.forecast ? '' : csvText(s.mechanicsNote),
        s.forecast ? 'CN' : '',
      ].join(',')
    );
  }

  return [headers.join(','), ...rows].join('\n');
}

export function exportSeqCsv(input: SeqChartRow[], chartKey: SeqChartKey, required?: SeqRequiredDamageExport): void {
  if (!input.length) return;
  const fileName = `${chartKey}-sequential-stage-${input[0].stage}-to-${input.at(-1)?.stage}.csv`;
  const csvContent = buildSeqCsv(input, chartKey, required);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Rasterizes an SVG element to a high-DPI PNG and triggers client download.
 */
export async function exportSvgAsPng(
  svgElement: SVGSVGElement,
  fileName: string,
  scale: number = 2
): Promise<void> {
  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(svgElement);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(svgBlob);

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = blobUrl;
  });

  const width = (svgElement.viewBox.baseVal.width || 1800) * scale;
  const height = (svgElement.viewBox.baseVal.height || 760) * scale;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    URL.revokeObjectURL(blobUrl);
    return;
  }

  ctx.drawImage(img, 0, 0, width, height);
  URL.revokeObjectURL(blobUrl);

  const pngBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png')
  );
  if (!pngBlob) return;

  const url = URL.createObjectURL(pngBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
