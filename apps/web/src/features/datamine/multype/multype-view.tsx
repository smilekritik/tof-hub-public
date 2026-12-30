'use client';

import { localized, translateUiText} from '@tof-hub/i18n';
import { type Locale } from '@tof-hub/i18n';
import React, {
  forwardRef,
  memo,
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useCallback,
  useImperativeHandle,
  useRef,
} from 'react';
import Link from 'next/link';
import { descriptions, packageTips, matrixRank, SourceDialog, SourceIcon } from './source-dialog';
import { MultypeGuideLink } from './guide-link';
import { SegmentedGroup, GameRichText, CatalogSearch, FilterChip, SortListbox, Tooltip } from '@tof-hub/ui';
import { useI18n } from '@/lib/i18n';
import { determineVersionStatus, useVersionStatus } from '@/lib/version-status';
import { useMultypeData } from '../data/hooks';
import { copyText } from '@/lib/clipboard';
import type {
  MultypeViewProps,
  MultypeMode,
  MultypeElementFilter,
  MultypeFilterState,
  MultypeValueItem,
} from './multype-types';
import { MULTYPE_COPY } from './multype-copy';
import { attributeLabel, categoryLabel, buffFileLabel } from './multype-labels';
import { mergeMultypeData } from './multype-data';
import { resolveBuffServer, resolveMultypeDisplay, resolvePurpose } from './buff-source';
import {
  buildMultypeViewModel,
  buildGlobalStats,
} from './multype-domain';
import { exportMultypeJson } from './multype-export';
import { PngExportButton } from './png-export-button';
import { BASE_ZOOM, MultypeGrid, wrapIdentifier } from './multype-grid';
import styles from './multype.module.css';

const DEFAULT_SCALE = 1;
type SourceCategory = { main: string; sub: string };

type MultypeTooltipHandle = {
  show: (item: MultypeValueItem, rect: DOMRect) => void;
  showLabel: (label: string, x: number, top: number, bottom?: number) => void;
  move: (x: number, y: number) => void;
  hide: () => void;
  open: (item: MultypeValueItem, category: SourceCategory) => void;
};

type Preview = {
  title: string; item?: MultypeValueItem;
  x: number; top: number; bottom: number; followsPointer?: boolean;
};

