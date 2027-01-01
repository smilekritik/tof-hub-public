import { deserializeSquadState, serializeSquadState } from './codecs';
import defaults from './generated/preset-choices.json';
import type { PresetDefinition, SquadState } from './types';

// These presets are decoded from the share links supplied for /tools/comp/.
function preset(id: string, name_en: string, name_ru: string, payload: string): PresetDefinition {
  const state = deserializeSquadState(payload);
  if (!state) throw new Error(`Invalid built-in comp preset: ${id}`);
  // Editorial choices apply only to built-in presets. Imported links keep empty settings.
  if (state.server !== 'mmo') {
    const skills: Record<string,string[]> = defaults.skills;
    const modes: Record<string,string> = defaults.modes;
    const forms: Record<string, string[]> = defaults.forms;
    for (const player of state.players) for (const slot of player.weapons) {
      if (slot.id2 && !slot.element2 && forms[slot.id2]?.includes(name_en)) slot.element2 = name_en;
      if (!slot.id) continue;
      if (!slot.element && forms[slot.id]?.includes(name_en)) slot.element = name_en;
      if (!slot.skills && skills[slot.id]) slot.skills=[...skills[slot.id]];
      if (!slot.mode && modes[slot.id]) slot.mode=modes[slot.id];
    }
  }
  return {
    id, name_en, name_ru,
    mode: state.mode,
    server: state.server,
    description_en: `${name_en} user supplied composition.`,
    description_ru: `Состав пресета «${name_ru}».`,
    players: state.players,
  };
}

