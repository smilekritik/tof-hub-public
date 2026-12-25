import {expect,it,vi} from 'vitest';
const load = vi.hoisted(() => vi.fn());
vi.mock('@/lib/game-data-server', () => ({loadServerGameData:load}));
import {loadToolsHubSummary} from './server';

it('returns only tool preview fields and keeps their exact values', async()=>{
  const tools={ranking:{strip:[{id:'Frost',name:{en:'Frost',ru:'Лёд'},image:'frost.webp'}]},wish:{id:'current-banner'}};
  const original={schemaVersion:1,info:{large:'a'.repeat(1000)},datamine:{large:'b'.repeat(1000)},tools};
  load.mockResolvedValueOnce(original);
  const preview=await loadToolsHubSummary();
  expect(preview).toEqual({tools});
  expect(preview?.tools).toBe(tools);
  expect(JSON.stringify(preview).length).toBeLessThan(JSON.stringify(original).length/5);
  expect(load).toHaveBeenCalledWith('', 'hub-summary', {throwOnNotFound:false});
});
it('does not fabricate summary data when unavailable',async()=>{
  load.mockResolvedValueOnce(null);
  expect(await loadToolsHubSummary()).toBeNull();
});
