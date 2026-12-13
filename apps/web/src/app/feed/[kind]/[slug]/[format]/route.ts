import tx from "@locale/app/feed/[kind]/[slug]/[format]/route";
import { getSettingsCached, siteBaseUrl } from "@/server/cached";
import { renderFeed } from "@/server/feeds";
import { getCategoryBySlug, getTagBySlug, listFeedPosts } from "@/server/queries";

/**
 * Per-category / per-tag feeds: /feed/category/<slug>/{rss|atom|json}, /feed/tag/<slug>/{rss|atom|json}.
 * ISR like the site feed: regenerated only after a content change.
 */
export const dynamicParams = true;
export const dynamic = "force-static";
export async function generateStaticParams() {
  return [];
}

export async function GET(_req: Request, ctx: { params: Promise<{ kind: string; slug: string; format: string }> }) {
  const { kind, format } = await ctx.params;
  const slug = decodeURIComponent((await ctx.params).slug);
  if (!["category", "tag"].includes(kind) || !["rss", "atom", "json"].includes(format)) return new Response("Not found", { status: 404 });
  const term = kind === "category" ? await getCategoryBySlug(slug) : await getTagBySlug(slug);
  if (!term) return new Response("Not found", { status: 404 });
  const [s, base] = await Promise.all([getSettingsCached(), siteBaseUrl()]);
  const posts = await listFeedPosts(20, kind === "category" ? { categoryId: term.id } : { tagId: term.id });
  const label = kind === "category" ? tx.category(term.name) : tx.tag(term.name);
  return renderFeed(format as "rss" | "atom" | "json", { title: `${s.site.title} · ${label}`, description: s.site.description, base, selfPath: `/feed/${kind}/${encodeURIComponent(slug)}/${format}`, homePath: `/${kind}/${encodeURIComponent(slug)}` }, posts);
}
