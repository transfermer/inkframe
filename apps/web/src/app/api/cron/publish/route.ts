import { and, eq, isNull, lte } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/server/auth/crypto";
import { runPhase3Jobs } from "@/server/cron";
import { getDb, getEnv } from "@/server/db";
import { posts } from "@/server/db/schema";
import { FEED_PATHS, revalidateContent } from "@/server/revalidate";
import { enqueuePostMail } from "@/server/mail";
import { syncPostSearch } from "@/server/search";
import { recordCronRun } from "@/server/ops";

export const dynamic = "force-dynamic";

/**
 * Internal: invoked by the Worker Cron Trigger (worker.ts, every 10 min) or a host cron
 * (Docker). Not a public API. Query: ?force=1 runs every job now ignoring intervals,
 * ?only=links,works,search,mail,cleanup limits the jobs (tests / manual runs),
 * ?mailday=YYYY-MM-DD counts the mail cap on that UTC day (tests the spill to the next day).
 */
export async function POST(req: NextRequest) {
  const env = await getEnv();
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (!env.CRON_SECRET || !safeEqual(secret, env.CRON_SECRET)) return new NextResponse("Not found", { status: 404 });
  const db = await getDb();
  const now = Date.now();
  const due = await db.select({ id: posts.id, slug: posts.slug }).from(posts).where(and(eq(posts.status, "scheduled"), lte(posts.publishedAt, now), isNull(posts.deletedAt))).all();
  for (const p of due) await db.update(posts).set({ status: "published", updatedAt: now }).where(eq(posts.id, p.id));
  if (due.length) {
    revalidateContent([...due.map((p) => `/posts/${p.slug}`), ...FEED_PATHS]);
    for (const p of due) await syncPostSearch(p.id, p === due[due.length - 1]);
    for (const p of due) await enqueuePostMail(p.id).catch((e) => console.error("[cron] enqueue mail", e));
  }
  const sp = req.nextUrl.searchParams;
  const hourly = new Date(now).getUTCMinutes() < 10 || sp.get("cleanup") === "1";
  const t1 = Date.now();
  const { out: jobs, timings } = await runPhase3Jobs({ force: sp.get("force") === "1", only: sp.get("only"), hourly, mailDay: sp.get("mailday") });
  const all = { publish: { ms: t1 - now, ok: true, summary: `published=${due.length}` }, ...timings };
  await recordCronRun(now, Date.now() - now, all).catch((e) => console.error("[cron] record run", e));
  return NextResponse.json({ published: due.length, cleanup: hourly, jobs, timings: all });
}
