'use client';

import { gameAsset } from '@tof-hub/game-assets';
import { MediaLightbox, Modal, SegmentedGroup } from '@tof-hub/ui';
import { chartPalette } from '../components/chart-palette';
import { localized, translateUiText} from '@tof-hub/i18n';
import { ChartRangeFields } from '../components/chart-range-fields';
import {DatamineTableHead} from '../components/datamine-table-head';
import { EncounterModeSwitcher } from '../components/encounter-ui';

import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { useI18n } from '@/lib/i18n';
import type {
  SeqViewProps,
  SeqStageItem,
  SeqChartRow,
  SeqStageView,
  SeqChartTheme,
  SeqChartKey,
} from './seq-types';
import { SEQ_COPY } from './seq-copy';
import { mergeSeqData } from './seq-data';
import {
  formatCompact,
  formatInteger,
  formatPercent,
  formatCritResist,
  getVisibleSequentialRows,
  getMechanicsNote,
  findNearestChartPoint,
  SEQ_SUPPORT_LEVEL_INITIAL,
  SEQ_REFERENCE_DAMAGE_PERCENT,
  SEQ_RESIST_IGNORE_RANGE,
  seqDamageBonusMultiplier,
  seqRequiredCactusDamage,
  sequentialChartRows,
  seqLostSeconds,
  seqResistanceHpMultiplier,
} from './seq-domain';
import { exportSeqCsv, exportSvgAsPng } from './seq-export';
import { sequentialRoomLabels } from './seq-room-counts';
import { SeqFormulaInfo } from './seq-formula-info';
import { RailGlyph } from '@/components/tool-rail/tool-rail';
import {
  CHART_FONT_FAMILY,
  CHART_TITLE_FONT_SIZE,
  CHART_TITLE_FONT_WEIGHT,
  ChartWatermark,
} from '../components/chart-branding';
import { useChartZoom } from '../components/use-chart-zoom';
import { ChartHoverCard } from '../components/chart-hover-card';
import styles from './seq.module.css';
import forecastStyles from '../components/forecast.module.css';

const CHART_WIDTH = 1800;
const CHART_HEIGHT = 760;

/** Author mark: bottom-left corner, under the y-axis labels. */
const WATERMARK_X = 40;
const WATERMARK_Y = 740;

/** Selecting chart text (title, badge) must not open the zoom view. */
function isTextInteraction(event: React.MouseEvent): boolean {
  if (event.target instanceof SVGTextElement) return true;
  return typeof window !== 'undefined' && (window.getSelection()?.toString().length ?? 0) > 0;
}

