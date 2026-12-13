import tx from "@locale/app/api/comment/route";
import type { PowSolution } from "@/lib/pow";
import { getCurrentUser } from "@/server/auth/session";
import { submitComment } from "@/server/comments";
import { json, readJson, sameOrigin } from "@/server/http";
import { POW_MESSAGES, verifySolution } from "@/server/pow";
import { rateLimit } from "@/server/rate-limit";
import { guard, logEvent } from "@/server/security";

export const dynamic = "force-dynamic";

type Body = { postId?: number; parentId?: number | null; name?: string; email?: string; body?: string; website?: string; pow?: PowSolution };

/**
 * POST /api/comment — order matters for cost: ban/WAF (memo) → rate limit (1 write)
 * → honeypot → PoW (HMAC + 1 SHA-256 + 1 write) → DB checks + insert.
 */
export async function POST(req: Request) {
  const g = await guard("/api/comment");
  if (!g.ok) return json({ error: tx.connectionHasBeenBlocked }, 403);
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  const sec = g.settings.security;
  const rl = await rateLimit(`comment:${g.ctx.ip}`, sec.commentLimit, sec.rateWindowSec);
  if (!rl.ok) {
    logEvent("rate", g.ctx, "comment");
    return json({ error: tx.tooManyCommentsTry(Math.ceil(rl.retryAfter / 60)) }, 429, { "Retry-After": String(rl.retryAfter) });
  }
  const b = await readJson<Body>(req);
  if (!b || !Number.isInteger(b.postId)) return json({ error: tx.invalidData }, 400);
  if (b.website) {
    logEvent("honeypot", g.ctx, `post ${b.postId}`);
    return json({ error: tx.submitFailed }, 400);
  }
  const v = await verifySolution(b.pow, `post-${b.postId}`, sec.minFillSec * 1000);
  if (!v.ok) {
    logEvent(v.reason === "fast" ? "fast" : "pow", g.ctx, v.reason);
    return json({ error: POW_MESSAGES[v.reason], code: v.reason }, 400);
  }
  const user = await getCurrentUser();
  const r = await submitComment({ postId: b.postId!, parentId: b.parentId ?? null, name: b.name, email: b.email, body: b.body ?? "" }, g.ctx, g.settings, user);
  if (!r.ok) return json({ error: r.error }, r.status);
  return json(r);
}
