# ToF Hub

A Tower of Fantasy database, datamine archive and set of player tools for **Global and MMO**, with an interface in 11 languages.

**[Open ToF Hub](https://tof.smilekritik.beer/)** · [Game database](https://tof.smilekritik.beer/info/) · [Tools](https://tof.smilekritik.beer/tools/) · [Datamine](https://tof.smilekritik.beer/datamine/) · [Run locally](#getting-started)

[![ToF Hub home page with the game database, player tools, datamine archive and version tracker](docs/screenshots/hub-overview.webp)](https://tof.smilekritik.beer/)

I started playing Tower of Fantasy at launch. My notes on damage and resistances grew into a spreadsheet with 28 tabs. I kept a change log for each patch. Now I use an exporter to follow those changes in the game files.

[How I built ToF Hub](docs/case-study.md) · [История проекта на русском](docs/case-study.ru.md) · [Mobile view](docs/screenshots/hub-mobile.webp)

## Game database

The [character catalog](https://tof.smilekritik.beer/info/simulacra/) lets you switch between Global and MMO. Open a weapon to check its skill scaling at different levels, then use the [balance history](https://tof.smilekritik.beer/info/simulacra/changelog/) to see what changed between patches.

[<img src="docs/screenshots/hub-characters.webp" width="49%" alt="Characters and weapon filters">](https://tof.smilekritik.beer/info/simulacra/) [<img src="docs/screenshots/hub-gefion.webp" width="49%" alt="Gefion’s weapon skills, traits and matrix set">](https://tof.smilekritik.beer/info/simulacra/?server=gacha&char=gefion)

- **Equipment and companions** · [Matrices](https://tof.smilekritik.beer/info/matrices/) · [Relics](https://tof.smilekritik.beer/info/relics/) · [Pets](https://tof.smilekritik.beer/info/pets/) · [Food](https://tof.smilekritik.beer/info/food/)
- **Collections** · [Cosmetics](https://tof.smilekritik.beer/info/cosmetics/) · [Artwork](https://tof.smilekritik.beer/info/arts/) · [Item IDs and MMO trade prices](https://tof.smilekritik.beer/datamine/items/)

In the [December 2026 snapshot](docs/catalog-snapshot.md) the Global item catalog had 12,861 records and the cosmetics catalog had 3,691 entries.

## Build and optimization tools

Open the [build card](https://tof.smilekritik.beer/tools/build/). Import gear from screenshots or try the example profile. Trace a stat back to its sources, then use the [gear optimizer](https://tof.smilekritik.beer/tools/optimizer/) to compare an upgrade against your equipped piece using your own stats.

[<img src="docs/screenshots/hub-build.webp" width="56%" alt="Demo build with weapons, matrices, equipment and combat stats">](https://tof.smilekritik.beer/tools/build/) [<img src="docs/screenshots/hub-optimizer.webp" width="42%" alt="Gear optimizer with inventory and personal stat weights">](https://tof.smilekritik.beer/tools/optimizer/)

| Tool | What you can check |
| --- | --- |
| [Wish Tracker](https://tof.smilekritik.beer/tools/wish/) | How pity carries across banners and where you won or lost a 50/50 |
| [Comp showcase](https://tof.smilekritik.beer/tools/comp/) | Which roles, weapons and matrices a four- or eight-player squad will bring |
| [Titan calculator](https://tof.smilekritik.beer/tools/titan/) | How changing Titan levels affects the damage breakdown of a Global run |

### Gear ranking

The [leaderboards](https://tof.smilekritik.beer/tools/ranking/) compare players, sets and individual pieces by region, role and element. The build card, optimizer and ranking use the [same scoring code](packages/game-domain). Global Roll Value compares a piece against a common reference. Personal Roll Value accounts for your character’s stats.

[Gear scoring and import guide](docs/tools.md)

## Datamine archive

In the [boss archive](https://tof.smilekritik.beer/datamine/fce/), Taotie’s card explains why the boss can regain health while your team attacks. For [Origin of War](https://tof.smilekritik.beer/datamine/oow/), pick a season and floor to inspect the enemies in each wave.

[![The Bosses tab showing Darkness: Taotie, its healing mechanics and phase stats](docs/screenshots/hub-bosses.webp)](https://tof.smilekritik.beer/datamine/fce/)

| Question | Where to look |
| --- | --- |
| How much damage do I need to beat the timer? | [Bygone](https://tof.smilekritik.beer/datamine/bygone/) · [Sequential](https://tof.smilekritik.beer/datamine/seq/) · [Biochemical Collapse](https://tof.smilekritik.beer/datamine/seq/?mode=mmo) |
| What changes between phases or encounters? | [Boss mechanics](https://tof.smilekritik.beer/datamine/fce/) · [Team raids and raid rankings](https://tof.smilekritik.beer/datamine/raids/) |
| Which buffs stack, and which multiply? | [Buff groups](https://tof.smilekritik.beer/datamine/multype/) · [Combat handbook](https://tof.smilekritik.beer/datamine/handbook/) |

The [game data reference](docs/game-data/README.md) traces values back to the game tables and formulas. [Data provenance](docs/data-provenance.md) explains where I use observations or maintain entries by hand.

## How it works

[ToF Exporter](tools/patch-exporter) reads an installed client. The [processing jobs](scripts/game-processors/contracts/jobs.json) join records by asset reference. [Generators](scripts/generators) turn those records into catalogs, translations and individual detail files. I map three Simplified Chinese variants to one [language option](packages/i18n/src/constants.ts).

The [NestJS API](apps/api) validates imports against [shared schemas](packages/contracts/src) and queues work in PostgreSQL. Redis caches eligible ranking pages. After an import or a rescore, the API checks the database revision before reusing a result. The default one-server setup fills the cache on demand.

The [Next.js site](apps/web) uses a smaller catalog for rankings. For example, it needs a weapon’s elements but can skip its artwork and skill descriptions. A [regression test](tests/setup/runtime-data.test.ts) compares the ranking data built from both catalogs. [Check the published file sizes](docs/catalog-snapshot.md#ranking-data).

[Architecture](docs/architecture/overview.md) · [Data pipeline](docs/pipeline.md) · [Ranking cache](docs/architecture/ranking-cache.md) · [Documentation index](docs/README.md)

### Game clients and versions

The [home page](https://tof.smilekritik.beer/) tracks launcher versions across regions. The [Windows branch patcher](tools/tof-client-patcher) installs a client or switches branches using files from the official distribution servers.

## Getting started

To run your own copy, export your installed game on Windows, apply the update and start the site with Docker Compose. The [one-server guide](docs/self-hosting.md) covers deployment and resource limits. A fresh installation starts with an empty player database. Use the [sample imports](examples/import) to try the tools.

<details>
<summary><strong>Requirements and step-by-step installation</strong></summary>


| For | You need |
| --- | --- |
| The export | Windows x64, an installed Tower of Fantasy client, Node.js `>=24.15.0 <25`, pnpm `12.5.1`, Visual Studio Build Tools with *Desktop development with C++* and the Windows SDK; about 40 GB of free disk space and 16 GB of RAM during a full run |
| The site | Docker with Compose v2.27+ (Docker Desktop with WSL 2 on Windows), Node.js 24 for setup/updates; allow several GB for generated content, images and backups. Start planning around 2 GiB RAM for a modest runtime, and 4 GiB or more for builds on the same host; actual requirements depend on data and workload. |

The export runs once per game patch on a Windows machine. The site can then run on one Linux server: copy the compatible generated public directory, create fresh server secrets and start Compose. Most content disk space is taken by PNG originals kept for download. See [Self-hosting](docs/self-hosting.md) for the complete procedure and resource limits.

### 1. Clone and configure

```powershell
git clone https://github.com/smilekritik/tof-hub-public.git
cd tof-hub-public
pnpm install --frozen-lockfile
node scripts/setup.mjs
```

`setup` writes a `.env` file with freshly generated database passwords and secrets. Running it again keeps an existing `.env`. The defaults serve the site at `http://localhost:8080`; see [configuration](docs/configuration.md) for every variable.

### 2. Restore the bootstrap package

The exporter needs a small companion **data** package: extraction settings,
reference mappings and historical artwork that the current client no longer
contains. It holds no source code. Download `tof-hub-bootstrap-v1.zip` from
[Releases](https://github.com/smilekritik/tof-hub-public/releases), place it in
`ignore/downloads/` (or set its URL in `TOF_BOOTSTRAP_URL`) and run:

```powershell
node scripts/bootstrap.mjs
```

Its size and SHA-256 are pinned in [`config/bootstrap.json`](config/bootstrap.json) and checked before anything is extracted.

For PNG exports, place the browser build from [html-to-image 1.11.13](https://www.npmjs.com/package/html-to-image/v/1.11.13)
(`dist/html-to-image.js` in the npm package) at `apps/web/public/vendor/dom-snapshot.js` before starting the web server.
The file stays local. Its SHA-256 is `a90b42909d80964269ef6d5f3d1e4a5a7e2a4c263a5d2a76a9e7151901343262`.

### 3. Build ToF Exporter and run a full export

```powershell
pnpm --filter @tof-hub/tof-exporter package
.\tools\patch-exporter\dist\ToFExporter.exe --full
```

`package` compiles the exporter, its native launcher and the whole pipeline from
this checkout, and downloads checksum-pinned third-party tools; nothing prebuilt
is required. Select the game folder when prompted. The exporter extracts the
client, runs every processor and generator for all game languages, validates the
result and writes an update to `tools/patch-exporter/dist/output/tof-update-*/`.
A full run takes a while and needs the disk space listed above.

### 4. Install the update

```powershell
pnpm --filter @tof-hub/tof-exporter apply-update -- "<ABSOLUTE_PATH_TO_TOF_UPDATE_FOLDER>"
pnpm generate:multiplier
pnpm generate:runtime-data
```

Use a game export compatible with the [Multype snapshot](docs/game-data/multype.md). The two generators run from the repository root after applying the update and before packaging the web image. They rebuild the team calculator and localized effect hints.

The update copies the generated catalogs, localizations and images into
`apps/web/public/`, including deletions from earlier releases. After a game
patch, run the exporter again and apply the new update.

### 5. Start the site

```bash
docker compose up -d --build --wait
```

The first start creates the database, runs migrations, provisions a restricted runtime database user and generates this installation's own RSA import key. Then open:

| URL | Page |
| --- | --- |
| http://localhost:8080/ | Home |
| http://localhost:8080/info/simulacra/ | Simulacra catalog |
| http://localhost:8080/datamine/ | Datamine archive |
| http://localhost:8080/tools/build/ | Build card |
| http://localhost:8080/api/v1/health | API health check |

### 6. Add player data

A new installation has the full game database but no players yet. Import the samples to see Ranking, Build and Wish populated:

```bash
node scripts/import-json.mjs --kind build   --file examples/import/build.json
node scripts/import-json.mjs --kind players --file examples/import/players.json
node scripts/import-json.mjs --kind wish    --file examples/import/wish.json
```

You can also open any file from [`examples/import`](examples/import) in the matching page of the site. All formats are described in [imports](docs/imports.md).

<details>
<summary><strong>Already have a raw export? Run the pipeline in Docker instead</strong></summary>

If you already have an UnrealExporter output (the folder that contains
`Hotta/Content`), you can skip steps 3 and 4 and run the same pipeline in Docker
without building the exporter. Set `RAW_GAME_DIR` in `.env` to that folder, then:

```bash
docker compose --profile tools run --build --rm tooling
docker compose --profile tools run --rm bootstrap node scripts/install-public-data.mjs ignore/export/public
```

On a machine without Node.js, steps 1 and 2 also run in Docker:
`docker compose --profile tools run --rm setup` and
`docker compose --profile tools run --build --rm bootstrap`.

</details>

The [pipeline guide](docs/pipeline.md) covers stages, partial runs and delta updates.

### Stop and update

```bash
docker compose stop                       # stop, keep all data
docker compose start                      # start again
git pull --ff-only && node scripts/update-service.mjs      # build, drain guard, backup, update
```

> [!WARNING]
> Never use `docker compose down -v` as a normal stop: `-v` deletes the database and the import key. Back up first; see [operations](docs/operations.md).

Something not working? See [troubleshooting](docs/operations.md#troubleshooting).

</details>

## Development

Host development needs Node.js 24 and pnpm 12.5.1:

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm build
```

The web typecheck and many regression tests read generated game data, so complete steps 3 and 4 first. See [development](docs/development.md) for the full list of checks, browser tests and conventions.

## Contributing

See the [contribution guide](CONTRIBUTING.md) to report a bug or propose a change.

## Scope of this repository

This repository includes the website, API, game exporter and import formats. Generate the game catalogs and media from your own installation. The bootstrap package supplies additional inputs such as historical artwork.

### How the live collector works

The live site uses a separate Windows app to collect player data. It reads incoming game traffic and converts profiles, inventories and wish histories into import files. The collector runs separately from this repository. For a self-hosted site, use the [JSON import guide](docs/imports.md), [example files](examples/import) and [shared schemas](packages/contracts/src).

## License

The project's own source code is released under the [MIT License](LICENSE).

Tower of Fantasy and all game content, including text, images and data extracted from the client, are the property of their respective owners. This is an unofficial fan project and is not affiliated with or endorsed by the game's developers or publishers. Third-party components keep their own licenses; see [third-party notices](docs/third-party.md).
