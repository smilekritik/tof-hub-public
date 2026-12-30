import {readFileSync, readdirSync} from 'node:fs';
import {collectReleases} from '../../apps/web/src/app/changelog/public-release-notes.ts';

const root = new URL('../../apps/web/src/app/changelog/published-notes/', import.meta.url);
const fragments = readdirSync(root).filter(name => name.endsWith('.json')).map(name => {
  try {
    return {name, data: JSON.parse(readFileSync(new URL(name, root), 'utf8'))};
  } catch (error) {
    throw new Error(`Invalid public changelog file: ${name}`, {cause: error});
  }
});
collectReleases(fragments, []);
console.log(`Public changelog: ${fragments.length} valid releases.`);
