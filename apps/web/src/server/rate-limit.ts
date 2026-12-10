import "server-only";
import { sql } from "drizzle-orm";
import { getDb, platform } from "./db";
import { rateLimits } from "./db/schema";

export type RateResult = { ok: boolean; remaining: number; retryAfter: number };

/**
 * Fixed-window counter. Uses RATE_LIMIT_KV when bound, otherwise D1/SQLite
 * (default: KV Free allows only 1,000 writes/day, D1 Free allows 100,000 rows/day).
 */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<RateResult> {
  const now = Date.now();
  const kv = await platform.getRateLimitKV();
  if (kv) {
    const k = `rl:${key}:${Math.floor(now / (windowSec * 1000))}`;
    const n = Number((await kv.get(k)) ?? 0) + 1;
    await kv.put(k, String(n), { expirationTtl: Math.max(60, windowSec) });
    return { ok: n <= limit, remaining: Math.max(0, limit - n), retryAfter: windowSec };
  }
  const db = await getDb();
  const resetAt = now + windowSec * 1000;
  const row = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.resetAt} < ${now} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${rateLimits.resetAt} < ${now} THEN ${resetAt} ELSE ${rateLimits.resetAt} END`,
      },
    })
    .returning()
    .get();
  const count = row?.count ?? 1;
  return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfter: Math.ceil(((row?.resetAt ?? resetAt) - now) / 1000) };
}
