import path from 'node:path';
import {withGameDataLock} from '../src/game-data-lock';
import {encounterForecasts} from './encounter-forecast';
import {cnBudget} from './forecast-io';
import {prepareOow} from './oow-forecast';

// One network window for all optional sources. A missing source cannot cancel its siblings.
withGameDataLock(async () => {
  const budget = cnBudget();
  await Promise.all([
    prepareOow(path.resolve(__dirname, '../../../ignore/forecasts/oow-cn.json'), budget.signal)
      .catch(() => console.warn('[OoW] CN unavailable or invalid. Skipping forecast refresh.')),
    encounterForecasts(budget),
  ]);
}).catch(() => {
  console.warn('[CN] Could not prepare forecast snapshots.');
  process.exitCode = 1;
});
