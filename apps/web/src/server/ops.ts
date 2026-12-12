import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, platform } from "./db";
import { cronRuns, errorLog, jobState } from "./db/schema";

/**
 * Phase 4 ops primitives: a small server error log, per-tick cron timings and durable job state.
 * All writes are rare (errors, one row per cron tick, job progress); nothing here runs on reader pages.
 */

// ── Error log (throttled: same source+message at most once per 60 s per isolate) ──
const G = globalThis as unknown as { __ifErr?: Map<string, number> };
export function logError(source: string, err: unknown, path?: string | null) {
  try {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300) || "(empty)";
    const k = `${source}|${message}`;
    const seen = (G.__ifErr ??= new Map());
    const now = Date.now();
    if ((seen.get(k) ?? 0) > now - 60_000) return;
    seen.set(k, now);
    if (seen.size > 500) seen.clear();
    const detail = err instanceof Error && err.stack ? err.stack.split("\n").slice(1, 6).join("\n").slice(0, 800) : null;
    platform.waitUntil(
      (async () => {
        const db = await getDb();
        await db.insert(errorLog).values({ at: now, source: source.slice(0, 60), message, detail, path: path?.slice(0, 200) ?? null });
      })().catch((e) => console.error("[ops] error log write failed", e)),
    );
  } catch {
    /* never throw from the logger */
  }
}

// ── Job state (small JSON values) ──
export async function getState<T>(key: string): Promise<T | null> {
  const db = await getDb();
  const row = await db.select().from(jobState).where(eq(jobState.key, key)).get();
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export async function setState(key: string, value: unknown) {
  const db = await getDb();
  const v = JSON.stringify(value);
  const now = Date.now();
  await db.insert(jobState).values({ key, value: v, updatedAt: now }).onConflictDoUpdate({ target: jobState.key, set: { value: v, updatedAt: now } });
}

export async function clearState(key: string) {
  const db = await getDb();
  await db.delete(jobState).where(eq(jobState.key, key));
}

// ── Cron runs ──
export type JobTiming = { ms: number; ok: boolean; summary?: string };
export async function recordCronRun(at: number, ms: number, jobs: Record<string, JobTiming>) {
  const db = await getDb();
  const ok = Object.values(jobs).every((j) => j.ok);
  await db.insert(cronRuns).values({ at, ms, ok, jobs: JSON.stringify(jobs).slice(0, 4000) });
}

export async function recentCronRuns(limit = 30) {
  const db = await getDb();
  const rows = await db.select().from(cronRuns).orderBy(desc(cronRuns.id)).limit(limit).all();
  return rows.map((r) => ({ ...r, jobs: safeJson<Record<string, JobTiming>>(r.jobs) ?? {} }));
}

export async function recentErrors(limit = 30) {
  const db = await getDb();
  return db.select().from(errorLog).orderBy(desc(errorLog.id)).limit(limit).all();
}

/** Hourly cleanup: cron runs 7 days, error log 14 days and at most 500 rows. */
export async function opsCleanup() {
  const db = await getDb();
  const now = Date.now();
  await db.run(sql`DELETE FROM cron_runs WHERE at < ${now - 7 * 86_400_000}`);
  await db.run(sql`DELETE FROM error_log WHERE at < ${now - 14 * 86_400_000}`);
  await db.run(sql`DELETE FROM error_log WHERE id <= (SELECT id FROM error_log ORDER BY id DESC LIMIT 1 OFFSET 500)`);
  return { ok: true };
}

export function safeJson<T>(s: string | null | undefined): T | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

/** Short one-line summary of a job result for the cron log. */
export function summarize(v: unknown): string {
  if (v == null) return "";
  if (typeof v !== "object") return String(v).slice(0, 120);
  const parts: string[] = [];
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (x == null || typeof x === "object") continue;
    parts.push(`${k}=${String(x).slice(0, 40)}`);
    if (parts.length >= 6) break;
  }
  return parts.join(" ").slice(0, 160);
}
