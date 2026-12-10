import { Logo, Tag } from "@inkframe/ui";
import { t } from "@/i18n/zh-Hant";
import { fmtDate, fmtTime, nowMs, pad2 } from "@/lib/format";
import type { PostListItem } from "@/server/queries";
import type { AllSettings } from "@/server/settings";
import { RelTime } from "./rel-time";

type Nav = { title: string; slug: string }[];

export function SiteHeader({ active, navPages = [] }: { active?: string; navPages?: Nav }) {
  const about = navPages.find((p) => p.slug === "about");
  return (
    <header className="site-h">
      <div className="wrap">
        <Logo as="a" href="/" />
        <nav className="site-nav" aria-label="主要導覽">
          <a href="/" className={active === "posts" ? "on" : undefined}>{t.site.nav.posts}</a>
          <span className="soon" title={t.site.soon}>{t.site.nav.works}</span>
          <span className="soon" title={t.site.soon}>{t.site.nav.photos}</span>
          <span className="soon" title={t.site.soon}>{t.site.nav.links}</span>
          {navPages.filter((p) => p.slug !== "about").map((p) => (
            <a key={p.slug} href={`/${p.slug}`} className={active === p.slug ? "on" : undefined}>{p.title}</a>
          ))}
          {about ? <a href="/about" className={active === "about" ? "on" : undefined}>{about.title}</a> : <span className="soon">{t.site.nav.about}</span>}
        </nav>
        <div className="search" aria-disabled title={t.site.soon}>
          <span>{t.site.searchPlaceholder}</span>
          <span className="mono">⌘K</span>
        </div>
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
          <a href="/rss.xml">RSS</a> · <a href="/atom.xml">Atom</a> · <a href="/feed.json">JSON</a> · © {new Date(at).getFullYear()} {settings.site.title}
        </span>
      </div>
    </footer>
  );
}

export function PostRows({ items, start = 1, tz }: { items: PostListItem[]; start?: number; tz: string }) {
  if (!items.length) return <div className="empty">{t.site.noPosts}</div>;
  return (
    <>
      {items.map((p, i) => (
        <article className="row" key={p.id}>
          <span className="n">{pad2(start + i)}</span>
          <div>
            <h3>
              <a href={`/posts/${p.slug}`}>{p.title}</a>
            </h3>
            {p.excerpt ? <p>{p.excerpt}</p> : null}
          </div>
          <div className="tags">
            {p.tags.slice(0, 3).map((tg) => (
              <Tag key={tg.slug} href={`/tag/${tg.slug}`}>{tg.name}</Tag>
            ))}
          </div>
          <div className="d">{fmtDate(p.publishedAt, "md", tz)}</div>
        </article>
      ))}
    </>
  );
}
