import tx from "@locale/app/(site)/[slug]/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site";
import { fmtDate } from "@/lib/format";
import { RenderHast } from "@/lib/mdx/render";
import { BlocksView } from "@/components/blocks/view";
import { parseDoc } from "@/lib/blocks/types";
import { loadBlocksData } from "@/server/blocks";
import { getNavPagesCached, getPublicPageCached, getSettingsCached, siteBaseUrl } from "@/server/cached";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug);
  const [p, base] = await Promise.all([getPublicPageCached(slug), siteBaseUrl()]);
  if (!p) return { title: tx.pageNotFound };
  const description = p.seoDescription || p.excerpt || undefined;
  return {
    title: p.seoTitle || p.title,
    description,
    alternates: { canonical: `${base}/${p.slug}` },
    robots: p.visibility === "unlisted" ? { index: false } : undefined,
    openGraph: { type: "website", title: p.seoTitle || p.title, description, url: `${base}/${p.slug}` },
  };
}

export default async function StaticPage({ params }: Props) {
  const slug = decodeURIComponent((await params).slug);
  const [page, settings, nav] = await Promise.all([getPublicPageCached(slug), getSettingsCached(), getNavPagesCached()]);
  if (!page) notFound();
  if (page.type === "blocks") {
    // Page builder: data for dynamic blocks is read here, i.e. only when the page is (re)generated.
    const doc = parseDoc(page.source);
    const data = await loadBlocksData(doc);
    return (
      <>
        <SiteHeader active={page.slug} navPages={nav} nav={settings.nav} />
        <main className="wrap blk-page" data-page-type="blocks">
          <BlocksView doc={doc} data={data} tz={settings.site.timezone} />
        </main>
      </>
    );
  }
  return (
    <>
      <SiteHeader active={page.slug} navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <header className="art-h g12">
          <div className="meta"><div>{fmtDate(page.updatedAt, "ymd", settings.site.timezone)}</div></div>
          <h1>{page.title}</h1>
          {page.excerpt ? <p className="lede">{page.excerpt}</p> : null}
        </header>
        <div className="art-b g12">
          <aside />
          <div className="prose">
            <RenderHast hast={page.hast} />
          </div>
        </div>
      </main>
    </>
  );
}
