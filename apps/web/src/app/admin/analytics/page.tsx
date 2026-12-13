import { LANG_TAG } from "@/i18n/locale";
import tx from "@locale/app/admin/analytics/page";
import { inArray } from "drizzle-orm";
import { AnalyticsChart } from "@/components/admin/analytics-chart";
import { AnalyticsSettingsForm } from "@/components/admin/analytics-settings";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { nowMs } from "@/lib/format";
import { can } from "@/lib/rbac";
import { addDays, analyticsReport, dayKey, daysBetween, totalsFor } from "@/server/analytics";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { posts } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PRESETS = [7, 30, 90, 365];
const DEVICE: Record<string, string> = { desktop: tx.desktop, mobile: tx.mobile, tablet: tx.tablet };

function regionName(code: string) {
  if (code === "XX") return tx.unknown;
  try {
    return new Intl.DisplayNames([LANG_TAG], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function delta(cur: number, prev: number) {
  if (!prev) return cur ? tx.new : "±0%";
  const p = Math.round(((cur - prev) / prev) * 100);
  return `${p >= 0 ? "+" : ""}${p}%`;
}

function BarTable({ rows, head, testid }: { rows: { label: React.ReactNode; views: number; uniques: number; key: string }[]; head: string; testid: string }) {
  const max = Math.max(1, ...rows.map((r) => r.views));
  return (
    <table className="tbl an-tbl" data-testid={testid}>
      <thead><tr><th>{head}</th><th style={{ textAlign: "right" }}>{tx.views}</th><th style={{ textAlign: "right" }}>{tx.unique}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} data-key={r.key}>
            <td className="an-bar"><i className="fill" style={{ width: `${(r.views / max) * 100}%` }} /><span>{r.label}</span></td>
            <td className="n">{r.views}</td>
            <td className="n">{r.uniques}</td>
          </tr>
        ))}
        {!rows.length ? <tr><td colSpan={3} className="muted">{tx.noDataPeriod}</td></tr> : null}
      </tbody>
    </table>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const user = await requireUserPage();
  if (!can(user.role, "analytics.view")) return <div className="adm-body"><div className="err">{tx.permissionDeniedAnalyticsLimited}</div></div>;
  const sp = await searchParams;
  const settings = await getSettings();
  const tz = settings.site.timezone;
  const today = dayKey(nowMs(), tz);
  let from: string;
  let to: string;
  let preset: number | null = null;
  if (sp.from && sp.to && DAY.test(sp.from) && DAY.test(sp.to) && sp.from <= sp.to) {
    to = sp.to > today ? today : sp.to;
    from = daysBetween(sp.from, to) > 399 ? addDays(to, -399) : sp.from;
  } else {
    preset = PRESETS.includes(Number(sp.range)) ? Number(sp.range) : 30;
    to = today;
    from = addDays(today, -(preset - 1));
  }
  const span = daysBetween(from, to) + 1;
  const prev = { from: addDays(from, -span), to: addDays(from, -1) };
  const [rep, before] = await Promise.all([analyticsReport({ from, to }), totalsFor(prev)]);
  const slugs = rep.paths.map((p) => p.path.match(/^\/posts\/(.+)$/)?.[1]).filter((s): s is string => !!s);
  const titles = slugs.length ? await (await getDb()).select({ slug: posts.slug, title: posts.title }).from(posts).where(inArray(posts.slug, slugs)).all() : [];
  const titleOf = new Map(titles.map((x) => [`/posts/${x.slug}`, x.title]));
  const pathLabel = (p: string) => (
    <>
      <a href={p} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>{titleOf.get(p) ?? (p === "/" ? tx.home : p)}</a>
      {titleOf.has(p) || p === "/" ? <span className="mono muted" style={{ marginLeft: 6 }}>{p}</span> : null}
    </>
  );
  return (
    <>
      <Top crumb={`${t.admin.groups.system} / ${t.admin.nav.analytics}`}>
        <span className="mono muted">{from} {tx.text(to)} {tz}</span>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.analytics}</h1>
        {!settings.analytics.enabled ? <div className="warn" role="status" style={{ marginBottom: 16 }}>{tx.analyticsOffSiteSends}</div> : null}
        <div className="an-range">
          <div className="seg" data-testid="an-presets">
            {PRESETS.map((n) => <a key={n} href={`/admin/analytics?range=${n}`} className={preset === n ? "on" : undefined}>{n === 365 ? tx.n1Year : tx.days(n)}</a>)}
          </div>
          <form method="get" action="/admin/analytics">
            <input type="date" name="from" defaultValue={from} max={today} aria-label={tx.startDate} />
            <span className="mono">{tx.text2}</span>
            <input type="date" name="to" defaultValue={to} max={today} aria-label={tx.endDate} />
            <button className="btn sm" type="submit">{tx.apply}</button>
          </form>
        </div>
        <div className="stats">
          <div className="stat" data-testid="an-views"><div className="v">{rep.views}</div><div className="k">{tx.views}<span className="an-delta">{delta(rep.views, before.views)}</span></div></div>
          <div className="stat" data-testid="an-uniques"><div className="v">{rep.uniques}</div><div className="k">{tx.uniqueVisitorsDailySum}<span className="an-delta">{delta(rep.uniques, before.uniques)}</span></div></div>
          <div className="stat"><div className="v">{rep.uniques ? (rep.views / rep.uniques).toFixed(1) : "0"}</div><div className="k">{tx.pagesPerVisitor}</div></div>
          <div className="stat"><div className="v">{rep.views ? Math.round((rep.direct / rep.views) * 100) : 0}%</div><div className="k">{tx.direct}</div></div>
        </div>
        <AnalyticsChart days={rep.days} />
        <div className="an-grid">
          <section>
            <h2>{tx.topPages}</h2>
            <BarTable testid="an-paths" head={tx.page} rows={rep.paths.map((p) => ({ key: p.path, label: pathLabel(p.path), views: p.views, uniques: p.uniques }))} />
          </section>
          <section>
            <h2>{tx.referrers}</h2>
            <BarTable testid="an-refs" head={tx.source} rows={[...rep.referrers.map((r) => ({ key: r.key, label: r.key, views: r.views, uniques: r.uniques })), ...(rep.direct ? [{ key: "(direct)", label: <span className="muted">{tx.directNotProvided}</span>, views: rep.direct, uniques: 0 }] : [])]} />
          </section>
          <section>
            <h2>{tx.countriesRegions}</h2>
            <BarTable testid="an-countries" head={tx.country} rows={rep.countries.slice(0, 20).map((c) => ({ key: c.key, label: <>{regionName(c.key)} <span className="mono muted">{c.key}</span></>, views: c.views, uniques: c.uniques }))} />
          </section>
          <section>
            <h2>{tx.devicesBrowsers}</h2>
            <BarTable testid="an-devices" head={tx.device} rows={rep.devices.map((d) => ({ key: d.key, label: DEVICE[d.key] ?? d.key, views: d.views, uniques: d.uniques }))} />
            <div style={{ height: 16 }} />
            <BarTable testid="an-browsers" head={tx.browser} rows={rep.browsers.map((d) => ({ key: d.key, label: d.key, views: d.views, uniques: d.uniques }))} />
          </section>
        </div>
        <div className="an-grid">
          <section>
            <h2>{tx.analyticsSettings}</h2>
            {can(user.role, "settings.manage") ? <AnalyticsSettingsForm initial={settings.analytics} /> : <p className="muted">{tx.onlyAdminsSettingsPermission}</p>}
          </section>
          <section>
            <h2>{tx.howWorks}</h2>
            <div className="box" style={{ padding: 16 }}>
              <p className="help" style={{ margin: 0 }}>
                {tx.readerPagesStayStatically(tz)}
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
