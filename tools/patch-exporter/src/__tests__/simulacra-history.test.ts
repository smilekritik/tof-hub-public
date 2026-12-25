import {it} from 'node:test';
import assert from 'node:assert/strict';
import {collectHistory} from '../../scripts/simulacra-history';

function snapshot(name: string, description: string, branch = 'test') {
  const character = {id: 'example', name_en: name, advancements: [{star: 1, description}]};
  return {
    manifest: {gameVersion:'2', snapshot:{exportedAt:'2026-12-21', sources:[{client:'Test', branch}]}},
    gacha: {schemaVersion:1, edition:'gacha' as const, generatedAt:'', total:1, characters:{example:character}},
    mmo:null, history:{},
  };
}

it('starts a new baseline on localization or client changes and records subsequent edits once', () => {
  const first = snapshot('Example', 'Damage increases by 10%.');
  const second = snapshot('Example', 'Damage increases by 12%.');
  assert.deepEqual(collectHistory(snapshot('示例', '提升15%'), first), {});
  assert.deepEqual(collectHistory(snapshot('Example', '提升15%'), first), {});
  assert.deepEqual(collectHistory(snapshot('Example', 'Different', 'other'), first), {});
  const history = collectHistory(first, second);
  assert.equal(history['gacha:example'][0].changes[0].old, 'Damage increases by 10%.');
  assert.deepEqual(collectHistory({...first, history}, second), history);
  assert.deepEqual(collectHistory({...second, history}, second), history);
});
