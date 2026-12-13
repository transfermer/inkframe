import { LANG_TAG, OG_LOCALE } from "@/i18n/locale";
import tx from "@locale/app/(site)/posts/[slug]/page";
import { Tag } from "@inkframe/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CommentsIsland } from "@/components/comments/island";
import { SiteHeader } from "@/components/site";
import t from "@locale/common";
import { fmtDate } from "@/lib/format";
import { RenderHast } from "@/lib/mdx/render";
import { getNavPagesCached, getPublicPostCached, getSettingsCached, siteBaseUrl } from "@/server/cached";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

const abs = (base: string, u: string | null | undefined) => (!u ? undefined : u.startsWith("http") ? u : `${base}${u.startsWith("/") ? "" : "/m/"}${u}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug);
  const [post, s, base] = await Promise.all([getPublicPostCached(slug), getSettingsCached(), siteBaseUrl()]);
  if (!post) return { title: tx.postNotFound };
  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.excerpt || s.site.description;
  const url = `${base}/posts/${post.slug}`;
  // og:image: explicit > browser-generated card > cover
  const image = abs(base, post.ogImage || post.ogAuto || post.cover);
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: post.visibility === "unlisted" ? { index: false, follow: true } : undefined,
    openGraph: {
      type: "article", title, description, url, siteName: s.site.title, locale: OG_LOCALE,
      publishedTime: post.publishedAt ? new Date(post.publishedAt).toISOString() : undefined,
      modifiedTime: new Date(post.updatedAt).toISOString(),
      tags: post.tags.map((x) => x.name),
      images: image ? [{ url: image }] : undefined,
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export default async function PostPage({ params }: Props) {
  const slug = decodeURIComponent((await params).slug);
  const [post, settings, nav, base] = await Promise.all([getPublicPostCached(slug), getSettingsCached(), getNavPagesCached(), siteBaseUrl()]);
  if (!post) notFound();
  const tz = settings.site.timezone;
  const url = `${base}/posts/${post.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.seoDescription || post.excerpt || undefined,
    datePublished: post.publishedAt ? new Date(post.publishedAt).toISOString() : undefined,
    dateModified: new Date(post.updatedAt).toISOString(),
    mainEntityOfPage: url,
    url,
    image: abs(base, post.ogImage || post.ogAuto || post.cover),
    author: post.author ? { "@type": "Person", name: post.author, url: post.authorGithub ? `https://github.com/${post.authorGithub}` : undefined } : undefined,
    publisher: { "@type": "Organization", name: settings.site.title },
    keywords: post.tags.map((x) => x.name).join(", ") || undefined,
    inLanguage: LANG_TAG,
  };
  // Auto-excerpts come from the first paragraph: only show a lede when it adds something.
  const showLede = !!post.excerpt && !(post.hast ?? "").includes(JSON.stringify(post.excerpt.slice(0, 40)).slice(1, -1));
  const cover = post.cover ? (post.cover.startsWith("http") || post.cover.startsWith("/") ? post.cover : `/m/${post.cover}`) : null;
  return (
    <>
      <SiteHeader active="posts" navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <article>
          <header className="art-h g12">
            <div className="meta">
              <div>{fmtDate(post.publishedAt, "ymd", tz)}</div>
              <div>{t.site.readingTime(post.readingMinutes)}</div>
              {post.category ? <div><a href={`/category/${post.category.slug}`}>{post.category.name}</a></div> : null}
            </div>
            <h1>{post.title}</h1>
            {showLede ? <p className="lede">{post.excerpt}</p> : null}
            {post.tags.length ? (
              <div className="tags">
                {post.tags.map((x) => <Tag key={x.slug} href={`/tag/${x.slug}`}>{x.name}</Tag>)}
              </div>
            ) : null}
            {cover ? (
              <img className="cover" src={cover.startsWith("/m/") ? `${cover}?w=1920` : cover} alt="" />
            ) : null}
          </header>
          <div className="art-b g12">
            <aside>
              {post.author ? <div>{post.author}</div> : null}
              <div className="muted">{t.site.updated} {fmtDate(post.updatedAt, "ymd", tz)}</div>
            </aside>
            <div className="prose">
              <RenderHast hast={post.hast} />
            </div>
          </div>
        </article>
        <CommentsIsland postId={post.id} enabled={post.commentsEnabled && settings.comments.enabled} tz={tz} />
      </main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </>
  );
}
