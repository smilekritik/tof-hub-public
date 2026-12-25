import {expect,type APIRequestContext} from '@playwright/test';

export async function readCanonicalSitemaps(request:APIRequestContext) {
  const response=await request.get('/sitemap.xml',{maxRedirects:0});
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/xml');
  const index=await response.text();
  expect(index).toContain('<sitemapindex');
  const children=[...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>new URL(match[1]));
  expect(children.length).toBeGreaterThan(0);
  const xml=await Promise.all(children.map(async child=>{
    expect(child.pathname).toMatch(/^\/sitemap\/(?:core|info|items|datamine)\.xml$/);
    const result=await request.get(child.pathname,{maxRedirects:0});
    expect(result.status()).toBe(200);
    expect(result.headers()['content-type']).toContain('application/xml');
    const body=await result.text();
    expect(body).toContain('<urlset');
    return body;
  }));
  const locs=xml.flatMap(body=>[...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]));
  expect(new Set(locs).size).toBe(locs.length);
  return xml.join('');
}
