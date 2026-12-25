import { sitemapSectionResponse } from '@/lib/seo/sitemap';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, {params}: {params: Promise<{section: string}>}) {
  return sitemapSectionResponse((await params).section);
}
