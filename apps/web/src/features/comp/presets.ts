import { deserializeSquadState } from './codecs';
import defaults from './generated/preset-choices.json';
import type { PresetDefinition } from './types';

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

export const PRESET_FROST_4P = preset('frost-4p','Frost','Фрост','MTa83ckZJ5JvMhP5jMiNk134aQq8HdgWtOOZe04w9K4MvxmyEVcvMqqOnnwTtzE09PuLxfQILDjI2CRQ7RXdPatEsCXF2dgeUGKViwcZkSfc6BH3Ui59fBGyRaPTteMQl5qUHmt5t6YZlL1e1jxVjcIOlJbkUt4CczQJrb5F2KLGvHA0DLfj92kYMRsSJbzbLNwZ0V618pTd4b0vgg6waPWiw0aA2UFGTUoelMaja0QHqpiOxQddX4HchtrV0HRpEg34G6Su65tcGAkgp8RXTbBsaGIKp6IbDue4ATNd6taLLpkkcQYyTZPVB9J9s6DblhUFnmbu0vFrQw5wKzEI4fadQNyO0dnR6zdJhA2QEmFppTl8vsM4VL0an2Cr58Vug3sfcJfWzX4bhic6x1G83dnivUcUKeUdVmzjxFtCVVXhL6jUe1WJUdDuCTsDn8CXScOONCjT91NdA');
export const PRESET_PHYSICAL_4P = preset('physical-4p','Physical','Физ','4Dnv2yz65XhDciIUjCPL3SWVy2dPNndZ7YxiHMNOpB4BDNzMNpWD44ayKrxAoXacCnlLRZdjdaH4XTelqARAxam8rblEIs5IYNYas5rgeCIP8w4iWD90PUKrHenQXpY7BWf6o1IsEblNJEtOQDcfbyHS4V30NmGOOscyyObRtQpGf1dgDJH8BHA5fWat9UkrrP67uLBnwbdwWuROZQa2Y1zMDrNMIfIw3LG26gddOd5EkFyMjY5s1qUDwK6Sp6SKAtKqOfiuuY6wyjs5vFLldncFMTIiW9cVOo3blXgzFZx84Nxwod8RgjYd8EFkDMnVk7SiWymQocdBkvxOmmywt30xBs8nsbczIRtk6vekLrK6JUTKAaKn87QFFq6MOxVNgXczBpQUcNd7FzPq39hKEFVx8uQUAYq11xQs92BF1oFGYGLnqNOiEOrdGcwNcYiYaPAm');
export const PRESET_FLAME_4P = preset('flame-4p','Flame','Флейм','HR07YJoH8t8SFquMsdEcwHmFzusioGxN1EMYpgOcVJhGJH3MQOizwoyf8AmKeghBkrTNZhSSs1s6E1b01fyqSy1Mt3zC79WJ8kLCkXeIzBwe1sSN3cRueaI0CWesKjfx92NjCan7f6cuW7dG72bU8X3QwV1xOVdi4w8j73aakWd9XsoyhlTAwU6fqWq2dNSkdScW1sXX9zTf5jTfQaFn18tyQWJeR5X1S5BLyMB6q7wZAuo1WQX8tpO8NkEJw3IDbez9R6jZa2xrCNRbmWp8wavuhDSggWch5DGwEyRxAgLXvGjMhWzwSBHOtBLO1RXttMCDfODooHtdIHOzag6gLdvwuNMaLHLI8oPZ0QzHWRRG67gNW7YXVEIKUQziiLUuaQYKoledIjFfhBUqacpzTulj4ZLClAVrv7tjpky475jEz3i3iDb0q145775xWyhksoWqO');
export const PRESET_VOLT_4P = preset('volt-4p','Volt','Вольт','JnNf0ha5tjVtvQdb3HnnyYVUxatt71r6hJtbnBfsDuaZPUIYOcZmvzuZPcDZhf5cWljFA8L5Xf1ICC1QBmirQPYmW10RQA92MsB5lvRWxMlgHsiqLbfPGTBw0CO40tUkKTZV0v5froRKuphufHD9CVoWX4fzYdNSZ2sD6HwYtdqhuRaagjWpfWoqpv2EZNMyMzBPK2RsXPZOKnldw8KueFjyW49tVCryFLbdwkiHCPNyPINwtjgUI4epENJsRaObXrs9aXh1enxosKQAr8vmW95bv0V8Jv4jnKJ8wsU9OYQj14Ng7TTvLlPhP8vYTyL6bsUEAciR9ueQeQmyG3GmQ5ROJmguJ0WeTfBZiri6g9X2DiSUEx0YHeAAVHJaIBZQJypMEPQ4E8WcChJRQYKaGKmuTXKQ9ESiv1HWIk2L0BUAC2T5kEs6mD5qYOUcBCntMVkksP1H6');
export const PRESET_BALANCE_4P = preset('balance-4p','Balance','Баланс','nBPDDzhWacKfK5GLb4WAGID1KzmOhmsgAm5PWP1josns43gnLJlIWAkZp6enSaJZLfqpfseorhWbmTjLxbJ1hT7K2MW5sURI4o2bokTYWpwA6Pb39weZJe1hDVlz8cF6L5AXReRQg0alh1dQCAkhIZjocn8Y4TIgbSmgzQNxdvHEffyy5MpysaaOrbhQZTdSnQSsT2QOP5HfLSblFqNqyBacoX9ltqWlOMewdA2u10LJE6pjSiNKYbhNoLCekC7Tlcy40736BGeJiFKWPjMzu4UxLsh7C9Gh8XgD2iM7Ynz0pTXhbwPBMMw6ecMzRuFNyHUfB6vmtdy58E4PXFTCPqS0BLAMFBMZ1KDRY2ElDbL7NeZH8rKFbIG4QIeWn6aUYU74p0BnkL9zl79ElKrpQjQAvlh17u3KTbBT2avc9glNU9HCAlZpKdo5Ls');
export const PRESET_PHYSICAL_8P = preset('physical-8p','Physical','Физ','1t97mgZ3nvca19HkCNP0cZy8C83B0sf8RIzVu4GNzVpbdJHn2y0ukPHiGkYUmDw75ToKZUWywDjWKKGSEcHPkVzgSS0tmggvCkP3BiytuljfVgBOyIUVRKszi9urqLlMimDsn9pTT4mVu6YZx1A5TlzFuMt8NlBiC4c8GHzdNgGYnTDyJcwkgClwRulSmw9PPjG2ffKPGu6VsbSLr5EcCDtP2qBjRvXy9qZv5Mb91pTOIKI62BKRegxf8rh8TvJYYkwDwxcpPCPTAFbEQkXhRUKrtkjcBsXBqfjYiOuca2QaRCyvwLJfnNKzhXRX8VMebnb9n4DMVepSKdTIDhlKUcHXw0YbL2JARb1bAi4Ik13lmYRe0glyNA8BQoq5LKDW116Wuht0JxtU5uiZnFkQKQSqb1BjWE5E6AUslO52IiQJzCnhtW0E3R43lHYUqmlbCS8HOCHqhM74vVp5T1asynrpIAzZ6of8IvM7dAuUx28YbBNBNbT7RjQflTim4nh92f');
export const PRESET_VOLT_8P = preset('volt-8p','Volt','Вольт','2R1JmxeSabI4k9B04Q0kzdj8H7nfAYIZ5rmRA3qXzHIyp1NoR2zN2YB2sHvspEIsUnsvIdxAIq29ZfybEigbhd3M5sRVer5wstre1WorjEc3Qlzg6a8BGl6AtZD9hWmKQS8BINYsceFbHOwttiL7dIPq9mSnRfbJ5xWp8YSxfEOLE6BynIZKPgDJJdLXbVZONxnfdC6FsDWgAJgzXXQfFC5ff4hvjWhrTDHcyPJ65dacqwFyRcT6j7Ba32JnwYhzsK7jelVARXZ2rebJMRVNhaoszGyUtFClpf0r6AKbaAujkxyA9WlZDuzaskB2AAglHXYPG6XZZcnWan6E2OCBJDwV3voN79ztJIO9xd9AH2uhsOO1c4wNfpKigG4kXUTQyJuoe32e7EpBoc8gojhpj03pzKUxOzwfk958ARbmFbSL95XzcF3aMfi3AbFxwFLx6eGumCRSPjYDWgtuJvuXLi4Mj271sT2yEZplU6ei1SkdxkYS8bZTNJZpqUhxOIQJpvsXpfCeoq');
export const PRESET_FLAME_8P = preset('flame-8p','Flame','Флейм','1Ss0LdqzNMbxSY9Dn91QyRegmtKXAHmAYZHkngM7CcsbyiBdL6vNiTGrVxvj5VZrJIEl3T8iFa3qVUcqTSpTNbREF2kem2abgdNx51uJvHNROF0FJAWWA0b8GDIziklr2LoiCMVbaJVxOj9HuxMZ5URC4nc2e7YkZFaz9OiE3dnIX2KYoWRltijCYTZsd26L92hCIy2NHIedsjuYVn2tOLasogINiFmHXqKFFFQEElmWJWrG7LRJ19fKxNIgc8jPfLP0GvqsxLY7PXVCOZ0FoLXxXyhTvgki5uxGlH43iosQ1jLezhX8Y1Afwe0EZ9d6mhZpfynmBIOcBMFJH6anZUSJyUMv4cP3DZcE3Y9nqAheO6UcUJeJZIXoDXx8kSJM4VMUxPPE7zj4vsZeCnf5y6CV4aG5NjE3g7fZWdd1cMtiKHnOz0c8Plzbi5IOdpE87uNAQZwbheE0aAQ98AkLksdWmMrBTSwQjXUdd5kF4zJoUCcikMc5Iscfk8');
export const PRESET_MMO_8P = preset('mmo-8p','MMO','MMO','7Jr5FLMmMitznsdZNZNW9DrOrrPs0jjKvsZ78A9WRmq7eI2TbGNztuiryI3QGXOkcdusSZ3h2srtMoaam0LgGuexxdx61Iq5jioWDREy7fxH0Uyo7ZUgRLU0DZwSapAjQZsfAvIhOIu6PAlYwg14k7Mb7EiXOy39XByBP0hKQeyNBJOebkzdIhNG4Hp29m6lDOYqXhFb24LmxtKwBJwyV2SzHhXdYOmjI9vcBERnkaOLjUrxV7dcqdfcE6S3BOceR4SCfFs0Z2Xd5he2dAQZRwVeJEPIWcXpTGTWnjfUl0vsRj3LNWbmGO8SdzGeWkwRzZiD18Atd0ce8TPASNwJqX70RTjYiKElL7zfUHYBJLcpk4Y4S9AR53QPJTbpVg');
export const PRESET_MMO_4P = preset('mmo-4p','MMO','MMO','GhvMITFixy5TihG4bz01aENsq45OsiwyIvRLZxSCcOxdhcJ9wlvBPVSuC1oGk3CJmtARNDZMlLyVbX3Utr57rWH4vplNzOyAgLbENXX8rxDDJzqcPRExg206KQ2HPtXDpntHuz0Z0uqjlUu02AzWBJxI6WjsBE4n8ulitpNWRXkpdHYrjoVdYN1zy9WxGq98IEPomw1IvsXJobfUyrxoU7sc78oLgoPMT9e8XQ9whZ6hNczwMSmkwC5erLojwu5woeo7kX9AAcj25fbBj4wCW');
export const PRESET_FROST_8P = preset('frost-8p','Frost','Фрост','Iyf6e3cvRq0NyBOcqHvqCxb2QANty2nK8lkDEoCPNAzq16ECtJcNlmvtNGvY003KTQhi3Z6TjVekhYTSlgII0hn1KODKO2KlrnerzpkiWmR2DdTjFFQcqTctqNaZ33mAq9EeUfP70Wj4nNavexgZVD4RV8DwQKfcNWzdfJFWgomdGqxtiu577p94qHJctFyO6eLXISWPNyyYEzD2SU1zj6EL2vHE7CbJz3pI3FXz4FcpooBDj2gzAIDCsy1DENw53fdUsFtq5TcNs0YGWJCwquok8TRPvovsrW2GUxh8mwIyY0pOuEwwQ3V1teUOL8dzBNSc9gVCY2KhrEaSudH53xki7cFOiWl4LZxLhqomGW7HIKKPVvexs9SIAJc8iYQ8m2QPFzuHMyzi6NAenCpP83Gqg4IK3KPkEU0kBXpZqbaQicBgwSa0yAxWn4XoaOvzS1H5sugpVW6LQNXOCyeJ3WaIOE6ysrl32Sfl51DsKCxJdJlZsgelUzLw9GCFqOyWnhYnE31nc5wCrMEZpYgn65a7J9zH02S');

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
