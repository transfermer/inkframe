import "server-only";
import { eq, gt, isNull, or, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { cidrContains, parseCidr, parseIp, type ParsedCidr } from "@/lib/ip";
import { b64url, randomToken } from "./auth/crypto";
import { getDb, getEnv, platform } from "./db";
import { bans, securityEvents, settings as settingsTable, wafRules } from "./db/schema";
import { getSettings, type AllSettings } from "./settings";

/**
 * Anti-abuse core for DYNAMIC paths only (comment submit, likes, PoW, auth, login,
 * Server Actions). Reader pages are ISR and never call into this module.
 *
 * Hot path: an isolate-level snapshot of bans + WAF rules + settings (30 s TTL),
 * so a guarded request costs zero extra DB reads most of the time. Writes happen
 * only when something is blocked (sampled event log).
 */

export type ClientCtx = { ip: string; ua: string; path: string; country: string; method: string };

export async function clientCtx(path?: string): Promise<ClientCtx> {
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "0.0.0.0";
  let p = path ?? h.get("x-inkframe-path") ?? "";
  if (!p) {
    const ref = h.get("referer");
    try {
      p = ref ? new URL(ref).pathname : "";
    } catch {
      p = "";
    }
  }
  return {
    ip,
    ua: (h.get("user-agent") ?? "").slice(0, 300),
    path: p.slice(0, 300),
    country: (h.get("cf-ipcountry") ?? "").toUpperCase().slice(0, 4),
    method: h.get("next-action") ? "ACTION" : "POST",
  };
}

type Rule = typeof wafRules.$inferSelect & { re?: RegExp | null };
type State = {
  at: number;
  ipBans: Map<string, { id: number; reason: string | null; expiresAt: number | null }>;
  cidrBans: { c: ParsedCidr; id: number; value: string; expiresAt: number | null }[];
  rules: Rule[];
  settings: AllSettings;
};

/** Kept on globalThis: Next bundles route handlers and Server Actions as separate module
 *  instances, so a module-level variable would not see invalidations from the other layer.
 *  Other isolates (Workers) pick up changes within TTL. */
const G = globalThis as unknown as { __ifSec?: State | null };
const TTL = 30_000;

export function invalidateSecurity() {
  G.__ifSec = null;
}

export async function securityState(): Promise<State> {
  const now = Date.now();
  const memo = G.__ifSec;
  if (memo && now - memo.at < TTL) return memo;
  const db = await getDb();
  const [banRows, ruleRows, settings] = await Promise.all([
    db.select().from(bans).where(or(isNull(bans.expiresAt), gt(bans.expiresAt, now))).limit(5000).all(),
    db.select().from(wafRules).where(eq(wafRules.enabled, true)).limit(500).all(),
    getSettings(),
  ]);
  const ipBans: State["ipBans"] = new Map();
  const cidrBans: State["cidrBans"] = [];
  for (const b of banRows) {
    if (b.kind === "ip") {
      const p = parseIp(b.value);
      ipBans.set(p ? `${p.v}:${p.n}` : b.value, { id: b.id, reason: b.reason, expiresAt: b.expiresAt });
    } else {
      const c = parseCidr(b.value);
      if (c) cidrBans.push({ c, id: b.id, value: b.value, expiresAt: b.expiresAt });
    }
  }
  const rules: Rule[] = ruleRows.map((r) => {
    let re: RegExp | null = null;
    if (r.op === "regex") {
      try {
        re = new RegExp(r.value.slice(0, 200), "i");
      } catch {
        re = null;
      }
    }
    return { ...r, re };
  });
  const next: State = { at: now, ipBans, cidrBans, rules, settings };
  G.__ifSec = next;
  return next;
}

export function ruleMatches(r: Pick<Rule, "field" | "op" | "value"> & { re?: RegExp | null }, ctx: ClientCtx) {
  const subject = r.field === "ua" ? ctx.ua : r.field === "path" ? ctx.path : r.field === "country" ? ctx.country : ctx.ip;
  const s = subject.toLowerCase();
  const v = r.value.toLowerCase();
  switch (r.op) {
    case "equals":
      return s === v;
    case "prefix":
      return s.startsWith(v);
    case "contains":
      return v.length > 0 && s.includes(v);
    case "regex":
      return !!r.re && r.re.test(subject);
  }
}

export function isBanned(state: State, ip: string, now = Date.now()) {
  const p = parseIp(ip);
  const key = p ? `${p.v}:${p.n}` : ip;
  const exact = state.ipBans.get(key);
  if (exact && (!exact.expiresAt || exact.expiresAt > now)) return { id: exact.id, value: ip };
  if (p) for (const b of state.cidrBans) if ((!b.expiresAt || b.expiresAt > now) && cidrContains(b.c, p)) return { id: b.id, value: b.value };
  return null;
}

export type GuardResult = { ok: true; boost: number; ctx: ClientCtx; settings: AllSettings } | { ok: false; reason: "ban" | "waf"; ctx: ClientCtx; settings: AllSettings };

/** Ban + WAF check. Never call from cached reader pages. */
export async function guard(path?: string): Promise<GuardResult> {
  const [state, ctx] = await Promise.all([securityState(), clientCtx(path)]);
  const ban = isBanned(state, ctx.ip);
  if (ban) {
    logEvent("ban", ctx, `ban #${ban.id} ${ban.value}`);
    return { ok: false, reason: "ban", ctx, settings: state.settings };
  }
  let boost = 0;
  for (const r of state.rules) {
    if (!ruleMatches(r, ctx)) continue;
    bumpHits(r.id);
    if (r.action === "block") {
      logEvent("waf", ctx, `rule #${r.id} ${r.field} ${r.op} ${r.value}`);
      return { ok: false, reason: "waf", ctx, settings: state.settings };
    }
    boost += 4;
  }
  return { ok: true, boost, ctx, settings: state.settings };
}

// ── Event log (sampled: one row per ip+kind per 10 s per isolate) ─────────────

const lastLogged = new Map<string, number>();
export function logEvent(kind: string, ctx: ClientCtx, detail?: string) {
  const now = Date.now();
  const k = `${kind}|${ctx.ip}`;
  if ((lastLogged.get(k) ?? 0) > now - 10_000) return;
  lastLogged.set(k, now);
  if (lastLogged.size > 2000) lastLogged.clear();
  platform.waitUntil(
    (async () => {
      const db = await getDb();
      await db.insert(securityEvents).values({ at: now, kind, ip: ctx.ip, country: ctx.country || null, path: ctx.path || null, ua: ctx.ua.slice(0, 200) || null, detail: detail?.slice(0, 300) ?? null });
    })(),
  );
}

const hitBuffer = new Map<number, { n: number; flushed: number }>();
/** Rule hit counter, flushed at most every 10 s per rule per isolate. */
function bumpHits(id: number) {
  const now = Date.now();
  const e = hitBuffer.get(id) ?? { n: 0, flushed: 0 };
  e.n++;
  hitBuffer.set(id, e);
  if (now - e.flushed < 10_000) return;
  const n = e.n;
  e.n = 0;
  e.flushed = now;
  platform.waitUntil(
    (async () => {
      const db = await getDb();
      await db.update(wafRules).set({ hits: sql`${wafRules.hits} + ${n}` }).where(eq(wafRules.id, id));
    })(),
  );
}

// ── Secret (POW_SECRET or a generated key kept in the settings table) ─────────

let keyMemo: Promise<CryptoKey> | null = null;

async function secretString(): Promise<string> {
  const env = await getEnv();
  if (env.POW_SECRET && env.POW_SECRET.length >= 16) return env.POW_SECRET;
  const db = await getDb();
  const row = await db.select().from(settingsTable).where(eq(settingsTable.key, "_secret")).get();
  if (row) return JSON.parse(row.value) as string;
  const gen = randomToken(32);
  await db.insert(settingsTable).values({ key: "_secret", value: JSON.stringify(gen), updatedAt: Date.now() }).onConflictDoNothing();
  const again = await db.select().from(settingsTable).where(eq(settingsTable.key, "_secret")).get();
  return again ? (JSON.parse(again.value) as string) : gen;
}

function hmacKey() {
  if (!keyMemo) {
    keyMemo = secretString()
      .then((s) => crypto.subtle.importKey("raw", new TextEncoder().encode(s), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]))
      .catch((e) => {
        keyMemo = null;
        throw e;
      });
  }
  return keyMemo;
}

export async function hmac(data: string) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), new TextEncoder().encode(data));
  return b64url(new Uint8Array(sig));
}

/** Keyed hash of an IP (likes dedupe) — not reversible with a rainbow table. */
export async function hashIp(ip: string) {
  return (await hmac(`ip:${ip}`)).slice(0, 32);
}

export function suspiciousUa(ua: string) {
  return !ua || /\b(curl|wget|python-requests|python-urllib|go-http-client|libwww|httpclient|okhttp|scrapy|java\/)/i.test(ua);
}

/** Cron housekeeping: expired PoW ids, old events, stale rate-limit rows, expired bans stay (history) but are ignored. */
export async function securityCleanup() {
  const db = await getDb();
  const s = (await getSettings()).security;
  const now = Date.now();
  const keepMs = Math.max(1, s.eventRetentionDays) * 86_400_000;
  await db.run(sql`DELETE FROM pow_used WHERE expires_at < ${now}`);
  await db.run(sql`DELETE FROM security_events WHERE at < ${now - keepMs}`);
  await db.run(sql`DELETE FROM rate_limits WHERE reset_at < ${now - 3_600_000}`);
  await db.run(sql`DELETE FROM auth_challenges WHERE expires_at < ${now}`);
  return { ok: true };
}

