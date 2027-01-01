'use client';
import { localized } from '@tof-hub/i18n';
import { Button, EntityCard, EntityGrid, FilterChip, Modal } from '@tof-hub/ui';
import { localeText } from '@/lib/i18n/text';
import type { BuildLocale, CatalogItem } from './types';
import styles from './build.module.css';

export function WeaponMarkPicker({title, items, selected, locale, inset, followHeld, allMarked, select, close}: {
  title: string; items: CatalogItem[]; selected?: string; locale: BuildLocale; inset: number;
  followHeld?: boolean; allMarked?: boolean; select: (id: string) => void; close: () => void;
}) {
  const t = localeText(locale);
  return (
    <Modal appearance="tool" viewportTopInset={inset} isOpen onClose={close} size="lg" ariaLabel={title}>
      <Modal.Header actions={!allMarked && (
        <Button variant="outline" className="tool-panel-remove" onClick={() => select("")}>{t("Remove", "Убрать")}</Button>
      )}>
        <Modal.Title>{title}</Modal.Title>
      </Modal.Header>
      <Modal.Controls className="info-ui">
        <div className={styles.pickerStatus}>
          {allMarked ? <span>{t("With Nan Yin A1 in the build, every equipped weapon is marked.", "С Нань Инь A1 в составе метка действует на всё оружие.")}</span> : <>
            <span>{items.length} {t("items", "предм.")}</span>
            {followHeld && <FilterChip variant="ssr" active={selected === "auto"} onClick={() => select("auto")}>
              {t("In hand", "В руках")}
            </FilterChip>}
          </>}
        </div>
      </Modal.Controls>
      <Modal.Body>
        <div className={`info-ui ${styles.cardEditPanel}`}>
          <EntityGrid columns={3} gap="sm" empty={!items.length} emptyTitle={t("No results")}>
            {items.map(item => (
              <EntityCard key={item.id} presentation="picker" title={localized(item.name, locale)}
                image={item.icon} aspectRatio="square" artPosition="center" showTransparencyCheckerboard={false}
                selected={allMarked || selected === item.id} dataId={item.id}
                onClick={allMarked ? undefined : () => select(item.id)} />
            ))}
          </EntityGrid>
        </div>
      </Modal.Body>
      <Modal.Footer><Button onClick={close}>{t("Done")}</Button></Modal.Footer>
    </Modal>
  );
}
