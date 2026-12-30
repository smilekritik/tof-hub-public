'use client';
import {useLayoutEffect} from 'react';
import {HintLayer} from '@tof-hub/ui';
import {useSiteHeaderInset} from './use-site-header-inset';

/** Share the same measured header edge with hints and modal overlays. */
export function SiteHints() {
  const inset = useSiteHeaderInset(true);
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (!inset) return;
    root.setProperty('--site-header-inset', `${inset}px`);
    return () => { root.removeProperty('--site-header-inset'); };
  }, [inset]);
  return <HintLayer viewportTopInset={inset}/>;
}
