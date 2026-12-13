import tx from "@locale/server/audit";
import "server-only";
import { sql } from "drizzle-orm";
import { getCurrentUser, requestMeta } from "./auth/session";
import { getDb } from "./db";
import { auditLog } from "./db/schema";
import { hashIp } from "./security";

/**
 * Audit log: every admin mutation writes one row (actor, action, entity, before/after
 * summary diff, keyed IP hash, time). Written inside the Server Action, after the change
 * succeeded. Never on reader paths. Failures are logged, never block the mutation.
 */

type Snap = Record<string, unknown> | null | undefined;

/** Fields too large or too sensitive to store; a change is recorded as "(變更 n → m 字元)". */
const BULKY = new Set(["source", "hast", "body", "data", "description", "sizes", "repoData", "exif", "keywords"]);
const SECRET = /token|secret|password|key$/i;
const MAX_VAL = 160;

function short(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > MAX_VAL ? s.slice(0, MAX_VAL) + "…" : s;
}

function same(a: unknown, b: unknown) {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return false;
}

/** Shallow field diff → { field: [before, after] }. */
export function diffSnap(before: Snap, after: Snap, ignore: string[] = ["updatedAt", "createdAt"]) {
  const out: Record<string, [unknown, unknown]> = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    if (ignore.includes(k)) continue;
    const a = before?.[k];
    const b = after?.[k];
    if (same(a, b)) continue;
    if (SECRET.test(k)) out[k] = ["••••", "••••"];
    else if (BULKY.has(k)) {
      const la = a == null ? 0 : (typeof a === "string" ? a : JSON.stringify(a)).length;
      const lb = b == null ? 0 : (typeof b === "string" ? b : JSON.stringify(b)).length;
      out[k] = [tx.chars(la), tx.chars(lb)];
    } else out[k] = [short(a), short(b)];
  }
  return out;
}

export type AuditInput = {
  action: string;
  entityType: string;
  entityId?: string | number | null;
  label?: string | null;
  summary?: string | null;
  before?: Snap;
  after?: Snap;
  /** Pre-computed diff (overrides before/after). */
  diff?: Record<string, unknown> | null;
  /** System actor (cron) — skips the session lookup. */
  system?: boolean;
  /** Explicit actor (e.g. right after sign-in, before the session cookie is readable). */
  actor?: { id: string; name: string };
};

export async function audit(a: AuditInput) {
  try {
    const db = await getDb();
    let actorId: string | null = null;
    let actorName: string | null = tx.system;
    let ipHash: string | null = null;
    if (!a.system) {
      const [u, meta] = await Promise.all([a.actor ? Promise.resolve(a.actor) : getCurrentUser().catch(() => null), requestMeta().catch(() => null)]);
      actorId = u?.id ?? null;
      actorName = u?.name ?? tx.signedOut;
      if (meta?.ip) ipHash = await hashIp(meta.ip).catch(() => null);
    }
    const diff = a.diff ?? (a.before !== undefined || a.after !== undefined ? diffSnap(a.before, a.after) : null);
    const diffJson = diff && Object.keys(diff).length ? JSON.stringify(diff).slice(0, 8000) : null;
    await db.insert(auditLog).values({
      at: Date.now(),
      actorId,
      actorName,
      action: a.action.slice(0, 60),
      entityType: a.entityType.slice(0, 30),
      entityId: a.entityId == null ? null : String(a.entityId).slice(0, 80),
      entityLabel: a.label?.slice(0, 200) ?? null,
      summary: a.summary?.slice(0, 300) ?? null,
      diff: diffJson,
      ipHash,
    });
  } catch (e) {
    console.error("[audit]", e);
  }
}

/** Retention (cron, hourly). */
export async function auditCleanup(days: number) {
  const db = await getDb();
  await db.run(sql`DELETE FROM audit_log WHERE at < ${Date.now() - Math.max(7, days) * 86_400_000}`);
}

/** Labels for the 稽核日誌 page. */
export const AUDIT_ENTITY: Record<string, string> = {
  post: tx.post, page: tx.page, category: tx.category, tag: tx.tag, media: tx.media, comment: tx.comment, user: tx.user,
  session: tx.session, passkey: tx.passkey, settings: tx.settings, security: tx.security, ban: tx.ban, waf: tx.wafRule,
  trash: tx.trash, link: tx.link, work: tx.work, album: tx.album, subscriber: tx.subscriber, site: tx.site,
};
export const AUDIT_VERB: Record<string, string> = {
  create: tx.create, update: tx.update, publish: tx.publish, unpublish: tx.unpublish, schedule: tx.schedule, trash: tx.moveTrash,
  restore: tx.restoreFromTrash, purge: tx.deletePermanently, revision_restore: tx.restoreRevision, delete: tx.delete, approve: tx.approve, spam: tx.markSpam,
  pending: tx.returnPending, trust: tx.trust, untrust: tx.untrust, invite: tx.invite, role: tx.changeRole, status: tx.changeStatus,
  revoke: tx.revoke, upload: tx.upload, bulk_status: tx.bulkStatusChange, revalidate: tx.regenerate, clear: tx.clear, cleanup: tx.cleanUp,
  add: tx.create, remove: tx.remove, confirm: tx.confirmSubscription, campaign_cancel: tx.stopSending,  unsubscribe: tx.unsubscribe, resubscribe: tx.resubscribe, toggle: tx.toggle, sync: tx.sync, check: tx.check, export: tx.export, login: tx.sign,
};
