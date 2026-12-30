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
