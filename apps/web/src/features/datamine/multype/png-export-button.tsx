import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Tooltip } from '@tof-hub/ui';
import type { Locale } from '@tof-hub/i18n';
import type { MultypeCopy } from './multype-copy';
import type { MultypeMode, MultypeViewModel } from './multype-types';
import type { PngProgress, prepareMultypePng } from './multype-png';
import styles from './multype.module.css';

type Plan = ReturnType<typeof prepareMultypePng>;
type Props = {
  model: MultypeViewModel;
  mode: MultypeMode;
  icons?: Record<string, string>;
  copy: MultypeCopy;
  locale: Locale;
};

function sizeText({width, height}: Plan['output'], bytes: number, locale: Locale, estimate: boolean) {
  const size = new Intl.NumberFormat(locale, {
    style: 'unit', unit: bytes >= 100_000 ? 'megabyte' : 'kilobyte', maximumFractionDigits: 1,
  }).format(bytes / (bytes >= 100_000 ? 1_000_000 : 1000));
  return width + ' × ' + height + ' px · ' + (estimate ? '≈ ' : '') + size;
}

// Mount only when the tooltip opens. The measurement is reused on click.
function Estimate({prepare, copy, locale}: Pick<Props, 'copy' | 'locale'> & {prepare: () => Promise<Plan>}) {
  const [text, setText] = useState(copy.exportPreparing);
  useEffect(() => {
    let current = true;
    prepare().then(plan => {
      if (current) setText(sizeText(plan.output, plan.bytes, locale, true));
    }).catch(() => { if (current) setText(copy.exportMeasureError); });
    return () => { current = false; };
  }, [prepare, locale, copy]);
  return <span className={styles.pngTip}>{copy.exportTableImage}<strong>{text}</strong></span>;
}

export function PngExportButton({model, mode, icons, copy, locale}: Props) {
  const [progress, setProgress] = useState<PngProgress>();
  const bar = progress && 'completed' in progress ? {value: progress.completed, max: progress.total} : {};
  const [notice, setNotice] = useState('');
  const prepare = useMemo(() => {
    let pending: Promise<Plan> | undefined;
    return () => pending ??= import('./multype-png').then(({prepareMultypePng}) =>
      prepareMultypePng(model, {mode, icons, copy})
    ).catch(error => {
      pending = undefined;
      throw error;
    });
  }, [model, mode, icons, copy]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function download() {
    if (!model.totalVisibleValues) return setNotice(copy.exportNothing);
    setNotice('');
    setProgress({stage: 'exportPreparing'});
    try {
      const [plan, {exportMultypeTableToPng}] = await Promise.all([prepare(), import('./multype-png')]);
      const result = await exportMultypeTableToPng(plan, setProgress);
      setNotice(result ? copy.exportComplete + ' ' + sizeText(result, result.bytes, locale, false) : copy.exportBlobError);
    } catch {
      setNotice(copy.exportRendererError);
    } finally {
      setProgress(undefined);
    }
  }

  return <>
    <Tooltip portal dismissOnAction align="end" placement="bottom" content={model.totalVisibleValues
      ? <Estimate prepare={prepare} copy={copy} locale={locale} /> : copy.exportNothing}>
      <button type="button" className={`${styles.actionBtn} ${styles.actionBtnPrimary} ${styles.pngAction}`}
        onClick={download} disabled={!!progress} aria-busy={!!progress}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>
        <span>{copy.exportPng}</span>
        {progress && <progress aria-hidden="true" {...bar} />}
      </button>
    </Tooltip>
    {(progress || notice) && createPortal(
      <div className={styles.copyNotice} role="status">
        {progress ? <div className={styles.pngProgress}>
          <span>{copy[progress.stage]}</span>
          {progress.stage === 'exportIcons' && <strong>{progress.completed} / {progress.total}</strong>}
          {progress.stage === 'exportRendering' && <strong>{Math.floor(100 * progress.completed / progress.total)}%</strong>}
          <progress aria-label={copy[progress.stage]} {...bar} />
        </div> : notice}
      </div>, document.body
    )}
  </>;
}
