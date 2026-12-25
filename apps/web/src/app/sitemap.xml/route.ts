import { sitemapIndexResponse } from '@/lib/seo/sitemap';

export const dynamic = 'force-dynamic';

export function GET() {
  return sitemapIndexResponse();
}
