import {generatePageMetadata} from '@/lib/seo/server';
import { ChangelogView } from './changelog-view';
import {publishedReleases} from './collect-published-notes';

export async function generateMetadata() { return generatePageMetadata('/changelog/'); }

export default function ChangelogPage() {
  return <ChangelogView releases={publishedReleases} />;
}
