"use server";

import { and, eq } from "drizzle-orm";
import { requirePermission } from "../auth/session";
import { moderate, purgeComments, type ModerationAction } from "../comments";
import { getDb } from "../db";
import { comments, commentTrust } from "../db/schema";
import { audit } from "../audit";
import { act, UserError } from "./_util";

export async function moderateComments(ids: number[], action: ModerationAction) {
  return act(async () => {
    const me = await requirePermission("comments.moderate");
    if (!["approve", "spam", "delete", "pending"].includes(action)) throw new UserError("未知操作");
    const clean = ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const r = await moderate(clean, action, me.id);
    await audit({ action: `comment.${action}`, entityType: "comment", entityId: clean.slice(0, 20).join(","), label: `${clean.length} 則留言`, summary: `${r.changed} 則已處理${action === "delete" ? "（無回覆者移至回收桶）" : ""}` });
    return r;
  });
}

/** Trust the author of a comment (future comments auto-approve) and approve their pending ones. */
export async function trustCommentAuthor(commentId: number) {
  return act(async () => {
    const me = await requirePermission("comments.moderate");
    const db = await getDb();
    const c = await db.select().from(comments).where(eq(comments.id, commentId)).get();
    if (!c) throw new UserError("找不到留言");
    const identity = c.userId ? `u:${c.userId}` : c.emailHash ? `e:${c.emailHash}` : null;
    if (!identity) throw new UserError("此留言沒有可識別的作者");
    await db.insert(commentTrust).values({ identity, label: c.authorName, createdBy: me.id, createdAt: Date.now() }).onConflictDoNothing();
    const pendingIds = (
      await db
        .select({ id: comments.id })
        .from(comments)
        .where(and(eq(comments.status, "pending"), c.userId ? eq(comments.userId, c.userId) : eq(comments.emailHash, c.emailHash!)))
        .all()
    ).map((p) => p.id);
    if (pendingIds.length) await moderate(pendingIds, "approve", me.id);
    await audit({ action: "comment.trust", entityType: "comment", entityId: identity, label: c.authorName, summary: `核准待審 ${pendingIds.length} 則` });
    return { identity, approved: pendingIds.length };
  });
}

export async function untrust(identity: string) {
  return act(async () => {
    await requirePermission("comments.moderate");
    const db = await getDb();
    await db.delete(commentTrust).where(eq(commentTrust.identity, identity));
    await audit({ action: "comment.untrust", entityType: "comment", entityId: identity });
    return null;
  });
}

/** Manual purge of one post's cached comment JSON. */
export async function purgePostComments(postId: number) {
  return act(async () => {
    await requirePermission("comments.moderate");
    purgeComments(postId);
    return null;
  });
}
