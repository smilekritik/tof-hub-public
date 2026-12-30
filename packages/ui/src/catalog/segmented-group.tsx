'use client';

import React, { useLayoutEffect, useRef } from 'react';

// Keep the buttons and their keyboard semantics intact. Labels can have different
// widths, and a translated option may wrap onto another line on mobile.
export function SegmentedGroup({children, className = '', ...props}: React.ComponentPropsWithoutRef<'div'>) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    // The Info and Simulacra embedded controls already slide their own ::before.
    if (group.matches('.sim-mode-toggle') && group.closest('.info-ui, .simulacra-main')) return;
    const options = group.querySelectorAll<HTMLButtonElement>(':scope > button');
    const selected = [...options].filter(button => button.matches('[aria-pressed="true"], [aria-checked="true"]'));
    const active = selected[0];
    if (!active || selected.length !== 1) {
      delete group.dataset.sliding;
      return;
    }
    const align = () => {
      if (!active.offsetWidth) return;
      group.style.setProperty('--segment-x', active.offsetLeft + 'px');
      group.style.setProperty('--segment-y', active.offsetTop + 'px');
      group.style.setProperty('--segment-width', active.offsetWidth + 'px');
      group.style.setProperty('--segment-height', active.offsetHeight + 'px');
      group.dataset.sliding = '';
    };
    align();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(align);
    observer.observe(group);
    options.forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [children]);

  return <div {...props} className={('sim-segments ' + className).trim()} ref={ref}>{children}</div>;
}
