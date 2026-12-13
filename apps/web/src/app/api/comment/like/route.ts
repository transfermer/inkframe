import tx from "@locale/app/api/comment/like/route";
import { and, eq, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { randomToken, sha256Hex } from "@/server/auth/crypto";
import { purgeComments } from "@/server/comments";
import { getDb } from "@/server/db";
import { commentLikes, comments } from "@/server/db/schema";
import { json, readJson, sameOrigin } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { guard, hashIp, logEvent } from "@/server/security";

export const dynamic = "force-dynamic";

const VOTER_COOKIE = "if_v";

/** POST /api/comment/like { id } — one like per (cookie) AND per (hashed IP). */
export async function POST(req: Request) {
  const g = await guard("/api/comment/like");
  if (!g.ok) return json({ error: tx.blocked }, 403);
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  const sec = g.settings.security;
  const rl = await rateLimit(`like:${g.ctx.ip}`, sec.likeLimit, sec.rateWindowSec);
  if (!rl.ok) {
    logEvent("rate", g.ctx, "like");
    return json({ error: tx.tooManyRequests }, 429);
  }
  const b = await readJson<{ id?: number }>(req, 200);
  const id = Number(b?.id);
  if (!Number.isInteger(id) || id <= 0) return json({ error: tx.invalidData }, 400);
  const db = await getDb();
  const c = await db.select({ id: comments.id, postId: comments.postId, likes: comments.likes, status: comments.status }).from(comments).where(eq(comments.id, id)).get();
  if (!c || c.status !== "approved") return json({ error: tx.commentNotFound }, 404);

  const jar = await cookies();
  let token = jar.get(VOTER_COOKIE)?.value;
  if (!token || token.length < 16 || token.length > 64) {
    token = randomToken(18);
    jar.set(VOTER_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: new URL(req.url).protocol === "https:", path: "/api/comment", maxAge: 365 * 86400 });
  }
  const voters = [`c:${(await sha256Hex(token)).slice(0, 32)}`, `i:${await hashIp(g.ctx.ip)}`];
  const dup = await db.select({ voter: commentLikes.voter }).from(commentLikes).where(and(eq(commentLikes.commentId, id), inArray(commentLikes.voter, voters))).get();
  if (dup) return json({ ok: true, liked: true, dup: true, likes: c.likes });
  const now = Date.now();
  await db.insert(commentLikes).values(voters.map((voter) => ({ commentId: id, voter, createdAt: now }))).onConflictDoNothing();
  const up = await db.update(comments).set({ likes: sql`${comments.likes} + 1` }).where(eq(comments.id, id)).returning({ likes: comments.likes }).get();
  purgeComments(c.postId);
  return json({ ok: true, liked: true, dup: false, likes: up?.likes ?? c.likes + 1 });
}
