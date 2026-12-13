import tx from "@locale/server/analytics";
import "server-only";
import { and, inArray, eq, sql, type SQL } from "drizzle-orm";
import { ROLE_PERMISSIONS, type Role } from "@/lib/rbac";
import { getDb } from "./db";
import { runBatch } from "./db-batch";
import { users } from "./db/schema";
import { notify } from "./notify";
import { getState, setState } from "./ops";
import { hmac } from "./security";
import type { AllSettings } from "./settings";

/**
 * Phase 4: cookie-less, privacy-friendly analytics.
 *
 * Reader pages stay static: a tiny beacon (components/beacon.tsx) posts { p, r } to /api/hit.
 * Per hit the server runs ONE D1 batch of ≤ 5 tiny statements:
 *   seen(site) + seen(path)  → INSERT … ON CONFLICT DO NOTHING (a repeat view writes 0 rows)
 *   analytics_paths upsert   → views + 1, uniques + (this hit inserted seen(path))
 *   analytics_dims "cdb"     → country|device|browser, uniques + (this hit inserted seen(site))
 *   analytics_dims "ref"     → only for an external referrer host
 * No IP is stored: the visitor key is HMAC(secret, "day|ip|ua") truncated, so it changes every day
 * and cannot be reversed. Rate limiting is per isolate, in memory (no KV / D1 writes per hit).
 */

export const BOT_RE =
  /bot\b|bot\/|crawl|spider|slurp|mediapartners|bingpreview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|slack|skype|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl|wget|python|httpclient|http-client|java\/|go-http|okhttp|axios|node-fetch|undici|phantom|selenium|puppeteer|playwright|scrapy|feed|rss|validator|archive\.org|ahrefs|semrush|yandex|baidu/i;

export function isBot(ua: string) {
  return !ua || ua.length < 20 || BOT_RE.test(ua);
}

export function parseUa(ua: string): { device: string; browser: string } {
  const device = /ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/i.test(ua) ? "tablet" : /mobi|iphone|ipod|android|windows phone/i.test(ua) ? "mobile" : "desktop";
  const browser = /edg(e|a|ios)?\//i.test(ua)
    ? "Edge"
    : /opr\/|opera/i.test(ua)
      ? "Opera"
      : /samsungbrowser/i.test(ua)
        ? "Samsung"
        : /firefox|fxios/i.test(ua)
          ? "Firefox"
          : /chrome|crios|chromium/i.test(ua)
            ? "Chrome"
            : /safari/i.test(ua)
              ? "Safari"
              : tx.other;
  return { device, browser };
}

const fmtMemo = new Map<string, Intl.DateTimeFormat>();
/** YYYY-MM-DD in the site timezone. */
export function dayKey(ms: number, tz: string) {
  let f = fmtMemo.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    } catch {
      f = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" });
    }
    fmtMemo.set(tz, f);
  }
  return f.format(new Date(ms));
}

export function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Normalize a beacon path: pathname only, decoded, no admin/api, ≤ 200 chars. null = ignore. */
export function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.length > 600) return null;
  let p = raw.split("?")[0].split("#")[0];
  try {
    p = decodeURIComponent(p);
  } catch {
    /* keep encoded */
  }
  if (/[\u0000-\u001f\u007f]/.test(p)) return null;
  if (p.length > 1) p = p.replace(/\/+$/, "");
  if (/^\/(admin|api|auth|_next|m)(\/|$)/.test(p) || p === "/login" || p === "/setup" || p === "/me") return null;
  return p.slice(0, 200) || "/";
}

export function refHost(raw: unknown, selfHost: string): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    const self = selfHost.toLowerCase().split(":")[0].replace(/^www\./, "");
    if (!h || h === self) return null;
    return h.slice(0, 100);
  } catch {
    return null;
  }
}

// ── per-isolate rate limit + short dedupe (no storage writes) ──
const G = globalThis as unknown as { __ifHits?: Map<string, number> };
const PER_MIN = 60;
function allow(ip: string, ua: string, path: string, now: number) {
  const m = (G.__ifHits ??= new Map());
  if (m.size > 5000) m.clear();
  const dk = `d|${ip}|${fnv(ua)}|${path}`;
  if ((m.get(dk) ?? 0) > now - 5_000) return false; // reload spam: same path within 5 s
  const minute = Math.floor(now / 60_000);
  const rk = `r|${ip}|${minute}`;
  const n = (m.get(rk) ?? 0) + 1;
  m.set(rk, n);
  if (n > PER_MIN) return false;
  m.set(dk, now);
  return true;
}

function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export type HitInput = { path: string; ref: string | null; ua: string; ip: string; country: string };

