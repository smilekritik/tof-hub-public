import { accessLocalStore } from './local-store';

/** User images stay on this device. Never persist a session-only blob URL or send the file to the server. */
const DATABASE='tof-hub-local-artwork';
const STORE='images';
const settingsKey=(key:string)=>`${DATABASE}:${key}:settings`;
let writes:Promise<unknown>=Promise.resolve();

function access<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return accessLocalStore(DATABASE, STORE, mode, run);
}

export async function loadLocalArtwork<T>(key:string):Promise<{file:Blob;settings:T}|null> {
  await writes.catch(()=>{});
  const file=await access('readonly',store=>store.get(key));
  const settings=localStorage.getItem(settingsKey(key));
  if(!(file instanceof Blob)||!settings)return null;
  return {file,settings:JSON.parse(settings) as T};
}

export function saveLocalArtworkSettings<T>(key:string,settings:T):void {
  localStorage.setItem(settingsKey(key),JSON.stringify(settings));
}

export function saveLocalArtwork<T>(key:string,file:Blob,settings:T):Promise<void> {
  const next=writes.catch(()=>{}).then(async()=>{
    await access('readwrite',store=>store.put(file,key));
    saveLocalArtworkSettings(key,settings);
  });
  writes=next;
  return next;
}

export async function removeLocalArtwork(key:string):Promise<void> {
  localStorage.removeItem(settingsKey(key));
  const next=writes.catch(()=>{}).then(async()=>{await access('readwrite',store=>store.delete(key));localStorage.removeItem(settingsKey(key));});
  writes=next;
  return next;
}
