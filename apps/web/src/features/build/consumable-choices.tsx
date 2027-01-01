import { useState, type ReactNode } from "react";
import { localized } from "@tof-hub/i18n";
import { matchesPrimaryElement } from "@tof-hub/game-domain";
import { CatalogSearch, CatalogSort, EntityCard, EntityGrid, GameBadge, GameRichText, Modal } from "@tof-hub/ui";
import { localeText } from "@/lib/i18n/text";
import { LoadoutFilters } from "../info-sections/common/loadout-filters";
import { compareFoodBuffMagnitudes } from "../info-sections/food/sort-food";
import type { BuildLocale, CatalogItem } from "./types";
import { consumableDescription } from "./presentation";
import styles from "./build.module.css";

type Props = {
  locale: BuildLocale;
  food: boolean;
  items: CatalogItem[];
  selected?: string;
  onSelect: (id: string) => void;
  children?: ReactNode;
};

export function ConsumableChoices({ locale, food, items, selected, onSelect, children }: Props) {
  const t = localeText(locale);
  const [query, setQuery] = useState("");
  const [elements, setElements] = useState<string[]>([]);
  const [sort, setSort] = useState("buffDesc");
  const search = query.trim().toLowerCase();
  const choices = items.filter(item =>
    (!elements.length || item.elements?.some(el => matchesPrimaryElement(el, elements))) &&
    [localized(item.name, locale), item.name.en, item.name.ru].some(name => name?.toLowerCase().includes(search))
  );
  if (food) {
    const zero = { percentage: 0, flat: 0 };
    choices.sort((a, b) => sort === "nameAsc"
      ? localized(a.name, locale).localeCompare(localized(b.name, locale))
      : compareFoodBuffMagnitudes(a.foodBuff ?? zero, b.foodBuff ?? zero, sort === "buffAsc" ? "asc" : "desc")
        || a.id.localeCompare(b.id, undefined, { numeric: true }));
  }
  return <>
    <Modal.Controls className="info-ui">
      <CatalogSearch value={query} onChange={setQuery} placeholder={t("Search…")} debounceMs={100}/>
      {food && <div className={styles.foodPickerControls}>
        <LoadoutFilters locale={locale} elements={{selected: elements, onChange: setElements}}/>
        <CatalogSort label={t("Sort")} value={sort} onChange={setSort} options={[
          {value:"buffDesc", label:t("Buff: strongest first")},
          {value:"buffAsc", label:t("Buff: weakest first")},
          {value:"nameAsc", label:t("Name: A–Z")},
        ]}/>
      </div>}
      <div className={styles.pickerStatus}><span>{choices.length} {t("items","предм.")}</span></div>
    </Modal.Controls>
    <Modal.Body>
      <div className={`info-ui ${styles.cardEditPanel}`}>
        {children}
        <EntityGrid columns={5} gap="sm" empty={!choices.length} emptyTitle={t("No results")}
          emptyDescription={t("Try another search or element filter.")}>
          {choices.map(item => <EntityCard key={item.id} presentation="picker" title={localized(item.name, locale)}
            image={item.icon} aspectRatio="square" artZoom={1} artPosition="50% 50%" showTransparencyCheckerboard={false}
            raritySlot={item.quality ? <GameBadge variant={item.quality.toLowerCase() as "ssr" | "sr"} size="sm">{item.quality}</GameBadge> : undefined}
            footerSlot={item.description ? <GameRichText density="compact" text={consumableDescription(item, locale)}/> : undefined}
            selected={selected === item.id} dataId={item.id} onClick={() => onSelect(item.id)}/>)}
        </EntityGrid>
      </div>
    </Modal.Body>
  </>;
}
