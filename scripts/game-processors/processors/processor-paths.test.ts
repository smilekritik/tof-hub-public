/* eslint-disable @typescript-eslint/no-require-imports -- node --test needs the .ts extension. */
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const fs: typeof import('node:fs') = require('node:fs');
const os: typeof import('node:os') = require('node:os');
const path: typeof import('node:path') = require('node:path');
const test: typeof import('node:test') = require('node:test');
import type { TestContext } from 'node:test';

const { resolveProjectRoot, resolveRawDir }: typeof import('./processor-paths') = require('./processor-paths.ts');

function fixture(t: TestContext): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-processor-paths-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('preserves equals signs, spaces and override precedence', t => {
  const root = fixture(t);
  const project = path.join(root, 'project=a=b');
  const raw = path.join(root, 'raw export=a=b');
  const args = ['--project-root-other=ignored', '--raw-dir-other=ignored',
    '--project-root=' + project, '--raw-dir=' + raw, '--raw-dir=ignored'];
  assert.equal(resolveProjectRoot(args, root), project);
  assert.equal(resolveRawDir(root, { args }), raw);
  assert.equal(resolveRawDir(root, { args: ['--raw-dir=relative=a=b'] }), path.resolve('relative=a=b'));
  assert.equal(resolveRawDir(root, { args: ['--raw-dir='] }), process.cwd());
});

test('finds the nearest package root and preserves the five-level search bound', t => {
  const root = fixture(t);
  const start = path.join(root, 'scripts', 'game-processors', 'processors');
  fs.mkdirSync(start, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  assert.equal(resolveProjectRoot([], start), root);
  const inner = path.dirname(start);
  fs.writeFileSync(path.join(inner, 'package.json'), '{}');
  assert.equal(resolveProjectRoot([], start), inner);

  const deep = path.join(inner, 'a', 'b', 'c', 'd', 'e');
  fs.mkdirSync(deep, { recursive: true });
  assert.equal(resolveProjectRoot([], deep), path.resolve(deep, '../..'));
});

test('uses the original default candidate order and fallback', t => {
  const project = path.join(fixture(t), 'project');
  fs.mkdirSync(project);
  const resolved = (relative: string) => path.join(project, relative);
  const options = { args: [] };
  const candidates = [
    'tof-fast-datamine/raw_exports',
    'raw_exports',
    '../temperary',
    'temperary',
    '../raw_exports',
  ];
  assert.equal(resolveRawDir(project, options), resolved('raw_exports'));
  for (const candidate of candidates.reverse()) {
    fs.mkdirSync(resolved(candidate), { recursive: true });
    assert.equal(resolveRawDir(project, options), resolved(candidate));
  }
});

test('honors caller-specific candidate order when multiple exports exist', t => {
  const project = path.join(fixture(t), 'project');
  const preferred = path.join(project, 'datamine-pipeline/raw_exports');
  const local = path.join(project, 'raw_exports');
  fs.mkdirSync(preferred, { recursive: true });
  fs.mkdirSync(local);
  assert.equal(resolveRawDir(project, { args: [], relativeCandidates: ['datamine-pipeline/raw_exports', 'raw_exports'] }), preferred);
  assert.equal(resolveRawDir(project, { args: [], relativeCandidates: ['raw_exports', 'datamine-pipeline/raw_exports'] }), local);
});

test('can prefer an export containing Hotta without changing ordinary lookup', t => {
  const project = fixture(t);
  const candidates = ['tof-fast-datamine/raw_exports/raw_exports', 'raw_exports'];
  const options = { args: [], relativeCandidates: candidates };
  const first = path.join(project, candidates[0]);
  const second = path.join(project, candidates[1]);
  fs.mkdirSync(first, { recursive: true });
  fs.mkdirSync(path.join(second, 'Hotta'), { recursive: true });
  assert.equal(resolveRawDir(project, options), first);
  assert.equal(resolveRawDir(project, { ...options, preferHotta: true }), second);
  fs.mkdirSync(path.join(first, 'Hotta'));
  assert.equal(resolveRawDir(project, { ...options, preferHotta: true }), first);
});
