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
      out[k] = [`(${la} 字元)`, `(${lb} 字元)`];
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
    let actorName: string | null = "系統";
    let ipHash: string | null = null;
    if (!a.system) {
      const [u, meta] = await Promise.all([a.actor ? Promise.resolve(a.actor) : getCurrentUser().catch(() => null), requestMeta().catch(() => null)]);
      actorId = u?.id ?? null;
      actorName = u?.name ?? "（未登入）";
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
  post: "文章", page: "頁面", category: "分類", tag: "標籤", media: "媒體", comment: "留言", user: "使用者",
  session: "登入工作階段", passkey: "通行金鑰", settings: "設定", security: "安全", ban: "封鎖", waf: "WAF 規則",
  trash: "回收桶", link: "友鏈", work: "作品", album: "相簿", subscriber: "訂閱者", site: "網站",
};
export const AUDIT_VERB: Record<string, string> = {
  create: "新增", update: "更新", publish: "發布", unpublish: "取消發布", schedule: "排程", trash: "移至回收桶",
  restore: "從回收桶還原", purge: "永久刪除", revision_restore: "還原版本", delete: "刪除", approve: "核准", spam: "標為垃圾",
  pending: "退回待審", trust: "信任", untrust: "取消信任", invite: "邀請", role: "變更角色", status: "變更狀態",
  revoke: "撤銷", upload: "上傳", bulk_status: "批次變更狀態", revalidate: "重新生成", clear: "清除", cleanup: "清理",
  add: "新增", remove: "移除", confirm: "確認訂閱", campaign_cancel: "停止寄送",  unsubscribe: "取消訂閱", resubscribe: "重新訂閱", toggle: "切換", sync: "同步", check: "檢查", export: "匯出", login: "登入",
};
