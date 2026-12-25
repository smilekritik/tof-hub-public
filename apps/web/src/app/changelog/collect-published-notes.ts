import {CHANGELOG_DATA} from './changelog-data';
import {collectReleases} from './public-release-notes';

// Both Next dev and production use webpack. Bundle only reviewed note files in this checkout.
declare const require: {context(dir: string, recursive: false, pattern: RegExp): {keys(): string[]; (key: string): unknown}};
const notes = require.context('./published-notes', false, /\.json$/);
export const publishedReleases = collectReleases(
  notes.keys().map(key => ({name: key.slice(2), data: notes(key)})), CHANGELOG_DATA,
);
