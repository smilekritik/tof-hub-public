import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({
  title: 'Wish tally',
  description:
    'Tower of Fantasy global wish tally and community statistics: 80/40 pity distribution chart, 50/50 win-rate analysis, and pull rates across all banners.',
  path: '/tools/wish/tally/',
  ogTitle: 'Tower of Fantasy Global Wish Tally & Pity Analytics',
  ogDescription:
    'Compare 5★ pity distributions and 50/50 win rates for weapon and matrix orders.',
});

export default function WishTallyLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
