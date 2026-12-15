# Titan offensive stat additions

The forecast caps a Titan-added stat at 95% of the primary Titan maximum
when both stats belong to the same native elemental family: flat ATK, ATK%,
or DMG%. For example, a Volt ATK maximum of 1,281.7 gives a Frost ATK ceiling
of 1,217.615, displayed as 1,218. Calculate before rounding.

Build, Ranking, Gear Optimizer and the preview generator share the domain
calculation in `packages/game-domain/src/build/stats.ts`. Other combinations
use equivalent rolls in the target stat's own range. Pool eligibility and
family pull-up for original stats are separate rules. Current item ratings
continue to use the captured values. Titan potential and ideal reference
scores use the forecast.

The 2026-12-15 live database check compared actual added values with the
primary Titan maximum for captures with known originals and an identifiable
primary. Each percentage is a ratio between values in the same units, ATK
points or fractions for percentage stats.

| Same-family pair | Ranking comparisons | Saved-build comparisons | Highest observed ratio |
| --- | ---: | ---: | ---: |
| Native ATK | 1,139 | 284 | 94.76% |
| Native ATK% | 582 | 104 | 94.61% |
| Native DMG% | 128 | 26 | 94.28% |
| Native RES | 20 | 0 | 92.47% |
| Native RES% | 0 | 0 | — |

Ranking and saved-build samples may overlap. This supports the 95% model cap
for the three offensive families. It does not establish a game-table limit,
and the resistance samples do not justify replacing their existing model.
