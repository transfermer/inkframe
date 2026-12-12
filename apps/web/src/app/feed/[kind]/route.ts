import { esc, renderFeed } from "@/server/feeds";
import { getSettingsCached, siteBaseUrl } from "@/server/cached";
import { listAllPublicUrls, listFeedPosts } from "@/server/queries";

/**
 * /rss.xml /atom.xml /feed.json /sitemap.xml /robots.txt (rewritten to /feed/:format; the segment is [kind]).
 * Generated on first request after a content change, then served from the ISR cache.
 */
export const dynamicParams = true;
export const dynamic = "force-static";
export async function generateStaticParams() {
  return [];
}

const FORMATS = ["rss", "atom", "json", "sitemap", "robots"] as const;
type Format = (typeof FORMATS)[number];

export async function GET(_req: Request, ctx: { params: Promise<{ kind: string }> }) {
  // the segment is named [kind] because /feed/[kind]/[slug]/[format] shares this level (Next.js needs one name per level)
  const format = (await ctx.params).kind;
  if (!FORMATS.includes(format as Format)) return new Response("Not found", { status: 404 });
  const [s, base] = await Promise.all([getSettingsCached(), siteBaseUrl()]);
  const title = s.site.title;
  const desc = s.site.description;

  if (format === "robots") {
    return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /auth\nDisallow: /login\nDisallow: /setup\n\nSitemap: ${base}/sitemap.xml\n`, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (format === "sitemap") {
    const u = await listAllPublicUrls();
    const urls = [
      `<url><loc>${base}/</loc></url>`,
      ...u.posts.map((p) => `<url><loc>${esc(`${base}/posts/${encodeURIComponent(p.slug)}`)}</loc><lastmod>${new Date(p.updatedAt).toISOString()}</lastmod></url>`),
      ...u.pages.map((p) => `<url><loc>${esc(`${base}/${encodeURIComponent(p.slug)}`)}</loc><lastmod>${new Date(p.updatedAt).toISOString()}</lastmod></url>`),
      ...u.categories.map((c) => `<url><loc>${esc(`${base}/category/${encodeURIComponent(c.slug)}`)}</loc></url>`),
      ...u.tags.map((c) => `<url><loc>${esc(`${base}/tag/${encodeURIComponent(c.slug)}`)}</loc></url>`),
    ];
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, {
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    });
  }

  const posts = await listFeedPosts(20);
  const self = format === "json" ? "/feed.json" : format === "atom" ? "/atom.xml" : "/rss.xml";
  return renderFeed(format as "rss" | "atom" | "json", { title, description: desc, base, selfPath: self, homePath: "/" }, posts);
}
