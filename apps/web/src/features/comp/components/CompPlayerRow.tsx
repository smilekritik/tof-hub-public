'use client';

import { type Locale} from '@tof-hub/i18n';
import { getPlayerRoleLabel } from '@tof-hub/game-domain';
import {WeaponLink,type WeaponLinkOptions,type LinkPlayer} from '../../info-sections/common/weapon-link';
import {WeaponSlotChoices, type WeaponChoicePatch} from '../../info-sections/common/weapon-skill-choices';
import React from 'react';
import { useSiteHeaderInset } from '@/components/site-shell/use-site-header-inset';
import { WeaponMarkPicker } from '../../build/weapon-mark-picker';
import { compMark, weaponMark } from '../weapon-mark';
import type {WeaponOptionsCatalog} from '../../info-sections/common/weapon-options';
import type { SquadPlayer, SlotDnDHandlers, SlotDragDescriptor } from '../types';
import type { CompCatalogView } from '../data';
import { WeaponFormChoice } from '../../info-sections/common/weapon-form-choice';
import { resolveCompWeaponIcon, getLocalizedText, resolveCompElementIcon, resolveCompWeaponElementBadge, resolveCompRoleIcon } from '../data';
import { getPlayerActiveRole } from '../state';
import { CompSlot } from './CompSlot';
import { compPlayerName, getCompStrings } from '../copy';
import styles from '../comp.module.css';

interface CompPlayerRowProps {
  weaponOptions?:WeaponOptionsCatalog|null;
  player: SquadPlayer;
  playerIndex: number;
  totalActive: number;
  catalog: CompCatalogView;
  locale: Locale;
  server: 'standard' | 'mmo';
  onPlayerNameChange: (index: number, name: string) => void;
  onWeaponModeChange: (index: number, mode: 'active' | 'passive') => void;
  onOpenRolePopover: (e: React.MouseEvent, pIdx: number) => void;
  onOpenPicker: (type: 'trait' | 'weapon' | 'matrix' | 'relic', pIdx: number, sIdx?: number, cIdx?: 0 | 1) => void;
  onOpenStarsPopover: (e: React.MouseEvent, type: 'weapon' | 'matrix', pIdx: number, sIdx: number, cIdx?: 0 | 1) => void;
  onOpenRankPopover: (e: React.MouseEvent, pIdx: number, sIdx: number) => void;
  link?: WeaponLinkOptions;
  person?: (id:string)=>LinkPlayer;
  onMark?: (index: number, markId: string) => void;
  onPlayerLink?:(index:number,id:string)=>void;
  onWeaponChoice?: (player:number,slot:number,secondary:boolean,patch:WeaponChoicePatch)=>void;
  onToggleWeaponSplit: (pIdx: number, sIdx: number) => void;
  onMoveUp: (pIdx: number) => void;
  onMoveDown: (pIdx: number) => void;
  onClearPlayer: (pIdx: number) => void;
  onCustomTextChange: (type: 'trait' | 'weapon' | 'matrix' | 'relic', pIdx: number, sIdx: number, text: string) => void;
  onDragStart?: (e: React.DragEvent, pIdx: number) => void;
  onDragOver?: (e: React.DragEvent, pIdx: number) => void;
  onDrop?: (e: React.DragEvent, pIdx: number) => void;
  isDraggingRow?: boolean;
  isDropTargetRow?: boolean;
  slotDnD?: SlotDnDHandlers;
  onSlotPhotoAction?: (action: 'change' | 'remove', desc: SlotDragDescriptor) => void;
}

