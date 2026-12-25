'use client';

import { createContext, type ReactNode } from 'react';
import type { SiteVersionStatusSeed } from './types';

export const VersionStatusSeedContext = createContext<SiteVersionStatusSeed | null>(null);

export function VersionStatusProvider({ seed, children }: { seed: SiteVersionStatusSeed; children: ReactNode }) {
  return <VersionStatusSeedContext.Provider value={seed}>{children}</VersionStatusSeedContext.Provider>;
}