// Pointer motion updates only the preview, never the entire table.
const MultypeHoverTooltip = memo(
  forwardRef<MultypeTooltipHandle, {locale: Locale; icons?: Record<string, string>; fileTips?: MultypeViewProps['fileTips']}>(function MultypeHoverTooltip(
    {locale, icons, fileTips}, ref
  ) {
    const [preview, setPreview] = useState<Preview | null>(null);
    const [detail, setDetail] = useState<{item: MultypeValueItem; category: SourceCategory} | null>(null);
    const close = useCallback(() => setDetail(null), []);
    useImperativeHandle(ref, () => ({
      show: (item, rect) => setPreview({item, title: item.tooltipTitle, x: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom}),
      showLabel: (title, x, top, bottom) => setPreview({title, x, top, bottom: bottom ?? top, followsPointer: bottom === undefined}),
      move: (x, y) => setPreview(current => current?.followsPointer ? {...current, x, top: y, bottom: y} : current),
      hide: () => setPreview(null),
      open: (item, category) => {
        setPreview(null);
        setDetail({item, category});
      },
    }), []);

    if (detail) return <SourceDialog {...detail} locale={locale} icons={icons} fileTips={fileTips} onClose={close} />;
    if (!preview) return null;
    const {item, title, x, top, bottom} = preview;
    const texts = item ? descriptions(item) : [];
    const tip = item && (!texts.length || /^(items|pets)/.test(item.sources?.[0]?.kind ?? ''))
      ? packageTips(item, fileTips)[0]?.[0] : undefined;
    const header = document.querySelector('[data-site-header]')?.getBoundingClientRect().bottom ?? 0;
    const above = top - header - 14;
    const below = window.innerHeight - bottom - 14;
    // Percentages in translateX follow the rendered tooltip width, including UI scaling.
    const horizontal = {
      left: 0,
      transform: `translateX(clamp(8px, calc(${x}px - 50%), calc(${document.documentElement.clientWidth}px - 100% - 8px)))`,
    };
    if (!item && !preview.followsPointer) {
      return (
        <div key="column" role="tooltip" className={styles.tooltip} style={horizontal} ref={node => {
          if (!node) return;
          const {height} = node.getBoundingClientRect();
          node.style.top = (above >= height ? top - height - 6 : bottom + 6) + 'px';
        }}>
          <div className={styles.tooltipTitle}>{buffFileLabel(title)}</div>
        </div>
      );
    }
    const placeAbove = above > below;
    return (
      <div role="tooltip" className={styles.tooltip} style={{
        ...horizontal,
        top: placeAbove ? undefined : bottom + 6,
        bottom: placeAbove ? window.innerHeight - top + 6 : undefined,
        maxHeight: Math.max(above, below),
      }}>
        <div className={styles.tooltipTitle}>{buffFileLabel(title)}</div>
        {item?.aiGuessSuitName && <div className={styles.detailMeta}>{item.aiGuessSuitName}</div>}
        {item?.effectDetails && <div className={styles.tooltipEffect}>{item.effectDetails}</div>}
        {item?.sources?.[0]?.modelPassive && <div>{item.sources[0].modelNote}</div>}
        {item?.sources?.[0]?.modelNote && !item.sources[0].modelPassive && <div className={styles.detailMeta}>{item.sources[0].modelNote}</div>}
        {item?.sources?.some(s => s.needsReview) && <div className={styles.tooltipEffect}>{localized(MULTYPE_COPY, locale).uncertainLink}</div>}
        {tip && <div className={styles.tooltipEffect}>{localized(MULTYPE_COPY, locale).buffTooltip}</div>}
        {item && (tip || texts.length > 0) && <GameRichText text={tip || (item.sources?.[0]?.rankBase && item.sources[0].description) || texts[0][0]} rank={tip ? undefined : matrixRank(item, texts.length > 1 ? texts[0][1] : undefined)} density="compact" className={styles.previewText} />}
        {item && !item.sources && item.tooltipLines.map((line, i) => <div key={i}>{buffFileLabel(line)}</div>)}
      </div>
    );
  })
);