/** Slider values in the title band (top right), so PNG exports carry them. */
function ChartParamsBadge({
  rows,
  right,
  top,
  colors,
}: {
  rows: { label: string; value: string }[];
  right: number;
  top: number;
  colors: { axis: string; gold: string };
}) {
  const cellW = 180;
  const height = 54;
  const width = cellW * rows.length;
  const x = right - width;
  return (
    <g fontFamily={CHART_FONT_FAMILY}>
      <rect
        x={x}
        y={top}
        width={width}
        height={height}
        rx="10"
        fill={colors.gold}
        fillOpacity="0.07"
        stroke={colors.gold}
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
      {rows.map((row, idx) => {
        const cx = x + idx * cellW;
        return (
          <g key={row.label}>
            {idx > 0 && (
              <line x1={cx} y1={top + 10} x2={cx} y2={top + height - 10} stroke={colors.gold} strokeOpacity="0.35" />
            )}
            <text x={cx + cellW / 2} y={top + 21} textAnchor="middle" fontSize="13" fontWeight="600" fill={colors.axis}>
              {row.label}
            </text>
            <text x={cx + cellW / 2} y={top + 44} textAnchor="middle" fontSize="21" fontWeight="800" fill={colors.gold}>
              {row.value}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export function SeqView({
  forecast,
  initialData,
  initialLocale,
  initialStageView,
  initialChartTheme,
  resistanceConstant = null,
  supportDamageByLevel = null,
}: SeqViewProps) {
  const { locale: activeLocale } = useI18n();
  const currentLocale = activeLocale || initialLocale;
  const isRu = currentLocale === 'ru';
  const copy = localized(SEQ_COPY, currentLocale);

  const roomCounts = sequentialRoomLabels(initialData?.roomCounts, copy.sharedElements, name => translateUiText(name, currentLocale));

  // Base Data
  const stages: SeqStageItem[] = useMemo(() => mergeSeqData(initialData), [initialData]);

  // View States, seeded from the server-parsed URL (?stageView=&chartTheme=)
  // so shared links render the selected view on the first paint.
  const [stageView, setStageView] = useState<SeqStageView>(initialStageView ?? 'latest20');
  const [chartTheme, setChartTheme] = useState<SeqChartTheme>(initialChartTheme ?? 'light');

  // Required cactus damage inputs (first chart only).
  const [resistIgnore, setResistIgnore] = useState<number>(SEQ_RESIST_IGNORE_RANGE.initial);
  const supportMaxLevel = supportDamageByLevel ? supportDamageByLevel.length - 1 : 0;
  const [supportLevel, setSupportLevel] = useState<number>(
    Math.min(SEQ_SUPPORT_LEVEL_INITIAL, supportMaxLevel)
  );
  const damageBonus = supportDamageByLevel?.[supportLevel] ?? 0;
  const levelLabel = `${copy.levelShort} ${supportLevel}`;
  const [formulaOpen, setFormulaOpen] = useState(false);

  // Tooltip & Modal States
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    x: number;
    y: number;
    chartKey: SeqChartKey;
    stage: SeqChartRow;
    value: number;
  } | null>(null);

  const [zoomModal, setZoomModal] = useState<{
    isOpen: boolean;
    chartKey: SeqChartKey;
    scale: number;
    translateX: number;
    translateY: number;
  }>({
    isOpen: false,
    chartKey: 'effective',
    scale: 1,
    translateX: 0,
    translateY: 0,
  });

  const [bossModal, setBossModal] = useState<{title: string; image: string} | null>(null);

  // A horizontal scroll container would trap position: sticky even on a wide screen.
  const tableRef = useRef<HTMLTableElement>(null);
  const [horizontalScroll, setHorizontalScroll] = useState(false);
  useLayoutEffect(() => {
    const table = tableRef.current;
    const panel = table?.parentElement;
    if (!table || !panel) return;
    const measure = () => setHorizontalScroll(table.offsetWidth > panel.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    observer.observe(panel);
    measure();
    return () => observer.disconnect();
  }, []);

  // SVG Refs for PNG export
  const effectiveSvgRef = useRef<SVGSVGElement>(null);
  const pureSvgRef = useRef<SVGSVGElement>(null);
  const powercreepSvgRef = useRef<SVGSVGElement>(null);

  // Initialize from URL query & hash on mount and listen to navigation/Escape events
  useEffect(() => {
    if (typeof window === 'undefined') return;

    function applyUrlState() {
      // State is seeded from the server-parsed URL: only correct on
      // disagreement, and only consult storage when the URL is silent.
      const params = new URLSearchParams(window.location.search);
      let view = params.get('stageView');
      if (!view) {
        try { view = localStorage.getItem('tof-datamine-seq-stage-view'); } catch {}
      }
      if (view === 'all' || view === 'latest20' || view === '16plus') {
        setStageView(view === 'all' ? 'all' : 'latest20');
      }

      const t = params.get('chartTheme');
      if (t === 'light' || t === 'dark') {
        setChartTheme((prev) => (prev === t ? prev : t));
      } else {
        try {
          const stored = localStorage.getItem('tof-datamine-seq-chart-theme');
          if (stored === 'light' || stored === 'dark') {
            setChartTheme((prev) => (prev === stored ? prev : stored));
          }
        } catch {}
      }

      const hash = (window.location.hash || '').replace(/^#/, '').trim().toLowerCase();
      if (hash === 'hp' || hash === 'pure') {
        document.getElementById('pure')?.scrollIntoView({ behavior: 'smooth' });
      } else if (hash === 'effective') {
        document.getElementById('effective')?.scrollIntoView({ behavior: 'smooth' });
      } else if (hash === 'powercreep') {
        document.getElementById('powercreep')?.scrollIntoView({ behavior: 'smooth' });
      }
    }

    applyUrlState();

    window.addEventListener('hashchange', applyUrlState);
    window.addEventListener('popstate', applyUrlState);
    return () => {
      window.removeEventListener('hashchange', applyUrlState);
      window.removeEventListener('popstate', applyUrlState);
    };
  }, []);

  const closeBoss = useCallback(() => setBossModal(null), []);
  const closeZoom = useCallback(() => setZoomModal(prev => ({...prev, isOpen: false})), []);

  // Keep chart deep-links in sync with the section currently in view.
  useEffect(() => {
    const chartIds = ['effective', 'pure', 'powercreep'] as const;
    let scheduled = false;

    const updateHash = () => {
      scheduled = false;
      const activeId = [...chartIds].reverse().find((id) => {
        const section = document.getElementById(id);
        if (!section) return false;
        const rect = section.getBoundingClientRect();
        return rect.top <= window.innerHeight * 0.35 && rect.bottom > window.innerHeight * 0.35;
      });
      if (!activeId || window.location.hash === `#${activeId}`) return;
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}#${activeId}`
      );
    };

    const onScroll = () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(updateHash);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSetTheme = useCallback((t: SeqChartTheme) => {
    setChartTheme(t);
    if (typeof document !== 'undefined') {
      document.body.setAttribute('data-chart-theme', t);
    }
    try {
      localStorage.setItem('tof-datamine-seq-chart-theme', t);
    } catch {}
  }, []);

  const handleSetStageView = useCallback((v: Extract<SeqStageView, string>) => {
    setStageView(v);
    try {
      localStorage.setItem('tof-datamine-seq-stage-view', v);
    } catch {}
  }, []);

  // Filtered rows
  const allRows = useMemo(
    () => sequentialChartRows(stages, forecast?.stages, initialData?.meta?.effectiveHpMultiplier),
    [stages, forecast, initialData?.meta?.effectiveHpMultiplier],
  );
  const visibleRows = useMemo(() => getVisibleSequentialRows(allRows, stageView), [allRows, stageView]);
  const forecastLabel = translateUiText('Forecast', currentLocale);
  const requiredDamage = useMemo(() => {
    const byStage = new Map<number, number>();
    for (const s of allRows) {
      const value = seqRequiredCactusDamage({
        stage: s.stage,
        maxHealth: s.maxHealth,
        resistance: s.forecast ? s.assumedDef : s.def,
        resistanceConstant,
        resistIgnore,
        damageBonus,
      });
      if (value !== null) byStage.set(s.stage, value);
    }
    return byStage;
  }, [allRows, resistanceConstant, resistIgnore, damageBonus]);

  const requiredStages = useMemo(
    () => visibleRows.filter((s) => requiredDamage.has(s.stage)),
    [visibleRows, requiredDamage]
  );

  // Every stage shares DEF 7500 today; the summary shows the first stage's multiplier.
  const summaryResistance = requiredStages[0]?.forecast ? requiredStages[0].assumedDef : requiredStages[0]?.def ?? stages[0]?.def ?? null;
  const resistMultiplier =
    summaryResistance !== null && resistanceConstant
      ? seqResistanceHpMultiplier(summaryResistance, resistanceConstant, resistIgnore)
      : null;
  const totalMultiplier =
    resistMultiplier === null ? null : resistMultiplier / seqDamageBonusMultiplier(damageBonus);
  const percentLabel = (value: number) => `${Math.round(value * 100)}%`;
  const showMechanics = stages.some(stage => stage.mechanicsNote || seqLostSeconds(stage.stage));
  const requiredParams = [
    {
      label: copy.resistIgnoreLabel,
      value: percentLabel(resistIgnore),
    },
    { label: copy.damageBonusLabel, value: levelLabel },
  ];

  // SVG Dimensions & Margins
  const isDark = chartTheme === 'dark';
  const themeColors = useMemo(
    () => ({
      ...chartPalette(isDark),
      effective: '#b57bff',
      pure: '#f5d97a',
      powercreep: '#ff9bb2',
      // Page gold (--seq-gold); a deeper shade keeps it readable on the light plot.
      gold: isDark ? '#f5d97a' : '#b8860b',
    }),
    [isDark]
  );

  // Helper to build SVG curve paths & points
  const buildSvgData = useCallback(
    <T extends SeqChartRow,>(
      key: SeqChartKey,
      accessor: (s: T) => number,
      formatter: (v: number) => string,
      rows: T[]
    ) => {
      const margin = { top: 76, right: 86, bottom: 92, left: 104 };
      const plotW = CHART_WIDTH - margin.left - margin.right;
      const plotH = CHART_HEIGHT - margin.top - margin.bottom;
      const edgeInset = 34;

      if (rows.length === 0) {
        return {
          gridLines: [],
          pathD: '', forecastD: '',
          areaD: '',
          points: [],
          margin,
          plotW,
          plotH,
        };
      }

      const values = rows.map(accessor);
      let minVal = key === 'powercreep' ? Math.min(...values) : 0;
      let maxVal = Math.max(...values);
      if (key === 'powercreep') {
        const span = Math.max(1, maxVal - minVal);
        minVal -= span * 0.12;
        maxVal += span * 0.16;
      } else {
        maxVal = Math.max(1, maxVal * 1.1);
      }

      // 5 horizontal grid lines
      const gridLines: { y: number; label: string }[] = [];
      const steps = 5;
      for (let i = 0; i <= steps; i++) {
        const y = margin.top + plotH - (i / steps) * plotH;
        const val = minVal + (i / steps) * (maxVal - minVal);
        gridLines.push({ y, label: formatter(val) });
      }

      const count = rows.length;
      const getX = (idx: number) => {
        if (count <= 1) return margin.left + plotW / 2;
        return margin.left + edgeInset + (idx / (count - 1)) * (plotW - edgeInset * 2);
      };
      const getY = (val: number) =>
        margin.top + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

      // Curve path
      let pathD = '', forecastD = '';
      let previous = '';
      const points = rows.map((s, idx) => {
        const x = getX(idx);
        const y = getY(accessor(s));
        const coord = `${x} ${y}`;
        if (s.forecast) {
          if (!forecastD && previous) forecastD = 'M ' + previous;
          forecastD += (forecastD ? ' L ' : 'M ') + coord;
        } else pathD += (idx ? ' L ' : 'M ') + coord;
        previous = coord;

        return {
          stage: s.stage,
          stageItem: s,
          x,
          y,
          value: accessor(s),
          label: key === 'powercreep'
            ? formatPercent(s.powercreep) + (!s.forecast && s.isMechanicsAdjusted && !seqLostSeconds(s.stage) ? '*' : '')
            : formatCompact(accessor(s)),
          isMechanicsAdjusted: !s.forecast && s.isMechanicsAdjusted,
        };
      });

      // Area gradient path
      const areaD = `${pathD} L ${getX(count - 1)} ${margin.top + plotH} L ${getX(
        0
      )} ${margin.top + plotH} Z`;

      return { gridLines, pathD, forecastD, areaD, points, margin, plotW, plotH };
    },
    []
  );

  const effectiveChartData = useMemo(
    () =>
      buildSvgData(
        'effective',
        (s) => requiredDamage.get(s.stage) ?? 0,
        (v) => formatCompact(v),
        requiredStages
      ),
    [buildSvgData, requiredDamage, requiredStages]
  );

  const pureChartData = useMemo(
    () =>
      buildSvgData(
        'pure',
        (s) => s.maxHealth,
        (v) => formatCompact(v), visibleRows
      ),
    [buildSvgData, visibleRows]
  );

  const powercreepChartData = useMemo(
    () =>
      buildSvgData(
        'powercreep',
        (s) => s.powercreep,
        (v) => `${v.toFixed(0)}%`, visibleRows
      ),
    [buildSvgData, visibleRows]
  );

  // Download handlers
  const handleDownloadPng = useCallback(
    (key: SeqChartKey) => {
      let svg: SVGSVGElement | null = null;
      if (key === 'effective') svg = effectiveSvgRef.current;
      else if (key === 'pure') svg = pureSvgRef.current;
      else svg = powercreepSvgRef.current;

      const rows = key === 'effective' ? requiredStages : visibleRows;
      if (svg && rows.length) {
        exportSvgAsPng(svg, `sequential-${key}-stages-${rows[0].stage}-to-${rows.at(-1)?.stage}.png`, 2);
      }
    },
    [requiredStages, visibleRows]
  );

  const handleDownloadCsv = useCallback(
    (key: SeqChartKey) => {
      exportSeqCsv(key === 'effective' ? requiredStages : visibleRows, key, {
        requiredDamage,
        resistIgnore,
        damageBonus,
        supportLevel,
        baseDamagePercent: SEQ_REFERENCE_DAMAGE_PERCENT,
      });
    },
    [visibleRows, requiredStages, requiredDamage, resistIgnore, damageBonus, supportLevel]
  );

  const chartTrigger = (chartKey: SeqChartKey, title: string) => {
    const open = () => setZoomModal({isOpen: true, chartKey, scale: 1, translateX: 0, translateY: 0});
    return {
      role: 'button', tabIndex: 0, 'aria-haspopup': 'dialog' as const,
      'aria-label': copy.zoomEyebrow + ' · ' + title,
      onClick: (e: React.MouseEvent) => { if (!isTextInteraction(e)) open(); },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (!e.repeat) open();
      },
    };
  };

  const resetZoom = useRef<HTMLButtonElement>(null);
  const { viewportProps, changeZoom, handleZoomKey } = useChartZoom(zoomModal.isOpen, setZoomModal);

  return (
    <div className={styles.container}>
      <main className={styles.layout}>
        {/* Hero Section */}
        <section className={styles.hero} id="overview">
          <div className={styles.heroContent}>
            <p className={styles.heroEyebrow}>{copy.eyebrow}</p>
            <h1 className={styles.heroTitle}>{copy.title}</h1>
            {roomCounts.length > 0 && <p className={styles.roomCounts}><span>{copy.roomCountsLabel}:</span>{roomCounts.map(([label, count]) => <span key={label}>{label} <b>{count}</b></span>)}</p>}
          </div>
          <EncounterModeSwitcher mode="gacha" path="/datamine/seq/" />
        </section>

        {/* Charts Section */}
        <section className={styles.section} id="charts">
          <div className={styles.sectionInner}>
            <div className={styles.sectionHeader}>
              <h2 className="sr-only">{copy.chartsTitle}</h2>

              <div className={styles.requiredControls} role="group" aria-label={copy.chartEffective}>
                <label className={styles.rangeBlock}>
                  <span className={styles.controlLabel}>{copy.resistIgnoreLabel}</span>
                  <input
                    type="range"
                    min={SEQ_RESIST_IGNORE_RANGE.min}
                    max={SEQ_RESIST_IGNORE_RANGE.max}
                    step={SEQ_RESIST_IGNORE_RANGE.step}
                    value={resistIgnore}
                    aria-valuetext={percentLabel(resistIgnore)}
                    onChange={(e) => setResistIgnore(Number(e.target.value))}
                  />
                  <output className={styles.rangeValue}>{percentLabel(resistIgnore)}</output>
                </label>
                <label className={styles.rangeBlock}>
                  <span className={styles.controlLabel}>{copy.supportModuleLabel}</span>
                  <input
                    type="range"
                    min={0}
                    max={supportMaxLevel}
                    step={1}
                    value={supportLevel}
                    disabled={supportMaxLevel === 0}
                    aria-valuetext={`${levelLabel} (+${percentLabel(damageBonus)})`}
                    onChange={(e) => setSupportLevel(Number(e.target.value))}
                  />
                  <output className={styles.rangeValue} title={`+${percentLabel(damageBonus)}`}>
                    {levelLabel}
                  </output>
                </label>
                <div className={styles.multiplierBlock}>
                  <span className={styles.controlLabel}>{copy.totalMultiplierLabel}</span>
                  <output className={styles.multiplierValue}>
                    {totalMultiplier === null ? '—' : `×${totalMultiplier.toFixed(3)}`}
                  </output>
                  <button
                    type="button"
                    className={styles.formulaButton}
                    onClick={() => setFormulaOpen(true)}
                    aria-label={copy.formulaButton}
                    title={copy.formulaButton}
                  >
                    <RailGlyph name="formula" />
                  </button>
                </div>
              </div>


              <div className={styles.controlsGroup}>
                {stages.length > 0 && <ChartRangeFields
                  min={stages[0]!.stage} max={allRows.at(-1)!.stage}
                  from={typeof stageView === 'object' ? stageView.from : visibleRows[0]!.stage}
                  to={typeof stageView === 'object' ? stageView.to : visibleRows.at(-1)!.stage}
                  onChange={(from, to) => setStageView({from, to})}
                />}
                <div className={styles.controlItem}>
                  <SegmentedGroup className={styles.switchWrap} role="group" aria-label={copy.stageViewLabel}>
                    <button
                      type="button"
                      className={`${styles.switchBtn} ${stageView === 'all' ? styles.isActive : ''}`}
                      onClick={() => handleSetStageView('all')}
                      aria-pressed={stageView === 'all'}
                    >
                      {copy.stageViewAll}
                    </button>
                    <button
                      type="button"
                      className={`${styles.switchBtn} ${stageView === 'latest20' ? styles.isActive : ''}`}
                      onClick={() => handleSetStageView('latest20')}
                      aria-pressed={stageView === 'latest20'}
                    >
                      {translateUiText('Latest 20', currentLocale)}
                    </button>
                  </SegmentedGroup>
                </div>

                {/* Palette Switch */}
                <div className={styles.controlItem}>
                  <SegmentedGroup className={styles.switchWrap} role="group" aria-label={copy.chartPalette}>
                    <button
                      type="button"
                      className={`${styles.switchBtn} ${chartTheme === 'light' ? styles.isActive : ''}`}
                      onClick={() => handleSetTheme('light')}
                      aria-pressed={chartTheme === 'light'}
                    >
                      <svg className={styles.paletteIcon} viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41" />
                      </svg>
                      <span className={styles.paletteText}>{copy.paletteLight}</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.switchBtn} ${chartTheme === 'dark' ? styles.isActive : ''}`}
                      onClick={() => handleSetTheme('dark')}
                      aria-pressed={chartTheme === 'dark'}
                    >
                      <svg className={styles.paletteIcon} viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
                      </svg>
                      <span className={styles.paletteText}>{copy.paletteDark}</span>
                    </button>
                  </SegmentedGroup>
                </div>
              </div>
            </div>

            <div className={styles.chartStack}>
              {/* 1. Effective HP Chart Card */}
              <article className={styles.chartCard} id="effective">
                <div className={styles.chartCardHeader}>
                  <h3 className={styles.chartCardTitle}>
                    {copy.chartEffective}
                  </h3>
                  <div className={styles.actionGroup}>
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() => handleDownloadPng('effective')}
                    >
                      {copy.downloadPng}
                    </button>
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonSubtle}`}
                      onClick={() => handleDownloadCsv('effective')}
                    >
                      {copy.downloadCsv}
                    </button>
                  </div>
                </div>

                {requiredStages.length === 0 && <p className={styles.sectionBody}>{copy.noResistConstant}</p>}

                <div
                  className={styles.svgFrame}
                  {...chartTrigger('effective', copy.chartEffective)}
                >
                  <svg
                    ref={effectiveSvgRef}
                    viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill={themeColors.plotBg} />
                    <text x={CHART_WIDTH / 2} y="46" textAnchor="middle" fontFamily={CHART_FONT_FAMILY} fontSize={CHART_TITLE_FONT_SIZE} fontWeight={CHART_TITLE_FONT_WEIGHT} fill={themeColors.title}>{copy.chartEffective}</text>
                    {/* Grid lines */}
                    {effectiveChartData.gridLines.map((g, idx) => (
                      <g key={`grid-${idx}`}>
                        <line
                          x1={effectiveChartData.margin.left}
                          y1={g.y}
                          x2={effectiveChartData.margin.left + effectiveChartData.plotW}
                          y2={g.y}
                          stroke={idx === 0 ? themeColors.gridMajor : themeColors.grid}
                          strokeWidth="1"
                        />
                        <text
                          x={effectiveChartData.margin.left - 14}
                          y={g.y + 4}
                          fill={themeColors.axis}
                          fontSize="18"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="end"
                        >
                          {g.label}
                        </text>
                      </g>
                    ))}
                    {tooltip?.visible && tooltip.chartKey === 'effective' && (
                      <line
                        x1={effectiveChartData.points.find((p) => p.stage === tooltip.stage.stage)?.x}
                        x2={effectiveChartData.points.find((p) => p.stage === tooltip.stage.stage)?.x}
                        y1={effectiveChartData.margin.top}
                        y2={effectiveChartData.margin.top + effectiveChartData.plotH}
                        stroke={themeColors.axis}
                        strokeDasharray="5 6"
                        strokeOpacity="0.5"
                        pointerEvents="none"
                      />
                    )}
                    <line x1={effectiveChartData.margin.left} y1={effectiveChartData.margin.top + effectiveChartData.plotH} x2={CHART_WIDTH - effectiveChartData.margin.right} y2={effectiveChartData.margin.top + effectiveChartData.plotH} stroke={themeColors.baseline} strokeWidth="1.2" />
                    {/* Curve line */}
                    <path
                      d={effectiveChartData.pathD}
                      fill="none"
                      stroke={themeColors.effective}
                      strokeWidth="3.5"
                    />
                    <ChartParamsBadge
                      rows={requiredParams}
                      right={CHART_WIDTH - effectiveChartData.margin.right}
                      top={12}
                      colors={themeColors}
                    />
                    {/* Points & Labels */}
                    {effectiveChartData.forecastD && <path d={effectiveChartData.forecastD} fill="none" stroke={themeColors.effective} strokeWidth="3" strokeDasharray="9 6" />}
                    {effectiveChartData.points.map((p) => (
                      <g key={`p-${p.stage}`}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={p.isMechanicsAdjusted ? 8.5 : 8.5}
                          fill={p.stageItem.forecast ? themeColors.plotBg : themeColors.effective}
                          stroke={p.stageItem.forecast ? themeColors.effective : themeColors.pointStroke}
                          strokeWidth="2.6"
                        />

                        <text
                          x={p.x}
                          y={effectiveChartData.margin.top + effectiveChartData.plotH + 24}
                          fill={themeColors.axis}
                          fontSize="16"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="middle"
                        >
                          {p.stage}
                        </text>
                        <text
                          x={p.x}
                          y={p.y - 26}
                          fill={themeColors.label(themeColors.effective)}
                          fontSize="15.5"
                          fontWeight="bold"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="middle"
                        >
                          {p.label}
                        </text>
                      </g>
                    ))}
                    <rect
                      x={effectiveChartData.margin.left}
                      y={effectiveChartData.margin.top}
                      width={CHART_WIDTH - effectiveChartData.margin.left - effectiveChartData.margin.right}
                      height={effectiveChartData.plotH}
                      fill="transparent"
                      onMouseMove={(e) => {
                        const svg = e.currentTarget.ownerSVGElement;
                        if (!svg || effectiveChartData.points.length === 0) return;
                        const rect = svg.getBoundingClientRect();
                        if (rect.width === 0) return;
                        const x = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
                        const nearest = findNearestChartPoint(effectiveChartData.points, x);
                        if (!nearest) return;
                        setTooltip({
                          visible: true,
                          x: e.clientX,
                          y: e.clientY,
                          chartKey: 'effective',
                          stage: nearest.stageItem,
                          value: nearest.value,
                        });
                      }}
                      onMouseLeave={() => setTooltip(null)}
                    />
                    <ChartWatermark x={WATERMARK_X} y={WATERMARK_Y} fill={themeColors.axis} />
                  </svg>
                </div>
              </article>

              {/* 2. Pure HP Chart Card */}
              <article className={styles.chartCard} id="pure">
                <div className={styles.chartCardHeader}>
                  <h3 className={styles.chartCardTitle}>{copy.chartPure}</h3>
                  <div className={styles.actionGroup}>
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() => handleDownloadPng('pure')}
                    >
                      {copy.downloadPng}
                    </button>
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonSubtle}`}
                      onClick={() => handleDownloadCsv('pure')}
                    >
                      {copy.downloadCsv}
                    </button>
                  </div>
                </div>

                <div
                  className={styles.svgFrame}
                  {...chartTrigger('pure', copy.chartPure)}
                >
                  <svg
                    ref={pureSvgRef}
                    viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill={themeColors.plotBg} />
                    <text x={CHART_WIDTH / 2} y="46" textAnchor="middle" fontFamily={CHART_FONT_FAMILY} fontSize={CHART_TITLE_FONT_SIZE} fontWeight={CHART_TITLE_FONT_WEIGHT} fill={themeColors.title}>{copy.chartPure}</text>
                    {pureChartData.gridLines.map((g, idx) => (
                      <g key={`grid-pure-${idx}`}>
                        <line
                          x1={pureChartData.margin.left}
                          y1={g.y}
                          x2={pureChartData.margin.left + pureChartData.plotW}
                          y2={g.y}
                          stroke={idx === 0 ? themeColors.gridMajor : themeColors.grid}
                          strokeWidth="1"
                        />
                        <text
                          x={pureChartData.margin.left - 14}
                          y={g.y + 4}
                          fill={themeColors.axis}
                          fontSize="18"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="end"
                        >
                          {g.label}
                        </text>
                      </g>
                    ))}
                    {tooltip?.visible && tooltip.chartKey === 'pure' && (
                      <line
                        x1={pureChartData.points.find((p) => p.stage === tooltip.stage.stage)?.x}
                        x2={pureChartData.points.find((p) => p.stage === tooltip.stage.stage)?.x}
                        y1={pureChartData.margin.top}
                        y2={pureChartData.margin.top + pureChartData.plotH}
                        stroke={themeColors.axis}
                        strokeDasharray="5 6"
                        strokeOpacity="0.5"
                        pointerEvents="none"
                      />
                    )}
                    <line x1={pureChartData.margin.left} y1={pureChartData.margin.top + pureChartData.plotH} x2={CHART_WIDTH - pureChartData.margin.right} y2={pureChartData.margin.top + pureChartData.plotH} stroke={themeColors.baseline} strokeWidth="1.2" />
                    <path
                      d={pureChartData.pathD}
                      fill="none"
                      stroke={themeColors.pure}
                      strokeWidth="3.5"
                    />
                    {pureChartData.forecastD && <path d={pureChartData.forecastD} fill="none" stroke={themeColors.pure} strokeWidth="3" strokeDasharray="9 6" />}
                    {pureChartData.points.map((p) => (
                      <g key={`pure-p-${p.stage}`}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r="8.5"
                          fill={p.stageItem.forecast ? themeColors.plotBg : themeColors.pure}
                          stroke={p.stageItem.forecast ? themeColors.pure : themeColors.pointStroke}
                          strokeWidth="2.6"
                        />

                        <text
                          x={p.x}
                          y={pureChartData.margin.top + pureChartData.plotH + 24}
                          fill={themeColors.axis}
                          fontSize="16"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="middle"
                        >
                          {p.stage}
                        </text>
                        <text
                          x={p.x}
                          y={p.y - 26}
                          fill={themeColors.label(themeColors.pure)}
                          paintOrder="stroke"
                          stroke={themeColors.halo}
                          strokeWidth="3"
                          fontSize="15.5"
                          fontWeight="bold"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="middle"
                        >
                          {p.label}
                        </text>
                      </g>
                    ))}
                    <rect
                      x={pureChartData.margin.left}
                      y={pureChartData.margin.top}
                      width={CHART_WIDTH - pureChartData.margin.left - pureChartData.margin.right}
                      height={pureChartData.plotH}
                      fill="transparent"
                      onMouseMove={(e) => {
                        const svg = e.currentTarget.ownerSVGElement;
                        if (!svg || pureChartData.points.length === 0) return;
                        const rect = svg.getBoundingClientRect();
                        if (rect.width === 0) return;
                        const x = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
                        const nearest = findNearestChartPoint(pureChartData.points, x);
                        if (!nearest) return;
                        setTooltip({
                          visible: true,
                          x: e.clientX,
                          y: e.clientY,
                          chartKey: 'pure',
                          stage: nearest.stageItem,
                          value: nearest.value,
                        });
                      }}
                      onMouseLeave={() => setTooltip(null)}
                    />
                    <ChartWatermark x={WATERMARK_X} y={WATERMARK_Y} fill={themeColors.axis} />
                  </svg>
                </div>
              </article>

              {/* 3. Powercreep Chart Card */}
              <article className={styles.chartCard} id="powercreep">
                <div className={styles.chartCardHeader}>
                  <h3 className={styles.chartCardTitle}>{copy.chartPowercreep}</h3>
                  <div className={styles.actionGroup}>
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() => handleDownloadPng('powercreep')}
                    >
                      {copy.downloadPng}
                    </button>
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonSubtle}`}
                      onClick={() => handleDownloadCsv('powercreep')}
                    >
                      {copy.downloadCsv}
                    </button>
                  </div>
                </div>

                <div
                  className={styles.svgFrame}
                  {...chartTrigger('powercreep', copy.chartPowercreep)}
                >
                  <svg
                    ref={powercreepSvgRef}
                    viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill={themeColors.plotBg} />
                    <text x={CHART_WIDTH / 2} y="46" textAnchor="middle" fontFamily={CHART_FONT_FAMILY} fontSize={CHART_TITLE_FONT_SIZE} fontWeight={CHART_TITLE_FONT_WEIGHT} fill={themeColors.title}>{copy.chartPowercreep}</text>
                    {powercreepChartData.gridLines.map((g, idx) => (
                      <g key={`grid-pc-${idx}`}>
                        <line
                          x1={powercreepChartData.margin.left}
                          y1={g.y}
                          x2={powercreepChartData.margin.left + powercreepChartData.plotW}
                          y2={g.y}
                          stroke={idx === 0 ? themeColors.gridMajor : themeColors.grid}
                          strokeWidth="1"
                        />
                        <text
                          x={powercreepChartData.margin.left - 14}
                          y={g.y + 4}
                          fill={themeColors.axis}
                          fontSize="18"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="end"
                        >
                          {g.label}
                        </text>
                      </g>
                    ))}
                    {tooltip?.visible && tooltip.chartKey === 'powercreep' && (
                      <line
                        x1={powercreepChartData.points.find((p) => p.stage === tooltip.stage.stage)?.x}
                        x2={powercreepChartData.points.find((p) => p.stage === tooltip.stage.stage)?.x}
                        y1={powercreepChartData.margin.top}
                        y2={powercreepChartData.margin.top + powercreepChartData.plotH}
                        stroke={themeColors.axis}
                        strokeDasharray="5 6"
                        strokeOpacity="0.5"
                        pointerEvents="none"
                      />
                    )}
                    <line x1={powercreepChartData.margin.left} y1={powercreepChartData.margin.top + powercreepChartData.plotH} x2={CHART_WIDTH - powercreepChartData.margin.right} y2={powercreepChartData.margin.top + powercreepChartData.plotH} stroke={themeColors.baseline} strokeWidth="1.2" />
                    <path
                      d={powercreepChartData.pathD}
                      fill="none"
                      stroke={themeColors.powercreep}
                      strokeWidth="3.5"
                    />
                    {powercreepChartData.forecastD && <path d={powercreepChartData.forecastD} fill="none" stroke={themeColors.powercreep} strokeWidth="3" strokeDasharray="9 6" />}
                    {powercreepChartData.points.map((p) => (
                      <g key={`pc-p-${p.stage}`}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r="8.5"
                          fill={p.stageItem.forecast ? themeColors.plotBg : themeColors.powercreep}
                          stroke={p.stageItem.forecast ? themeColors.powercreep : themeColors.pointStroke}
                          strokeWidth="2.6"
                        />

                        <text
                          x={p.x}
                          y={powercreepChartData.margin.top + powercreepChartData.plotH + 24}
                          fill={themeColors.axis}
                          fontSize="16"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="middle"
                        >
                          {p.stage}
                        </text>
                        <text
                          x={p.x}
                          y={p.y - 26}
                          fill={themeColors.label(themeColors.powercreep)}
                          paintOrder="stroke"
                          stroke={themeColors.halo}
                          strokeWidth="3"
                          fontSize="15.5"
                          fontWeight="bold"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="middle"
                        >
                          {p.label}
                        </text>
                      </g>
                    ))}
                    <rect
                      x={powercreepChartData.margin.left}
                      y={powercreepChartData.margin.top}
                      width={CHART_WIDTH - powercreepChartData.margin.left - powercreepChartData.margin.right}
                      height={powercreepChartData.plotH}
                      fill="transparent"
                      onMouseMove={(e) => {
                        const svg = e.currentTarget.ownerSVGElement;
                        if (!svg || powercreepChartData.points.length === 0) return;
                        const rect = svg.getBoundingClientRect();
                        if (rect.width === 0) return;
                        const x = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
                        const nearest = findNearestChartPoint(powercreepChartData.points, x);
                        if (!nearest) return;
                        setTooltip({
                          visible: true,
                          x: e.clientX,
                          y: e.clientY,
                          chartKey: 'powercreep',
                          stage: nearest.stageItem,
                          value: nearest.value,
                        });
                      }}
                      onMouseLeave={() => setTooltip(null)}
                    />
                    <ChartWatermark x={WATERMARK_X} y={WATERMARK_Y} fill={themeColors.axis} />
                  </svg>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Data Table Section */}
        <section className={styles.section} id="data">
          <div className={styles.sectionInner}>
            <div className={styles.sectionHeader}>
              <div>
                <h2 className={styles.sectionTitle}>{copy.loadedTitle}</h2>
                <p className={styles.sectionBody}>{copy.loadedDescription}</p>
              </div>
            </div>

            <div className={styles.tableWrap} data-scroll={horizontalScroll || undefined} tabIndex={horizontalScroll ? 0 : undefined}>
              <table ref={tableRef} className={styles.table}>
                <DatamineTableHead enabled={horizontalScroll}>
                  <tr>
                    <th>{copy.stage}</th>
                    <th>{copy.row}</th>
                    <th>{isRu ? 'Макс. ОЗ' : translateUiText('Max Health', currentLocale)}</th>
                    <th>{copy.effectiveHp}</th>
                    <th>{copy.statAtk}</th>
                    <th>{copy.statDef}</th>
                    <th>{copy.statCritResist}</th>
                    <th>{copy.powercreep}</th>
                    {showMechanics && <th>{copy.mechanicsCol}</th>}
                  </tr>
                </DatamineTableHead>
                <tbody>
                  {allRows.map((s) => {
                    const bossName = isRu
                      ? s.enemyNameRu || (s.forecast ? s.enemyCode : s.name_ru)
                      : s.enemyNameEn || (s.forecast ? s.enemyCode : s.name_en);
                    const portrait = s.portrait;

                    return (
                      <tr key={`stage-row-${s.stage}`} className={s.forecast ? forecastStyles.row : undefined}>
                        <td>
                          <span className={styles.stageLabel}>
                            <strong>{s.stage}</strong>
                            {s.forecast && <span className={forecastStyles.badge}>{forecastLabel}</span>}
                          </span>
                        </td>
                        <td>
                          <div className={styles.enemyCell}>
                            {portrait && <button
                              type="button"
                              className={styles.enemyAvatarBtn}
                              onClick={() => setBossModal({title: bossName || s.codename, image: portrait})}
                              title={bossName || s.codename}
                            >
                              <img
                                src={portrait}
                                alt={bossName || s.codename}
                                className={styles.enemyAvatar}
                                loading="lazy"
                              />
                            </button>}
                            {bossName && portrait ? (
                              <button
                                type="button"
                                className={styles.enemyNameBtn}
                                onClick={() => setBossModal({title: bossName, image: portrait})}
                              >
                                {bossName}
                              </button>
                            ) : (
                              <code>{bossName || s.codename}</code>
                            )}
                          </div>
                        </td>
                        <td>{formatInteger(s.maxHealth)}</td>
                        {s.forecast ? <>
                          <td>{formatInteger(s.effectiveHp)}</td>
                          <td colSpan={3}>—</td>
                          <td>{formatPercent(s.powercreep)}</td>
                          {showMechanics && <td>—</td>}
                        </> : <>
                        <td className={s.isMechanicsAdjusted && !seqLostSeconds(s.stage) ? styles.mechanicsAdjusted : ''}>
                          {formatInteger(s.effectiveHp)}
                          {s.isMechanicsAdjusted && !seqLostSeconds(s.stage) && ' *'}
                        </td>
                        <td>{s.atk ? formatInteger(s.atk) : '—'}</td>
                        <td>{s.def ? formatInteger(s.def) : '—'}</td>
                        <td>{formatCritResist(s.critResist)}</td>
                        <td>{formatPercent(s.powercreep)}</td>
                        {showMechanics && <td>{seqLostSeconds(s.stage)
                          ? getMechanicsNote(s, isRu, copy.mechanicsNote, copy.combatTimeLost)
                          : s.mechanicsNote || '—'}</td>}
                        </>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      {tooltip?.visible && (
        <ChartHoverCard
          x={tooltip.x}
          y={tooltip.y}
          eyebrow={`${copy.stage} ${tooltip.stage.stage}${tooltip.stage.forecast ? ' · ' + forecastLabel : ''}`}
          portrait={tooltip.stage.portrait}
          name={
            (isRu
              ? tooltip.stage.enemyNameRu
              : tooltip.stage.enemyNameEn) || tooltip.stage.enemyCode || tooltip.stage.codename
          }
          value={
            tooltip.chartKey === 'powercreep'
              ? formatPercent(tooltip.stage.powercreep)
              : formatCompact(tooltip.value)
          }
          meta={
            tooltip.chartKey !== 'powercreep' && (
              <>
                {copy.powercreep}: {formatPercent(tooltip.stage.powercreep)}
                {!tooltip.stage.forecast && tooltip.stage.isMechanicsAdjusted ? ' *' : ''}
              </>
            )
          }
          footer={tooltip.stage.forecast ? undefined : getMechanicsNote(tooltip.stage, isRu, copy.mechanicsNote, copy.combatTimeLost) || undefined}
        />
      )}

      {/* Full-Screen Zoom Modal */}
      {zoomModal.isOpen && (
        <Modal isOpen onClose={closeZoom} size="full" viewportTopInset={0} ariaLabel={copy.zoomAria} initialFocusRef={resetZoom}
          className={styles.modalDialog} overlayClassName={styles.modal}>
          <div className={styles.zoomContent} onKeyDown={handleZoomKey}>
            <div className={styles.modalHeader}>
              <div>
                <p className={styles.modalEyebrow}>{copy.zoomEyebrow} · {Math.round(zoomModal.scale * 100)}%</p>
                <h3 className={styles.modalTitle}>
                  {zoomModal.chartKey === 'effective'
                    ? copy.chartEffective
                    : zoomModal.chartKey === 'pure'
                      ? copy.chartPure
                      : copy.chartPowercreep}
                </h3>
              </div>
              <div className={styles.actionGroup}>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonSubtle}`}
                  aria-label={translateUiText('Zoom out', currentLocale)}
                  disabled={zoomModal.scale === 0.5}
                  onClick={() => changeZoom(0.8)}
                >
                  −
                </button>
                <button
                  ref={resetZoom}
                  type="button"
                  className={`${styles.button} ${styles.buttonSubtle}`}
                  onClick={() =>
                    setZoomModal((prev) => ({
                      ...prev,
                      scale: 1,
                      translateX: 0,
                      translateY: 0,
                    }))
                  }
                >
                  100%
                </button>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonSubtle}`}
                  aria-label={translateUiText('Zoom in', currentLocale)}
                  disabled={zoomModal.scale === 4}
                  onClick={() => changeZoom(1.25)}
                >
                  +
                </button>
                <button
                  type="button"
                  className={styles.button}
                  onClick={closeZoom}
                >
                  {copy.close}
                </button>
              </div>
            </div>

            <p className={styles.modalHint}>{copy.zoomHint}</p>

            <div
              {...viewportProps}
              className={styles.modalViewport}
            >
              <div
                className={styles.modalCanvasWrap}
                style={{
                  transform: `translate(${zoomModal.translateX}px, ${zoomModal.translateY}px) scale(${zoomModal.scale})`,
                }}
              >
                {zoomModal.chartKey === 'effective' ? (
                  <svg
                    viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill={themeColors.plotBg} />
                    <ChartParamsBadge
                      rows={requiredParams}
                      right={CHART_WIDTH - effectiveChartData.margin.right}
                      top={12}
                      colors={themeColors}
                    />
                    {effectiveChartData.gridLines.map((g, idx) => (
                      <g key={`zoom-grid-${idx}`}>
                        <line
                          x1={effectiveChartData.margin.left}
                          y1={g.y}
                          x2={effectiveChartData.margin.left + effectiveChartData.plotW}
                          y2={g.y}
                          stroke={themeColors.grid}
                          strokeWidth="1"
                        />
                        <text
                          x={effectiveChartData.margin.left - 14}
                          y={g.y + 4}
                          fill={themeColors.axis}
                          fontSize="14"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="end"
                        >
                          {g.label}
                        </text>
                      </g>
                    ))}
                    <path
                      d={effectiveChartData.pathD}
                      fill="none"
                      stroke={themeColors.effective}
                      strokeWidth="3.5"
                    />
                    {effectiveChartData.forecastD && <path d={effectiveChartData.forecastD} fill="none" stroke={themeColors.effective} strokeWidth="3" strokeDasharray="9 6" />}
                    {effectiveChartData.points.map((p) => (
                      <g key={`zoom-pt-${p.stage}`}>
                        <circle cx={p.x} cy={p.y} r="6" fill={p.stageItem.forecast ? themeColors.plotBg : themeColors.effective} stroke={themeColors.effective} strokeWidth="2" />
                        <text x={p.x} y={p.y - 26} fill={themeColors.label(themeColors.effective)} fontSize="14" textAnchor="middle">{p.label}</text>
                        <text x={p.x} y={effectiveChartData.margin.top + effectiveChartData.plotH + 24} fill={themeColors.axis} fontSize="14" textAnchor="middle">{p.stage}</text>
                      </g>
                    ))}
                  </svg>
                ) : zoomModal.chartKey === 'pure' ? (
                  <svg
                    viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill={themeColors.plotBg} />
                    {pureChartData.gridLines.map((g, idx) => (
                      <g key={`zoom-grid-pure-${idx}`}>
                        <line
                          x1={pureChartData.margin.left}
                          y1={g.y}
                          x2={pureChartData.margin.left + pureChartData.plotW}
                          y2={g.y}
                          stroke={themeColors.grid}
                          strokeWidth="1"
                        />
                        <text
                          x={pureChartData.margin.left - 14}
                          y={g.y + 4}
                          fill={themeColors.axis}
                          fontSize="14"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="end"
                        >
                          {g.label}
                        </text>
                      </g>
                    ))}
                    <path
                      d={pureChartData.pathD}
                      fill="none"
                      stroke={themeColors.pure}
                      strokeWidth="3.5"
                    />
                    {pureChartData.forecastD && <path d={pureChartData.forecastD} fill="none" stroke={themeColors.pure} strokeWidth="3" strokeDasharray="9 6" />}
                    {pureChartData.points.map((p) => (
                      <g key={`zoom-pt-pure-${p.stage}`}>
                        <circle cx={p.x} cy={p.y} r="6" fill={themeColors.pure} />
                        <text x={p.x} y={p.y - 26} fill={themeColors.label(themeColors.pure)} fontSize="14" textAnchor="middle">{p.label}</text>
                        <text x={p.x} y={pureChartData.margin.top + pureChartData.plotH + 24} fill={themeColors.axis} fontSize="14" textAnchor="middle">{p.stage}</text>
                      </g>
                    ))}
                  </svg>
                ) : (
                  <svg
                    viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill={themeColors.plotBg} />
                    {powercreepChartData.gridLines.map((g, idx) => (
                      <g key={`zoom-grid-pc-${idx}`}>
                        <line
                          x1={powercreepChartData.margin.left}
                          y1={g.y}
                          x2={powercreepChartData.margin.left + powercreepChartData.plotW}
                          y2={g.y}
                          stroke={themeColors.grid}
                          strokeWidth="1"
                        />
                        <text
                          x={powercreepChartData.margin.left - 14}
                          y={g.y + 4}
                          fill={themeColors.axis}
                          fontSize="14"
                          fontFamily="Manrope, sans-serif"
                          textAnchor="end"
                        >
                          {g.label}
                        </text>
                      </g>
                    ))}
                    <path
                      d={powercreepChartData.pathD}
                      fill="none"
                      stroke={themeColors.powercreep}
                      strokeWidth="3.5"
                    />
                    {powercreepChartData.forecastD && <path d={powercreepChartData.forecastD} fill="none" stroke={themeColors.powercreep} strokeWidth="3" strokeDasharray="9 6" />}
                    {powercreepChartData.points.map((p) => (
                      <g key={`zoom-pt-pc-${p.stage}`}>
                        <circle cx={p.x} cy={p.y} r="6" fill={p.stageItem.forecast ? themeColors.plotBg : themeColors.powercreep} stroke={themeColors.powercreep} strokeWidth="2" />
                        <text x={p.x} y={p.y - 26} fill={themeColors.label(themeColors.powercreep)} fontSize="14" textAnchor="middle">{p.label}</text>
                        <text x={p.x} y={powercreepChartData.margin.top + powercreepChartData.plotH + 24} fill={themeColors.axis} fontSize="14" textAnchor="middle">{p.stage}</text>
                      </g>
                    ))}
                  </svg>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {bossModal && (
        <MediaLightbox
          isOpen
          onClose={closeBoss}
          src={gameAsset(bossModal.image, 'png')}
          webpSrc={bossModal.image}
          title={bossModal.title}
          alt={bossModal.title}
          locale={currentLocale}
          zoomable={false}
        />
      )}
      <SeqFormulaInfo
        isOpen={formulaOpen}
        onClose={() => setFormulaOpen(false)}
        locale={currentLocale}
        resistance={summaryResistance}
        resistanceConstant={resistanceConstant}
        resistIgnore={resistIgnore}
        damageBonus={damageBonus}
        supportLevel={supportLevel}
        supportMaxLevel={supportMaxLevel}
      />
    </div>
  );
}
