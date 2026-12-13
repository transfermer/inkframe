import tx from "@locale/app/api/pow/route";
import { issueChallenge, PowRateError } from "@/server/pow";
import { guard, logEvent } from "@/server/security";
import { json, readJson, sameOrigin } from "@/server/http";

export const dynamic = "force-dynamic";

/** POST /api/pow { scope } → signed challenge with adaptive difficulty. */
export async function POST(req: Request) {
  const g = await guard("/api/pow");
  if (!g.ok) return json({ error: tx.blocked }, 403);
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  const body = await readJson<{ scope?: string | number }>(req, 500);
  const scope = String(body?.scope ?? "");
  if (!/^[a-z0-9:-]{1,40}$/i.test(scope)) return json({ error: "bad scope" }, 400);
  try {
    return json(await issueChallenge(scope, g.ctx, g.settings.security, g.boost));
  } catch (e) {
    if (e instanceof PowRateError) {
      logEvent("rate", g.ctx, "pow");
      return json({ error: tx.tooManyRequestsPlease }, 429, { "Retry-After": String(e.retryAfter) });
    }
    throw e;
  }
}