export const PRESET_FROST_4P = preset('frost-4p','Frost','Фрост','7y1C6fZd7feknJ0lIJjLRXojPGgzNSBIMKsGpQPvT7E3zzSrhBBSGfyVJZLBUtgwm61DXHmNI1MNNR3cVcBv5jWNCvMwCj7tiUqQ0bRiQH8Jnm0XAaJ7bZ7txqRDyP6ouKsdHBLPxJ38dClkfEMjLnk13ymPTVc11B1MitKp9eoaWENNAJq9kvcm91N3c7i4g9iaxM4LHKEXwkWrz8HLsO6P8QmpOoM7ClIunZRc53J4WSU6k34e2TbGBkglecK8nW5nFc0UTR80COXFFhtyY3muo26NfDqyLqgyCx7nvjjrfihci4RR0iOzz0fyGOQuTV5QViuiwugjBmC46XVsbkb9bCHHMIJxTru3WJdZZItqJAhYzVtbGsfcB7quItgBxLGWAFDVfVdHZDjt9s0eHLQIwjL2X4XnyQeddj3q07mtF4BLt7umtcYuyq0xyl55sybL241JcdBoqCMHXaIW0Qgi');
export const PRESET_PHYSICAL_4P = preset('physical-4p','Physical','Физ','PWHw9UdWpFdW9UXeRadnPuhkmlZEmxMcdSwGdwJRvbYWLkuGmP3DuGADSVzT1rK7diaafPzsRdcHrSNFQt0G6O6LCjqfvNOOllnkRPMRRPMxkpY6b7ZIorESLaZ9xX2e0oO3uHUv2SShhvppq85m1tbgHG1X0VmMDnBRtzDRNa8lUlkdzQftIOHaYkPlf2lFfk6d4TaXzHYpE29IyyMOHvmSDdG9j63WAfXhNSuQQAunk7UB7A08eiDqmy599kg9VET7Ilabvwt1PB2ThK4OL4bxV8f72osS49zCxK6KfLbA6omSXyoDMMXrKRkznUcXaPCeu2K1xvMkLVfs1BpV9N4BkRg4nu0MmI5lU1rtDDDNEREfD1cU0SZkipn1F8bQ3ibXwWHPpTCYYDGoIkzYa4yZvjgxlCDBK1wz9FAkslvLvC7hk9FWLRH5zxftmm87tTql32DrgyjE0GINc');
export const PRESET_FLAME_4P = preset('flame-4p','Flame','Флейм','6BD3uY3lBRWKrdqiBWbjOCHNRJGlev09M9QhkU6eBWpT98wBoTJfdIRf2Xu3dgSbh2YyetYSNSVc6q5Srs53RLhNAXAKVGehxtrwFcfA3cZ4hllIscdqsd5GmvRlkWTAwZhttOiIqAKJPnSkgDPSdNxWafLRqDqsGzap5DxB0v0FYqDPEN63RyeXI80ZuOIrEisPETfH6ugXg3eKa1MMzX9LrJaCMyekO9he741JZ4RWekcIfMA50HhFVf68PlCoLUxb0Qofij5kPDqViAJvhKkx6QhTn6tbUInI1f65c5ZVP0wDVYVBE1od8UpQm20pHnnpbXt2XA3XyofzUZF8JcdElxyQnwXsqXlnsKAs0aydnIlnvFeXsincnf2mYmN7quCd7EdyfgqdR8HSjunvYCwK9cSprSrARWCH9KX58qT5vyttGlGHg8dL8QTekEjQBXDWu5U08ZmTKGaO');
export const PRESET_VOLT_4P = preset('volt-4p','Volt','Вольт','716IqzjctupFEQs0hbgZemOZm2uXIH7ebQ5eJdSRTlz8kdxOptkemCbOhnaJxte9muOToic0P6mIiebtxQKBOOdO4iyxSx8gl8xdPLVfY2WZgctOAAZozMXU1XypnrGuDfd8uhewERGY8wStm2irLLh0jp9JheZpb4drvqMXe6xB9Zm9Uqn5jLjrnui1Ge0mRhoyhNW9J0aBYHXDUXuEp83g1g9z2D5Ok54MeiMDjN4KZOuE1wIuCxgM6I23aQh2et58L1sVkTCzZZVxmZmU6Xgi68NXjxFX0gtzCAKIDhGx7wuGgpNKrfiUnUPeXwhhQ3FMeUThp6hnvVt2rGl3HRKpFewlBPqw8rMN5YCRJVNNdH9ijE8Zj6Rb22qBeS0kePyj2YhIunYQ7VLdCVIW5zRsLo1NGZkpysZN3wnvlPZBeJBZmA9YDeIIS7bRId6RbSSVccZqVOgBSQysLMzg');
export const PRESET_BALANCE_4P = preset('balance-4p','Balance','Баланс','1JjthKtx2M7viv7zUzZVeM2U3q4MlZ1fHes9c36CttRf0DF6c1fHm3TdaDlo3QHfD5J4i94bGpEYMCSoPv87k3PfI8PS2LVPjHo60jNoafPUATioiYLPswW9MyChX9mnd1YvcctQ09maXr5VkAr9MuWWxjYh3podi3fWOUQqECISrbCeTbpn2u4E3yLCPoTJSNNkujcluAiHu8NK25LiCX6cPxsUOY36AG6XSZWTNy42pWzfQU3GRjjNFATCTutEcVT4NCK6bDyIY3No8vfp6UzLRRKC1UpthDBocBsQY5S9uuuEjtqIHnEhkkbSm62oxbRh8NwHMgjtahgCTu4yCCE477JLaS2EuFHiJKRM3yubMCWJqPvSZ9KoePoXJHr2cYbTZYJzfXmKY69ZUwYhTrRfWCVBPeXWsLiasz64RnuI9T5ngaCO8G1JSscrSs2qPwYhKFJkWXY');
export const PRESET_PHYSICAL_8P = preset('physical-8p','Physical','Физ','rXFyS5TCkp2RYmrWKH3s29dFBVFJv2wTfVMLqFd5aSDxjdTMiZwDqQkmWGtvrV1OK0OjMuTquXeQgPxHydgcBFKPp3Hj9me0c3EmcKoVokqIfJ2Rc6N8VgwacVmc9FpUmS5Q4WaRi8lazbTN5qResVsy0VYEvMl2eyH8u4TkW1AfYwkKrWX915NiU7ONYN94yovaKisT64ZyPSBxfrshg19wA5o5MEShLaMXr50OKSFTwQVZfMH9Yku2F3XmwGUyeWHQc7Bai12uINrKfQwfFerIjbMsNKRCjwr3rXTEAwnjKQtxwXunWIyv6v1Yuxd6oAYOFD8Jja99M2WmohLPDsxmFzAEVVRD9oE8rP3eFR4qRdqGRL9quHuIdPp3AazLnv9DoJ2khMBJ7qnsyTWo3FN1Bq0XscCCSkomOkl4QIGXasUsoEyGsPTzeWwY733mLqDU027xKM4u1xq1qfhHG0S0MIIxbXku16BYZVVboTvgLYXnA9RuHSUxGO5iKT9Jb1G7hlRBVQzUZfxFbCyX');
export const PRESET_VOLT_8P = preset('volt-8p','Volt','Вольт','EijiQ8oB5OfeJwyA1qhXYKUIN9c5D6D13hYz56W9vWgMxqxQvGk8lvJoQhlC7GxbjhrSoSCFn40dr05XSUrRv8VNEX5ZdKEejsCiqW7IxdNhcLOrXNUjr6xYWGxALHtAgXIZn3MliTiweJMV89VNvRr9IWNpFFHT10vfr5a4gzhxdCwI3EIjJ0T5NWvJwfmbQlROAPRagy5bq7MYywpomnmqPzmHlfqUNHwG2TCt4Ot8s8x6tCSY8yrvFUV3Dp5V9C6cTZRJimaK0XRqNH8H1Zove9xWQwriGLNybfirRKjQn2x1GBZpZ4vrxjXlMtz2FewNKguP9IGC5ZTBCjj2BaDFqv32fvs39FPWoFpwwWXVcyHxf84q2JoV4tXPOIwoBooC0A2VDuI4ePsmyDdUnZhIXwEfzVNIpmTjWmlr8jd5fVkWQJzBmSnf1K8vRsM7k7E6Kz6jBFZS5lR584RKgFM9VPAD1IzM3KVMXqyaASU89lSz2eg53rpIlQZaSHBt1Ra2NTLL14JMFJApDsyB7IW');
export const PRESET_FLAME_8P = preset('flame-8p','Flame','Флейм','aZg5Yn24zLKWUJcHXQL4Gt0YB5jKTcOy1sq6nMthPzGfQ0REIe39otxIxYqVmVhEEzFX12NJec11afgDb2LR5r5n3TA5a85M10tf71cODmpApPpo5HKKtTgm8NrqKFqeos2zuYManWcS5Ajeyc6ibDuDZo8VBR10j0bd8JFj61GY6DTEVrsRVQYx2l1RcAK8y96bp7nwyNUTGLPCuo7PVR0CL35NAMHQDwRUUSNeoy04OQXjEUiq5AK7HpwzbJwxgzScpJtXJoep06B66jsoafzufKLjtcJEU1uibcaCWzcVF704RAh9E1jQ2wIaL1LyjYKcVBYL1QWu4THdbeErcE3b5UyymDgKAXIrKPINjHvvuIvun0SILWVBq6Ub8aiGhUIIiH5weo2FYL2TA3eVB5cp6CJsMgErYsvG9q3FdV9Ho781Nczj2evsrX8crwTcFXOhlq5YclbCU2mYE0avXWC18pUc0uFUb8HroLR04CHx1h0QyTygCf8a8TZsJUUXazSXrEAq');
export const PRESET_MMO_8P = preset('mmo-8p','MMO','MMO','7Jr5FLMmMitznsdZNZNW9DrOrrPs0jjKvsZ78A9WRmq7eI2TbGNztuiryI3QGXOkcdusSZ3h2srtMoaam0LgGuexxdx61Iq5jioWDREy7fxH0Uyo7ZUgRLU0DZwSapAjQZsfAvIhOIu6PAlYwg14k7Mb7EiXOy39XByBP0hKQeyNBJOebkzdIhNG4Hp29m6lDOYqXhFb24LmxtKwBJwyV2SzHhXdYOmjI9vcBERnkaOLjUrxV7dcqdfcE6S3BOceR4SCfFs0Z2Xd5he2dAQZRwVeJEPIWcXpTGTWnjfUl0vsRj3LNWbmGO8SdzGeWkwRzZiD18Atd0ce8TPASNwJqX70RTjYiKElL7zfUHYBJLcpk4Y4S9AR53QPJTbpVg');
export const PRESET_MMO_4P = preset('mmo-4p','MMO','MMO','GhvMITFixy5TihG4bz01aENsq45OsiwyIvRLZxSCcOxdhcJ9wlvBPVSuC1oGk3CJmtARNDZMlLyVbX3Utr57rWH4vplNzOyAgLbENXX8rxDDJzqcPRExg206KQ2HPtXDpntHuz0Z0uqjlUu02AzWBJxI6WjsBE4n8ulitpNWRXkpdHYrjoVdYN1zy9WxGq98IEPomw1IvsXJobfUyrxoU7sc78oLgoPMT9e8XQ9whZ6hNczwMSmkwC5erLojwu5woeo7kX9AAcj25fbBj4wCW');
export const PRESET_FROST_8P = preset('frost-8p','Frost','Фрост','ZoKXlqKp43mGLhLEYftLkb6PDaKjwgWT0UDrFKIE7ANmjQdKmKAiCIT6S7GjqYQMeB3L85jjOXuDu61eKjEMKGW5f4xD6RsIBzcoFP1nmsqAJuRA6FnOGbZNyfrjMc9SzRA5xsgFKQWdFIkqlIVRibH1aXt7jRExzDfbz150Q44QKmWkO5QbCrQuLDGit5IMLdk86tmLkqwxJs2f0BX3DColLOUtL4TOt4eKuWmKmzogyfG0QVcNucfaSkn3hPfhHTXgfqfsCfPpDuThePjRA1CTn3OB0r9DhkLEgf93MVTFVsDwC4K6SxktOkHRkdjK8EhQdxhlpcFi7tT9ZE9kKJ0fERMnBbETgxMpEIfPPcUgfoWDtqerOrpx0mYbuBlP148NNfT4VI9G2V7M2eTmYdCSojZMuEOnV2CaFutAB1CcC5j6xDAYD3e6WI6X2Ba4IqZOAnN08A2WhvFmG71J6l9UES50Wt9oC56TBeHDp8Wha4gEnG1s7LsETTJmigydFlYA7vA8kXW8mkJ6da8I82KbMjTWVRexpCwsKOQNTJM3jfKAx28');

