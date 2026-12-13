import tx from "@locale/server/comments";
import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { countLinks, plainExcerpt } from "@/lib/comment-md";
import { isStaff } from "@/lib/rbac";
import type { SessionUser } from "./auth/session";
import { getDb, getEnv } from "./db";
import { comments, commentTrust, posts, users, type Comment } from "./db/schema";
import { moderatorIds, notify, type OutgoingNotification } from "./notify";
import { hmac, logEvent, type ClientCtx } from "./security";
import type { AllSettings } from "./settings";

export type PublicComment = {
  id: number;
  parentId: number | null;
  depth: number;
  name: string;
  /** https avatar for GitHub accounts, else null (identicon from `ident`). */
  avatar: string | null;
  ident: string;
  staff: boolean;
  body: string;
  likes: number;
  createdAt: number;
  deleted?: boolean;
};

export type CommentsPayload = {
  postId: number;
  enabled: boolean;
  count: number;
  github: boolean;
  generatedAt: number;
  comments: PublicComment[];
};

export const commentsPath = (postId: number) => `/api/c/${postId}`;

/** Purge the cached comments payload of one post (OpenNext tag cache → global). */
export function purgeComments(postId: number) {
  try {
    revalidatePath(commentsPath(postId));
  } catch (e) {
    console.error("[comments] purge failed", e);
  }
}

/** Builds the cached JSON for /api/c/:postId (runs only after a purge). */
export async function buildPayload(postId: number, settings: AllSettings): Promise<CommentsPayload | null> {
  const db = await getDb();
  const post = await db.select({ id: posts.id, status: posts.status, visibility: posts.visibility, commentsEnabled: posts.commentsEnabled }).from(posts).where(eq(posts.id, postId)).get();
  if (!post || post.status !== "published" || post.visibility === "private") return null;
  const rows = await db
    .select({
      id: comments.id, parentId: comments.parentId, depth: comments.depth, name: comments.authorName, emailHash: comments.emailHash,
      userId: comments.userId, body: comments.body, likes: comments.likes, createdAt: comments.createdAt, status: comments.status,
      avatarUrl: users.avatarUrl, role: users.role,
    })
    .from(comments)
    .leftJoin(users, eq(users.id, comments.userId))
    .where(and(eq(comments.postId, postId), inArray(comments.status, ["approved", "deleted"])))
    .orderBy(asc(comments.id))
    .limit(2000)
    .all();
  // keep tombstones only when they still hold approved replies
  const keep = new Set(rows.filter((r) => r.status === "approved").map((r) => r.id));
  for (let pass = 0; pass < 3; pass++) for (const r of rows) if (keep.has(r.id) && r.parentId) keep.add(r.parentId);
  const env = await getEnv();
  const out: PublicComment[] = [];
  for (const r of rows) {
    if (!keep.has(r.id)) continue;
    const deleted = r.status === "deleted";
    out.push({
      id: r.id,
      parentId: r.parentId,
      depth: r.depth,
      name: deleted ? "" : r.name,
      avatar: !deleted && r.avatarUrl && r.avatarUrl.startsWith("https://") ? r.avatarUrl : null,
      ident: deleted ? "" : (await hmac(`av:${r.emailHash ?? r.userId ?? r.name}`)).slice(0, 12),
      staff: !deleted && !!r.role && isStaff(r.role),
      body: deleted ? "" : r.body,
      likes: deleted ? 0 : r.likes,
      createdAt: r.createdAt,
      ...(deleted ? { deleted: true } : {}),
    });
  }
  return {
    postId,
    enabled: settings.comments.enabled && post.commentsEnabled,
    count: out.filter((c) => !c.deleted).length,
    github: !!env.GITHUB_CLIENT_ID,
    generatedAt: Date.now(),
    comments: out,
  };
}