/** Returns false when dropped by the isolate rate limit. */
export async function recordHit(h: HitInput, settings: AllSettings, now = Date.now()) {
  if (!allow(h.ip, h.ua, h.path, now)) return false;
  const day = dayKey(now, settings.site.timezone);
  const vk = (await hmac(`av|${day}|${h.ip}|${h.ua}`)).slice(0, 16);
  const pk = `${vk.slice(0, 12)}${fnv(h.path)}`;
  const nonce = Math.random().toString(36).slice(2, 10);
  const { device, browser } = parseUa(h.ua);
  const country = /^[A-Z]{2}$/.test(h.country) ? h.country : "XX";
  const cdb = `${country}|${device}|${browser}`;
  const isNew = (k: string) => sql`(SELECT count(*) FROM analytics_seen WHERE day = ${day} AND k = ${k} AND n = ${nonce})`;
  const stmts: SQL[] = [
    sql`INSERT INTO analytics_seen (day, k, n) VALUES (${day}, ${vk}, ${nonce}) ON CONFLICT DO NOTHING`,
    sql`INSERT INTO analytics_seen (day, k, n) VALUES (${day}, ${pk}, ${nonce}) ON CONFLICT DO NOTHING`,
    sql`INSERT INTO analytics_paths (day, path, views, uniques) VALUES (${day}, ${h.path}, 1, ${isNew(pk)})
        ON CONFLICT (day, path) DO UPDATE SET views = views + 1, uniques = uniques + excluded.uniques`,
    sql`INSERT INTO analytics_dims (day, kind, key, views, uniques) VALUES (${day}, 'cdb', ${cdb}, 1, ${isNew(vk)})
        ON CONFLICT (day, kind, key) DO UPDATE SET views = views + 1, uniques = uniques + excluded.uniques`,
  ];
  if (h.ref)
    stmts.push(sql`INSERT INTO analytics_dims (day, kind, key, views, uniques) VALUES (${day}, 'ref', ${h.ref}, 1, ${isNew(vk)})
        ON CONFLICT (day, kind, key) DO UPDATE SET views = views + 1, uniques = uniques + excluded.uniques`);
  await runBatch(stmts);
  return true;
}

// ── Reports (admin only) ──
export type Range = { from: string; to: string };

export async function analyticsReport(r: Range) {
  const db = await getDb();
  const [series, uniq, paths, refs, cdb] = await Promise.all([
    db.all<{ day: string; v: number; u: number }>(sql`SELECT day, sum(views) AS v, sum(uniques) AS u FROM analytics_paths WHERE day BETWEEN ${r.from} AND ${r.to} GROUP BY day`),
    db.all<{ day: string; u: number }>(sql`SELECT day, sum(uniques) AS u FROM analytics_dims WHERE kind = 'cdb' AND day BETWEEN ${r.from} AND ${r.to} GROUP BY day`),
    db.all<{ path: string; v: number; u: number }>(sql`SELECT path, sum(views) AS v, sum(uniques) AS u FROM analytics_paths WHERE day BETWEEN ${r.from} AND ${r.to} GROUP BY path ORDER BY v DESC LIMIT 25`),
    db.all<{ key: string; v: number; u: number }>(sql`SELECT key, sum(views) AS v, sum(uniques) AS u FROM analytics_dims WHERE kind = 'ref' AND day BETWEEN ${r.from} AND ${r.to} GROUP BY key ORDER BY v DESC LIMIT 25`),
    db.all<{ key: string; v: number; u: number }>(sql`SELECT key, sum(views) AS v, sum(uniques) AS u FROM analytics_dims WHERE kind = 'cdb' AND day BETWEEN ${r.from} AND ${r.to} GROUP BY key`),
  ]);
  const uByDay = new Map(uniq.map((x) => [x.day, Number(x.u) || 0]));
  const vByDay = new Map(series.map((x) => [x.day, Number(x.v) || 0]));
  const days: { day: string; views: number; uniques: number }[] = [];
  const n = Math.min(400, daysBetween(r.from, r.to));
  for (let i = 0; i <= n; i++) {
    const d = addDays(r.from, i);
    days.push({ day: d, views: vByDay.get(d) ?? 0, uniques: uByDay.get(d) ?? 0 });
  }
  const agg = (idx: number) => {
    const m = new Map<string, { v: number; u: number }>();
    for (const row of cdb) {
      const k = row.key.split("|")[idx] ?? "?";
      const e = m.get(k) ?? { v: 0, u: 0 };
      e.v += Number(row.v) || 0;
      e.u += Number(row.u) || 0;
      m.set(k, e);
    }
    return [...m.entries()].map(([key, x]) => ({ key, views: x.v, uniques: x.u })).sort((a, b) => b.views - a.views);
  };
  const views = days.reduce((s, d) => s + d.views, 0);
  const uniques = days.reduce((s, d) => s + d.uniques, 0);
  const refViews = refs.reduce((s, x) => s + (Number(x.v) || 0), 0);
  return {
    days,
    views,
    uniques,
    paths: paths.map((x) => ({ path: x.path, views: Number(x.v) || 0, uniques: Number(x.u) || 0 })),
    referrers: refs.map((x) => ({ key: x.key, views: Number(x.v) || 0, uniques: Number(x.u) || 0 })),
    direct: Math.max(0, views - refViews),
    countries: agg(0),
    devices: agg(1),
    browsers: agg(2),
  };
}

