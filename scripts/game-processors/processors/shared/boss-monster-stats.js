'use strict';
/**
 * Boss base stats from DT_MonsterStaticData, shared by the Team8P raid and FCE boss processors.
 *
 * Sources (Overseas rows win; the shared table only fills bosses the Overseas table has no match for):
 * - Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/DT_MonsterStaticData_Overseas.json
 * - Hotta/Content/Resources/CoreBlueprints/DataTable/DT_MonsterStaticData.json
 */

const fs = require('node:fs');
const path = require('node:path');

const TofFormulas = require('./tof-formulas.js');

const MONSTER_OVERSEAS_RELATIVE = 'Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/DT_MonsterStaticData_Overseas.json';
const MONSTER_SHARED_RELATIVE = 'Hotta/Content/Resources/CoreBlueprints/DataTable/DT_MonsterStaticData.json';

/** Raid and FCE rows carry no boss level; the formulas' default level (the level cap) is used and recorded. */
const RESIST_FORMULA_LEVEL = 100;
const RESIST_FIELDS = { physical: 'PhyDefBase', flame: 'FireDefBase', frost: 'IceDefBase', volt: 'ThunderDefBase', altered: 'SuperpowerDefBase' };

function loadMonsterTables(rawDir) {
  return [
    { path: MONSTER_OVERSEAS_RELATIVE, selection: 'overseas-row' },
    { path: MONSTER_SHARED_RELATIVE, selection: 'shared-base-fallback' },
  ].filter((table) => fs.existsSync(path.join(rawDir, table.path))).map((table) => {
    const data = JSON.parse(fs.readFileSync(path.join(rawDir, table.path), 'utf8').replace(/^﻿/, ''));
    return { ...table, rows: (Array.isArray(data) ? data[0]?.Rows : data.Rows) || {} };
  });
}

/** `resist = X / (X + K(L))` per element (same formula as the Origin of War page) and FinalCritDef as a percent. */
function deriveBossStats(fields) {
  const resistPct = Object.fromEntries(Object.entries(RESIST_FIELDS).map(([element, field]) => {
    const x = fields?.[field];
    return [element, typeof x === 'number' ? TofFormulas.calcResist(x, RESIST_FORMULA_LEVEL).resistPct * 100 : null];
  }));
  return {
    formulaLevel: RESIST_FORMULA_LEVEL,
    resistK: TofFormulas.resistK(RESIST_FORMULA_LEVEL),
    resistPct,
    finalCritDefPct: typeof fields?.FinalCritDef === 'number' ? fields.FinalCritDef * 100 : null,
  };
}

function statRow(rowId, fields, table) {
  return { rowId, selection: table.selection, sourcePath: table.path, fields, derived: deriveBossStats(fields) };
}

/**
 * Last-phase stats of an FCE boss: rows keyed `Boss_[hum_]<number>_<phase>` (leading zeros ignored on both
 * parts, e.g. `Boss_hum_046_5`, `Boss_015_05`); the highest row suffix is returned. `phase` is the ordinal of that row
 * among the boss's phase rows (rows `_0`…`_4` are five phases, like `_1`…`_5`), `rowPhase` the raw suffix.
 */
function lastPhaseStats(bossNumber, tables) {
  if (!Number.isFinite(bossNumber)) return null;
  for (const table of tables) {
    const phases = Object.entries(table.rows).flatMap(([rowId, fields]) => {
      const match = rowId.match(/^boss_(?:hum_)?0*(\d+)_0*(\d)$/i);
      return match && Number(match[1]) === bossNumber && fields && typeof fields === 'object' ? [{ phase: Number(match[2]), rowId, fields }] : [];
    }).sort((a, b) => b.phase - a.phase);
    if (phases[0]) return { phase: phases.length, rowPhase: phases[0].phase, joinMethod: 'boss-number-and-phase', ...statRow(phases[0].rowId, phases[0].fields, table) };
  }
  return null;
}

// The ladder determines the final wave, not the highest row that happens to exist in the export.
function lastPhaseStatsByAttributeIds(attributeIds, tables) {
  const finalId = attributeIds?.at(-1);
  if (typeof finalId !== 'string' || !finalId) return null;
  for (const table of tables) {
    const rows = Object.entries(table.rows).filter(([id]) => id.toLowerCase() === finalId.toLowerCase());
    if (rows.length !== 1) continue;
    const [rowId, fields] = rows[0];
    if (!fields || typeof fields !== 'object') continue;
    const suffix = rowId.match(/_(\d+)$/);
    return { phase: attributeIds.length, rowPhase: suffix ? Number(suffix[1]) : null,
      joinMethod: 'ladder-attribute-id', ...statRow(rowId, fields, table) };
  }
  return null;
}

const MONSTER_MMO_RELATIVE = 'Hotta/Content/Resources/CoreBlueprints/DataTable_MMO/DT_MonsterStaticData_MMO.json';

// MMO values are the base attributes of the exact final wave, without an assumed combat formula.
function mmoFinalBaseStats(attributeIds, level, rows) {
  const finalId = attributeIds?.at(-1);
  if (typeof finalId !== 'string' || !finalId || !Number.isFinite(level) || level <= 0) return null;
  const matches = Object.entries(rows).filter(([id]) => id.toLowerCase() === finalId.toLowerCase());
  if (matches.length !== 1) return null;
  const [rowId, row] = matches[0];
  const keys = ['MaxHealth', 'CommonAtkBase', ...Object.values(RESIST_FIELDS), 'FinalCritDef'];
  if (!row || !keys.every(key => Number.isFinite(row[key]))) return null;
  return { phase: attributeIds.length, level, rowId, sourcePath: MONSTER_MMO_RELATIVE,
    fields: Object.fromEntries(keys.map(key => [key, row[key]])) };
}

module.exports = { MONSTER_MMO_RELATIVE, mmoFinalBaseStats, MONSTER_OVERSEAS_RELATIVE, MONSTER_SHARED_RELATIVE, loadMonsterTables, deriveBossStats, statRow, lastPhaseStats, lastPhaseStatsByAttributeIds };
