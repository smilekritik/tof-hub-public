import { useCallback, useRef, useState, type ReactNode } from "react";
import type { BuffLine } from "@tof-hub/game-domain";
import { localized } from "@tof-hub/i18n";
import { CatalogSearch, FilterChip, Modal } from "@tof-hub/ui";
import { useLocale } from "@/lib/i18n";
import { useGameData } from "@/lib/game-data-client";
import { sourceAnchor, sourceProfile } from "../datamine/multype/buff-source";
import { SourceDialog } from "../datamine/multype/source-dialog";
import type { MultypeSourceCatalog } from "../datamine/multype/multype-types";
import { MULTYPE_COPY } from "../datamine/multype/multype-copy";
import {
  compareMultypeModules,
  createMainSurfacePalette,
  createSubSurfacePalette,
  DEFAULT_NON_ELEMENTAL_COLOR,
  generateRainbowColors,
  getAttributeColorMeta,
} from "../datamine/multype/multype-domain";
import { MultypeGrid, type MultypeGridGroup } from "../datamine/multype/multype-grid";
import { attributeLabel, categoryLabel } from "../datamine/multype/multype-labels";
import { multiplierColumn } from "./stat-labels";
import grid from "../datamine/multype/multype.module.css";
import s from "./multiplier-table.module.css";

type Cell = {
  name: string;
  icon?: string;
  weaponId?: string;
  weaponName?: string;
  description: string;
  owner: string;
  amount: string;
  state: string;
  effect: string;
  search: (string | undefined)[];
};
type Entry = Cell & { row: BuffLine };
type Props = {
  title: string;
  target: string;
  element: string;
  elementName: string;
  rows: BuffLine[];
  inset: number;
  onClose: () => void;
  filters: Record<string, string>;
  cell: (row: BuffLine) => Cell;
  formatSum: (stat: BuffLine["rule"]["stat"], value: number) => string;
  details: (row: BuffLine) => ReactNode;
};

function EffectDialog({entry, element, inset, details, onClose}: Pick<Props, "element" | "inset" | "details" | "onClose"> & {entry: Entry}) {
  const { locale } = useLocale();
  const { row, weaponId, weaponName, name, icon, effect, amount } = entry;
  const { data } = useGameData<MultypeSourceCatalog>("runtime/multype-sources", {namespace: "", enabled: !!weaponId});
  const [kind, id, ...path] = row.rule.key.split("/");
  const matrix = kind === "matrix";
  const slot = path.join("/");
  const panelSlot = matrix ? "matrix/" + id + "/" + path[0] : slot;
  const panelKey = (weaponId + "/" + panelSlot).toLowerCase();
  const file = row.rule.links?.[0]?.[2];
  const panel = data?.panels?.[slot === "A0" && file ? panelKey + "/" + file.toLowerCase() : panelKey];
  const anchor = kind === "synthesis" && /^S\d+$/.test(slot) ? "synesthesia-" + slot.slice(1) : panel;
  const [main, sub] = multiplierColumn(row, element);
  const files = [...new Set(row.rule.links?.map(([, , file]) => file))];
  const source = {
    kind: matrix ? "matrices" : kind,
    id, slot, name, weapon: weaponName,
    description: entry.description,
    skillName: row.rule.skillName && localized(row.rule.skillName, locale),
    skillIcon: row.rule.skillIcon,
    simulacrumHref: weaponId && sourceAnchor(sourceProfile(weaponId, "gacha", locale), panelSlot, anchor),
  };
  return (
    <SourceDialog locale={locale} onClose={onClose} icon={icon} inset={inset}
      category={main ? {main, sub} : undefined}
      item={{
        displayLabel: name, effectDetails: effect + " · " + amount,
        sources: [{...source, file: files[0] ?? ""}], allValueKeys: files,
        tooltipLines: [row.rule.key], manualRenameLabels: [],
      }}>
      <div className={s.contextDetails}>{details(row)}</div>
    </SourceDialog>
  );
}

