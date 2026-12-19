# MMO Trade Station

The MMO catalog at `/datamine/items/?mode=mmo` lists every MMO item. Rows with a
Trade Station entry carry its reference price, listing band and availability;
the category tree and rules describe the station. It uses client reference data
and dated observations from the Overseas station. The extraction and rules
build on [Dat3K's contribution](https://github.com/smilekritik/tof-hub-public/pull/5).

The full MMO list is the default. Explicit `filter=tradeable` and
`filter=unlistable` links and chips retain their listing restrictions; rows with
unknown availability belong to neither filtered subset. Non-listable rows show
visible localized restriction text instead of a listing band.

## Extraction and publication

`build-trade-station.ts` runs in the processor graph after the item mappings and
writes `datamine/trade-station/data/trade-station.json` in staging. The Items
normalizer joins by the exact game item ID. Trade-only rows get catalog numbers
after the last number in the item mapping. The catalog retains localized item
fields and publishes the trade metadata under `trade`.

The resulting locale catalogs are served as
`game-data/<locale>/runtime/items-mmo.json`. The help dialog reads
`game-data/en/runtime/items-trade-rules.json` for the category tree, English
rules, observation date and server time zone. Run the regular [game-data
pipeline](../pipeline.md) to generate the catalogs and referenced images.
Generated data and game media are supplied separately from Git.

An older item snapshot can load with unknown listing availability. A fresh
processor run reports the table path and row ID if required data is missing or
malformed. If the catalog is already generated and the raw PNGs are available,
the exporter can run its `media` step against that output directory.

## Fresh extraction check — 2026-12-11

A Global Live pipeline run passed all 1,222 checks. Schema and raw fragment
checks also passed for 22 runtime catalogs across 11 locales. Each Gacha
catalog contains 12,861 items, including 288 fragments; each MMO catalog has
3,857 items, including 721 fragments. Classification uses
`Rows[id].ItemType` in `ItemConfigs.json` and `ItemConfigs_OS.json` under
`Hotta/Content/Resources/CoreBlueprints/DataTable/Item/`, with no unit conversion.
The launcher reports branch `OBPC_2_5`, resource version `6.5.2` and app version
`2.5.0`; these values do not independently establish the version of every pak.

The extracted `Hotta/Content/Resources/UI/bag/FragmentImage.png` is 40 × 40
pixels, SHA-256 `72fb06424691eec6f84327ed743b1724c635f41b350aa961965e8f17b24e44c1`.
The generated `game-assets/webp/Hotta/Content/Resources/UI/bag/FragmentImage.webp`
has SHA-256 `37c194169532f7580d69ace1c9a9d9a749a0c6d7b62ca621fe4468a686defbaa`.
Two referenced Engine textures were absent from the output: `127grey` under
`Engine/ArtTools/RenderToTexture/Textures/` and `180Degree_IES` under
`Engine/EngineLightProfiles/`. The preparation report records these missing
WebP assets. Generated data and media remain outside Git; preparation does
not imply deployment.

## Required fragment media for releases

Datamine Items still renders the on-disk WebP badge first. If that request
fails, it tries the original PNG, then displays a local puzzle mark instead
of a broken image. The fallback is a site icon, not extracted client art.

The portable update packager refuses a release when an Items runtime catalog has an
active shard flag but either required `game-assets/{png,webp}/Hotta/Content/Resources/UI/bag/FragmentImage`
image is missing from the manifest or has an invalid image header. Legacy
`trade.shard` still counts when `item.shard` is absent; explicit `false`
wins. A runtime copy takes precedence over a stale full catalog. Delta updates
validate the complete target manifest, even if unchanged images are not
repacked. This does not replace fresh extraction or the live HTTP checks.

## Raw evidence

Paths below are relative to the raw export root. The Trade Station table is
keyed by game item ID. The staging export includes hashes of the sources it
consumed.

| Source | Fields and use |
| --- | --- |
| `Hotta/Content/Resources/CoreBlueprints/DataTable/TradeLineItemStaticDataTable.json` | `TradeBasePrice.Amount` and `CurrencyType`, `PutAwardRange`, `SysTradePriceRatio`, `TradePriceMinDif`, `TradeQuality`, `Typeindex`, `bCanList`, `bCanSysAutoSell`, `bForceBind` and `SubTypeIndex` |
| `Hotta/Content/Resources/CoreBlueprints/DataAsset/DA_TradeLine.json` | `TradeLineMenuListArray` links sections to types and localization keys. `TradePreviewTimeMinutes`, `TradePutAwayTimeMinutes`, `TradeOpenHour_Region` and `TradeCloseHour_Region` describe availability. |
| `Hotta/Content/Resources/CoreBlueprints/DataTable/TradeShopLevelDataTable.json` | `TradeCapacity` by level. `PutawayPriceRatio` is recorded as evidence with unsettled semantics. |
| `Hotta/Content/Resources/CoreBlueprints/DataTable/Item/ItemConfigs.json` | `ItemName.TableId` and `ItemName.Key` resolve names. `ItemIcon`, `ItemQuality`, `ArtPackID` and `ItemType` describe the item; the item catalog publishes `shard` from `ItemType`. |
| `Hotta/Content/Resources/CoreBlueprints/{DataTable/cooking/CookingFoodDataTable,DataTable_MMO/cooking/CookingFoodDataTable_MMO}.json` | `ItemIcon` on cooking dishes absent from the item config. |
| `Hotta/Content/Resources/CoreBlueprints/DataTable/ArtPackDataTable.json` | `Icons[1]` and `Icons[2]` supply fallback hair art. |
| `Hotta/Content/Localization/Game/en/Game.json` | Section and type labels use `DA_TradeLine.TextContent.Key`. Item labels use the config key and can fall back to `ST_Item`. |

An archived export with no `DA_TradeLine` uses the exact English keys in
`scripts/game-processors/curated/tools/trade-station-rules.json`.
`TQ_COM` maps to `CA4DBFCE4DAECF03D76D3FBFE7B98437` (Normal Supply),
`TQ_RATE` to `1E407BC345737F5023ECB8B5D98EFF1E` (Rare Supply) and
`TQ_RATE_FASHION` to `0F02FAD244D8C92ACFDE0A925EAFD914` (Rare Skin Deco).
The type filter pairs the section with its index. Unlabeled types display
“Type N”. In that archive, Normal Supply uses 0, 1 and 3–9. Type 2 occurs in
Rare Supply and Rare Skin Deco.

Item icons prefer the catalog projection, then the client item thumbnail
and the cooking or art-pack fallback. For example, `fashion_dress_24_4`
has `ItemIcon.AssetPathName` under
`/Game/Resources/UI/shizhuang/Fashion_icon/item_fashion_icon/fashion_icon_dress_24`.
The currency bindings use `Hotta/Content/Resources/Icon/huobi/tradediamond.png`
and `Hotta/Content/Resources/Icon/huobi/jinbi.png` for Universal Crystals and Gold.
The media pass publishes their WebP projections.

The item catalog marks a shard from `ItemConfigs.ItemType` such as
`ITEM_TYPE_FIGHTPET_FRAGMENT` on `fragment_FightPet_13` and
`ITEM_TYPE_ARTIFACT_FRAGMENT` on `fragment_artifact_ssr_001`; Datamine → Items
overlays the client's `FragmentImage` texture on those icons. The station
publisher classifies its own rows from the same `ItemType`, and the catalog
copies that flag onto station-only rows the item sources do not list. A Trade
Station row keeps a `shardOfId` parent link only when the exact parent is also
sold. Where the item type is absent, that parent link falls back to the
documented `frag_` or `mmo_frag_` ID pattern.

Older published catalogs can still supply `trade.shard` until regenerated;
an explicit item-level `shard` takes precedence. Publish the fresh catalogs and
`Hotta/Content/Resources/UI/bag/FragmentImage` media together. Export rules retain
the texture and the media pass follows its reference in the Items source.

## Prices and rules

Listing bounds multiply the reference amount by `PutAwardRange.X` and `.Y`
and round half up to whole currency units. System-buy bounds apply
`SysTradePriceRatio` the same way and remain in the dataset.
`TradePriceMinDif` is the reference-relative increment. The client export
does not establish how the station enforces the grid.

The dated Overseas observations in the curated rules replace the client band
on matching rows. A band names either an id prefix (a few rows) or a section
(every row of one `TradeQuality`), and records the client values it was seen
against; a row whose client bounds, step or base amount no longer match keeps
its client band.

- `StrengthenStoneMMO_B*` opens -40% to +146% in 13.3333% steps. The band
  includes the station's displayed percent rungs and pins the 12 UC base
  amount the observation covered.
- `TQ_RATE_FASHION` (Rare Skin Deco) lists from 60% of the reference price
  (-60%) instead of the client's 35% (-65%). The +250% ceiling and the 10%
  step remain the client's, and only the floor was observed, so no percent
  rungs are recorded.

Each band carries its own `observedAt`, and the rows it overrides carry that
date into the item catalog.

Dat3K's export measured 1,081 rows with 669 listable. A separate archived
export with an unconfirmed version measured 1,006 rows with 760 listable.
These counts describe those exports. Future runs use the installed client.
The curated rules preserve the observed server clock (UTC+9), Gold listing
fee and 5% sale fee. Settlement rounding, level-specific fee semantics and
whether the price grid is enforced remain unverified.

The processor tests run with `pnpm test:processors`.
