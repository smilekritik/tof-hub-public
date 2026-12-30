# Bygone Phantasm (Global)

Processor: `scripts/game-processors/processors/build-bygone.ts`, with the shared identity resolver `enemy-identity.ts` (also used by the Handbook).

## Sources

| Raw path | Fields |
| --- | --- |
| `ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/DT_BigSecretMonsterPoolConfig_Overseas.json` | `PoolID`, `RoundRange.LowerBound/UpperBound` (`Type`, `Value`), `MonsterPoolType`, `RoundMonsters[].MonsterType`, `MonsterClass.AssetPathName`, `MonsterCount` |
| `Resources/CoreBlueprints/DataTable/DT_BigSecretMonsterPoolConfig.json` | Base counterpart. Its bounds are read from its own rows, never borrowed from Overseas. |
| `ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/OriginWarMonsterPoolDataTable_Overseas.json` and its base table | `PoolMonsters[].MonsterClass.AssetPathName`, `MonsterName` (names for identical classes only) |
| `Localization/Game/<culture>/Game.json` | `ST_actorname` and exact FText namespaces |

Range bounds are floor numbers. Inclusive endpoints are kept; exclusive endpoints move inward by one floor.

## Enemy identity

1. A class reference such as `/Game/Resources/CoreBlueprints/Character/BigSecretMonster/Elite/BigSecret_Elite_LDZ_DLJQR.BigSecret_Elite_LDZ_DLJQR_C` resolves to `Hotta/Content/<package>.json`.
2. The resolver walks `BlueprintGeneratedClass.Super.ObjectPath` / `SuperStruct.ObjectPath` and reads `Default__*.Properties.{MonsterName, CharacterName, ActorName}`.
3. Names come from the explicit name reference or the exported class name in `ST_actorname`.
4. Cycles and paths outside `/Game/` stop the walk. Trimming suffixes never establishes a parent.

Images come from confirmed entries in `processors/monster-image-mapping.json`, from direct Blueprint fields (`BossImage`, `PortraitImage`, `IconImage`), or from an exact actor key that matches a texture in `UI/void/boss`, `UI/Scenery/monster`, `UI/SHTT/guaiwu/Btn` or `UI/plugin/FB/bigmon`.

Each enemy keeps its `classPath`, the name and image provenance and the files it traversed. `identityCoverage` separates missing names from missing artwork.

## Output

`datamine/bygone/data/bygone.json` (staging) → `game-data/<culture>/bygone.json` and runtime projections.

## Known limitations

- `BigSecretSeasonRoundDataTable_Overseas.json` lists rounds (`RoundIndex`, `SubSceneType`, `SubLevelIDs`, `IsBossRound`, `IsSaveRound`) but does not say which of several eligible pools the server picks. A floor is assigned a lineup only when exactly one pool is eligible; otherwise its candidates remain available in `monsterPools`.
- Scaling beyond floor 500 follows the template curve, which does not imply a verified lineup.

## What is current on the Gacha chart

In the 6.6.2 Korea Dev 2 export (2026-12-23), the HP curve in
`Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Dungeon/BigSecretBuffCount_Overseas.json`
(`Rows.HpBuffCount.Keys[].Time/Value`, floor / stack count) has its last distinct
point at floor 587: 127,198,680 HP stacks. Floors 588–600 repeat 587. The
`MonsterLevel` curve in that table supplies levels; absent level data stays
unknown in the UI and blank in CSV. Stacks are not an individual enemy's HP.

The same export lists 89 encounter pools but establishes no per-floor primary
enemy. For floors 1–500 the chart retains names from the older pool-assignment
algorithm as **historical estimates**, not observations. They can supply a
reference label only; they cannot fill stats, weaknesses, or a partially known
enemy. Missing snapshot data does not produce an archived chart. MMO uses a
separate dataset and is unaffected.

The legacy JSON fields `final_hp` and `final_atk` are not verified per-enemy
combat stats. In the 6.6.2 dataset all 500 floors up to floor 500 lack a
confirmed primary enemy and use the processor's placeholder bases 180/2
(400 regular floors) or 710/7 (100 boss floors). Above floor 500 these fields
are calculations from the extracted `BigSecret_Boss` scaling template, not
a specific enemy. The visible chart and CSV use raw buff-stack curves, not
these legacy estimates. Retain the distinction when consuming the JSON.

## Forecast

The runtime generator uses only Global floor records. It requires two matching cycles, 8% ordinary steps and alternating weakness pairs. A placeholder must duplicate the last known floor. The projection rounds the previous stack count times 1.08 to the nearest integer and stops before a possible jump, four-element room or unsupported row. Confirmed floors always take precedence.
