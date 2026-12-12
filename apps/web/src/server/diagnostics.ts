import "server-only";
import { sql } from "drizzle-orm";
import { dayKey } from "./analytics";
import { backupConfigured, backupStatus, SCHEMA_TAG } from "./backup";
import { getDb, getEnv, platform } from "./db";
import { mailConfig, quota } from "./mail";
import { recentCronRuns, recentErrors } from "./ops";
import type { AllSettings } from "./settings";

/** 系統診斷 data. Admin-only page; every check is a cheap read (no writes, no outbound fetches). */

type Check = { name: string; ok: boolean | null; detail: string; ms?: number };

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; value?: T; error?: string }> {
  const t0 = Date.now();
  try {
    const value = await fn();
    return { ms: Date.now() - t0, value };
  } catch (e) {
    return { ms: Date.now() - t0, error: e instanceof Error ? e.message.slice(0, 160) : String(e) };
  }
}

export const SECRET_LIST: { name: string; purpose: string; need: "required" | "recommended" | "optional" }[] = [
  { name: "CRON_SECRET", purpose: "排程（Cron Trigger）呼叫內部 /api/cron/publish", need: "required" },
  { name: "POW_SECRET", purpose: "PoW 挑戰與 IP 雜湊的金鑰（未設定時使用資料庫產生的金鑰）", need: "recommended" },
  { name: "SETUP_TOKEN", purpose: "首次建立管理員；建立後可移除", need: "optional" },
  { name: "GITHUB_CLIENT_ID", purpose: "GitHub OAuth 登入", need: "optional" },
  { name: "GITHUB_CLIENT_SECRET", purpose: "GitHub OAuth 登入", need: "optional" },
  { name: "GITHUB_STORAGE_TOKEN", purpose: "GitHub 媒體儲存驅動", need: "optional" },
  { name: "S3_ACCESS_KEY_ID", purpose: "S3 / R2 相容媒體儲存", need: "optional" },
  { name: "S3_SECRET_ACCESS_KEY", purpose: "S3 / R2 相容媒體儲存", need: "optional" },
  { name: "GITHUB_SYNC_TOKEN", purpose: "作品 ↔ GitHub repo 同步（私有 repo / 提高速率上限）", need: "optional" },
  { name: "RESEND_API_KEY", purpose: "Email 訂閱與站長通知（Resend）", need: "optional" },
  { name: "RESEND_FROM", purpose: "寄件地址（需為 Resend 驗證過的自有網域）", need: "optional" },
  { name: "BACKUP_GITHUB_TOKEN", purpose: "自動備份推送到私有 GitHub repo", need: "optional" },
];

