import {generatePageMetadata} from '@/lib/seo/server';
import { MainHubView } from '@/features/main-hub';
import { loadServerGameData } from '@/lib/game-data-server';
import type { MainHubArt } from '@/features/main-hub/main-hub-view';

export async function generateMetadata() { return generatePageMetadata('/'); }

export default async function HomePage() {
  const art = await loadServerGameData<MainHubArt | null>('', 'main-hub', {throwOnNotFound: false});
  return <MainHubView art={art} />;
}
