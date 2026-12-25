import path from 'node:path';
import type { ExportValidationReport } from './selective-list';

/** Decide what to do with the raw result before loading the site-data pipeline. */
export function postExportStep(report: ExportValidationReport): 'analyze' | 'materialize' {
  if (report.mode === 'AdvancedMultype') return 'analyze';
  const checks = report.results;
  const missing = checks.filter(check => !check.found);
  if (!checks.length || missing.length || !report.valid) {
    const examples = missing.slice(0, 5).map(check => check.label).join('; ');
    const more = missing.length > 5 ? ` (+${missing.length - 5} more)` : '';
    throw new Error([
      `Incomplete ${report.mode} export: ${checks.length - missing.length}/${checks.length} required checks passed.`,
      examples ? `Missing: ${examples}${more}.` : 'Required output was not verified.',
      ...(report.mode === 'Pic' && missing.some(check => check.kind === 'data')
        ? ['Pic requires an existing complete text snapshot in the output directory.'] : []),
      `No site data was generated. See ${path.join(report.targetDir, 'export-validation.txt')}`,
    ].join(' '));
  }
  return 'materialize';
}