export const CompPlayerRow: React.FC<CompPlayerRowProps> = ({
  player,
  weaponOptions,
  playerIndex,
  totalActive,
  catalog,
  locale,
  server,
  onPlayerNameChange,
  onWeaponModeChange,
  onOpenRolePopover,
  onOpenPicker,
  onOpenStarsPopover,
  onOpenRankPopover,
  link, person,
  onPlayerLink, onMark,
  onWeaponChoice,
  onToggleWeaponSplit,
  onMoveUp,
  onMoveDown,
  onClearPlayer,
  onCustomTextChange,
  onDragStart,
  onDragOver,
  onDrop,
  isDraggingRow = false,
  isDropTargetRow = false,
  slotDnD,
  onSlotPhotoAction,
}) => {
  const strings = getCompStrings(locale);
  const activeRole = getPlayerActiveRole(player, catalog);
  const supportsWeaponMode =
    activeRole === 'tank' || activeRole === 'healer' || player.role === 'tank' || player.role === 'healer';
  const roleIcon = resolveCompRoleIcon(activeRole);
  const [markOpen, setMarkOpen] = React.useState(false);
  const inset = useSiteHeaderInset(markOpen);
  const markTitle = getLocalizedText(weaponMark.name, locale);
  const { all, marked } = compMark(player);
  const ids = new Set(player.weapons.flatMap(w => [w.id, w.id2]));
  const choices = server === 'standard' && onMark ? (catalog.weapons ?? [])
    .filter(w => ids.has(w.id))
    .map(w => ({ id: w.id, name: w.name, icon: resolveCompWeaponIcon(w) })) : [];
  const selected = choices.find(w => marked(w.id));

  const rowRoleClass =
    activeRole === 'tank'
      ? styles.rowTank
      : activeRole === 'healer'
      ? styles.rowHealer
      : activeRole === 'balance'
      ? styles.rowBalance
      : styles.rowDps;

  return (
    <div
      className={`${styles.row} ${server === 'mmo' ? styles.rowMmo : ''} ${rowRoleClass} ${isDraggingRow ? styles.rowDragging : ''} ${isDropTargetRow ? styles.rowDropTarget : ''}`}
      draggable
      onDragStart={(e) => onDragStart?.(e, playerIndex)}
      onDragOver={(e) => onDragOver?.(e, playerIndex)}
      onDrop={(e) => onDrop?.(e, playerIndex)}
      role="row"
      aria-label={`${strings.playerRowAria.replace('{n}', String(playerIndex + 1))}: ${player.name}`}
    >
      {/* Col 1: Player & Role Info */}
      <div className={styles.colPlayer}>
        <span className={styles.dragHandle} aria-label={strings.dragReorderTitle} aria-hidden="true">
          ⋮⋮
        </span>
        <span className={styles.playerIndex}>{String(playerIndex + 1).padStart(2, '0')}</span>
        <div className={styles.playerMeta}>
          <button
            type="button"
            className={styles.roleBadge}
            onClick={(e) => onOpenRolePopover(e, playerIndex)}
            aria-label={strings.changeRoleTitle}
          >
            {roleIcon && (
              <img
                src={roleIcon}
                alt=""
                aria-hidden="true"
              />
            )}
            <span>{getPlayerRoleLabel(activeRole, locale)}</span>
          </button>
          <div className={styles.markName}>
          <input
            type="text"
            className={styles.playerNameInput}
            value={compPlayerName(player.name, locale)}
            onChange={(e) => onPlayerNameChange(playerIndex, e.target.value)}
            maxLength={28}
            aria-label={strings.playerNameAria.replace('{n}', String(playerIndex + 1))}
          />
          {!!choices.length && !all && (
            <button type="button" className={styles.markButton} aria-haspopup="dialog"
              aria-label={markTitle} data-hint={markTitle} data-marked={!!selected || undefined}
              onClick={() => setMarkOpen(true)}>
              <img src={weaponMark.icon} alt="" />
            </button>
          )}
          </div>
          {markOpen && onMark && !!choices.length && (
            <WeaponMarkPicker title={markTitle} items={choices} selected={player.markId}
              allMarked={all} locale={locale} inset={inset} close={() => setMarkOpen(false)}
              select={id => { onMark(playerIndex, id); setMarkOpen(false); }} />
          )}
          {link && person && onPlayerLink && <WeaponLink link={link} owner={person(player.id).name} locale={locale} person={person} onChange={id=>onPlayerLink(playerIndex,id)}/>}
        </div>
      </div>

      {/* Col 2: Awakening Trait Slot (Circular) */}
      {server === 'mmo' ? (
        <div className={styles.colTrait} aria-hidden="true" />
      ) : (
        <div className={styles.colTrait}>
          <CompSlot
            type="trait"
            playerIndex={playerIndex}
            traitId={player.trait}
            catalog={catalog}
            locale={locale}
            onOpenPicker={onOpenPicker}
            dragDescriptor={{ type: 'trait', pIdx: playerIndex, sIdx: 0 }}
            slotDnD={slotDnD}
            onSlotPhotoAction={onSlotPhotoAction}
            traitCustomText={player.traitCustomText}
            customTextValue={player.traitCustomText ?? ''}
            onCustomTextChange={(text) => onCustomTextChange('trait', playerIndex, 0, text)}
          />
        </div>
      )}

      {/* Col 3: Weapons (3 Slots) */}
      <div className={styles.colWeapons}>
        {player.weapons.map((w, wIdx) => {
          const options = [w.id, w.id2].map(id =>
            server === 'standard' && id ? weaponOptions?.weapons[id] : undefined
          );
          const split = !!(w.id2 || w.customText2);
          return (
          <div key={wIdx} className={styles.configuredWeapon}>
          <CompSlot
            type="weapon"
            playerIndex={playerIndex}
            slotIndex={wIdx}
            weaponSlot={w}
            editableForms={options.map(o => !!onWeaponChoice && !!o?.selectableElements?.length)}
            catalog={catalog}
            locale={locale}
            onOpenPicker={onOpenPicker}
            onOpenStarsPopover={onOpenStarsPopover}
            onToggleWeaponSplit={onToggleWeaponSplit}
            dragDescriptor={{ type: 'weapon', pIdx: playerIndex, sIdx: wIdx }}
            slotDnD={slotDnD}
            onSlotPhotoAction={onSlotPhotoAction}
            customTextValue={player.weapons[wIdx]?.customText ?? ''}
            onCustomTextChange={(text) => onCustomTextChange('weapon', playerIndex, wIdx, text)}
          />
          {choices.length > 0 && [w.id, w.id2].map((id, chip) => {
            const item = choices.find(choice => choice.id === id);
            if (!item || !marked(id)) return null;
            const label = markTitle + ' · ' + getLocalizedText(item.name, locale);
            return <button key={chip} type="button" className={styles.markButton}
              data-split={split} data-secondary={!!chip} aria-label={label} data-hint={label}
              aria-haspopup="dialog" onClick={() => setMarkOpen(true)}>
              <img src={weaponMark.icon} alt="" />
            </button>;
          })}
          {onWeaponChoice && options.map((option, chip) => {
            if (!option) return null;
            const secondary = chip === 1;
            const value = secondary ? w.element2 : w.element;
            const weapon = catalog.weapons?.find(item => item.id === (secondary ? w.id2 : w.id));
            const form = option.selectableElements?.find(item => item.id === value);
            const badge = resolveCompWeaponElementBadge(weapon, form?.elements);
            return (
              <React.Fragment key={chip}>
                {!!option.selectableElements?.length && (
                  <span className={styles.weaponForm} data-split={split} data-secondary={secondary}>
                    {badge.icons.map(src => <img key={src} src={src} alt="" />)}
                    <WeaponFormChoice
                      title={weapon ? getLocalizedText(weapon.name, locale) : strings.weaponFallback1}
                      forms={option.selectableElements}
                      value={value}
                      locale={locale}
                      iconFor={resolveCompElementIcon}
                      onChange={element => onWeaponChoice(playerIndex, wIdx, secondary, { element })}
                    />
                  </span>
                )}
                {!!(option.selectableSkills?.length || option.selectableModes?.length) && (
                  <div className={styles.weaponChoices} data-split={split} data-secondary={secondary}>
                    <WeaponSlotChoices options={option} skills={secondary ? w.skills2 : w.skills}
                      mode={secondary ? w.mode2 : w.mode} locale={locale}
                      onChange={patch => onWeaponChoice(playerIndex, wIdx, secondary, patch)} />
                  </div>
                )}
              </React.Fragment>
            );
          })}
          </div>
          );
        })}
      </div>

      {/* MMO weapon mode occupies the matrix column so weapon and relic slots keep their own columns. */}
      {server === 'mmo' && (
        <div className={styles.colWeaponMode}>
          {supportsWeaponMode && (
            <div className={styles.weaponModeControl} role="group" aria-label={strings.weaponModeAria.replace('{n}', String(playerIndex + 1))}>
              {(['active', 'passive'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`${styles.weaponModeButton} ${(player.weaponMode ?? 'active') === mode ? styles.weaponModeButtonActive : ''}`}
                  aria-pressed={(player.weaponMode ?? 'active') === mode}
                  onClick={() => onWeaponModeChange(playerIndex, mode)}
                >
                  {mode === 'active' ? strings.weaponModeActive : strings.weaponModePassive}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Col 4: Matrix Chipsets (3 Sets) */}
      {server !== 'mmo' && <div className={styles.colMatrices}>
        {[0, 1, 2].map((mIdx) => (
          <CompSlot
            key={mIdx}
            type="matrix"
            playerIndex={playerIndex}
            slotIndex={mIdx}
            matrixSlot={player.weapons[mIdx]?.matrix}
            catalog={catalog}
            locale={locale}
            onOpenPicker={onOpenPicker}
            onOpenStarsPopover={onOpenStarsPopover}
            dragDescriptor={{ type: 'matrix', pIdx: playerIndex, sIdx: mIdx }}
            slotDnD={slotDnD}
            onSlotPhotoAction={onSlotPhotoAction}
            customTextValue={player.weapons[mIdx]?.matrix?.customText ?? ''}
            onCustomTextChange={(text) => onCustomTextChange('matrix', playerIndex, mIdx, text)}
          />
        ))}
      </div>}

      {/* Col 5: Relics (2 Slots) */}
      <div className={styles.colRelics}>
        {[0, 1].map((rIdx) => (
          <CompSlot
            key={rIdx}
            type="relic"
            playerIndex={playerIndex}
            slotIndex={rIdx}
            relicSlot={player.relics[rIdx]}
            catalog={catalog}
            locale={locale}
            onOpenPicker={onOpenPicker}
            onOpenRankPopover={onOpenRankPopover}
            dragDescriptor={{ type: 'relic', pIdx: playerIndex, sIdx: rIdx }}
            slotDnD={slotDnD}
            onSlotPhotoAction={onSlotPhotoAction}
            customTextValue={player.relics[rIdx]?.customText ?? ''}
            onCustomTextChange={(text) => onCustomTextChange('relic', playerIndex, rIdx, text)}
          />
        ))}
      </div>

      {/* Col 6: Order Actions (Move Up, Move Down, Clear Player) */}
      <div className={styles.colActions}>
        <div className={styles.orderBtns}>
          <button
            type="button"
            className={styles.actionBtn}
            disabled={playerIndex === 0}
            onClick={() => onMoveUp(playerIndex)}
            aria-label={strings.moveUp}
          >
            ▲
          </button>
          <button
            type="button"
            className={styles.actionBtn}
            disabled={playerIndex === totalActive - 1}
            onClick={() => onMoveDown(playerIndex)}
            aria-label={strings.moveDown}
          >
            ▼
          </button>
        </div>
        <button
          type="button"
          className={`${styles.actionBtn} ${styles.actionBtnClear}`}
          onClick={() => onClearPlayer(playerIndex)}
          aria-haspopup="dialog"
          aria-label={strings.clearPlayer}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  );
};
