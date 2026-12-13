import { OG_LOCALE } from "@/i18n/locale";
import tx from "@locale/app/(site)/page/[n]/page";
import { LinkButton } from "@inkframe/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostRows, SiteHeader } from "@/components/site";
import t from "@locale/common";
import { getNavPagesCached, getSettingsCached, siteBaseUrl } from "@/server/cached";
import { listPublishedPosts } from "@/server/queries";

const PER_PAGE = 10;

// Rendered on first request, cached until a Server Action revalidates. No build-time DB access.
export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ n: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { n } = await params;
  const s = await getSettingsCached();
  const base = await siteBaseUrl();
  const page = Number(n);
  return {
    title: page > 1 ? tx.page(s.site.title, page) : { absolute: s.site.title },
    description: s.site.description,
    alternates: {
      canonical: page > 1 ? `${base}/page/${page}` : `${base}/`,
      types: { "application/rss+xml": `${base}/rss.xml`, "application/atom+xml": `${base}/atom.xml`, "application/feed+json": `${base}/feed.json` },
    },
    openGraph: { type: "website", title: s.site.title, description: s.site.description, url: `${base}/`, siteName: s.site.title, locale: OG_LOCALE },
    twitter: { card: "summary", title: s.site.title, description: s.site.description },
  };
}

export default async function HomePage({ params }: Props) {
  const { n } = await params;
  const page = Number(n);
  if (!Number.isInteger(page) || page < 1 || page > 1000) notFound();
  const [settings, nav, list] = await Promise.all([
    getSettingsCached(),
    getNavPagesCached(),
    listPublishedPosts({ limit: PER_PAGE, offset: (page - 1) * PER_PAGE }),
  ]);
  if (page > 1 && !list.items.length) notFound();
  const pages = Math.max(1, Math.ceil(list.total / PER_PAGE));
  const now = new Date();
  const issue = settings.site.issue || `No. ${String(list.total).padStart(3, "0")}`;

  return (
    <>
      <SiteHeader active="posts" navPages={nav} nav={settings.nav} />
      <main className="wrap">
        {page === 1 ? (
          <section className="hero g12">
            <div className="idx mono">
              {issue}
              <br />
              {now.getFullYear()}—{String(now.getMonth() + 1).padStart(2, "0")}
            </div>
            <h1>{settings.site.heroTitle}</h1>
            <div className="meta">
              <p>{settings.site.heroIntro}</p>
              <LinkButton primary href="/rss.xml">{t.site.subscribeRss}</LinkButton>
            </div>
          </section>
        ) : null}
        <section className="g12 sec-grid">
          <div className="sec">
            <h2>{t.site.latest}</h2>
            <div className="mono muted" style={{ marginTop: 6 }}>{t.site.postsCount(list.total)}</div>
          </div>
          <div className="list">
            <PostRows items={list.items} start={(page - 1) * PER_PAGE + 1} tz={settings.site.timezone} />
            {pages > 1 ? (
              <nav className="pager mono">
                {page > 1 ? <a href={page === 2 ? "/" : `/page/${page - 1}`}>{t.site.prev}</a> : <span />}
                <span>{page} / {pages}</span>
                {page < pages ? <a href={`/page/${page + 1}`}>{t.site.next}</a> : <span />}
              </nav>
            ) : null}
          </div>
        </section>
        {/* 作品 (works) section: Phase 3 — hidden until GitHub sync lands. */}
      </main>
    </>
  );
}