export function MultypeView({
  initialData,
  owners,
  fileTips,
  ruleSources,
  icons,
  rules,
  initialLocale,
  initialMode = 'calculator',
  initialServer,
  initialDensity = 'compact',
  initialPurpose = 'attack',
  initialSearch = null,
  initialMainFilter = null,
  initialSubFilter = null,
  initialElementFilter = null,
}: MultypeViewProps) {
  const { locale: activeLocale } = useI18n();
  // Names and descriptions arrive together in the refreshed server payload.
  // Keep the column labels in that same language while the request is pending.
  const currentLocale = owners && initialLocale ? initialLocale : activeLocale;
  const copy = localized(MULTYPE_COPY, currentLocale);
  const { status: versionStatus } = useVersionStatus();
  // A missing/older SSR payload must not permanently hide the published scan metadata.
  // Complete SSR data seeds the shared cache without an additional request.
  const { data: publishedData } = useMultypeData({
    locale: activeLocale,
    initialData: initialData?.scan?.gameVersion ? initialData : undefined,
  });

  // Base Data
  const baseData = useMemo(() => mergeMultypeData(owners ? initialData : publishedData ?? initialData), [owners, publishedData, initialData]);
  // Multype is refreshed only by its own scan, so compare Global with the scan, not the site release.
  const scanVersion = baseData.scanGameVersion;
  const globalVersion = versionStatus.globalVersion;
  const scanUpdateAvailable = determineVersionStatus(scanVersion, globalVersion).updateAvailable;

  // View States, seeded from the server-parsed URL (?mode=&q=&main=&sub=
  // &element=) so shared links render filtered on the first paint.
  const [mode, setMode] = useState<MultypeMode>(initialMode);
  const sourceMode = mode === 'calculator' || mode === 'linked';
  const [server, setServer] = useState(initialServer ?? resolveBuffServer(null, initialSearch, initialMode));
  function changeMode(next: MultypeMode) {
    if (next === mode) return;
    if (next === 'linked' || mode === 'linked') setServer(resolveBuffServer(null, search, next));
    setMode(next);
  }
  const [density, setDensity] = useState(initialDensity);
  const [purpose, setPurpose] = useState(initialPurpose);
  const [search, setSearch] = useState(initialSearch ?? '');
  const [mainFilter, setMainFilter] = useState(initialMainFilter ?? 'all');
  const [subFilter, setSubFilter] = useState(initialSubFilter ?? 'all');
  const [elementFilter, setElementFilter] = useState<MultypeElementFilter>(initialElementFilter ?? 'all');
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [versionOpen, setVersionOpen] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');
  const copyNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tooltip State
  const tooltipRef = useRef<MultypeTooltipHandle>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const versionCardRef = useRef<HTMLDivElement>(null);

  // Initialize from URL and LocalStorage on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // The initial URL is parsed on the server. Restore removed filters on browser navigation.
    function onPopState() {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      setMode(resolveMultypeDisplay(params.get('mode'), q));
      setSearch(q ?? '');
      setServer(resolveBuffServer(params.get('server'), q, params.get('mode')));
      setDensity(params.get('density') === 'full' ? 'full' : 'compact');
      setPurpose(resolvePurpose(params.get('purpose'), params.get('sub')));
      setMainFilter(params.get('main') || 'all');
      setSubFilter(params.get('sub') || 'all');
      const elem = params.get('element')?.split(',')[0].toLowerCase() || 'all';
      setElementFilter(['final', 'fire', 'ice', 'volt', 'phys', 'super'].includes(elem)
        ? elem as MultypeElementFilter : 'all');
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setVersionOpen(false);
        tooltipRef.current?.hide();
      }
    }

    function onPointerDown(e: PointerEvent) {
      if (versionCardRef.current && !versionCardRef.current.contains(e.target as Node)) {
        setVersionOpen(false);
      }
    }

    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);

    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
      if (copyNoticeTimerRef.current) clearTimeout(copyNoticeTimerRef.current);
    };
  }, []);

  // Sync URL when filter changes
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams();
    if (mode !== resolveMultypeDisplay(null, search.trim())) params.set('mode', mode);
    if (server !== resolveBuffServer(null, search, mode)) params.set('server', server);
    if (density !== 'compact') params.set('density', density);
    if (mode === 'calculator' && purpose !== resolvePurpose(null, subFilter)) params.set('purpose', purpose);
    if (search.trim()) params.set('q', search.trim());
    if (mainFilter !== 'all') params.set('main', mainFilter);
    if (subFilter !== 'all') params.set('sub', subFilter);
    if (elementFilter !== 'all') params.set('element', elementFilter);

    const qs = params.toString();
    const newUrl = qs
      ? `${window.location.pathname}?${qs}${window.location.hash}`
      : `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, '', newUrl);
  }, [mode, server, density, purpose, search, mainFilter, subFilter, elementFilter]);

  // Compute Global Stats
  const globalStats = useMemo(() => {
    return buildGlobalStats(baseData.mapping, baseData.renames);
  }, [baseData]);

  // Filter State Object
  const filterState: MultypeFilterState = useMemo(() => {
    return {
      mode,
      server,
      density,
      purpose,
      search,
      mainFilter,
      subFilter,
      elementFilter,
    };
  }, [mode, server, density, purpose, search, mainFilter, subFilter, elementFilter]);

  // Compute View Model
  const viewModel = useMemo(() => {
    return buildMultypeViewModel(
      baseData.mapping,
      baseData.renames,
      filterState,
      currentLocale,
      baseData.aiGuesses,
      owners,
      rules,
      ruleSources
    );
  }, [baseData, filterState, currentLocale, owners, rules, ruleSources]);

  // Zoom handlers
  const handleZoomIn = () => setScale((s) => Math.min(2.5, Math.round((s + 0.1) * 10) / 10));
  const handleZoomOut = () => setScale((s) => Math.max(0.4, Math.round((s - 0.1) * 10) / 10));
  const handleZoomReset = () => setScale(DEFAULT_SCALE);

  const handleZoomFit = () => {
    const container = tableContainerRef.current;
    const inner = container?.querySelector<HTMLElement>(`.${styles.tableInner}`);
    if (!container || !inner) return;
    const style = getComputedStyle(container);
    const containerWidth = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const tableWidth = inner.scrollWidth * BASE_ZOOM;
    if (tableWidth > 0 && containerWidth > 0) {
      const fitScale = Math.min(1.0, Math.max(0.4, containerWidth / tableWidth));
      setScale(Math.floor(fitScale * 100) / 100);
    }
  };

  const handleResetFilters = () => {
    setMode('calculator');
    setServer('gacha');
    setDensity('compact');
    setPurpose('attack');
    setSearch('');
    setMainFilter('all');
    setSubFilter('all');
    setElementFilter('all');
  };

  const handleCellPointerEnter = useCallback(
    (item: MultypeValueItem, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'touch') tooltipRef.current?.show(item, e.currentTarget.getBoundingClientRect());
    }, []
  );

  const handleSubHeaderPointerEnter = useCallback(
    (label: string, e: React.PointerEvent<HTMLSpanElement>) => {
      if (e.pointerType === 'touch') return;
      const rect = e.currentTarget.getBoundingClientRect();
      tooltipRef.current?.showLabel(label, rect.left + rect.width / 2, rect.top, rect.bottom);
    },
    []
  );

  const handleMainHeaderPointerEnter = useCallback(
    (label: string, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch') return;
      tooltipRef.current?.showLabel(label, e.clientX, e.clientY);
    },
    []
  );

  const handleMainHeaderPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    tooltipRef.current?.move(e.clientX, e.clientY);
  }, []);

  const handleCellPointerLeave = useCallback(() => {
    tooltipRef.current?.hide();
  }, []);

  useLayoutEffect(() => {
    handleCellPointerLeave();
    const table = tableContainerRef.current;
    if (table) table.scrollLeft = table.scrollTop = 0;
  }, [mode, server, purpose, search, mainFilter, subFilter, elementFilter, handleCellPointerLeave]);

  const handleCellActivate = useCallback(
    async (item: MultypeValueItem, category: SourceCategory, event?: React.MouseEvent<HTMLDivElement>) => {
      if (event) {
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          if (range.intersectsNode(event.currentTarget)) return;
        }
      }

      if (item.sourceKey) {
        tooltipRef.current?.open(item, category);
        return;
      }
      const originalName = item.originalLabel.trim();
      if (!originalName) return;

      // Clipboard API, then the hidden textarea for LAN HTTP origins where it is unavailable.
      const copied = await copyText(originalName);

      const message = copied
        ? copy.copiedOriginal.replace('{key}', buffFileLabel(originalName))
        : copy.copyOriginalFailed;
      setCopyNotice(message);
      if (copyNoticeTimerRef.current) clearTimeout(copyNoticeTimerRef.current);
      copyNoticeTimerRef.current = setTimeout(() => setCopyNotice(''), 2200);
    },
    [copy]
  );

  return (
    <div className={`${styles.container} datamine-multype`}>
      {/* Hero Section */}
      <section className={styles.hero} id="overview">
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>{copy.eyebrow}</p>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.subtitle}>{mode === 'linked' ? copy.scanHint : copy.subtitle}</p>
        </div>

        <div className={styles.heroActions}>
          <div className={styles.heroTools}>
            {/* Version Card & Popover */}
            <div
              ref={versionCardRef}
              className={`${styles.versionCard} ${versionOpen ? styles.versionCardOpen : ''}`}
              role="button"
              tabIndex={0}
              aria-haspopup="dialog"
              aria-expanded={versionOpen}
              aria-label={`${copy.datasetVersion}: ${scanVersion || copy.versionUnavailable}`}
              onClick={() => setVersionOpen((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setVersionOpen((prev) => !prev);
                }
              }}
            >
              <span className={styles.versionLabel}>{copy.datasetVersion}</span>
              <strong className={styles.versionText}>
                {scanVersion ? `v${scanVersion}` : '—'}
              </strong>

              {versionOpen && (
                <div
                  className={styles.versionPopover}
                  role="region"
                  aria-label={copy.popoverTitle}
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className={styles.versionPopoverTitle}>{copy.popoverTitle}</span>
                  <div className={styles.versionPopoverRow}>
                    <span className={styles.versionPopoverKey}>{copy.datasetKey}</span>
                    <span className={styles.versionPopoverValue}>
                      {scanVersion || copy.versionUnavailable}
                    </span>
                  </div>
                  {globalVersion && (
                    <div className={styles.versionPopoverRow}>
                      <span className={styles.versionPopoverKey}>{copy.globalKey}</span>
                      <span className={styles.versionPopoverValue}>
                        {globalVersion}
                      </span>
                    </div>
                  )}

                  {scanUpdateAvailable && (
                    <div className={styles.versionUpdateSection}>
                      <span className={styles.versionUpdateTitle}>{copy.updateAvailable}</span>
                      <p className={styles.versionUpdateText}>{copy.updateNotice}</p>
                      <p className={styles.versionUpdateDesc}>{copy.updateDesc}</p>
                      <div className={styles.versionTimeBadge}>{copy.timeWarning}</div>
                      <Link className={styles.versionHelpLink} href="/contribute/#multype">
                        {copy.howToHelp}
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>

            <MultypeGuideLink locale={currentLocale} />
          </div>
          <div className={styles.tableShortcut}>
            <span className={styles.summaryStat}>
              <strong>{globalStats.totalBuffs.toLocaleString(currentLocale)}</strong> {copy.buffs}
            </span>
            <a href="#table" className={styles.focusLink}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M7 13l5 5 5-5M7 6l5 5 5-5" />
              </svg>
              <span>{copy.focusTable}</span>
            </a>
          </div>
        </div>
      </section>

      {/* Toolbar & Filters */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarTopRow}>
          <div className={styles.sourceControls}>
            <div className={styles.switchGroup} role="group" aria-label={copy.displayMode}>
              <span className={styles.groupLabel}>{copy.displayMode}</span>
              <SegmentedGroup className={`${styles.segmentedGroup} ${styles.displayModes}`}>
                <button type="button" className={styles.segmentBtn} onClick={() => changeMode('calculator')} aria-pressed={mode === 'calculator'}>
                  {copy.calculator}
                </button>
                <button type="button" className={styles.segmentBtn} onClick={() => changeMode('linked')} aria-pressed={mode === 'linked'}>
                  {copy.scanResults}
                </button>
                <button type="button" className={styles.segmentBtn} onClick={() => changeMode('datamined')} aria-pressed={mode === 'datamined'}>
                  {copy.datamined}
                </button>
              </SegmentedGroup>
            </div>
            {sourceMode && (
              <>
                <div className={styles.switchGroup} role="group" aria-label={copy.server}>
                  <span className={styles.groupLabel}>{copy.server}</span>
                  <SegmentedGroup className={styles.segmentedGroup}>
                    {(['all', 'gacha', 'mmo'] as const).map(key => (
                      <button type="button" key={key} aria-pressed={server === key}
                        className={styles.segmentBtn} onClick={() => setServer(key)}>
                        {key === 'all' ? copy.all : key === 'gacha' ? translateUiText('Gacha', currentLocale) : 'MMO'}
                      </button>
                    ))}
                  </SegmentedGroup>
                </div>
                <div className={styles.switchGroup} role="group" aria-label={copy.tableView}>
                  <span className={styles.groupLabel}>{copy.tableView}</span>
                  <SegmentedGroup className={styles.segmentedGroup}>
                    {(['compact', 'full'] as const).map(key => (
                      <button type="button" key={key} aria-pressed={density === key}
                        className={styles.segmentBtn} onClick={() => setDensity(key)}>
                        {key === 'compact' ? copy.compact : copy.fullTable}
                      </button>
                    ))}
                  </SegmentedGroup>
                </div>
                {mode === 'calculator' && (
                  <div className={styles.switchGroup} role="group" aria-label={copy.purpose}>
                    <span className={styles.groupLabel}>{copy.purpose}</span>
                    <SegmentedGroup className={styles.segmentedGroup}>
                      {(['all', 'attack', 'defense'] as const).map(key => (
                        <button type="button" key={key} aria-pressed={purpose === key}
                          className={styles.segmentBtn} onClick={() => {
                            if (key === purpose) return;
                            setPurpose(key);
                            setMainFilter('all');
                            setSubFilter('all');
                          }}>
                          {copy[key]}
                        </button>
                      ))}
                    </SegmentedGroup>
                  </div>
                )}
              </>
            )}
          </div>
          <div className={styles.controlGroup}>
            <span className={styles.groupLabel}>{copy.elementCategory}</span>
            <div className={styles.filterPills} role="group" aria-label={copy.elementCategory}>
              {(
                [
                  ['all', copy.elemAll],
                  ['final', copy.elemFinal],
                  ['phys', copy.elemPhys],
                  ['fire', copy.elemFire],
                  ['ice', copy.elemIce],
                  ['volt', copy.elemVolt],
                  ['super', copy.elemSuper],
                ] as const
              ).map(([key, label]) => (
                <FilterChip
                  key={key}
                  value={key}
                  variant={
                    key === 'all'
                      ? 'all'
                      : key === 'final'
                        ? 'final'
                        : key === 'fire'
                          ? 'flame'
                          : key === 'ice'
                            ? 'frost'
                            : key === 'volt'
                              ? 'volt'
                              : key === 'phys'
                                ? 'phys'
                                : key === 'super'
                                  ? 'altered'
                                  : 'default'
                  }
                  active={elementFilter === key}
                  icon={
                    key === 'final'
                      ? <span aria-hidden="true">☆</span>
                      : key === 'fire'
                        ? '/datamine/shared/assets/icons/elements/elem_fire.webp'
                        : key === 'ice'
                          ? '/datamine/shared/assets/icons/elements/elem_frost.webp'
                          : key === 'volt'
                            ? '/datamine/shared/assets/icons/elements/elem_volt.webp'
                            : key === 'phys'
                              ? '/datamine/shared/assets/icons/elements/elem_phys.webp'
                              : key === 'super'
                                ? '/datamine/shared/assets/icons/elements/elem_altered.webp'
                                : undefined
                  }
                  onClick={() => setElementFilter(key)}
                >
                  {label}
                </FilterChip>
              ))}
            </div>
          </div>

          <div className={styles.toolbarActions}>
            <div className={styles.controlGroup}>
              <span className={styles.groupLabel}>{copy.tableScale}<span className={styles.pinchHint}> · {copy.pinchHint}</span></span>
              <div className={styles.zoomGroup} role="group" aria-label={copy.tableScale}>
                <button type="button" className={styles.actionBtn} onClick={handleZoomOut} title={copy.zoomOut} aria-label={copy.zoomOut}>−</button>
                <button type="button" className={styles.actionBtn} onClick={handleZoomReset} title={copy.zoomResetTitle}>{Math.round(scale * 100)}%</button>
                <button type="button" className={styles.actionBtn} onClick={handleZoomIn} title={copy.zoomIn} aria-label={copy.zoomIn}>+</button>
                <button type="button" className={styles.actionBtn} onClick={handleZoomFit} title={copy.zoomFitTitle}>{copy.zoomFit}</button>
              </div>
            </div>

            <div className={styles.exportActions}>
              <Tooltip portal dismissOnAction align="end" content={copy.exportJsonAria}>
                <button type="button" className={`${styles.actionBtn} ${styles.actionBtnPrimary}`} onClick={() => exportMultypeJson(viewModel, mode)}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  <span>{copy.exportJson}</span>
                </button>
              </Tooltip>
              <PngExportButton model={viewModel} mode={mode} icons={icons} copy={copy} locale={currentLocale} />
            </div>
          </div>
        </div>

        {/* Row 2: Search, main and sub filters */}
        <div className={styles.fieldsRow}>
          <div className={styles.searchField}>
            <span className={styles.groupLabel}>{copy.search}</span>
            <CatalogSearch
              value={search}
              onChange={setSearch}
              debounceMs={130}
              placeholder={mode === 'datamined' ? copy.rawSearch : copy.searchPlaceholder}
            />
          </div>

          <div className={styles.filterField}>
            <span className={styles.groupLabel}>{copy.main}</span>
            <SortListbox
              label=""
              ariaLabel={copy.main}
              value={mainFilter}
              onChange={value => { setMainFilter(value); setSubFilter('all'); }}
              options={[
                { value: 'all', label: copy.allMain },
                ...viewModel.mainOptions.map((key) => ({
                  value: key,
                  label: mode === 'datamined' ? key : categoryLabel(key, currentLocale, baseData.renames),
                })),
              ]}
            />
          </div>

          <div className={styles.filterField}>
            <span className={styles.groupLabel}>{copy.sub}</span>
            <SortListbox
              label=""
              ariaLabel={copy.sub}
              value={subFilter}
              onChange={setSubFilter}
              options={[
                { value: 'all', label: copy.allSub },
                ...viewModel.subOptions.map((key) => ({
                  value: key,
                  label: mode === 'datamined' ? key : attributeLabel(mainFilter, key, currentLocale, baseData.renames),
                })),
              ]}
            />
          </div>
          <button type="button" className={styles.actionBtn} onClick={handleResetFilters}>{copy.resetFilters}</button>
        </div>
      </div>

      {copyNotice && (
        <div className={styles.copyNotice} role="status" aria-live="polite">
          {copyNotice}
        </div>
      )}

      {/* Matrix Table */}
      <div
        className={styles.tableContainer}
        id="table"
        aria-busy={currentLocale !== activeLocale}
        role="region"
        tabIndex={0}
        aria-label={copy.currentFilteredTable}
        ref={tableContainerRef}
        onScroll={() => {
          tooltipRef.current?.hide();
        }}
      >
        {viewModel.groups.length === 0 ? (
          <div className={styles.emptyCard}>
            <h3 className={styles.emptyTitle}>{copy.emptyTitle}</h3>
            <p className={styles.emptyBody}>{copy.emptyBody}</p>
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
              onClick={handleResetFilters}
            >
              {copy.resetFilters}
            </button>
          </div>
        ) : (
          <MultypeGrid
            groups={viewModel.groups}
            columnLabel={copy.subColumns}
            onScaleChange={setScale}
            scale={scale}
            handleMainHeaderPointerEnter={handleMainHeaderPointerEnter}
            handleMainHeaderPointerMove={handleMainHeaderPointerMove}
            handleSubHeaderPointerEnter={handleSubHeaderPointerEnter}
            handleCellPointerLeave={handleCellPointerLeave}
            renderCell={(val, main, sub) => (
              <div
                key={val.sourceKey ?? val.primaryValueKey}
                className={`${styles.valueCard} ${
                  val.sources ? styles.valueCardRenamed : ''
                }`}
                onPointerEnter={(e) => handleCellPointerEnter(val, e)}
                onPointerLeave={handleCellPointerLeave}
                onClick={(e) => void handleCellActivate(val, {main, sub}, e)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleCellActivate(val, {main, sub});
                  }
                }}
                onFocus={e => {
                  tooltipRef.current?.show(val, e.currentTarget.getBoundingClientRect());
                }}
                aria-haspopup={val.sourceKey ? 'dialog' : undefined}
                onBlur={handleCellPointerLeave}
                role="button"
                tabIndex={0}
                aria-label={[buffFileLabel(val.displayLabel), val.effectDetails, val.sources ? undefined : val.sourceKey ? copy.unlinked : copy.copyOriginalAria.replace('{key}', val.originalLabel)].filter(Boolean).join('. ')}
              >
                {icons && val.sources?.[0] && <SourceIcon source={val.sources[0]} icons={icons} passive={val.sharedPassive} />}
                <span className={styles.valueLabel} data-source={val.sourceKey ? true : undefined}>
                  {val.sources && val.displayLabel.includes(' · ') ? <>
                    <strong>{val.displayLabel.slice(0, val.displayLabel.indexOf(' · '))}</strong>
                    <span>{val.sources[0].slot.startsWith('skill/')
                      ? wrapIdentifier(val.displayLabel.slice(val.displayLabel.indexOf(' · ') + 3))
                      : val.displayLabel.slice(val.displayLabel.indexOf(' · ') + 3)}</span>
                  </> : val.sourceKey && !val.sources ? <>
                    <strong>{buffFileLabel(val.displayLabel)}</strong>
                    <span>{copy.unlinked}</span>
                  </> : buffFileLabel(val.displayLabel)}
                  {val.effectLabel && <span className={styles.effectLabel}>{val.effectLabel}</span>}
                </span>
                {mode !== 'calculator' && val.allValueKeys.length > 1 && (
                  <span className={styles.dedupeBadge}>
                    x{val.allValueKeys.length}
                  </span>
                )}
              </div>
            )}
          />
        )}
      </div>

      <MultypeHoverTooltip key={currentLocale} ref={tooltipRef} locale={currentLocale} icons={icons} fileTips={mode === 'linked' ? fileTips : undefined} />
    </div>
  );
}
