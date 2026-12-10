import { and, eq, lte } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/server/auth/crypto";
import { getDb, getEnv } from "@/server/db";
import { posts } from "@/server/db/schema";
import { FEED_PATHS, revalidateContent } from "@/server/revalidate";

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
  return NextResponse.json({ published: due.length });
}
