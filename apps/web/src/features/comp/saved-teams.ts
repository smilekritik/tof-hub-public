import { accessLocalStore } from '@/lib/local-store';
import { restorePhotos, snapshotPhotos } from './custom-photos';
import type { SquadState } from './types';

export interface SavedTeam {
  name: string;
  updated: number;
  state: SquadState;
  photos?: Blob;
}

function teams<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return accessLocalStore('tof-hub-comp', 'teams', mode, run);
}

export const teamKey = (name: string) => name.trim().normalize().toLowerCase();

export async function listTeams(): Promise<SavedTeam[]> {
  const rows: SavedTeam[] = await teams('readonly', store => store.getAll());
  return rows.sort((a, b) => b.updated - a.updated);
}

export function snapshotTeam(name: string, state: SquadState): SavedTeam {
  const photos = snapshotPhotos(state);
  return {
    name: name.trim(), state, updated: Date.now(),
    // IndexedDB lists blob handles without reading every uploaded image into memory.
    photos: Object.keys(photos).length ? new Blob([JSON.stringify(photos)]) : undefined,
  };
}

export async function openTeam(team: SavedTeam) {
  const photos = team.photos ? JSON.parse(await team.photos.text()) : {};
  const state = structuredClone(team.state);
  restorePhotos(photos);
  return state;
}

// A rename and the removal of its old key commit together. Never silently replace
// a team created or edited in another tab after the list was loaded.
export async function writeTeam(previous: SavedTeam | null, next: SavedTeam | null) {
  await teams('readwrite', store => {
    const key = teamKey((previous ?? next)!.name);
    const request = store.get(key);
    request.onsuccess = () => {
      if (request.result?.updated !== previous?.updated) {
        store.transaction.abort();
        return;
      }
      if (!next) store.delete(key);
      else if (teamKey(next.name) === key) store.put(next, key);
      else {
        store.add(next, teamKey(next.name));
        store.delete(key);
      }
    };
    return request;
  });
}
