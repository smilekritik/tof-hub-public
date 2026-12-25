# ToF Hub catalog snapshot

On 25 December 2026 I checked three public JSON files on [ToF Hub](https://tof.smilekritik.beer/). The files change with game updates. The table records the sizes of the decompressed JSON bodies in bytes, excluding headers.

| File | Bytes | Server modification date (UTC) |
| --- | ---: | --- |
| [Hub summary](https://tof.smilekritik.beer/game-data/runtime/hub-summary.json) | 174,828 | 23 Dec 2026 |
| [Build catalog](https://tof.smilekritik.beer/game-data/runtime/build-page.json) | 6,700,907 | 23 Dec 2026 |
| [Ranking catalog](https://tof.smilekritik.beer/game-data/runtime/ranking-page.json) | 111,072 | 22 Dec 2026 |

## Catalog counts

| What the website counts | Field in the summary | Entries |
| --- | --- | ---: |
| [Global items](https://tof.smilekritik.beer/datamine/items/) | `datamine.counts.items` | 12,861 |
| [Cosmetics](https://tof.smilekritik.beer/info/cosmetics/) | `info.counts.cosmetics` | 3,691 |
| [Buff mappings](https://tof.smilekritik.beer/datamine/multype/) | `datamine.counts.multype` | 9,716 |
| [Simulacra](https://tof.smilekritik.beer/info/simulacra/) | `info.counts.simulacra` and `info.counts.simulacraMmo` | 76 Global, 60 MMO |

The [summary generator](../scripts/generators/build-hub-summary.cjs) counts item rows, cosmetic entries and associations between buffs and their groups. The Global item count excludes the separate MMO item catalog. A buff can appear in several groups, so its mapping count is not a count of unique buffs.

## Ranking data

The [generator](../scripts/generators/build-runtime-data.cjs) takes the fields needed for ranking from the same build data. Both files contained 136 weapon records and 12 gear slots. Ranking keeps weapon elements and omits fields such as gear base stats. The [test fixture](../tests/setup/runtime-data.test.ts) checks that both inputs produce the same ranking catalog.

These files serve different features in the same release. Their sizes tell us how much data each feature needs from its catalog. They cannot establish a change in page load time, compressed transfer size or API latency.

## Repeat the check

Save this as `check-catalog.mjs` and run `node check-catalog.mjs` with Node.js 24. The script fetches each file once. Compare hashes when checking whether you have the same snapshot.

```js
import { createHash } from 'node:crypto'

for (const name of ['hub-summary', 'build-page', 'ranking-page']) {
  const response = await fetch('https://tof.smilekritik.beer/game-data/runtime/' + name + '.json')
  if (!response.ok) throw new Error(name + ' HTTP ' + response.status)
  const bytes = Buffer.from(await response.arrayBuffer())
  const data = JSON.parse(bytes)
  console.log(name, bytes.length, response.headers.get('last-modified'))
  console.log(createHash('sha256').update(bytes).digest('hex'))
  if (name === 'hub-summary') {
    console.log(data.info.counts, data.datamine.counts)
  } else {
    console.log('Weapons', data.weapons.length, 'Gear slots', data.gear.length)
  }
}
```

| File | SHA-256 |
| --- | --- |
| hub-summary | `c0ec2b324e5dc92ed42e9969a09c5f81ca7f8121453ab461815ec105d556edbb` |
| build-page | `ab1f8e84f0351a976d49a7f5f0086bee2eab2a6983210088bc48081f891847c1` |
| ranking-page | `9adb9d3373d08ec798374ad39375c873c5e27030f06988570abd1ecb1a41e151` |