export async function totalsFor(r: Range) {
  const db = await getDb();
  const row = await db.get<{ v: number | null; u: number | null }>(
    sql`SELECT (SELECT sum(views) FROM analytics_paths WHERE day BETWEEN ${r.from} AND ${r.to}) AS v, (SELECT sum(uniques) FROM analytics_dims WHERE kind = 'cdb' AND day BETWEEN ${r.from} AND ${r.to}) AS u`,
  );
  return { views: Number(row?.v) || 0, uniques: Number(row?.u) || 0 };
}

/** Per-post views for the editor: all time + last 30 days. */
export async function pathViews(path: string, tz: string) {
  const db = await getDb();
  const since = addDays(dayKey(Date.now(), tz), -29);
  const row = await db.get<{ total: number | null; d30: number | null; u30: number | null }>(
    sql`SELECT sum(views) AS total, sum(CASE WHEN day >= ${since} THEN views ELSE 0 END) AS d30, sum(CASE WHEN day >= ${since} THEN uniques ELSE 0 END) AS u30 FROM analytics_paths WHERE path = ${path}`,
  );
  return { total: Number(row?.total) || 0, d30: Number(row?.d30) || 0, u30: Number(row?.u30) || 0 };
}

export async function viewsToday(tz: string) {
  return totalsFor({ from: dayKey(Date.now(), tz), to: dayKey(Date.now(), tz) });
}

/** Hourly cleanup: counters older than retention, visitor hashes older than yesterday. */
export async function analyticsCleanup(settings: AllSettings) {
  const db = await getDb();
  const today = dayKey(Date.now(), settings.site.timezone);
  const cutoff = addDays(today, -Math.max(7, settings.analytics.retentionDays));
  await db.run(sql`DELETE FROM analytics_paths WHERE day < ${cutoff}`);
  await db.run(sql`DELETE FROM analytics_dims WHERE day < ${cutoff}`);
  await db.run(sql`DELETE FROM analytics_seen WHERE day < ${addDays(today, -1)}`);
  return { cutoff };
}

async function analyticsRecipients() {
  const roles = (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => ROLE_PERMISSIONS[r].includes("analytics.view"));
  const db = await getDb();
  const rows = await db.select({ id: users.id }).from(users).where(and(inArray(users.role, roles), eq(users.status, "active"))).limit(20).all();
  return rows.map((r) => r.id);
}

const pct = (a: number, b: number) => (b ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}%` : a ? tx.new : "±0%");

/** Weekly in-site report: on Monday (site timezone), once per ISO week, for the previous Mon–Sun. */
export async function weeklyReport(settings: AllSettings, opts: { force?: boolean } = {}) {
  if (!settings.analytics.enabled || !settings.analytics.weeklyReport) return { skipped: "off" };
  const tz = settings.site.timezone;
  const today = dayKey(Date.now(), tz);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const monday = addDays(today, -((dow + 6) % 7));
  if (!opts.force && dow !== 1) return { skipped: "not-monday" };
  const last = await getState<{ week: string }>("analytics:weekly");
  if (!opts.force && last?.week === monday) return { skipped: "sent" };
  const r = { from: addDays(monday, -7), to: addDays(monday, -1) };
  const prev = { from: addDays(monday, -14), to: addDays(monday, -8) };
  const [cur, before, top] = await Promise.all([
    totalsFor(r),
    totalsFor(prev),
    (async () => (await getDb()).all<{ path: string; v: number }>(sql`SELECT path, sum(views) AS v FROM analytics_paths WHERE day BETWEEN ${r.from} AND ${r.to} GROUP BY path ORDER BY v DESC LIMIT 3`))(),
  ]);
  const ids = await analyticsRecipients();
  const body = [
    tx.viewsUniqueVisitors(r.from, r.to, cur.views, pct(cur.views, before.views), cur.uniques, pct(cur.uniques, before.uniques)),
    top.length ? tx.top(top.map((t) => tx.text3(t.path, t.v)).join(tx.text4)) : tx.noPageViewsWeek,
  ].join("\n");
  if (ids.length) await notify(ids.map((userId) => ({ userId, kind: "system" as const, title: tx.weeklyAnalyticsReportFrom(r.from), body, link: `/admin/analytics?from=${r.from}&to=${r.to}` })));
  await setState("analytics:weekly", { week: monday, at: Date.now(), views: cur.views, uniques: cur.uniques });
  return { sent: ids.length, week: monday, views: cur.views };
}
