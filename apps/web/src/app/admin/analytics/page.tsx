import { inArray } from "drizzle-orm";
import { AnalyticsChart } from "@/components/admin/analytics-chart";
import { AnalyticsSettingsForm } from "@/components/admin/analytics-settings";
import { Top } from "@/components/admin/top";
import { t } from "@/i18n/zh-Hant";
import { nowMs } from "@/lib/format";
import { can } from "@/lib/rbac";
import { addDays, analyticsReport, dayKey, daysBetween, totalsFor } from "@/server/analytics";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { posts } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PRESETS = [7, 30, 90, 365];
const DEVICE: Record<string, string> = { desktop: "桌機", mobile: "手機", tablet: "平板" };

function regionName(code: string) {
  if (code === "XX") return "未知";
  try {
    return new Intl.DisplayNames(["zh-Hant"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function delta(cur: number, prev: number) {
  if (!prev) return cur ? "新" : "±0%";
  const p = Math.round(((cur - prev) / prev) * 100);
  return `${p >= 0 ? "+" : ""}${p}%`;
}

function BarTable({ rows, head, testid }: { rows: { label: React.ReactNode; views: number; uniques: number; key: string }[]; head: string; testid: string }) {
  const max = Math.max(1, ...rows.map((r) => r.views));
  return (
    <table className="tbl an-tbl" data-testid={testid}>
      <thead><tr><th>{head}</th><th style={{ textAlign: "right" }}>瀏覽</th><th style={{ textAlign: "right" }}>不重複</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} data-key={r.key}>
            <td className="an-bar"><i className="fill" style={{ width: `${(r.views / max) * 100}%` }} /><span>{r.label}</span></td>
            <td className="n">{r.views}</td>
            <td className="n">{r.uniques}</td>
          </tr>
        ))}
        {!rows.length ? <tr><td colSpan={3} className="muted">這段期間沒有資料</td></tr> : null}
      </tbody>
    </table>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const user = await requireUserPage();
  if (!can(user.role, "analytics.view")) return <div className="adm-body"><div className="err">權限不足：統計僅限管理員與編輯。</div></div>;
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
      <a href={p} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>{titleOf.get(p) ?? (p === "/" ? "首頁" : p)}</a>
      {titleOf.has(p) || p === "/" ? <span className="mono muted" style={{ marginLeft: 6 }}>{p}</span> : null}
    </>
  );
  return (
    <>
      <Top crumb={`${t.admin.groups.system} / ${t.admin.nav.analytics}`}>
        <span className="mono muted">{from} ～ {to} · {tz}</span>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.analytics}</h1>
        {!settings.analytics.enabled ? <div className="warn" role="status" style={{ marginBottom: 16 }}>統計已關閉：前台不送出瀏覽紀錄。可在下方設定開啟。</div> : null}
        <div className="an-range">
          <div className="seg" data-testid="an-presets">
            {PRESETS.map((n) => <a key={n} href={`/admin/analytics?range=${n}`} className={preset === n ? "on" : undefined}>{n === 365 ? "一年" : `${n} 天`}</a>)}
          </div>
          <form method="get" action="/admin/analytics">
            <input type="date" name="from" defaultValue={from} max={today} aria-label="開始日期" />
            <span className="mono">～</span>
            <input type="date" name="to" defaultValue={to} max={today} aria-label="結束日期" />
            <button className="btn sm" type="submit">套用</button>
          </form>
        </div>
        <div className="stats">
          <div className="stat" data-testid="an-views"><div className="v">{rep.views}</div><div className="k">瀏覽<span className="an-delta">{delta(rep.views, before.views)}</span></div></div>
          <div className="stat" data-testid="an-uniques"><div className="v">{rep.uniques}</div><div className="k">不重複訪客（每日加總）<span className="an-delta">{delta(rep.uniques, before.uniques)}</span></div></div>
          <div className="stat"><div className="v">{rep.uniques ? (rep.views / rep.uniques).toFixed(1) : "0"}</div><div className="k">每位訪客頁數</div></div>
          <div className="stat"><div className="v">{rep.views ? Math.round((rep.direct / rep.views) * 100) : 0}%</div><div className="k">直接造訪</div></div>
        </div>
        <AnalyticsChart days={rep.days} />
        <div className="an-grid">
          <section>
            <h2>熱門頁面</h2>
            <BarTable testid="an-paths" head="頁面" rows={rep.paths.map((p) => ({ key: p.path, label: pathLabel(p.path), views: p.views, uniques: p.uniques }))} />
          </section>
          <section>
            <h2>來源網站</h2>
            <BarTable testid="an-refs" head="來源" rows={[...rep.referrers.map((r) => ({ key: r.key, label: r.key, views: r.views, uniques: r.uniques })), ...(rep.direct ? [{ key: "(direct)", label: <span className="muted">直接造訪 / 未提供</span>, views: rep.direct, uniques: 0 }] : [])]} />
          </section>
          <section>
            <h2>國家 / 地區</h2>
            <BarTable testid="an-countries" head="國家" rows={rep.countries.slice(0, 20).map((c) => ({ key: c.key, label: <>{regionName(c.key)} <span className="mono muted">{c.key}</span></>, views: c.views, uniques: c.uniques }))} />
          </section>
          <section>
            <h2>裝置與瀏覽器</h2>
            <BarTable testid="an-devices" head="裝置" rows={rep.devices.map((d) => ({ key: d.key, label: DEVICE[d.key] ?? d.key, views: d.views, uniques: d.uniques }))} />
            <div style={{ height: 16 }} />
            <BarTable testid="an-browsers" head="瀏覽器" rows={rep.browsers.map((d) => ({ key: d.key, label: d.key, views: d.views, uniques: d.uniques }))} />
          </section>
        </div>
        <div className="an-grid">
          <section>
            <h2>統計設定</h2>
            {can(user.role, "settings.manage") ? <AnalyticsSettingsForm initial={settings.analytics} /> : <p className="muted">只有具「設定」權限的管理員可以修改。</p>}
          </section>
          <section>
            <h2>運作方式</h2>
            <div className="box" style={{ padding: 16 }}>
              <p className="help" style={{ margin: 0 }}>
                前台頁面維持靜態快取；瀏覽器在載入後以 sendBeacon 送出一筆（路徑 + 來源網址）。伺服器過濾機器人、限制頻率，只寫入每日計數器，不設 Cookie、不存 IP。
                不重複訪客以「每日更換的加鹽雜湊」計算，跨日的數字是每日不重複訪客的加總。日期以網站時區（{tz}）計算。
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