export const PRESET_LIST: PresetDefinition[] = [
  PRESET_FROST_4P,
  PRESET_PHYSICAL_4P,
  PRESET_FLAME_4P,
  PRESET_VOLT_4P,
  PRESET_BALANCE_4P,
  PRESET_PHYSICAL_8P,
  PRESET_VOLT_8P,
  PRESET_FLAME_8P,
  PRESET_MMO_8P,
  PRESET_MMO_4P,
  PRESET_FROST_8P,
];

export const PRESETS: Record<string, PresetDefinition> = Object.fromEntries(
  PRESET_LIST.map((entry) => [entry.id, entry])
);

export function getPresetById(id: string): PresetDefinition | null {
  if (!id) return null;
  const normalized = id.toLowerCase().trim().replace(/[\s_]+/g, '-');
  return PRESETS[normalized] ?? null;
}

/** Comp automatically writes a link even on first open. Upgrade only exact old preset links. */
export function restorePresetMarks(state: SquadState): SquadState {
  if (state.server === 'mmo' || state.players.some(p => p.markId !== undefined)) return state;
  const preset = PRESET_LIST.find(p => p.mode === state.mode && p.server === state.server && p.name_en === state.title);
  if (!preset) return state;
  const original = preset.players.map(p => ({ ...p, markId: undefined }));
  if (serializeSquadState({ ...state, players: original }) !== serializeSquadState(state)) return state;
  return { ...state, players: state.players.map((p, i) => ({ ...p, markId: preset.players[i]?.markId })) };
}
