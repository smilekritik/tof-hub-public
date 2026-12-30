/** Pass actual HP, after applying any dataset-specific scale. */
export function highHp(hp: number, digits = 2) {
  // Promote rounded labels too, so no chart or tooltip prints 1000 G.
  const billions = (hp / 1e9).toFixed(digits);
  return Math.abs(Number(billions)) >= 1000
    ? {value: (hp / 1e12).toFixed(2), unitLabel: 'T'}
    : {value: billions, unitLabel: 'G'};
}

export function compactHp(hp: number, smaller: Intl.NumberFormat) {
  if (Math.abs(hp) < 1e9) return smaller.format(hp);
  const {value, unitLabel} = highHp(hp);
  return Number(value) + ' ' + unitLabel;
}
