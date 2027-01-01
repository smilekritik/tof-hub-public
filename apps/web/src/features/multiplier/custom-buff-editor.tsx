import { useId, useMemo, useState } from "react";
import type { BuffCatalog } from "@tof-hub/game-domain";
import { Button, Modal } from "@tof-hub/ui";
import { useLocale } from "@/lib/i18n";
import { localeText } from "@/lib/i18n/text";
import type { BuildCatalog } from "../build/types";
import { categoryLabel } from "../datamine/multype/multype-labels";
import {
  customCategories,
  customGroups,
  customRule,
  customStatName,
  isFlat,
  type CustomBuff,
  type CustomIndex,
  type CustomStat,
} from "./custom-buffs";
import { impactText } from "./model";
import s from "./style.module.css";

type Props = {
  index: CustomIndex;
  initial?: CustomBuff;
  cat: BuildCatalog;
  db: BuffCatalog;
  typeNames: Record<string, string>;
  inset: number;
  preview: (value?: CustomBuff) => number;
  save: (value?: CustomBuff) => void;
  close: () => void;
};

export function CustomBuffEditor({
  index,
  initial,
  cat,
  db,
  typeNames,
  inset,
  preview,
  save,
  close,
}: Props) {
  const { locale } = useLocale();
  const t = localeText(locale);
  const title = t("Custom buff", "Свой баф") + " " + index;
  const current = customRule(index, initial, cat, db) ? initial : undefined;
  const [stat, setStat] = useState<CustomStat>(current?.stat ?? "final");
  const [module, setModule] = useState(current?.module);
  const [text, setText] = useState(current ? String(current.value) : "");
  const categories = {
    damage: t("Damage", "Урон"),
    attack: t("Attack", "Атака"),
    crit: t("Crit", "Крит"),
    resistance: t("Resistance", "Сопротивление"),
  };
  const groups = customGroups(db, cat).get(stat);
  const flat = isFlat(stat);
  const amountId = useId();
  const raw = text.trim().replace(",", ".").replace("−", "-");
  const value = /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw) ? Number(raw) : NaN;
  const draft = { stat, module, value };
  const candidate = customRule(index, draft, cat, db) ? preview(draft) : undefined;
  const valid = candidate !== undefined && Number.isFinite(candidate) && candidate > 0;
  const baseline = useMemo(() => preview(), [preview]);
  const gain = valid && baseline > 0 ? impactText(candidate / baseline) : "—";
  function select(next: CustomStat) {
    if (flat !== isFlat(next)) setText("");
    if (!module || !customGroups(db, cat).get(next)?.has(module)) setModule(undefined);
    setStat(next);
  }
  const category = (Object.keys(categories) as (keyof typeof categories)[]).find((key) =>
    customCategories[key].some((option) => option === stat),
  )!;
  const amount = t("Bonus", "Бонус") + (flat ? t(" (flat)", " (ед.)") : " (%)");
  return (
    <Modal
      isOpen
      appearance="tool"
      size="lg"
      className={`info-ui ${s.customDialog}`}
      viewportTopInset={inset}
      onClose={close}
      ariaLabel={title}
    >
      <Modal.Header
        actions={
          initial && (
            <Button variant="outline" onClick={() => save()}>
              {t("Remove", "Удалить")}
            </Button>
          )
        }
      >
        <Modal.Title>{title}</Modal.Title>
      </Modal.Header>
      <Modal.Body className={s.customBody}>
        <div className={s.buffEditor}>
          <div className={s.customTypes} role="group" aria-label={t("Category", "Категория")}>
            {Object.entries(categories).map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={key === category}
                onClick={() => {
                  if (key !== category) select(customCategories[key as keyof typeof categories][0]);
                }}
              >
                <img src={cat.displayIcons[key]?.icon} alt="" />
                {label}
              </button>
            ))}
          </div>
          <fieldset>
            <legend>{t("Effect", "Эффект")}</legend>
            <div className={s.customStats}>
              {customCategories[category].map((option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={stat === option}
                  onClick={() => select(option)}
                >
                  {customStatName(option, locale)}
                </button>
              ))}
            </div>
          </fieldset>
          {groups && (
            <fieldset>
              <legend>{t("Stacking group", "Группа множителей")}</legend>
              <div className={s.customGroups}>
                <button type="button" aria-pressed={!module} onClick={() => setModule(undefined)}>
                  {t("Separate multiplier", "Отдельный множитель")}
                </button>
                {Array.from(groups, (key) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={module === key}
                    onClick={() => setModule(key)}
                  >
                    {key === "ModuleExtraType_Wormhole" && stat === "elementTaken" ? "FCE" : typeNames[key] ?? categoryLabel(key, locale)}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      </Modal.Body>
      <Modal.Footer>
        <form
          className={s.buffEditor}
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) save(draft);
          }}
        >
          <div className={s.customAmount}>
            <div>
              <label htmlFor={amountId}>{amount}</label>
              <div className={s.signedBonus}>
                <button type="button" aria-label={t("Change sign", "Сменить знак")}
                  onClick={() => setText(raw.startsWith("-") ? raw.slice(1) : "-" + raw.replace(/^\+/, ""))}>
                  ±
                </button>
                <input id={amountId}
                  inputMode={flat ? "numeric" : "decimal"}
                  value={text}
                  placeholder="0"
                  onFocus={(event) => { if (!/^[+−-]$/.test(text)) event.currentTarget.select(); }}
                  onChange={(event) => setText(event.target.value)}
                  aria-invalid={!!text && !valid}
                />
              </div>
            </div>
            <output aria-live="polite">
              {t("Damage gain", "Прирост урона")}
              <b>{gain}</b>
            </output>
            <Button type="submit" variant="gold" disabled={!valid}>
              {t("Apply", "Применить")}
            </Button>
          </div>
          {text && !/^[+−-]$/.test(text) && !valid && (
            <small role="alert">
              {candidate !== undefined
                ? t("The damage multiplier must stay above zero.", "Множитель урона должен оставаться выше нуля.")
                : flat
                  ? t("Enter a nonzero whole number.", "Введите целое число, отличное от нуля.")
                  : t("Enter a nonzero percentage.", "Введите процент, отличный от нуля.")}
            </small>
          )}
        </form>
      </Modal.Footer>
    </Modal>
  );
}
