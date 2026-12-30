import { useEffect, useState, type ReactNode } from 'react';
import { localized, translateUiText, type Locale } from '@tof-hub/i18n';
import { gameAsset } from '@tof-hub/game-assets';
import { GameRichText, Modal } from '@tof-hub/ui';
import { copyText } from '@/lib/clipboard';
import { buildRankedModuleDescription } from '@/features/info-sections/common/pet-module-text';
import { buffSlot, sourceIconPath } from './buff-source';
import { MULTYPE_COPY } from './multype-copy';
import { buffFileLabel } from './multype-labels';
import type { BuffSource, MultypeValueItem, MultypeViewProps } from './multype-types';
import styles from './multype.module.css';

type DetailItem = Pick<MultypeValueItem, 'displayLabel' | 'sources' | 'allValueKeys' | 'effectDetails' |
  'sharedPassive' | 'manualRenameLabels' | 'tooltipLines' | 'aiGuessSuitName'>;

export function SourceIcon({source, icons, passive}: {source: BuffSource; icons: Record<string, string>; passive?: boolean}) {
  const icon = sourceIconPath(source, icons, passive);
  return icon ? (
    <img className={styles.sourceIcon} data-trait={source.slot.startsWith('trait/')}
      data-icon={passive ? 'passive' : source.kind.split('/')[0]}
      src={gameAsset(icon)} alt="" width={30} height={30} loading="lazy" decoding="async" />
  ) : null;
}

export function descriptions(item: DetailItem) {
  const texts = new Map<string, string>();
  const levels = new Map<number, string>();
  for (const source of item.sources ?? []) {
    const text = source.description || source.scanDescription;
    if (!text?.trim()) continue;
    if (source.rankBase) texts.set(source.rankBase.text, source.rankBase.slot);
    if (source.family) levels.set(source.family.level, text);
    else if (!texts.has(text)) texts.set(text, source.slot);
  }
  if (levels.size) {
    // The catalog already localized each level. Only merge ranks still in this cell.
    const text = buildRankedModuleDescription([...levels].map(([level, desc_en]) => ({level, desc_en})), false);
    if (text) texts.set(text, 'module');
  }
  return [...texts];
}

export function packageTips(item: DetailItem, tips?: Record<string, string>) {
  const grouped = new Map<string, string[]>();
  if (tips) for (const file of item.allValueKeys) {
    const tip = tips[file];
    if (!tip || item.sources?.some(row => row.description === tip || row.scanDescription === tip)) continue;
    const files = grouped.get(tip) ?? [];
    files.push(buffFileLabel(file));
    grouped.set(tip, files);
  }
  return [...grouped];
}

export function matrixRank(item: DetailItem, slot?: string) {
  const rows = item.sources ?? [];
  if (rows[0]?.kind !== 'matrices') return;
  const ranks = rows.filter(row => !slot || row.slot === slot).map(row => Number(row.slot.split('/')[1]));
  if (ranks.length && ranks.every(Number.isInteger)) return Math.max(...ranks);
}

function FileAction({label, ariaLabel, copied, onClick}: {
  label: string; ariaLabel?: string; copied: boolean; onClick: () => void;
}) {
  return (
    <button type="button" className={styles.fileAction} aria-label={ariaLabel} onClick={onClick} data-copied={copied}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {copied ? <path d="m4 12 5 5L20 6" /> : <>
          <rect x="8" y="8" width="13" height="13" rx="2" />
          <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1" />
        </>}
      </svg>
      {label}
    </button>
  );
}

function SourceLink({href, label, hint}: {href?: string; label: string; hint: string}) {
  if (!href) return label;
  return (
    <a className={styles.sourceLink} href={href} target="_blank" rel="noopener noreferrer"
      title={hint} aria-label={[label, hint].join(' · ')}>
      {label}
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 3H3v10h10v-3M8 8l6-6m-5 0h5v5" />
      </svg>
    </a>
  );
}

