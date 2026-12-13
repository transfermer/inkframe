import tx from "@locale/server/links";
import "server-only";
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { audit } from "./audit";
import { getDb, getEnv } from "./db";
import { friendLinks, type FriendLink } from "./db/schema";
import { notify, type OutgoingNotification } from "./notify";
import { outbound, OutboundError } from "./outbound";
import { revalidateSection } from "./revalidate";
import type { AllSettings } from "./settings";
import type { AppEnv } from "./platform/types";
import { ROLE_PERMISSIONS, type Role } from "@/lib/rbac";
import { users } from "./db/schema";
import { inArray } from "drizzle-orm";

/**
 * Friend-link health checks (cron). Each tick checks at most `batchSize` links whose last
 * check is older than `intervalMin`: HEAD first, GET fallback (405/403/501/other 4xx, or a
 * network error), each with a hard timeout → ≤ 2 subrequests per link. A link becomes
 * 失聯 (down) after `failThreshold` consecutive failures; /links is regenerated ONLY when
 * a visible status changes (unknown→ok, ok→down, down→ok).
 */

export type CheckResult = { ok: boolean; code: number | null; ms: number; error: string | null };

const UA = "Mozilla/5.0 (compatible; INKFRAME-LinkCheck/1.0; +https://github.com/transfermer/inkframe)";

export async function checkOne(url: string, timeoutMs: number, env: AppEnv): Promise<CheckResult> {
  const t0 = Date.now();
  const attempt = async (method: "HEAD" | "GET") => {
    const res = await outbound(url, { method, timeoutMs, headers: { "User-Agent": UA, Accept: "text/html,*/*;q=0.8", ...(method === "GET" ? { Range: "bytes=0-1023" } : {}) } }, env);
    try {
      await res.body?.cancel();
    } catch {
      /* ignore */
    }
    return res.status;
  };
  let code: number | null = null;
  let error: string | null = null;
  try {
    code = await attempt("HEAD");
  } catch (e) {
    if (e instanceof OutboundError) return { ok: false, code: null, ms: 0, error: e.message };
    error = e instanceof Error ? (e.name === "AbortError" ? tx.timedOut : e.message.slice(0, 120)) : tx.connectionFailed;
  }
  if (code === null || code >= 400) {
    try {
      code = await attempt("GET");
      error = null;
    } catch (e) {
      error = e instanceof Error ? (e.name === "AbortError" ? tx.timedOut : e.message.slice(0, 120)) : tx.connectionFailed;
    }
  }
  const ok = code !== null && code < 400;
  return { ok, code, ms: Date.now() - t0, error: ok ? null : error ?? `HTTP ${code}` };
}

async function linkAdmins(): Promise<string[]> {
  const roles = (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => ROLE_PERMISSIONS[r].includes("links.manage"));
  const db = await getDb();
  return (await db.select({ id: users.id }).from(users).where(and(inArray(users.role, roles), eq(users.status, "active"))).limit(20).all()).map((u) => u.id);
}

/** Apply one result to a row; returns whether the PUBLIC status changed. */
export async function applyResult(l: FriendLink, r: CheckResult, s: AllSettings["links"], now = Date.now()) {
  const db = await getDb();
  const failCount = r.ok ? 0 : l.failCount + 1;
  const status: FriendLink["status"] = r.ok ? "ok" : failCount >= s.failThreshold ? "down" : l.status === "unknown" ? "unknown" : l.status;
  await db
    .update(friendLinks)
    .set({ status, failCount, latencyMs: r.ok ? r.ms : l.latencyMs, lastCode: r.code, lastError: r.error, lastCheckedAt: now, lastOkAt: r.ok ? now : l.lastOkAt })
    .where(eq(friendLinks.id, l.id));
  return { changed: status !== l.status, from: l.status, to: status };
}

export async function runLinkChecks(settings: AllSettings, opts: { force?: boolean; ids?: number[] } = {}) {
  const s = settings.links;
  const env = await getEnv();
  const db = await getDb();
  const now = Date.now();
  const due = opts.ids?.length
    ? await db.select().from(friendLinks).where(inArray(friendLinks.id, opts.ids.slice(0, 20))).all()
    : await db
        .select()
        .from(friendLinks)
        .where(opts.force ? undefined : or(isNull(friendLinks.lastCheckedAt), lt(friendLinks.lastCheckedAt, now - s.intervalMin * 60_000)))
        .orderBy(sql`${friendLinks.lastCheckedAt} IS NOT NULL`, asc(friendLinks.lastCheckedAt))
        .limit(Math.min(20, s.batchSize))
        .all();
  if (!due.length) return { checked: 0, changed: 0 };
  const results = await Promise.all(due.map((l) => checkOne(l.url, s.timeoutMs, env).catch((e) => ({ ok: false, code: null, ms: 0, error: String(e).slice(0, 120) }) as CheckResult)));
  let changed = 0;
  const outgoing: OutgoingNotification[] = [];
  const admins = s.notify ? await linkAdmins() : [];
  for (let i = 0; i < due.length; i++) {
    const l = due[i];
    const c = await applyResult(l, results[i], s, now);
    if (!c.changed) continue;
    changed++;
    if (c.to === "down") {
      for (const userId of admins) outgoing.push({ userId, kind: "link_down", title: tx.linkDown(l.name), body: tx.consecutiveChecksFailed(s.failThreshold, results[i].error ?? ""), link: "/admin/links" });
      await audit({ action: "link.status", entityType: "link", entityId: l.id, label: l.name, before: { status: c.from }, after: { status: c.to, error: results[i].error }, system: true });
    } else if (c.from === "down" && c.to === "ok") {
      for (const userId of admins) outgoing.push({ userId, kind: "link_up", title: tx.linkBackUp(l.name), body: `${results[i].code} · ${results[i].ms} ms`, link: "/admin/links" });
      await audit({ action: "link.status", entityType: "link", entityId: l.id, label: l.name, before: { status: c.from }, after: { status: c.to }, system: true });
    }
  }
  if (outgoing.length) await notify(outgoing);
  // Only a visible status change regenerates /links (latency is admin-only).
  if (changed) await revalidateSection("links");
  return { checked: due.length, changed };
}

/** Public list for /links (ISR render only). */
export async function listPublicLinks(hideDown: boolean) {
  const db = await getDb();
  const rows = await db.select().from(friendLinks).where(eq(friendLinks.hidden, false)).orderBy(asc(friendLinks.groupName), asc(friendLinks.sort), asc(friendLinks.id)).all();
  return rows.filter((r) => !(hideDown && r.status === "down"));
}
