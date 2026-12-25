/** Warm only a small group of images used in the next visible example; the native components still render them. */
const warmed = new Map<string, Promise<void>>();
const LIMIT = 32;

export async function warmPreviewImages(paths: readonly (string | null | undefined)[]): Promise<void> {
  if (typeof window === 'undefined' || document.hidden) return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const local = [...new Set(paths.filter((path): path is string => !!path && path.startsWith('/') && !path.startsWith('//')))].slice(0, 8);
  await Promise.all(local.map(path => {
    const existing = warmed.get(path);
    if (existing) return existing;
    const promise = new Promise<void>(resolve => {
      const image = new Image();
      image.decoding = 'async';
      const finish = () => { window.clearTimeout(timer); image.onload = null; image.onerror = null; resolve(); };
      const timer = window.setTimeout(finish, 1_200);
      image.onload = () => void image.decode().catch(() => undefined).finally(finish);
      image.onerror = finish;
      image.src = path;
    });
    warmed.set(path, promise);
    while (warmed.size > LIMIT) warmed.delete(warmed.keys().next().value!);
    return promise;
  }));
}
