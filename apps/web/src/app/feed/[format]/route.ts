import type { Element, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { visit } from "unist-util-visit";
import { getSettingsCached, siteBaseUrl } from "@/server/cached";
import { listAllPublicUrls, listFeedPosts } from "@/server/queries";

/**
 * /rss.xml /atom.xml /feed.json /sitemap.xml /robots.txt (rewritten to /feed/:format).
 * Generated on first request after a content change, then served from the ISR cache.
 */
export const dynamicParams = true;
export const dynamic = "force-static";
export async function generateStaticParams() {
  return [];
}

const FORMATS = ["rss", "atom", "json", "sitemap", "robots"] as const;
type Format = (typeof FORMATS)[number];

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

/** Feed readers do not know our MDX tags: map them to plain HTML and absolutize media urls. */
function hastToFeedHtml(json: string | null, base: string) {
  if (!json) return "";
  try {
    const tree = JSON.parse(json) as Root;
    visit(tree, "element", (el: Element) => {
      if (el.tagName.startsWith("mdx-")) {
        const p = el.properties ?? {};
        if (el.tagName === "mdx-figure" && p.src) {
          el.tagName = "figure";
          el.children = [
            { type: "element", tagName: "img", properties: { src: String(p.src), alt: String(p.alt ?? "") }, children: [] },
            ...(p.caption ? [{ type: "element" as const, tagName: "figcaption", properties: {}, children: [{ type: "text" as const, value: String(p.caption) }] }] : []),
          ];
        } else if (el.tagName === "mdx-github-repo" && p.repo) {
          el.tagName = "p";
          el.children = [{ type: "element", tagName: "a", properties: { href: `https://github.com/${p.repo}` }, children: [{ type: "text", value: String(p.repo) }] }];
        } else {
          el.tagName = "blockquote";
        }
        el.properties = el.tagName === "figure" || el.tagName === "p" || el.tagName === "blockquote" ? {} : el.properties;
      }
      for (const k of ["src", "href"] as const) {
        const v = el.properties?.[k];
        if (typeof v === "string" && v.startsWith("/")) el.properties![k] = base + v;
      }
    });
    return toHtml(tree);
  } catch {
    return "";
  }
}

export async function GET(_req: Request, ctx: { params: Promise<{ format: string }> }) {
  const { format } = await ctx.params;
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
  const updated = new Date(Math.max(0, ...posts.map((p) => p.updatedAt))).toISOString();
  const link = (slug: string) => `${base}/posts/${encodeURIComponent(slug)}`;

  if (format === "json") {
    const body = {
      version: "https://jsonfeed.org/version/1.1",
      title, description: desc, home_page_url: `${base}/`, feed_url: `${base}/feed.json`, language: "zh-Hant",
      items: posts.map((p) => ({
        id: link(p.slug), url: link(p.slug), title: p.title, summary: p.excerpt ?? undefined,
        content_html: hastToFeedHtml(p.hast, base),
        date_published: p.publishedAt ? new Date(p.publishedAt).toISOString() : undefined,
        date_modified: new Date(p.updatedAt).toISOString(),
        authors: p.author ? [{ name: p.author }] : undefined,
      })),
    };
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/feed+json; charset=utf-8" } });
  }

  if (format === "atom") {
    const entries = posts
      .map(
        (p) => `<entry><title>${esc(p.title)}</title><link href="${esc(link(p.slug))}"/><id>${esc(link(p.slug))}</id>` +
          `<published>${new Date(p.publishedAt ?? p.updatedAt).toISOString()}</published><updated>${new Date(p.updatedAt).toISOString()}</updated>` +
          (p.author ? `<author><name>${esc(p.author)}</name></author>` : "") +
          `<summary>${esc(p.excerpt ?? "")}</summary><content type="html">${esc(hastToFeedHtml(p.hast, base))}</content></entry>`,
      )
      .join("\n");
    return new Response(
      `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="zh-Hant"><title>${esc(title)}</title><subtitle>${esc(desc)}</subtitle>` +
        `<link href="${base}/atom.xml" rel="self"/><link href="${base}/"/><id>${base}/</id><updated>${updated}</updated>\n${entries}\n</feed>\n`,
      { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } },
    );
  }

  const items = posts
    .map(
      (p) => `<item><title>${esc(p.title)}</title><link>${esc(link(p.slug))}</link><guid isPermaLink="true">${esc(link(p.slug))}</guid>` +
        `<pubDate>${new Date(p.publishedAt ?? p.updatedAt).toUTCString()}</pubDate><description>${esc(p.excerpt ?? "")}</description>` +
        `<content:encoded><![CDATA[${hastToFeedHtml(p.hast, base).replace(/]]>/g, "]]]]><![CDATA[>")}]]></content:encoded></item>`,
    )
    .join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom"><channel>` +
      `<title>${esc(title)}</title><link>${base}/</link><description>${esc(desc)}</description><language>zh-Hant</language>` +
      `<atom:link href="${base}/rss.xml" rel="self" type="application/rss+xml"/><lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${items}\n</channel></rss>\n`,
    { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } },
  );
}