export async function emailHash(email: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type SubmitInput = { postId: number; parentId?: number | null; name?: string; email?: string; body: string };
export type SubmitResult = { ok: true; id: number; status: "approved" | "pending" } | { ok: false; status: number; error: string };

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

function keywordHit(body: string, name: string, keywords: string[]) {
  const hay = `${name}\n${body}`.toLowerCase();
  for (const k of keywords) {
    const kw = k.trim();
    if (!kw) continue;
    if (kw.length > 2 && kw.startsWith("/") && kw.endsWith("/")) {
      try {
        if (new RegExp(kw.slice(1, -1).slice(0, 200), "i").test(hay)) return kw;
      } catch {
        /* bad regex: ignore */
      }
    } else if (hay.includes(kw.toLowerCase())) return kw;
  }
  return null;
}

/** All checks that need the DB happen here; PoW / honeypot / rate / ban are done by the route first. */
export async function submitComment(input: SubmitInput, ctx: ClientCtx, settings: AllSettings, user: SessionUser | null): Promise<SubmitResult> {
  const db = await getDb();
  const sec = settings.security;
  const body = (input.body ?? "").replace(/\r\n?/g, "\n").trim();
  if ([...body].length < 2) return { ok: false, status: 400, error: tx.commentTooShort };
  if ([...body].length > 5000) return { ok: false, status: 400, error: tx.commentTooLongMax };

  let name: string;
  let hash: string | null = null;
  if (user) {
    name = user.name;
  } else {
    name = (input.name ?? "").trim().replace(/\s+/g, " ");
    const email = (input.email ?? "").trim();
    if ([...name].length < 1 || [...name].length > 40) return { ok: false, status: 400, error: tx.pleaseEnterNameUp };
    if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false, status: 400, error: tx.invalidEmailAddress };
    hash = await emailHash(email);
  }

  const post = await db.select({ id: posts.id, slug: posts.slug, title: posts.title, status: posts.status, visibility: posts.visibility, commentsEnabled: posts.commentsEnabled }).from(posts).where(eq(posts.id, input.postId)).get();
  if (!post || post.status !== "published" || post.visibility === "private") return { ok: false, status: 404, error: tx.postNotFound };
  if (!settings.comments.enabled || !post.commentsEnabled) return { ok: false, status: 403, error: tx.commentsClosedPost };

  let parent: Pick<Comment, "id" | "parentId" | "depth" | "userId" | "status"> | undefined;
  let depth = 0;
  if (input.parentId) {
    parent = await db.select({ id: comments.id, parentId: comments.parentId, depth: comments.depth, userId: comments.userId, status: comments.status }).from(comments).where(and(eq(comments.id, input.parentId), eq(comments.postId, post.id))).get();
    if (!parent || parent.status !== "approved") return { ok: false, status: 400, error: tx.commentRepliedDoesntExist };
    depth = Math.min(2, parent.depth + 1);
  }
  // three levels max: replying to a level-3 comment attaches to its parent (same thread)
  const parentId = parent ? (parent.depth >= 2 ? parent.parentId : parent.id) : null;

  const links = countLinks(body);
  if (links > sec.maxLinks) {
    logEvent("links", ctx, `${links} links`);
    return { ok: false, status: 400, error: tx.tooManyLinksMax(sec.maxLinks) };
  }

  const staff = !!user && isStaff(user.role);
  let status: "approved" | "pending" | "spam" = "pending";
  let spamReason: string | null = null;
  const kw = staff ? null : keywordHit(body, name, sec.keywords);
  if (kw) {
    status = "spam";
    spamReason = tx.keyword(kw);
    logEvent("keyword", ctx, kw);
  } else if (staff || settings.comments.moderation === "none") {
    status = "approved";
  } else {
    const ids = [user ? `u:${user.id}` : null, hash ? `e:${hash}` : null].filter((x): x is string => !!x);
    const trusted = ids.length ? await db.select({ identity: commentTrust.identity }).from(commentTrust).where(inArray(commentTrust.identity, ids)).get() : undefined;
    if (trusted) status = "approved";
    else if (settings.comments.moderation === "known") {
      const prev = await db
        .select({ id: comments.id })
        .from(comments)
        .where(and(eq(comments.status, "approved"), user ? eq(comments.userId, user.id) : eq(comments.emailHash, hash ?? "")))
        .get();
      if (prev) status = "approved";
    }
  }

  const now = Date.now();
  const row = await db
    .insert(comments)
    .values({
      postId: post.id, parentId, depth, userId: user?.id ?? null, authorName: name, emailHash: hash, body, status,
      ip: ctx.ip, userAgent: ctx.ua.slice(0, 200), spamReason, createdAt: now, updatedAt: now, approvedAt: status === "approved" ? now : null,
    })
    .returning({ id: comments.id })
    .get();

  const out: OutgoingNotification[] = [];
  if (status === "pending") {
    for (const uid of await moderatorIds()) out.push({ userId: uid, kind: "comment_pending", title: tx.newCommentAwaitingModeration(post.title), body: tx.text(name, plainExcerpt(body)), link: "/admin/comments?status=pending" });
  }
  if (status === "approved") {
    out.push(...(await replyNotifications([{ id: row.id, parentId, authorName: name, userId: user?.id ?? null, body }], post)));
    purgeComments(post.id);
  }
  if (out.length) await notify(out);
  // spam is reported as pending so bots learn nothing
  return { ok: true, id: row.id, status: status === "approved" ? "approved" : "pending" };
}