export function SourceDialog({item, category, locale, onClose, icons, fileTips, children, icon, inset}: {
  item: DetailItem;
  category?: {main: string; sub: string};
  children?: ReactNode;
  icon?: string;
  inset?: number;
  locale: Locale;
  onClose: () => void;
  icons?: Record<string, string>;
  fileTips?: MultypeViewProps['fileTips'];
}) {
  const copy = localized(MULTYPE_COPY, locale);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const texts = descriptions(item);
  const tips = packageTips(item, fileTips);
  const source = item.sources?.[0];
  const multiSlot = new Set(item.sources?.map(row => row.family?.level ?? row.slot)).size > 1;
  const files = item.allValueKeys.map(file => {
    const slots = multiSlot ? item.sources?.filter(row => row.file === file)
      .map(row => row.family ? buffSlot(row.slot, locale) + ' · ' + row.family.level
        : row.traitLevel ? buffSlot(row.slot, locale, row.traitLevel)
        : row.slot.replace(/^(?:\d+pc|star)\/(\d+)$/, '$1★')) : [];
    return {file, name: buffFileLabel(file), levels: [...new Set(slots)].join(', ')};
  });
  const skill = item.sharedPassive ? undefined : source?.skillName;
  const [name, ...parts] = item.displayLabel.split(' · ');
  const matrix = source?.kind === 'matrices';
  const pieces = matrix && buffSlot(source.slot, locale).split(' · ')[0];
  const title = !source ? buffFileLabel(item.displayLabel) : matrix && source.carrier
    ? (locale === 'ru' && source.carrier.ru) || source.carrier.en : name;
  const subtitle = !source ? copy.unlinked : skill || (matrix || item.sharedPassive ? '' : parts.join(' · '));
  const weapon = item.sharedPassive ? undefined : source?.weapon || item.aiGuessSuitName;
  async function copyFiles(keys: string[]) {
    const ok = await copyText(keys.join('\n'));
    setCopied(ok ? keys.join('\n') : '');
  }

  return (
    <Modal isOpen onClose={onClose} size="lg" appearance="tool" viewportTopInset={inset}>
      <Modal.Header>
        <div className={styles.detailHeading} data-matrix={matrix}>
          {icon ? <img src={icon} alt="" /> : source && icons && <SourceIcon source={source} icons={icons} passive={item.sharedPassive} />}
          <div className={styles.detailIdentity}>
            <Modal.Title className={styles.detailTitle}>
              <SourceLink href={item.sharedPassive ? undefined : source?.simulacrumHref} label={title} hint={copy.openTab} />
              {item.sharedPassive && <span>{parts[0]}</span>}
              {skill && source && <span>{buffSlot(source.slot, locale)}</span>}
              {pieces && <span>{locale === 'ru' ? pieces.replace('pc', ' шт.') : pieces}</span>}
              {matrix && <b>{parts.at(-1)}</b>}
            </Modal.Title>
            <div className={styles.detailSubtitle}>
              {subtitle && <strong>
                {skill && source?.skillIcon && <img src={gameAsset(source.skillIcon)} alt="" width={22} height={22} />}
                {subtitle}
              </strong>}
              {weapon && <span>{weapon}</span>}
            </div>
          </div>
        </div>
      </Modal.Header>
      <Modal.Body className={styles.detailBody}>
        {item.effectDetails && <strong className={styles.detailEffect}>{item.effectDetails}</strong>}
        {source && !texts.length && !tips.length && !source.modelPassive && <p className={styles.detailMeta}>{copy.missingText}</p>}
        {texts.length > 0 && item.sources?.some(s => s.needsReview) && <strong className={styles.detailEffect}>{copy.uncertainLink}</strong>}
        {tips.map(([tip, names]) => (
          <div className={styles.detailText} key={tip}>
            <strong>{copy.buffTooltip}</strong>
            {names.length < item.allValueKeys.length && <div className={styles.detailMeta}>{names.join(', ')}</div>}
            <GameRichText text={tip} />
          </div>
        ))}
        {tips.length > 0 && texts.length > 0 && <strong className={styles.detailMeta}>{copy.source}</strong>}
        {texts.map(([text, slot]) => (
          <div key={text} className={styles.detailText}>
            {texts.length > 1 && <strong>
              <SourceLink href={item.sources?.find(row => row.slot === slot)?.simulacrumHref} hint={copy.openTab}
                label={buffSlot(slot, locale, item.sources?.find(row => row.slot === slot)?.traitLevel)} />
            </strong>}
            {text.split(/\n+/).map((line, i) => (
              <GameRichText key={i} text={line} rank={matrixRank(item, texts.length > 1 ? slot : undefined)} />
            ))}
          </div>
        ))}
        {[...new Set(item.sources?.map(row => row.modelNote))].map(note => note &&
          <p key={note} className={styles.detailMeta}><strong>{source?.modelPassive === 'build'
            ? translateUiText('Build card', locale) : translateUiText('Damage multiplier', locale)}</strong> · {note}</p>)}
        {item.sharedPassive && <ul className={styles.passiveCarriers}>
          {item.sources?.map(row => (
            <li key={row.id}>
              {icons && <SourceIcon source={row} icons={icons} />}
              <div>
                <strong><SourceLink href={row.simulacrumHref} label={(locale === 'ru' && row.ru) || row.name} hint={copy.openTab} /></strong>
                {row.weapon && <span>{row.weapon}</span>}
              </div>
            </li>
          ))}
        </ul>}
        {children}
        {files.length > 0 && <div className={styles.detailFiles}>
          <div className={styles.fileHeading}>
            <h3>{copy.aiSourceFiles} <span>{files.length}</span></h3>
            {files.length > 1 && <FileAction label={copy.copyAll} copied={!!copied?.includes('\n')}
              onClick={() => void copyFiles(files.map(row => row.name))} />}
          </div>
          <div className={styles.fileList}>
            {files.map(({file, name, levels}) => (
              <div key={file} className={styles.fileRow}>
                {levels && <span>{levels}</span>}
                <code>{name}</code>
                <FileAction label={copy.copyFile} ariaLabel={copy.copyOriginalAria.replace('{key}', name)}
                  copied={copied === name} onClick={() => void copyFiles([name])} />
              </div>
            ))}
          </div>
          <dl className={styles.sourcePath}>
            {category && <div><dt>{copy.main}</dt><dd>{category.main}</dd></div>}
            {category && <div><dt>{copy.sub}</dt><dd>{category.sub}</dd></div>}
            {source && <div><dt>{copy.source}</dt><dd>{item.tooltipLines[0]}</dd></div>}
          </dl>
          {item.manualRenameLabels.length > 0 && <div className={styles.detailMeta}>{copy.manualRename} · {item.manualRenameLabels.join(' · ')}</div>}
          <div role="status" className={copied === '' ? styles.detailMeta : 'sr-only'}>
            {copied === '' ? copy.copyOriginalFailed : copied && copy.copiedOriginal.replace('{key}', copied)}
          </div>
        </div>}
      </Modal.Body>
    </Modal>
  );
}
