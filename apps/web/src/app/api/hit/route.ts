import { cleanPath, isBot, recordHit, refHost } from "@/server/analytics";
import { platform } from "@/server/db";
import { NO_STORE, sameOrigin } from "@/server/http";
import { logError } from "@/server/ops";
import { guard } from "@/server/security";

export const dynamic = "force-dynamic";

const done = (status = 204) => new Response(null, { status, headers: NO_STORE });

/**
 * POST /api/hit — analytics beacon (navigator.sendBeacon from reader pages). Same-origin only,
 * bots dropped by UA, per-isolate rate limit, no cookies, no IP stored. The D1 batch runs in
 * waitUntil so the response returns immediately. Always 204 (never reveals why a hit was dropped),
 * except 403 for cross-origin and 413 for oversized bodies.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return done(403);
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
  if (isBot(ua)) return done();
  const text = await req.text();
  if (text.length > 1500) return done(413);
  let body: { p?: unknown; r?: unknown } | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    return done();
  }
  const path = cleanPath(body?.p);
  if (!path) return done();
  const g = await guard(path);
  if (!g.ok || !g.settings.analytics.enabled) return done();
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  platform.waitUntil(
    recordHit({ path, ref: refHost(body?.r, host), ua, ip: g.ctx.ip, country: g.ctx.country }, g.settings).catch((e) => logError("api/hit", e, path)),
  );
  return done();
}
