import type { WishBannerDto } from '@tof-hub/game-domain';
import { loadServerGameData } from '@/lib/game-data-server';
import { WishTallyView } from './tally-view';

export default async function WishTallyPage() {
  const catalog = await loadServerGameData<WishBannerDto[] | null>('', 'runtime/wish-banners', { throwOnNotFound: false });
  const artwork = Object.fromEntries((catalog ?? []).map(({ id, assets }) => [
    id, { icon: assets.icon, splash: assets.splash },
  ]));
  return <WishTallyView artwork={artwork} />;
}
