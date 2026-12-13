import tx from "@locale/app/api/subscribe/route";
import { eq } from "drizzle-orm";
import { randomToken } from "@/server/auth/crypto";
import { emailHash } from "@/server/comments";
import { getDb, getEnv, platform } from "@/server/db";
import { subscribers } from "@/server/db/schema";
import { json, readJson, sameOrigin } from "@/server/http";
import { confirmMail, mailConfig, quota, sendMails, subscriptionsOn, type Scope } from "@/server/mail";
import { POW_MESSAGES, verifySolution } from "@/server/pow";
import { rateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { maskEmail } from "@/lib/format";
import { guard, hashIp, logEvent } from "@/server/security";

export const dynamic = "force-dynamic";

type Body = { email?: string; scope?: Partial<Scope>; website?: string; pow?: { token: string; nonce: string } };

const EMAIL = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

/**
 * POST /api/subscribe — double opt-in. Guarded like comments: ban/WAF, same-origin, honeypot,
 * PoW (scope "subscribe", min fill time), per-IP rate limit. The answer never reveals whether
 * an address is already subscribed.
 */
export async function POST(req: Request) {
  const g = await guard("/api/subscribe");
  if (!g.ok) return json({ error: tx.blocked }, 403);
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  const env = await getEnv();
  const settings = g.settings;
  if (!subscriptionsOn(settings, env)) return json({ error: tx.subscriptionsNotOpenRight }, 404);
  const rl = await rateLimit(`sub:${g.ctx.ip}`, settings.subscribe.subscribeLimit, 3600);
  if (!rl.ok) {
    logEvent("rate", g.ctx, "subscribe");
    return json({ error: tx.tooManyRequestsPlease }, 429, { "Retry-After": String(rl.retryAfter) });
  }
  const body = await readJson<Body>(req, 4000);
  if (!body) return json({ error: tx.invalidFormat }, 400);
  if (body.website) {
    logEvent("honeypot", g.ctx, "subscribe");
    return json({ error: tx.submitFailed }, 400);
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return json({ error: tx.invalidEmailAddress }, 400);
  const pow = await verifySolution(body.pow, "subscribe", Math.max(0, settings.security.minFillSec) * 1000);
  if (!pow.ok) {
    logEvent("pow", g.ctx, `subscribe ${pow.reason}`);
    return json({ error: POW_MESSAGES[pow.reason], code: pow.reason }, 400);
  }
  const scope: Scope = {
    all: body.scope?.all !== false,
    categories: (body.scope?.categories ?? []).filter((x) => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, 30),
    tags: (body.scope?.tags ?? []).filter((x) => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, 30),
  };
  if (!scope.categories.length && !scope.tags.length) scope.all = true;
  const db = await getDb();
  const hash = await emailHash(email);
  const now = Date.now();
  const ipHash = await hashIp(g.ctx.ip);
  const existing = await db.select().from(subscribers).where(eq(subscribers.emailHash, hash)).get();
  let row = existing;
  if (!existing) {
    row = await db.insert(subscribers).values({ email, emailHash: hash, status: "pending", token: randomToken(24), scope: JSON.stringify(scope), ipHash, createdAt: now }).returning().get();
    await audit({ system: true, action: "subscriber.create", entityType: "subscriber", entityId: row.id, label: maskEmail(email), summary: tx.guestSubscriptionPendingConfirmation });
  } else if (existing.status === "confirmed") {
    // update the scope only after a new confirmation? keep it simple: scope changes need the link again
    return json({ ok: true, message: tx.checkInboxClickConfirmation });
  } else {
    const resend = existing.status === "unsubscribed" || !existing.confirmSentAt || now - existing.confirmSentAt > 10 * 60_000;
    if (!resend) return json({ ok: true, message: tx.checkInboxClickConfirmation });
    row = await db.update(subscribers).set({ status: "pending", token: randomToken(24), scope: JSON.stringify(scope), ipHash, confirmSentAt: null, unsubscribedAt: null }).where(eq(subscribers.id, existing.id)).returning().get();
    if (existing.status === "unsubscribed") await audit({ system: true, action: "subscriber.resubscribe", entityType: "subscriber", entityId: existing.id, label: maskEmail(email), summary: tx.resubscribePendingConfirmation });
  }
  // Send the confirmation now when the daily cap allows; otherwise the cron sends it later.
  const cfg = mailConfig(env)!;
  const q = await quota(settings);
  if (q.left > 0 && row) {
    const base = (settings.site.url || env.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");
    const r = row;
    platform.waitUntil(
      (async () => {
        const sent = await sendMails(cfg, env, [confirmMail(settings.site.title, base, r)], `confirm-${r.id}-${r.token.slice(0, 8)}`);
        if (sent.ok) await db.update(subscribers).set({ confirmSentAt: Date.now() }).where(eq(subscribers.id, r.id));
        else console.error("[subscribe] confirm mail failed", sent.status, sent.error);
      })(),
    );
  }
  return json({ ok: true, message: tx.checkInboxClickConfirmation });
}
