import tx from "@locale/app/(site)/works/[slug]/page";
import { Tag } from "@inkframe/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site";
import { PlainText, RepoCard, WorkCard } from "@/components/works";
import { getNavPagesCached, getSettingsCached, siteBaseUrl } from "@/server/cached";
import { getPublicWork, listPublicWorks } from "@/server/works";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug);
  const base = await siteBaseUrl();
  if (slug === "index") return { title: tx.works, alternates: { canonical: `${base}/works` } };
  const w = await getPublicWork(slug);
  if (!w) return { title: tx.workNotFound };
  return { title: w.title, description: w.summary ?? undefined, alternates: { canonical: `${base}/works/${w.slug}` }, openGraph: { title: w.title, description: w.summary ?? undefined, images: w.cover ? [w.cover.startsWith("/") ? `${base}${w.cover}` : w.cover] : undefined } };
}

/** /works (slug "index") and /works/:slug — ISR, regenerated on edit or when GitHub values change. */
export default async function WorksPage({ params }: Props) {
  const slug = decodeURIComponent((await params).slug);
  const [settings, nav] = await Promise.all([getSettingsCached(), getNavPagesCached()]);
  const tz = settings.site.timezone;
  if (slug === "index") {
    const list = await listPublicWorks();
    return (
      <>
        <SiteHeader active="works" navPages={nav} nav={settings.nav} />
        <main className="wrap">
          <header className="sec-h">
            <div className="idx mono">WORKS · {list.length}</div>
            <h1>{tx.works}</h1>
            <p className="muted">{tx.thingsIveMadeProjects}</p>
          </header>
          <div className="works-grid">{list.map((w) => <WorkCard key={w.id} w={w} />)}</div>
          {!list.length ? <div className="empty">{tx.noWorksYet}</div> : null}
        </main>
      </>
    );
  }
  const w = await getPublicWork(slug);
  if (!w) notFound();
  return (
    <>
      <SiteHeader active="works" navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <header className="art-h g12">
          <div className="meta"><div><a href="/works">{tx.works2}</a></div><div>{w.year ?? ""}</div></div>
          <h1>{w.title}</h1>
          {w.summary ? <p className="lede">{w.summary}</p> : null}
          <div className="tags">{w.tags.map((t) => <Tag key={t}>{t}</Tag>)}</div>
        </header>
        <div className="art-b g12">
          <aside>
            {w.repo ? <RepoCard repo={w.repo} data={w.repoData} tz={tz} /> : null}
            {w.links.length ? (
              <div className="work-links">
                {w.links.map((l) => <a key={l.url} className="btn sm" href={l.url} target="_blank" rel="noopener">{l.label || tx.links2} ↗</a>)}
              </div>
            ) : null}
          </aside>
          <div className="prose">
            {w.cover ? <img className="cover" src={w.cover} alt="" /> : null}
            {w.description ? <PlainText text={w.description} /> : null}
          </div>
        </div>
      </main>
    </>
  );
}
