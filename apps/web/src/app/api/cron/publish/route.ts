import { and, eq, lte } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/server/auth/crypto";
import { getDb, getEnv } from "@/server/db";
import { posts } from "@/server/db/schema";
import { FEED_PATHS, revalidateContent } from "@/server/revalidate";
import { securityCleanup } from "@/server/security";

export const dynamic = "force-dynamic";

/** Internal: invoked by the Worker Cron Trigger (worker.ts) or a host cron (Docker). Not a public API. */
export async function POST(req: NextRequest) {
  const env = await getEnv();
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (!env.CRON_SECRET || !safeEqual(secret, env.CRON_SECRET)) return new NextResponse("Not found", { status: 404 });
  const db = await getDb();
  const now = Date.now();
  const due = await db.select({ id: posts.id, slug: posts.slug }).from(posts).where(and(eq(posts.status, "scheduled"), lte(posts.publishedAt, now))).all();
  for (const p of due) await db.update(posts).set({ status: "published", updatedAt: now }).where(eq(posts.id, p.id));
  if (due.length) revalidateContent([...due.map((p) => `/posts/${p.slug}`), ...FEED_PATHS]);
  // Phase 2 housekeeping: expired PoW ids, old security events (retention), stale rate-limit rows.
  // Runs on the first tick of each hour (or always with ?cleanup=1).
  let cleanup = false;
  if (new Date(now).getUTCMinutes() < 10 || req.nextUrl.searchParams.get("cleanup") === "1") try {
    await securityCleanup();
    cleanup = true;
  } catch (e) {
    console.error("[cron] cleanup failed", e);
  }
  return NextResponse.json({ published: due.length, cleanup });
}
