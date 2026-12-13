import tx from "@locale/server/diagnostics";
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
  { name: "CRON_SECRET", purpose: tx.schedulerCronTriggerCalls, need: "required" },
  { name: "POW_SECRET", purpose: tx.keyPowChallengesIp, need: "recommended" },
  { name: "SETUP_TOKEN", purpose: tx.createsFirstAdminRemoved, need: "optional" },
  { name: "GITHUB_CLIENT_ID", purpose: tx.githubOauthSign, need: "optional" },
  { name: "GITHUB_CLIENT_SECRET", purpose: tx.githubOauthSign, need: "optional" },
  { name: "GITHUB_STORAGE_TOKEN", purpose: tx.githubMediaStorageDriver, need: "optional" },
  { name: "S3_ACCESS_KEY_ID", purpose: tx.s3R2CompatibleMedia, need: "optional" },
  { name: "S3_SECRET_ACCESS_KEY", purpose: tx.s3R2CompatibleMedia, need: "optional" },
  { name: "GITHUB_SYNC_TOKEN", purpose: tx.worksGithubRepoSync, need: "optional" },
  { name: "RESEND_API_KEY", purpose: tx.emailSubscriptionsOwnerNotifications, need: "optional" },
  { name: "RESEND_FROM", purpose: tx.senderAddressMustOwn, need: "optional" },
  { name: "BACKUP_GITHUB_TOKEN", purpose: tx.automaticBackupPushesPrivate, need: "optional" },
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
  checks.push({ name: platform.name === "cloudflare" ? tx.d1Db : "SQLite", ok: !d1.error, detail: d1.error ?? tx.select1Ok, ms: d1.ms });
  if (platform.name === "cloudflare") {
    const kv = envRec.NEXT_INC_CACHE_KV as { get(k: string): Promise<string | null> } | undefined;
    if (kv) {
      const r = await timed(() => kv.get("__inkframe_diag_probe"));
      checks.push({ name: tx.kvIsrCache, ok: !r.error, detail: r.error ?? tx.readOkReadOnly, ms: r.ms });
    } else checks.push({ name: tx.kvIsrCache, ok: false, detail: tx.nextIncCacheKv });
  } else checks.push({ name: tx.kvIsrCache, ok: null, detail: tx.nodeBuildDoesntUse });
  const driver = settings.storage.driver || env.STORAGE_DRIVER || "github";
  let storageOk: boolean | null = true;
  let storageDetail = "";
  if (driver === "d1") {
    const r = await timed(() => db.get<{ n: number; b: number }>(sql`SELECT count(*) AS n, coalesce(sum(length(data)), 0) AS b FROM media_blobs`));
    storageOk = !r.error;
    storageDetail = r.error ?? tx.mediaBlobsFilesMb(r.value?.n ?? 0, (Number(r.value?.b ?? 0) / 1048576).toFixed(1));
  } else if (driver === "github") {
    storageOk = !!(env.GITHUB_STORAGE_TOKEN && settings.storage.github.owner && settings.storage.github.repo);
    storageDetail = storageOk ? `${settings.storage.github.owner}/${settings.storage.github.repo}@${settings.storage.github.branch}` : tx.missingGithubStorageToken;
  } else if (driver === "s3") {
    storageOk = !!(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY && settings.storage.s3.bucket);
    storageDetail = storageOk ? `${settings.storage.s3.bucket} @ ${settings.storage.s3.endpoint || tx.default}` : tx.missingS3KeysBucket;
  } else if (driver === "local") {
    const disk = await platform.getLocalDisk();
    storageOk = !!disk;
    storageDetail = disk ? tx.localDiskNodeDocker : tx.noLocalDiskRuntime;
  }
  checks.push({ name: tx.mediaStorage(driver), ok: storageOk, detail: storageDetail });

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
      runtime: platform.name === "cloudflare" ? tx.cloudflareWorkers(typeof navigator !== "undefined" ? navigator.userAgent : "workerd") : `Node.js ${typeof process !== "undefined" ? process.version : "?"}`,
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
