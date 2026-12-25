import fs from 'node:fs';
import path from 'node:path';

const defaultRawDirectories = [
  'tof-fast-datamine/raw_exports',
  'raw_exports',
  '../temperary',
  'temperary',
  '../raw_exports',
];

function pathArgument(args: readonly string[], prefix: string): string | undefined {
  const arg = args.find(value => value.startsWith(prefix));
  return arg === undefined ? undefined : path.resolve(arg.slice(prefix.length));
}

export function resolveProjectRoot(
  args: readonly string[] = process.argv,
  startDir = __dirname,
): string {
  const override = pathArgument(args, '--project-root=');
  if (override !== undefined) return override;
  let current = startDir;
  for (let depth = 0; depth < 5; depth++) {
    if (fs.existsSync(path.join(current, 'package.json'))) return current;
    current = path.resolve(current, '..');
  }
  return path.resolve(startDir, '../..');
}

type RawDirectoryOptions = {
  args?: readonly string[];
  relativeCandidates?: readonly string[];
  preferHotta?: boolean;
};

export function resolveRawDir(projectRoot: string, {
  args = process.argv,
  relativeCandidates = defaultRawDirectories,
  preferHotta = false,
}: RawDirectoryOptions = {}): string {
  const override = pathArgument(args, '--raw-dir=');
  if (override !== undefined) return override;

  const candidates = relativeCandidates.map(candidate => path.join(projectRoot, candidate));
  // Simulacra checks nested legacy exports for Hotta before accepting another existing path.
  if (preferHotta) {
    const withHotta = candidates.find(candidate =>
      fs.existsSync(candidate) && fs.existsSync(path.join(candidate, 'Hotta')));
    if (withHotta) return withHotta;
  }
  return candidates.find(candidate => fs.existsSync(candidate)) ?? path.join(projectRoot, 'raw_exports');
}
