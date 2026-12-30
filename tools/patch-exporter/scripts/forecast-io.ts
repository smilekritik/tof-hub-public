import fs from 'node:fs';
import path from 'node:path';

const origin = 'https://tof-hub-ocsambf5xq-df.a.run.app';
const dataset = /^\/game-data\/(?:zh-CN\/(?:oow|seq|fce|oow\/seasons\/s\d+)\.json|handbook\/team-raids\.json)$/;
const picture = /^\/game-assets\/webp\/Hotta\/Content\/Resources\/(?:UI|Icon)\/(?:[\w-]+\/)+[\w.-]+\.webp$/;
export function cnBudget(ms = 30_000) {
  const end = performance.now() + ms;
  const signal = AbortSignal.timeout(ms);
  return {
    signal, remaining: () => signal.aborted ? 0 : Math.max(0, Math.floor(end - performance.now())),
    pictures: new Map<string, Promise<void>>(),
  };
}
export type CnBudget = ReturnType<typeof cnBudget>;
export const read = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
export function save(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = file + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(value) + '\n');
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, {force: true});
  }
}

export async function fetchCn(file: string, signal: AbortSignal) {
  if (file.length > 512 || /[\r\n]/.test(file) || (!dataset.test(file) && !picture.test(file))) {
    throw Error('Unexpected CN resource');
  }
  signal.throwIfAborted();
  const response = await fetch(origin + file, {signal, redirect: 'error'});
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw Error('CN HTTP ' + response.status);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw Error('Oversized CN response');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function download(file: string, signal: AbortSignal, folder: 'zh-CN' | 'handbook' = 'zh-CN') {
  const bytes = await fetchCn('/game-data/' + folder + '/' + file, signal);
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes), (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw Error('Invalid CN field');
    return value;
  }) as unknown;
}
