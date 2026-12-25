import {generatePageMetadata} from '@/lib/seo/server';
import { MainHubView } from '@/features/main-hub';
import { loadServerGameData } from '@/lib/game-data-server';
import type { MainHubArt } from '@/features/main-hub/main-hub-view';
import { loadVersionTrackerSeed } from '@/features/main-hub/version-tracker.server';

export async function generateMetadata() { return generatePageMetadata('/'); }

export default async function HomePage() {
  const [art, tracker] = await Promise.all([loadServerGameData<MainHubArt | null>('', 'main-hub', {throwOnNotFound: false}), loadVersionTrackerSeed()]);
  return <MainHubView art={art} tracker={tracker} />;
}
