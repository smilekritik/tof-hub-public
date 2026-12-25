'use client';

import { useState, useEffect, useCallback, useRef, useContext } from 'react';
import type { SiteVersionStatusData } from './types';
import { VERSION_STATUS_STRINGS } from './strings';
import { compareSeedWithLiveGlobal, getSnapshotVersionStatusCached, getVersionStatusCached, _resetVersionStatusCache } from './loader';
import { VersionStatusSeedContext } from './provider';
import { createLocaleCopies } from '@tof-hub/i18n';

const DEFAULT_LOADING_STATE: SiteVersionStatusData = {
  state: 'loading',
  datasetVersion: null,
  globalVersion: null,
  isCurrent: null,
  updateAvailable: false,
  exportedAt: null,
  formattedExportDate: createLocaleCopies({ en: '—', ru: '—' }),
  sources: [],
  sourceBranch: createLocaleCopies({ en: '—', ru: '—' }),
  checkedAt: null,
  labels: VERSION_STATUS_STRINGS,
};

export function useVersionStatus(initialData?: Partial<SiteVersionStatusData>) {
  const serverSeed = useContext(VersionStatusSeedContext);
  const seed = initialData ? null : serverSeed;
  const [status, setStatus] = useState<SiteVersionStatusData>(() => {
    const resolved = initialData?.state ? initialData : seed;
    return resolved ? {...DEFAULT_LOADING_STATE, ...resolved, labels: VERSION_STATUS_STRINGS} : DEFAULT_LOADING_STATE;
  });

  const [isLoading, setIsLoading] = useState<boolean>(() => !seed && (!initialData?.state || initialData.state === 'loading'));
  const requestId = useRef(0);

  const load = useCallback(async (forceRefresh = false) => {
    const request = ++requestId.current;
    if (seed && !forceRefresh) {
      // The snapshot is resolved in SSR. No manifest request or loading flash
      // when only the separate live Global comparison is outstanding.
      setStatus({...seed, labels: VERSION_STATUS_STRINGS});
      const compared = await compareSeedWithLiveGlobal(seed);
      if (request === requestId.current) setStatus(compared);
      return;
    }
    setIsLoading(true);
    try {
      const snapshot = await getSnapshotVersionStatusCached();
      if (request !== requestId.current) return;
      setStatus(snapshot);
      const data = await getVersionStatusCached();
      if (request === requestId.current) setStatus(data);
    } catch {
      if (request === requestId.current) setStatus(previous => ({...previous, state: 'unavailable'}));
    } finally {
      if (request === requestId.current) setIsLoading(false);
    }
  }, [seed]);

  useEffect(() => {
    if (initialData?.state && initialData.state !== 'loading') return;
    void load();
    return () => { requestId.current++; };
  }, [load, initialData?.state]);

  const reload = useCallback(async () => {
    _resetVersionStatusCache();
    await load(true);
  }, [load]);

  return {
    status,
    isLoading,
    isCurrent: status.isCurrent,
    updateAvailable: status.updateAvailable,
    reload,
  };
}
