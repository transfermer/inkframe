import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site";
import { getNavPagesCached, getSettingsCached, siteBaseUrl } from "@/server/cached";
import { listPublicLinks } from "@/server/links";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata(): Promise<Metadata> {
  const base = await siteBaseUrl();
  return { title: "友鏈", alternates: { canonical: `${base}/links` } };
}

/** /links — ISR; regenerated only when a link is edited or a health check changes a visible status. */
export default async function LinksPage({ params }: { params: Promise<{ v: string }> }) {
  if ((await params).v !== "index") notFound();
  const [settings, nav, links] = await Promise.all([getSettingsCached(), getNavPagesCached(), getSettingsCached().then((s) => listPublicLinks(s.links.hideDown))]);
  const groups = [...new Set(links.map((l) => l.groupName))];
  return (
    <>
      <SiteHeader active="links" navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <header className="sec-h">
          <div className="idx mono">LINKS · {links.length}</div>
          <h1>友鏈</h1>
          <p className="muted">朋友們的網站。每小時自動檢查連線，長時間無法連線的網站會標示為「失聯」。</p>
        </header>
        {groups.map((g) => (
          <section key={g || "_"} className="links-sec">
            {g ? <h2 className="mono">{g}</h2> : null}
            <div className="links-grid">
              {links.filter((l) => l.groupName === g).map((l) => (
                <a key={l.id} className={`link-card${l.status === "down" ? " down" : ""}`} href={l.url} target="_blank" rel="noopener" data-status={l.status}>
                  {l.avatar ? <img src={l.avatar} alt="" width={48} height={48} loading="lazy" /> : <span className="link-av big">{l.name.slice(0, 1)}</span>}
                  <div>
                    <b>{l.name}</b>
                    {l.description ? <p>{l.description}</p> : null}
                    {l.status === "down" ? <span className="mono muted link-down">失聯</span> : null}
                  </div>
                </a>
              ))}
            </div>
          </section>
        ))}
        {!links.length ? <div className="empty">還沒有友鏈。</div> : null}
      </main>
    </>
  );
}
