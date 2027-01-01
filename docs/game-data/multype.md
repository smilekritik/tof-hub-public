# Buff sources and damage multipliers

Apply the matching game export before running `pnpm generate:multiplier` and `pnpm generate:runtime-data` at the repository root. The versioned Multype reference files in `apps/web/src/features/datamine/multype/generated` must agree with the weapon, matrix, relic and Build catalogs. A missing owner or mismatched version is a reason to refresh the inputs. Do not rename or drop the effect to bypass the check.

The generator in `tools/patch-exporter/scripts/multype-research.ts` reconciles English and Russian catalogs with the reviewed stacking, equipment and coverage rules. It writes `game-data/multiplier.json`. The runtime projection resolves descriptions, owner links and numeric hints for Info. A matrix hint follows the selected rank. A relic upgrade can describe an increment while the calculator shows the combined bonus. Unsupported or conflicting values stay plain.

## Team attack at zero advancements

The Global 6.6.2 modifier snapshot and Korea Dev 2 6.6.1 exports link the following effects to A0. Paths are relative to the raw export. Under `Hotta/Content/Resources/Abilities/Buff/Player/WeaponSSR/<folder>/Buff_<stem>_SSR_Level0_<branch>.json`, follow the default object's `Properties.BufferEffectParam` from Treat to TreatStart, then `SimpleGAObjs` through `LockRangeStavesIce_Friend_Level0` to Treat_Friend. In the latter file, `[1].Properties.Modifiers[0]` has additive ModifierOp and `ModifierMagnitude.ScalableFloatMagnitude.Value` of 0.05 (5% ATK).

| Folder | Stem | Owner | Attribute |
| --- | --- | --- | --- |
| Suspension | SuspensionThu | avatar06 | ThunderAtkMult |
| CubeFire | CubeFire | ling | FireAtkMult |
| StavesIce | StavesIce | kekelite | IceAtkMult |
| ArmPhy | ArmPhy | xinghuan | PhyAtkMult |

In `Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable/Extra/GameplayEffectTipsDataTable_Overseas.json`, use `[0].Rows.Buff_<stem>_SSR_Level0_Treat_Friend` fields `Name.Key` and `Desc.Key`. The 6.6.2 `Hotta/Content/Localization/Game/{en,ru}/Game.json` BuffDes keys end in `_Treat_Friend_{name,des}` for SuspensionThu and ArmPhy and `_TreatStart_{name,des}` for StavesIce and CubeFire. Check BuffDes_Oversea for the latter two. The attribute determines the element where an older translation differs. The skill text supplies the Benediction condition. Repeated sources from different players have not been confirmed in combat.

`scripts/generators/build-runtime-data.cjs` checks owner, file, attribute and percentage before adding a passive. It reuses existing resonance text where available. The generated outputs are `runtime/simulacra-buffs.json` and `runtime/multype-sources.json`. The same categories are available in the Multype table, its guide and the team calculator.

## Catalog refresh and effect sources

Run `pnpm generate:multiplier` after refreshing the Build, Simulacra, matrix,
item and Origin of War catalogs together. Include the season files referenced
by `en/oow.json`. The generator checks effect text against the current catalogs
and builds `multiplier.json` and the runtime calculator and source indexes.
If an evidence check fails, compare the input versions before changing the rule.

Paths below use `D = Hotta/Content/ResourcesOverSea/CoreBlueprints/DataTable`,
`R = Hotta/Content/Resources` and `B = R/Abilities/Buff` relative to the raw export.
Buff properties are under `Default__*_C.Properties`. Module and attribute refer
to `ModuleExtraModifierInfos[].ModuleExtraType` and
`GameplayModifierInfo.Attribute.AttributeName`.

* Matrix curves (Global 6.5.3 and Korea Dev 2 6.6.10). In
  `D/Weapon/StaticMatrixSuitDataTable_Overseas.json`, read
  `[0].Rows.suit_SSR{29,32}.SuitUnactivateDetailParams[].ScalableFloatParams[]`.
  In `D/Weapon/MatrixSuitData_Overseas.json`, select
  `[0].Rows.suit_SSR{29,32}_{0..3}.Buffs[]` by `SuitCount` (2 or 4). Resolve
  `SuitDetailParams[].Curve.CurveTable` by ObjectName or ObjectPath and use
  `Curve.RowName`. These rows reference the original Queen and Brush tables
  under `R/CoreBlueprints/DataTable/EffectFigure`. Keep the referenced table
  even if a regional table has the same row. The matrix and simulacra processors
  use these references for the localized catalogs.
* Origin of War (Global 6.5.3 seasons 23–24 and Korea Dev 2 6.6.10 seasons 23–25).
  In `D/Dungeon/OriginWarRoundConfigDataTable_Overseas.json`, rows 601–684 in
  `[0].Rows` give `OriginSeasonID`, `OriginRound` and `DropBuffs[].BuffPoolID`.
  Resolve the latter in `D/Dungeon/OriginWarBuffPoolDataTable_Overseas.json`
  for `BuffType` and `BuffID.AssetPathName`. The content generator uses actual
  pre-boss drops from the last three available seasons.
* Inhabit (Global 6.6.2). Both
  `B/Player/WeaponSSR/NanYin/Buff_NanYinSuperPower_SSR_Level0_{JiSu,NoJisu}.json`
  variants use `ModuleExtraType_Wormhole`, `FinalDamageExtraUpMult` and
  `StackLimitCount=1`. The custom magnitude does not serialize the formula.
  The model in `build-page.json.weaponMark.rules` uses 1% plus 1% per target
  star, or 9% plus 1% per Nan Yin star when equipped. From A1 she marks all
  weapons. Only the weapon in hand contributes the mark.
* Bygone (Global 6.6.2). In `B/BigSecret/NewBigSecret/Buff_BigSecret_SSR_*_DamUp{,1}.json`,
  `StackLimitCount=3` and additive `GameplayModifierInfo.ModifierMagnitude.ScalableFloatMagnitude.Value`
  of 0.05 gives 5% per stack without rounding. The final damage module is
  Wormhole except for `Buff_BigSecret_SSR_Sword_DamUp.json` (WeaponActive).
  The calculator applies extra stars up to A6 even off hand and counts excess
  stars only in hand. This models an assigned bonus, not the current rotation.
* Adrenaline Serum. In `R/CoreBlueprints/DataTable/Item/ItemConfigs.json`
  (version unknown), `[0].Rows.Item_MentorShipBuff_{1,2,3,4,5,8}` supply
  `ItemName.Key`, `ItemIcon.AssetPathName` and `Buffs[0].BuffClass.AssetPathName`.
  The item processor exports localized item names and icons. For Global 6.6.2
  `B/MasterGift/Buff_MasterGift_*_Effect.json`, follow the additive
  `Modifiers[].ModifierMagnitude.ScalableFloatMagnitude.Curve.RowName` for
  `{Phy,Fire,Thunder,Ice}AtkFixedAdded` to
  `R/CoreBlueprints/DataTable/EffectFigure/MasterGiftEffectFigure.json`.
  `[0].Rows.{JiuRiHuanXiang,XuLieHuanXiang,OriginWar,BigWorld,BorderWar}Effect.Keys[0].Value`
  at time 1 gives 1000 flat ATK after percentages. The calculator models those
  modes and omits the separate Void variant.