export async function gatherDiagnostics(settings: AllSettings) {
  const env = await getEnv();
  const db = await getDb();
  const envRec = env as unknown as Record<string, unknown>;
  const now = Date.now();
  const utcDay = new Date(now).toISOString().slice(0, 10);
  const utcStart = Date.parse(`${utcDay}T00:00:00Z`);
  const siteDay = dayKey(now, settings.site.timezone);

  // ── reachability ──
  const checks: Check[] = [];
  const d1 = await timed(() => db.get<{ x: number }>(sql`SELECT 1 AS x`));
  checks.push({ name: platform.name === "cloudflare" ? "D1（DB）" : "SQLite", ok: !d1.error, detail: d1.error ?? "SELECT 1 正常", ms: d1.ms });
  if (platform.name === "cloudflare") {
    const kv = envRec.NEXT_INC_CACHE_KV as { get(k: string): Promise<string | null> } | undefined;
    if (kv) {
      const r = await timed(() => kv.get("__inkframe_diag_probe"));
      checks.push({ name: "KV（ISR 快取）", ok: !r.error, detail: r.error ?? "讀取正常（只讀，不寫入）", ms: r.ms });
    } else checks.push({ name: "KV（ISR 快取）", ok: false, detail: "未綁定 NEXT_INC_CACHE_KV" });
  } else checks.push({ name: "KV（ISR 快取）", ok: null, detail: "Node 版不使用 KV（快取在本機檔案系統）" });
  const driver = settings.storage.driver || env.STORAGE_DRIVER || "github";
  let storageOk: boolean | null = true;
  let storageDetail = "";
  if (driver === "d1") {
    const r = await timed(() => db.get<{ n: number; b: number }>(sql`SELECT count(*) AS n, coalesce(sum(length(data)), 0) AS b FROM media_blobs`));
    storageOk = !r.error;
    storageDetail = r.error ?? `media_blobs ${r.value?.n ?? 0} 個檔案 · ${(Number(r.value?.b ?? 0) / 1048576).toFixed(1)} MB`;
  } else if (driver === "github") {
    storageOk = !!(env.GITHUB_STORAGE_TOKEN && settings.storage.github.owner && settings.storage.github.repo);
    storageDetail = storageOk ? `${settings.storage.github.owner}/${settings.storage.github.repo}@${settings.storage.github.branch}` : "缺少 GITHUB_STORAGE_TOKEN 或 owner / repo 設定";
  } else if (driver === "s3") {
    storageOk = !!(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY && settings.storage.s3.bucket);
    storageDetail = storageOk ? `${settings.storage.s3.bucket} @ ${settings.storage.s3.endpoint || "(預設)"}` : "缺少 S3 金鑰或 bucket 設定";
  } else if (driver === "local") {
    const disk = await platform.getLocalDisk();
    storageOk = !!disk;
    storageDetail = disk ? "本機磁碟（Node / Docker）" : "此執行環境沒有本機磁碟";
  }
  checks.push({ name: `媒體儲存（${driver}）`, ok: storageOk, detail: storageDetail });

  // ── schema ──
  const mig = await timed(async () => {
    try {
      return await db.get<{ n: number; last: string | null }>(sql`SELECT count(*) AS n, max(name) AS last FROM d1_migrations`);
    } catch {
      const r = await db.get<{ n: number }>(sql`SELECT count(*) AS n FROM __drizzle_migrations`);
      return { n: r?.n ?? 0, last: null };
    }
  });

  // ── usage estimates (UTC day; D1 / KV free-tier counters reset at 00:00 UTC) ──
  const c = await Promise.resolve()
    .then(() => db.get<Record<string, number | null>>(sql`SELECT
      (SELECT count(*) FROM analytics_seen WHERE day = ${siteDay}) AS seen,
      (SELECT coalesce(sum(views), 0) FROM analytics_paths WHERE day = ${siteDay}) AS views,
      (SELECT coalesce(sum(uniques), 0) FROM analytics_dims WHERE kind = 'cdb' AND day = ${siteDay}) AS uniques,
      (SELECT coalesce(sum(views), 0) FROM analytics_dims WHERE kind = 'ref' AND day = ${siteDay}) AS refViews,
      (SELECT count(*) FROM cron_runs WHERE at >= ${utcStart}) AS cronRuns,
      (SELECT count(*) FROM audit_log WHERE at >= ${utcStart}) AS audit,
      (SELECT count(*) FROM comments WHERE created_at >= ${utcStart}) AS comments,
      (SELECT count(*) FROM security_events WHERE at >= ${utcStart}) AS secEvents,
      (SELECT count(*) FROM notifications WHERE created_at >= ${utcStart}) AS notifications,
      (SELECT count(*) FROM error_log WHERE at >= ${utcStart}) AS errors,
      (SELECT count(*) FROM rate_limits WHERE reset_at >= ${utcStart}) AS rateRows,
      (SELECT count(*) FROM revalidations WHERE revalidatedAt >= ${utcStart}) AS revalidations,
      (SELECT count(*) FROM friend_links WHERE status = 'ok') AS linksOk,
      (SELECT count(*) FROM friend_links WHERE status = 'down') AS linksDown,
      (SELECT count(*) FROM friend_links WHERE status = 'unknown') AS linksUnknown,
      (SELECT max(last_checked_at) FROM friend_links) AS linksLast,
      (SELECT count(*) FROM works WHERE repo IS NOT NULL AND repo <> '') AS worksRepo,
      (SELECT count(*) FROM works WHERE repo_error IS NOT NULL) AS worksErr,
      (SELECT max(repo_synced_at) FROM works) AS worksLast`))
    .catch(() => null);
  const n = (k: string) => Number(c?.[k] ?? 0) || 0;
  const views = n("views");
  // per hit: 2 counter upserts (+1 with a referrer) + 1 per new visitor hash row
  const analyticsWrites = views * 2 + n("refViews") + n("seen");
  const cronWrites = n("cronRuns") * 3; // run row + job state / sync rows (approx.)
  const otherWrites = n("audit") + n("comments") + n("secEvents") + n("notifications") + n("errors") + n("rateRows") + n("revalidations");
  const d1Writes = analyticsWrites + cronWrites + otherWrites;
  const ghPause = await Promise.resolve()
    .then(() => db.get<{ value: string }>(sql`SELECT value FROM settings WHERE key = '_gh_rate'`))
    .catch(() => null);
  const mailOn = !!mailConfig(env);
  const q = mailOn ? await quota(settings).catch(() => null) : null;

  const [runs, errors, backup] = await Promise.all([recentCronRuns(24), recentErrors(30), backupStatus()]);
  const ver = env.CF_VERSION_METADATA;
  return {
    version: {
      app: process.env.INKFRAME_VERSION ?? "?",
      commit: process.env.INKFRAME_COMMIT ?? "unknown",
      builtAt: process.env.INKFRAME_BUILT_AT ?? null,
      cfVersion: ver?.id ?? null,
      cfTag: ver?.tag || null,
      cfTimestamp: ver?.timestamp ?? null,
      runtime: platform.name === "cloudflare" ? `Cloudflare Workers（${typeof navigator !== "undefined" ? navigator.userAgent : "workerd"}）` : `Node.js ${typeof process !== "undefined" ? process.version : "?"}`,
      target: process.env.INKFRAME_TARGET ?? platform.name,
      schema: { applied: Number(mig.value?.n ?? 0), last: mig.value?.last ?? null, expected: SCHEMA_TAG, error: mig.error ?? null },
      siteUrl: settings.site.url || env.SITE_URL || "",
    },
    checks,
    usage: {
      utcDay,
      siteDay,
      d1Writes,
      analyticsWrites,
      cronWrites,
      otherWrites,
      kvWrites: n("revalidations"),
      views,
      uniques: n("uniques"),
      cronRuns: n("cronRuns"),
      mail: q ? { today: q.sentToday, dailyCap: settings.subscribe.dailyCap, month: q.sentMonth, monthlyCap: settings.subscribe.monthlyCap } : null,
      links: { ok: n("linksOk"), down: n("linksDown"), unknown: n("linksUnknown"), last: c?.linksLast ?? null },
      works: { repos: n("worksRepo"), errors: n("worksErr"), last: c?.worksLast ?? null, pausedUntil: ghPause ? Number(JSON.parse(ghPause.value)) || 0 : 0, token: !!env.GITHUB_SYNC_TOKEN },
    },
    secrets: SECRET_LIST.map((s) => ({ ...s, set: typeof envRec[s.name] === "string" && (envRec[s.name] as string).length > 0 })),
    mailOn,
    backup: { ...backup, configured: backupConfigured(settings, env), token: !!env.BACKUP_GITHUB_TOKEN, repo: settings.backup.repo, enabled: settings.backup.enabled },
    runs,
    errors,
  };
}