/** "Someone replied to you" for registered authors of the parent comment. */
export async function replyNotifications(
  rows: { id: number; parentId: number | null; authorName: string; userId: string | null; body: string }[],
  post: { slug: string; title: string },
): Promise<OutgoingNotification[]> {
  const parentIds = [...new Set(rows.map((r) => r.parentId).filter((x): x is number => !!x))];
  if (!parentIds.length) return [];
  const db = await getDb();
  const parents = await db.select({ id: comments.id, userId: comments.userId }).from(comments).where(inArray(comments.id, parentIds)).all();
  const out: OutgoingNotification[] = [];
  for (const r of rows) {
    const p = parents.find((x) => x.id === r.parentId);
    if (!p?.userId || p.userId === r.userId) continue;
    out.push({ userId: p.userId, kind: "comment_reply", title: tx.repliedComment(r.authorName, post.title), body: plainExcerpt(r.body), link: `/posts/${post.slug}#c-${r.id}` });
  }
  return out;
}

export type ModerationAction = "approve" | "spam" | "delete" | "pending";

/** Moderation (admin): status changes + notifications + one purge per touched post. */
export async function moderate(ids: number[], action: ModerationAction, actorId: string) {
  const db = await getDb();
  const list = ids.slice(0, 200);
  if (!list.length) return { changed: 0 };
  const rows = await db
    .select({ c: comments, slug: posts.slug, title: posts.title })
    .from(comments)
    .innerJoin(posts, eq(posts.id, comments.postId))
    .where(inArray(comments.id, list))
    .all();
  const now = Date.now();
  const touched = new Set<number>();
  const out: OutgoingNotification[] = [];
  for (const { c, slug, title } of rows) {
    const wasPublic = c.status === "approved" || c.status === "deleted";
    if (action === "delete") {
      const child = await db.select({ id: comments.id }).from(comments).where(and(eq(comments.parentId, c.id), or(eq(comments.status, "approved"), eq(comments.status, "deleted")))).get();
      if (child && wasPublic) await db.update(comments).set({ status: "deleted", body: "", updatedAt: now }).where(eq(comments.id, c.id));
      else {
        const { trashCommentSnapshot } = await import("./trash");
        await trashCommentSnapshot(c, { id: actorId, name: "" });
        await db.delete(comments).where(eq(comments.id, c.id));
      }
      if (wasPublic) touched.add(c.postId);
      continue;
    }
    const next = action === "approve" ? "approved" : action === "spam" ? "spam" : "pending";
    if (c.status === next) continue;
    await db.update(comments).set({ status: next, updatedAt: now, approvedAt: next === "approved" ? c.approvedAt ?? now : c.approvedAt }).where(eq(comments.id, c.id));
    if (wasPublic || next === "approved") touched.add(c.postId);
    if (c.userId && c.userId !== actorId && (next === "approved" || next === "spam")) {
      out.push({ userId: c.userId, kind: "moderation_result", title: next === "approved" ? tx.commentWasApproved(title) : tx.commentWasNotApproved(title), body: plainExcerpt(c.body), link: next === "approved" ? `/posts/${slug}#c-${c.id}` : null });
    }
    if (next === "approved" && !c.approvedAt) out.push(...(await replyNotifications([{ id: c.id, parentId: c.parentId, authorName: c.authorName, userId: c.userId, body: c.body }], { slug, title })));
  }
  if (out.length) await notify(out);
  for (const p of touched) purgeComments(p);
  return { changed: rows.length };
}

export async function pendingCount() {
  const db = await getDb();
  const r = await db.get<{ n: number }>(sql`SELECT count(*) AS n FROM comments WHERE status = 'pending'`);
  return r?.n ?? 0;
}
