'use client';

import { translateUiText } from '@tof-hub/i18n';
import { useI18n } from '@/lib/i18n';
import styles from './chart-range-fields.module.css';

type RangeProps = {
  from: number;
  to: number;
  min: number;
  max: number;
  onChange: (from: number, to: number) => void;
};

export function ChartRangeFields({from, to, min, max, onChange}: RangeProps) {
  const {locale} = useI18n();
  function field(start: boolean) {
    const value = start ? from : to;
    const label = start ? translateUiText('From', locale) : translateUiText('To', locale);
    return <label>
      {label}
      <input key={value} type="number" inputMode="numeric" min={min} max={max} defaultValue={value}
        onFocus={event => event.currentTarget.select()}
        onKeyDown={event => {
          if (event.key === 'Escape') event.currentTarget.value = String(value);
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onBlur={({currentTarget: input}) => {
          const bound = Number.isFinite(input.valueAsNumber)
            ? Math.max(min, Math.min(max, Math.round(input.valueAsNumber))) : value;
          input.value = String(bound);
          if (bound === value) return;
          if (start) onChange(bound, Math.max(bound, to));
          else onChange(Math.min(from, bound), bound);
        }}
      />
    </label>;
  }
  return <div className={styles.range}>{field(true)}{field(false)}</div>;
}
