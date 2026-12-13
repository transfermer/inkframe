import { LANG_TAG } from "@/i18n/locale";
import "server-only";
import type { Element, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { visit } from "unist-util-visit";

/** Shared RSS 2.0 / Atom / JSON Feed 1.1 renderers (site feed + per-category / per-tag feeds). */
export const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

/** Feed readers do not know our MDX tags: map them to plain HTML and absolutize media urls. */
export function hastToFeedHtml(json: string | null, base: string) {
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


export type FeedPost = { title: string; slug: string; excerpt: string | null; hast: string | null; publishedAt: number | null; updatedAt: number; author: string | null };
export type FeedMeta = { title: string; description: string; base: string; selfPath: string; homePath: string };

export function renderFeed(format: "rss" | "atom" | "json", m: FeedMeta, posts: FeedPost[]) {
  const { title, description: desc, base } = m;
  const link = (slug: string) => `${base}/posts/${encodeURIComponent(slug)}`;
  const self = `${base}${m.selfPath}`;
  const home = `${base}${m.homePath}`;
  const updated = new Date(Math.max(0, ...posts.map((p) => p.updatedAt))).toISOString();
  if (format === "json") {
    const body = {
      version: "https://jsonfeed.org/version/1.1",
      title, description: desc, home_page_url: home, feed_url: self, language: LANG_TAG,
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
      `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${LANG_TAG}"><title>${esc(title)}</title><subtitle>${esc(desc)}</subtitle>` +
        `<link href="${esc(self)}" rel="self"/><link href="${esc(home)}"/><id>${esc(home)}</id><updated>${updated}</updated>\n${entries}\n</feed>\n`,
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
      `<title>${esc(title)}</title><link>${esc(home)}</link><description>${esc(desc)}</description><language>${LANG_TAG}</language>` +
      `<atom:link href="${esc(self)}" rel="self" type="application/rss+xml"/><lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${items}\n</channel></rss>\n`,
    { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } },
  );
}
