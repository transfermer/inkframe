"use server";

import { eq } from "drizzle-orm";
import { normalizeBanValue } from "@/lib/ip";
import { requirePermission } from "../auth/session";
import { getDb } from "../db";
import { bans, securityEvents, wafRules } from "../db/schema";
import { revalidateContent } from "../revalidate";
import { invalidateSecurity, securityCleanup } from "../security";
import { getSettings, saveSettings, type AllSettings } from "../settings";
import { act, UserError } from "./_util";

const clamp = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt;
};

export async function addBan(input: { value: string; reason?: string; hours?: number | null }) {
  return act(async () => {
    const me = await requirePermission("security.manage");
    const v = normalizeBanValue(input.value);
    if (!v) throw new UserError("IP 或 CIDR 格式不正確");
    const db = await getDb();
    const expiresAt = input.hours ? Date.now() + Math.min(24 * 365 * 10, Math.max(0.1, input.hours)) * 3_600_000 : null;
    await db
      .insert(bans)
      .values({ kind: v.kind, value: v.value, reason: input.reason?.slice(0, 200) || null, expiresAt, createdBy: me.id, createdAt: Date.now() })
      .onConflictDoUpdate({ target: bans.value, set: { reason: input.reason?.slice(0, 200) || null, expiresAt, createdBy: me.id, createdAt: Date.now() } });
    invalidateSecurity();
    return null;
  });
}

export async function removeBan(id: number) {
  return act(async () => {
    await requirePermission("security.manage");
    const db = await getDb();
    await db.delete(bans).where(eq(bans.id, id));
    invalidateSecurity();
    return null;
  });
}

export type RuleInput = { field: "ua" | "path" | "country" | "ip"; op: "contains" | "equals" | "prefix" | "regex"; value: string; action: "block" | "challenge"; note?: string };

export async function addRule(input: RuleInput) {
  return act(async () => {
    await requirePermission("security.manage");
    if (!["ua", "path", "country", "ip"].includes(input.field)) throw new UserError("欄位不正確");
    if (!["contains", "equals", "prefix", "regex"].includes(input.op)) throw new UserError("比對方式不正確");
    if (!["block", "challenge"].includes(input.action)) throw new UserError("動作不正確");
    const value = input.value.trim().slice(0, 200);
    if (!value) throw new UserError("請輸入比對值");
    if (input.op === "regex") {
      try {
        new RegExp(value);
      } catch {
        throw new UserError("正規表示式無效");
      }
    }
    const db = await getDb();
    await db.insert(wafRules).values({ field: input.field, op: input.op, value, action: input.action, note: input.note?.slice(0, 120) || null, enabled: true, createdAt: Date.now() });
    invalidateSecurity();
    return null;
  });
}

export async function toggleRule(id: number, enabled: boolean) {
  return act(async () => {
    await requirePermission("security.manage");
    const db = await getDb();
    await db.update(wafRules).set({ enabled }).where(eq(wafRules.id, id));
    invalidateSecurity();
    return null;
  });
}

export async function removeRule(id: number) {
  return act(async () => {
    await requirePermission("security.manage");
    const db = await getDb();
    await db.delete(wafRules).where(eq(wafRules.id, id));
    invalidateSecurity();
    return null;
  });
}

export async function saveSecuritySettings(input: { security: AllSettings["security"]; comments: AllSettings["comments"] }) {
  return act(async () => {
    await requirePermission("security.manage");
    const s = input.security;
    const base = clamp(s.powBase, 8, 24, 14);
    const clean: AllSettings["security"] = {
      keywords: (s.keywords ?? []).map((k) => String(k).trim().slice(0, 120)).filter(Boolean).slice(0, 500),
      maxLinks: clamp(s.maxLinks, 0, 50, 3),
      minFillSec: clamp(s.minFillSec, 0, 120, 3),
      powBase: base,
      powMax: clamp(s.powMax, base, 26, 22),
      powTtlMin: clamp(s.powTtlMin, 1, 240, 30),
      commentLimit: clamp(s.commentLimit, 1, 1000, 6),
      likeLimit: clamp(s.likeLimit, 1, 5000, 40),
      powLimit: clamp(s.powLimit, 1, 5000, 40),
      rateWindowSec: clamp(s.rateWindowSec, 10, 86_400, 600),
      eventRetentionDays: clamp(s.eventRetentionDays, 1, 365, 14),
    };
    for (const k of clean.keywords) {
      if (k.length > 2 && k.startsWith("/") && k.endsWith("/")) {
        try {
          new RegExp(k.slice(1, -1));
        } catch {
          throw new UserError(`關鍵字正規表示式無效：${k}`);
        }
      }
    }
    const comments: AllSettings["comments"] = {
      enabled: !!input.comments.enabled,
      moderation: (["all", "known", "none"] as const).includes(input.comments.moderation) ? input.comments.moderation : "all",
    };
    const before = (await getSettings()).comments;
    await saveSettings("security", clean);
    await saveSettings("comments", comments);
    invalidateSecurity();
    // the site-wide comment switch is baked into static post pages
    if (before.enabled !== comments.enabled) revalidateContent();
    return null;
  });
}

export async function clearEvents() {
  return act(async () => {
    await requirePermission("security.manage");
    const db = await getDb();
    await db.delete(securityEvents);
    return null;
  });
}

export async function runCleanup() {
  return act(async () => {
    await requirePermission("security.manage");
    return securityCleanup();
  });
}
