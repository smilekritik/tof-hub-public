import {afterEach,expect,it,vi} from 'vitest';
import {projectionWatchdog} from './projection-watchdog';

afterEach(()=>{vi.useRealTimers();});

it('tolerates long batches with progress but times out an unresponsive worker',()=>{
  vi.useFakeTimers();
  const stalled=vi.fn();
  const watchdog=projectionWatchdog(stalled);
  watchdog.enter('batch');
  for(let i=0;i<4;i++) {
    vi.advanceTimersByTime(120_000);
    watchdog.progress();
  }
  expect(stalled).not.toHaveBeenCalled();
  vi.advanceTimersByTime(179_999);
  watchdog.enter('acknowledgements');
  vi.advanceTimersByTime(1);
  expect(stalled).toHaveBeenCalledExactlyOnceWith('acknowledgements');
  watchdog.close();
});

it('does not restart a cleanly stopped worker',()=>{
  vi.useFakeTimers();
  const stalled=vi.fn();
  const watchdog=projectionWatchdog(stalled);
  watchdog.close();
  vi.advanceTimersByTime(300_000);
  expect(stalled).not.toHaveBeenCalled();
});
