import tx from "@locale/server/pow";
import "server-only";
import { leadingZeroBits, type PowChallenge, type PowSolution } from "@/lib/pow";
import { randomToken, safeEqual } from "./auth/crypto";
import { getDb } from "./db";
import { powUsed } from "./db/schema";
import { rateLimit } from "./rate-limit";
import { hmac, suspiciousUa, type ClientCtx } from "./security";
import type { SecuritySettings } from "./settings";

/**
 * Self-hosted proof-of-work captcha.
 * Issue: one rate-limit counter + one HMAC (no row written).
 * Verify: one HMAC + ONE SHA-256 + one INSERT into pow_used (single use).
 * The browser does the expensive part (2^difficulty SHA-256 on average) in a Web Worker.
 */

export class PowRateError extends Error {
  constructor(public retryAfter: number) {
    super("rate");
  }
}

export async function issueChallenge(scope: string, ctx: ClientCtx, s: SecuritySettings, boost = 0): Promise<PowChallenge> {
  const r = await rateLimit(`pow:${ctx.ip}`, s.powLimit, s.rateWindowSec);
  if (!r.ok) throw new PowRateError(r.retryAfter);
  const used = s.powLimit - r.remaining; // requests in this window, including this one
  let difficulty = s.powBase + Math.max(0, Math.floor((used - 3) / 3)) + boost;
  if (suspiciousUa(ctx.ua)) difficulty += 3;
  difficulty = Math.max(8, Math.min(Math.max(s.powBase, s.powMax), difficulty));
  const now = Date.now();
  const exp = now + Math.max(1, s.powTtlMin) * 60_000;
  const payload = `v1.${randomToken(12)}.${scope}.${difficulty}.${now}.${exp}`;
  const token = `${payload}.${await hmac(payload)}`;
  return { token, difficulty, issuedAt: now, expiresAt: exp };
}

export type PowFail = "invalid" | "expired" | "scope" | "fast" | "work" | "replay";

export async function verifySolution(sol: PowSolution | null | undefined, scope: string, minFillMs: number): Promise<{ ok: true } | { ok: false; reason: PowFail }> {
  if (!sol || typeof sol.token !== "string" || typeof sol.nonce !== "string" || sol.token.length > 300 || !/^\d{1,15}$/.test(sol.nonce)) return { ok: false, reason: "invalid" };
  const parts = sol.token.split(".");
  if (parts.length !== 7 || parts[0] !== "v1") return { ok: false, reason: "invalid" };
  const [, id, sc, diffRaw, iatRaw, expRaw, sig] = parts;
  const payload = parts.slice(0, 6).join(".");
  if (!safeEqual(sig, await hmac(payload))) return { ok: false, reason: "invalid" };
  const now = Date.now();
  const iat = Number(iatRaw);
  const exp = Number(expRaw);
  const diff = Number(diffRaw);
  if (sc !== scope) return { ok: false, reason: "scope" };
  if (!(exp > now)) return { ok: false, reason: "expired" };
  if (now - iat < minFillMs) return { ok: false, reason: "fast" };
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${sol.token}:${sol.nonce}`)));
  if (leadingZeroBits(digest) < diff) return { ok: false, reason: "work" };
  const db = await getDb();
  const ins = await db.insert(powUsed).values({ id, expiresAt: exp }).onConflictDoNothing().returning({ id: powUsed.id }).all();
  if (!ins.length) return { ok: false, reason: "replay" };
  return { ok: true };
}

export const POW_MESSAGES: Record<PowFail, string> = {
  invalid: tx.invalidVerificationDataPlease,
  expired: tx.verificationExpiredPleaseSubmit,
  scope: tx.verificationDataMismatch,
  fast: tx.submittedTooFastPlease,
  work: tx.verificationNotPassed,
  replay: tx.verificationWasAlreadyUsed,
};