export default function MultiplierTable({
  title, target, element, elementName, rows, inset, onClose, filters, cell, details, formatSum,
}: Props) {
  const { locale } = useLocale();
  const copy = localized(MULTYPE_COPY, locale);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [scale, setScale] = useState(1);
  const [selected, select] = useState<Entry>();
  const trigger = useRef<HTMLButtonElement>(null);
  const closeDetail = useCallback(() => {
    select(undefined);
    requestAnimationFrame(() => trigger.current?.focus({preventScroll: true}));
  }, []);
  const terms = query.toLowerCase().trim().split(/\s+/);
  const modules = new Map<string, Map<string, Entry[]>>();
  let visible = 0;
  for (const row of rows) {
    const [main, sub] = multiplierColumn(row, element);
    const columns = modules.get(main) ?? new Map<string, Entry[]>();
    modules.set(main, columns);
    if (filter !== "all" && (row.state === "active") !== (filter === "active")) continue;
    const data = cell(row);
    const text = [
      data.name, data.owner, data.amount, data.effect, data.state, data.description, ...data.search,
      row.source, ...(row.rule.links?.flat() ?? []),
      main && categoryLabel(main, locale), main && attributeLabel(main, sub, locale),
    ].join(" ").toLowerCase();
    if (!terms.every(term => text.includes(term))) continue;
    const values = columns.get(sub) ?? [];
    values.push({ row, ...data });
    columns.set(sub, values);
    visible++;
  }
  const colors = generateRainbowColors(modules.size);
  const groups: MultypeGridGroup<Entry>[] = [];
  const keys = [...modules.keys()].sort(compareMultypeModules);
  for (const [index, mainKey] of keys.entries()) {
    const columns = modules.get(mainKey)!;
    if (!columns.size) continue;
    const subColumns = [...columns].sort(([a], [b]) => a.localeCompare(b)).map(([subKey, values]) => {
      const meta = getAttributeColorMeta(subKey);
      return {
        subKey, values,
        displayLabel: mainKey ? attributeLabel(mainKey, subKey, locale) : values[0].effect,
        surface: createSubSurfacePalette(meta?.hex ?? DEFAULT_NON_ELEMENTAL_COLOR, meta?.isDarkened ?? false),
      };
    });
    groups.push({
      mainKey, subColumns, displayLabel: mainKey ? categoryLabel(mainKey, locale) : copy.unlinked,
      ...createMainSurfacePalette(colors[index]),
    });
  }
  const active = rows.filter(row => row.state === "active").length;
  function columnSummary(values: Entry[]) {
    // A datamine column can contain different stats, e.g. crit rate and crit RES ignore.
    const sums = new Map<BuffLine["rule"]["stat"], number>();
    for (const {row} of values) {
      if (row.state !== "active") continue;
      const stat = row.rule.stat;
      sums.set(stat, (sums.get(stat) ?? 0) + row.amount);
    }
    const empty = !sums.size;
    if (empty) sums.set(values[0].row.rule.stat, 0);
    return (
      <div className={s.summary} data-empty={empty}>
        {Array.from(sums, ([stat, sum]) => {
          const label = values.find(({row}) => row.rule.stat === stat)!.effect;
          return (
            <div key={stat} title={filters.active + " · " + label}>
              <span>{sums.size > 1 ? label : copy.total}</span>
              <strong>Σ {formatSum(stat, sum)}</strong>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <>
      <div inert={!!selected}>
        <Modal appearance="tool" size="full" isOpen viewportTopInset={inset} onClose={onClose}
          ariaLabel={title} className={"info-ui " + s.panel}>
          <Modal.Header className={s.header}>
            <div className={s.controls}>
              <Modal.Title className={s.title}>
                {title}
                <span className={s.total} aria-live="polite">{visible} / {rows.length}</span>
              </Modal.Title>
              <div className={s.context}><strong>{target}</strong> · {elementName}</div>
              <div className={s.options}>
                {Object.entries({all: rows.length, active, inactive: rows.length - active}).map(([key, count]) => (
                  <FilterChip key={key} value={key} variant="yellow" active={filter === key}
                    onClick={() => setFilter(key)}>
                    {filters[key]} · {count}
                  </FilterChip>
                ))}
              </div>
              <div className={s.search}>
                <CatalogSearch placeholder={copy.searchPlaceholder} clearAriaLabel={copy.clearSearch}
                  value={query} onChange={setQuery} debounceMs={80} />
              </div>
            </div>
          </Modal.Header>
          <Modal.Body className={s.body}>
            <div key={filter + "/" + query} className={grid.tableContainer + " " + s.viewport}
              role="region" aria-label={title} tabIndex={0}>
              {visible === 0 && <p className={s.empty}>{copy.emptyTitle}</p>}
              <MultypeGrid groups={groups} columnLabel={copy.subColumns}
                scale={scale} onScaleChange={setScale}
                renderSummary={columnSummary}
                renderCell={entry => {
                  const {row, name, icon, owner, amount, state} = entry;
                  const [source, ...info] = name.split(" · ");
                  const inactive = row.state !== "active";
                  return (
                    <button key={row.id} type="button" aria-haspopup="dialog"
                      className={[grid.valueCard, grid.valueCardRenamed, s.card].join(" ")}
                      data-inactive={inactive || undefined}
                      onClick={event => {
                        trigger.current = event.currentTarget;
                        select(entry);
                      }}>
                      {icon && <img className={grid.sourceIcon} width={28} height={28} alt="" src={icon}
                        data-trait={row.source.startsWith("trait/")}
                        data-icon={row.source.startsWith("matrix/") ? "matrices" : row.source.startsWith("weapon/") ? "simulacra" : undefined} />}
                      <span className={grid.valueLabel} data-source>
                        <strong>{source}</strong>
                        <span>{info.join(" · ") || owner}</span>
                        <span className={grid.effectLabel}>{amount}</span>
                        {info.length > 0 && <span className={s.owner}>{owner}</span>}
                        {inactive && <span className={s.status}>{state}</span>}
                      </span>
                    </button>
                  );
                }} />
            </div>
          </Modal.Body>
        </Modal>
      </div>
      {selected && <EffectDialog entry={selected} element={element} inset={inset} details={details} onClose={closeDetail} />}
    </>
  );
}
