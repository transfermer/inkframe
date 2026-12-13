import tx from "@locale/components/site";
import { Logo } from "@inkframe/ui";
import t from "@locale/common";
import { fmtDate, fmtTime, nowMs } from "@/lib/format";
import { DEFAULT_SETTINGS, type AllSettings, type NavSettings } from "@/server/settings";
import { SearchLauncher } from "./search/launcher";
import { RelTime } from "./rel-time";

type Nav = { title: string; slug: string }[];

export function SiteHeader({ active, navPages = [], nav }: { active?: string; navPages?: Nav; nav?: NavSettings }) {
  const about = navPages.find((p) => p.slug === "about");
  const n = nav ?? DEFAULT_SETTINGS.nav;
  return (
    <header className="site-h">
      <div className="wrap">
        <Logo as="a" href="/" />
        <nav className="site-nav" aria-label={tx.mainNavigation}>
          <a href="/" className={active === "posts" ? "on" : undefined}>{t.site.nav.posts}</a>
          {n.works ? <a href="/works" className={active === "works" ? "on" : undefined}>{t.site.nav.works}</a> : null}
          {n.photos ? <a href="/photos" className={active === "photos" ? "on" : undefined}>{t.site.nav.photos}</a> : null}
          {n.links ? <a href="/links" className={active === "links" ? "on" : undefined}>{t.site.nav.links}</a> : null}
          {navPages.filter((p) => p.slug !== "about").map((p) => (
            <a key={p.slug} href={`/${p.slug}`} className={active === p.slug ? "on" : undefined}>{p.title}</a>
          ))}
          {about ? <a href="/about" className={active === "about" ? "on" : undefined}>{about.title}</a> : null}
        </nav>
        {n.search ? <SearchLauncher label={t.site.searchPlaceholder} /> : <span />}
      </div>
    </header>
  );
}

export function SiteFooter({ settings }: { settings: AllSettings }) {
  const at = nowMs();
  return (
    <footer className="site-f">
      <div className="wrap">
        <span>
          <span className="dot" />
          {t.site.statusOk} · {t.site.generated} <RelTime at={at} fallback={`${fmtDate(at, "ymd", settings.site.timezone)} ${fmtTime(at, settings.site.timezone)}`} />
        </span>
        <span>
          <a href="/rss.xml">RSS</a> · <a href="/atom.xml">Atom</a> · <a href="/feed.json">JSON</a>{settings.nav.subscribe ? <> · <a href="/subscribe">{tx.subscribe}</a></> : null} · © {new Date(at).getFullYear()} {settings.site.title}
        </span>
      </div>
    </footer>
  );
}


export { PostRows } from "./post-rows";
