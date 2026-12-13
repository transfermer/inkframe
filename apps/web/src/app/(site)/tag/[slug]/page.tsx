import tx from "@locale/app/(site)/tag/[slug]/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostRows, SiteHeader } from "@/components/site";
import t from "@locale/common";
import { getNavPagesCached, getSettingsCached, siteBaseUrl } from "@/server/cached";
import { getTagBySlug, listPublishedPosts } from "@/server/queries";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug);
  const [c, base] = await Promise.all([getTagBySlug(slug), siteBaseUrl()]);
  if (!c) return { title: tx.tagNotFound };
  return { title: tx.text(t.site.tag, c.name), alternates: { canonical: `${base}/tag/${c.slug}`, types: { "application/rss+xml": `${base}/feed/tag/${c.slug}/rss`, "application/feed+json": `${base}/feed/tag/${c.slug}/json` } } };
}

export default async function TagPage({ params }: Props) {
  const slug = decodeURIComponent((await params).slug);
  const c = await getTagBySlug(slug);
  if (!c) notFound();
  const [settings, nav, list] = await Promise.all([getSettingsCached(), getNavPagesCached(), listPublishedPosts({ limit: 100, tagId: c.id })]);
  return (
    <>
      <SiteHeader active="posts" navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <section className="g12 sec-grid">
          <div className="sec">
            <h2>{t.site.tag}</h2>
            <div className="mono muted" style={{ marginTop: 6 }}>{t.site.postsCount(list.total)}</div>
            <div className="mono muted term-feeds" style={{ marginTop: 10 }}><a href={`/feed/tag/${encodeURIComponent(c.slug)}/rss`}>RSS</a> · <a href={`/feed/tag/${encodeURIComponent(c.slug)}/json`}>JSON</a></div>
          </div>
          <div className="list">
            <div className="row" style={{ gridTemplateColumns: "1fr" }}>
              <h3 style={{ fontSize: 44, fontWeight: 900 }}>{c.name}</h3>
              
            </div>
            <PostRows items={list.items} tz={settings.site.timezone} />
          </div>
        </section>
      </main>
    </>
  );
}
