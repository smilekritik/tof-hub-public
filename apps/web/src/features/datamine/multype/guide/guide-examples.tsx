import { useState, useSyncExternalStore } from "react";
import { translateUiText, type Locale } from "@tof-hub/i18n";
import { categoryLabel, attributeLabel } from "../multype-labels";
import type { GuideCopy } from "./guide-copy";
import s from "./guide.module.css";

type Props = { t: GuideCopy; locale: Locale };
const subscribe = () => () => {};

export function StackingExample({ t, locale }: Props) {
  // A native select can otherwise change before React attaches the calculation.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [first, setFirst] = useState(10);
  const [second, setSecond] = useState(10);
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const a = 1 + first / 100;
  const b = 1 + second / 100;
  const results = [
    { label: t.same, formula: `100 × (1 + ${first}% + ${second}%)`, hit: 100 + first + second },
    { label: t.separate, formula: `100 × ${format.format(a)} × ${format.format(b)}`, hit: 100 * a * b },
    { label: t.strongest, formula: `100 × ${format.format(Math.max(a, b))}`, hit: 100 + Math.max(first, second) },
  ];
  return (
    <div className={s.demo}>
      <div className={s.controls}>
        <strong>{t.baseHit} · 100</strong>
        {[first, second].map((value, i) => (
          <label key={i}>
            {i === 0 ? "A" : "B"}
            <select disabled={!ready} value={value} onChange={event => (i === 0 ? setFirst : setSecond)(Number(event.target.value))}>
              {[0, 5, 10, 15, 20, 25, 30, 50].map(n => <option key={n} value={n}>+{n}%</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className={s.outcomes} aria-live="polite">
        {results.map(({ label, formula, hit }) => (
          <div key={label}>
            <strong>{label}</strong>
            <b>{format.format(hit)}</b>
            <span>{formula}</span>
          </div>
        ))}
      </div>
      <div className={s.gain}>
        <span>{t.gain} · {t.same}</span>
        <strong>{results[0].hit} ÷ {100 + first} − 1 ≈ {format.format(100 * second / (100 + first))}%</strong>
      </div>
    </div>
  );
}

// Archived illustration of the name mapping. These are legacy display aliases,
// not live calculations or a list of effects currently enabled for a build.
const examples = [
  ["asuka", "ModuleExtraType_Talent", "FinalDamageExtraUpMult", "Buff_Matrix_SSR88", "Asuka 4pc"],
  ["relic", "ModuleExtraType_CardPassive", "FinalDamageExtraUpMult", "Buff_FinDMGUp_Artifact_SSR_025", "Battle eye"],
  ["couant", "NoModule", "FinalDamageExtraUpMult", "Buff_Artifact_SSR012_DamageUp", "Type Count"],
] as const;

export function GuideCategoryBoard({ t, locale }: Props) {
  const [selected, setSelected] = useState(0);
  const [raw, setRaw] = useState(false);
  const [, group, stat, file, alias] = examples[selected];
  return (
    <div className={s.demo}>
      <div className={s.options} role="group" aria-label={t.exampleSelectorAria}>
        {examples.map(([key, , , , name], i) => (
          <button type="button" key={key} data-example-key={key} aria-pressed={i === selected} onClick={() => setSelected(i)}>
            {translateUiText(name, locale)}
          </button>
        ))}
      </div>
      <div className={s.pair} aria-live="polite">
        <div><small>{t.comparisonDataminedBadge}</small><code>{group}</code><code>{stat}</code><code data-pair-datamined-values="">{file}</code></div>
        <div><small>{t.comparisonRenamedBadge}</small><span>{categoryLabel(group, locale)}</span><strong data-pair-sub-name="">{attributeLabel(group, stat, locale)}</strong><span data-pair-renamed-values="">{translateUiText(alias, locale)}</span></div>
      </div>
      <div className="guide-multype-board multype-main">
        <div className={s.options} role="group" aria-label={t.boardToggleAria}>
          <button type="button" data-guide-board-mode="renamed" onClick={() => setRaw(false)} aria-pressed={!raw}>{t.boardBtnRenamed}</button>
          <button type="button" data-guide-board-mode="datamined" onClick={() => setRaw(true)} aria-pressed={raw}>{t.boardBtnDatamined}</button>
        </div>
        <div className={s.board}>
          {examples.map(([key, module, attr, source, name], i) => (
            <div key={key} data-highlight={i === selected}>
              <strong>{raw ? module : categoryLabel(module, locale)}</strong>
              <b>{raw ? attr : attributeLabel(module, attr, locale)}</b>
              <span>{raw ? source : translateUiText(name, locale)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
