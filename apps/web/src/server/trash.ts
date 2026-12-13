import tx from "@locale/server/trash";
import "server-only";
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { getDb, getEnv } from "./db";
import {
  albumPhotos, albums, categories, comments, friendLinks, media, pages, postRevisions, posts, postTags, searchDocs, subscribers, tags, trash, works,
} from "./db/schema";
import { purgeComments } from "./comments";
import { FEED_PATHS, revalidateContent, revalidateSection } from "./revalidate";
import { syncPageSearch, syncPostSearch, syncWorkSearch } from "./search";
import { getSettings } from "./settings";
import { getStorage } from "./storage";
import { maskEmail } from "@/lib/format";

/**
 * 回收桶 (recycle bin).
 * - post / page: the row stays (deleted_at set, status forced to draft so every public
 *   query already excludes it); trash.data keeps the previous status.
 * - every other entity: full snapshot (+ relations) in trash.data, row removed. Media
 *   blobs stay in storage until the trash row is purged.
 * Restore puts the row back with the same id. Purge = the old hard delete.
 */

export type TrashType = "post" | "page" | "media" | "category" | "tag" | "comment" | "link" | "work" | "album" | "subscriber";
export const TRASH_LABEL: Record<TrashType, string> = {
  post: tx.post, page: tx.page, media: tx.media, category: tx.category, tag: tx.tag, comment: tx.comment, link: tx.link, work: tx.work, album: tx.album, subscriber: tx.subscriber,
};

type Actor = { id: string; name: string } | null;

async function addRow(type: TrashType, id: number | string, label: string, data: unknown, actor: Actor) {
  const db = await getDb();
  const values = { entityType: type, entityId: String(id), label: label.slice(0, 200) || tx.untitled, data: JSON.stringify(data), deletedBy: actor?.id ?? null, deletedByName: actor?.name ?? null, deletedAt: Date.now() };
  await db.insert(trash).values(values).onConflictDoUpdate({ target: [trash.entityType, trash.entityId], set: values });
}

export class TrashError extends Error {}

// ── move to trash ──────────────────────────────────────────────────────────────

export async function trashPost(id: number, actor: Actor) {
  const db = await getDb();
  const p = await db.select().from(posts).where(eq(posts.id, id)).get();
  if (!p || p.deletedAt) return null;
  await addRow("post", id, p.title, { status: p.status, slug: p.slug }, actor);
  await db.update(posts).set({ deletedAt: Date.now(), status: "draft" }).where(eq(posts.id, id));
  if (p.status === "published") {
    revalidateContent([`/posts/${p.slug}`, ...FEED_PATHS]);
    purgeComments(id);
  }
  await syncPostSearch(id);
  return p;
}

export async function trashPage(id: number, actor: Actor) {
  const db = await getDb();
  const p = await db.select().from(pages).where(eq(pages.id, id)).get();
  if (!p || p.deletedAt) return null;
  await addRow("page", id, p.title, { status: p.status, slug: p.slug }, actor);
  await db.update(pages).set({ deletedAt: Date.now(), status: "draft" }).where(eq(pages.id, id));
  if (p.status === "published") revalidateContent([`/${p.slug}`, ...FEED_PATHS]);
  await syncPageSearch(id);
  return p;
}

export async function trashMedia(id: number, actor: Actor) {
  const db = await getDb();
  const m = await db.select().from(media).where(eq(media.id, id)).get();
  if (!m) return null;
  const memberships = await db.select().from(albumPhotos).where(eq(albumPhotos.mediaId, id)).all();
  await addRow("media", id, m.title || m.alt || m.shortId, { row: m, albums: memberships }, actor);
  await db.delete(media).where(eq(media.id, id));
  if (memberships.length) await revalidateSection("photos", await albumPaths(memberships.map((x) => x.albumId)));
  return m;
}

export async function trashCategory(id: number, actor: Actor) {
  const db = await getDb();
  const c = await db.select().from(categories).where(eq(categories.id, id)).get();
  if (!c) return null;
  const postIds = (await db.select({ id: posts.id }).from(posts).where(eq(posts.categoryId, id)).all()).map((r) => r.id);
  const children = (await db.select({ id: categories.id }).from(categories).where(eq(categories.parentId, id)).all()).map((r) => r.id);
  await addRow("category", id, c.name, { row: c, postIds, children }, actor);
  await db.update(categories).set({ parentId: null }).where(eq(categories.parentId, id));
  await db.update(posts).set({ categoryId: null }).where(eq(posts.categoryId, id));
  await db.delete(categories).where(eq(categories.id, id));
  revalidateContent([`/category/${c.slug}`, ...FEED_PATHS]);
  return c;
}

export async function trashTag(id: number, actor: Actor) {
  const db = await getDb();
  const t = await db.select().from(tags).where(eq(tags.id, id)).get();
  if (!t) return null;
  const postIds = (await db.select({ id: postTags.postId }).from(postTags).where(eq(postTags.tagId, id)).all()).map((r) => r.id);
  await addRow("tag", id, t.name, { row: t, postIds }, actor);
  await db.delete(tags).where(eq(tags.id, id));
  revalidateContent([`/tag/${t.slug}`, ...FEED_PATHS]);
  return t;
}

/** Comments: only hard deletions go to the bin (tombstones keep their row). */
export async function trashCommentSnapshot(row: typeof comments.$inferSelect, actor: Actor) {
  await addRow("comment", row.id, tx.text3(row.authorName, row.body.slice(0, 60)), { row }, actor);
}

export async function trashLink(id: number, actor: Actor) {
  const db = await getDb();
  const l = await db.select().from(friendLinks).where(eq(friendLinks.id, id)).get();
  if (!l) return null;
  await addRow("link", id, l.name, { row: l }, actor);
  await db.delete(friendLinks).where(eq(friendLinks.id, id));
  await revalidateSection("links");
  return l;
}

export async function trashWork(id: number, actor: Actor) {
  const db = await getDb();
  const w = await db.select().from(works).where(eq(works.id, id)).get();
  if (!w) return null;
  await addRow("work", id, w.title, { row: w }, actor);
  await db.delete(works).where(eq(works.id, id));
  await syncWorkSearch(id);
  if (w.status === "published") await revalidateSection("works", [`/works/${w.slug}`]);
  return w;
}

export async function trashAlbum(id: number, actor: Actor) {
  const db = await getDb();
  const a = await db.select().from(albums).where(eq(albums.id, id)).get();
  if (!a) return null;
  const photos = await db.select().from(albumPhotos).where(eq(albumPhotos.albumId, id)).all();
  await addRow("album", id, a.title, { row: a, photos }, actor);
  await db.delete(albums).where(eq(albums.id, id));
  await revalidateSection("photos", [`/photos/${a.slug}`]);
  return a;
}

/** Subscribers: full snapshot (incl. email, so a restore keeps the same token / unsubscribe link). */
export async function trashSubscriber(id: number, actor: Actor) {
  const db = await getDb();
  const s = await db.select().from(subscribers).where(eq(subscribers.id, id)).get();
  if (!s) return null;
  await addRow("subscriber", id, maskEmail(s.email), { row: s }, actor);
  await db.delete(subscribers).where(eq(subscribers.id, id));
  return s;
}

async function albumPaths(ids: number[]) {
  if (!ids.length) return [];
  const db = await getDb();
  return (await db.select({ slug: albums.slug }).from(albums).where(inArray(albums.id, ids)).all()).map((a) => `/photos/${a.slug}`);
}

// ── restore ───────────────────────────────────────────────────────────────────

type Snapshot<T> = { row: T } & Record<string, unknown>;

export async function restoreTrash(trashId: number) {
  const db = await getDb();
  const t = await db.select().from(trash).where(eq(trash.id, trashId)).get();
  if (!t) throw new TrashError(tx.trashItemNotFound);
  const data = JSON.parse(t.data) as Record<string, unknown>;
  const id = Number(t.entityId);
  switch (t.entityType as TrashType) {
    case "post": {
      const p = await db.select().from(posts).where(eq(posts.id, id)).get();
      if (!p) throw new TrashError(tx.postNoLongerExists);
      const status = (data.status as "draft" | "published" | "scheduled") ?? "draft";
      await db.update(posts).set({ deletedAt: null, status }).where(eq(posts.id, id));
      if (status === "published") {
        revalidateContent([`/posts/${p.slug}`, ...FEED_PATHS]);
        purgeComments(id);
      }
      await syncPostSearch(id);
      break;
    }
    case "page": {
      const p = await db.select().from(pages).where(eq(pages.id, id)).get();
      if (!p) throw new TrashError(tx.pageNoLongerExists);
      const status = (data.status as "draft" | "published") ?? "draft";
      await db.update(pages).set({ deletedAt: null, status }).where(eq(pages.id, id));
      if (status === "published") revalidateContent([`/${p.slug}`, ...FEED_PATHS]);
      await syncPageSearch(id);
      break;
    }
    case "media": {
      const s = data as Snapshot<typeof media.$inferSelect> & { albums?: (typeof albumPhotos.$inferSelect)[] };
      const dup = await db.select({ id: media.id }).from(media).where(eq(media.shortId, s.row.shortId)).get();
      if (dup) throw new TrashError(tx.shortLinkAlreadyUse);
      await db.insert(media).values(s.row);
      const alive = s.albums?.length ? (await db.select({ id: albums.id }).from(albums).where(inArray(albums.id, s.albums.map((a) => a.albumId))).all()).map((a) => a.id) : [];
      const ms = (s.albums ?? []).filter((a) => alive.includes(a.albumId));
      if (ms.length) {
        await db.insert(albumPhotos).values(ms).onConflictDoNothing();
        await revalidateSection("photos", await albumPaths(alive));
      }
      break;
    }
    case "category": {
      const s = data as Snapshot<typeof categories.$inferSelect> & { postIds?: number[]; children?: number[] };
      const dup = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, s.row.slug)).get();
      if (dup) throw new TrashError(tx.slugAlreadyUsedAnother(s.row.slug));
      const parentOk = s.row.parentId ? await db.select({ id: categories.id }).from(categories).where(eq(categories.id, s.row.parentId)).get() : null;
      await db.insert(categories).values({ ...s.row, parentId: parentOk ? s.row.parentId : null });
      if (s.postIds?.length) await db.update(posts).set({ categoryId: s.row.id }).where(and(inArray(posts.id, s.postIds), isNull(posts.categoryId)));
      if (s.children?.length) await db.update(categories).set({ parentId: s.row.id }).where(and(inArray(categories.id, s.children), isNull(categories.parentId)));
      revalidateContent([`/category/${s.row.slug}`, ...FEED_PATHS]);
      break;
    }
    case "tag": {
      const s = data as Snapshot<typeof tags.$inferSelect> & { postIds?: number[] };
      const dup = await db.select({ id: tags.id }).from(tags).where(eq(tags.slug, s.row.slug)).get();
      if (dup) throw new TrashError(tx.tagAlreadyExists(s.row.slug));
      await db.insert(tags).values(s.row);
      if (s.postIds?.length) {
        const alive = (await db.select({ id: posts.id }).from(posts).where(inArray(posts.id, s.postIds)).all()).map((p) => p.id);
        if (alive.length) await db.insert(postTags).values(alive.map((postId) => ({ postId, tagId: s.row.id }))).onConflictDoNothing();
      }
      revalidateContent([`/tag/${s.row.slug}`, ...FEED_PATHS]);
      break;
    }
    case "comment": {
      const s = data as Snapshot<typeof comments.$inferSelect>;
      const post = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, s.row.postId)).get();
      if (!post) throw new TrashError(tx.commentsPostNoLonger);
      const parentOk = s.row.parentId ? await db.select({ id: comments.id }).from(comments).where(eq(comments.id, s.row.parentId)).get() : true;
      await db.insert(comments).values({ ...s.row, parentId: parentOk ? s.row.parentId : null, depth: parentOk ? s.row.depth : 0 });
      purgeComments(s.row.postId);
      break;
    }
    case "link": {
      const s = data as Snapshot<typeof friendLinks.$inferSelect>;
      await db.insert(friendLinks).values(s.row);
      await revalidateSection("links");
      break;
    }
    case "work": {
      const s = data as Snapshot<typeof works.$inferSelect>;
      const dup = await db.select({ id: works.id }).from(works).where(eq(works.slug, s.row.slug)).get();
      if (dup) throw new TrashError(tx.slugAlreadyUsedAnother2(s.row.slug));
      await db.insert(works).values(s.row);
      await syncWorkSearch(s.row.id);
      if (s.row.status === "published") await revalidateSection("works", [`/works/${s.row.slug}`]);
      break;
    }
    case "album": {
      const s = data as Snapshot<typeof albums.$inferSelect> & { photos?: (typeof albumPhotos.$inferSelect)[] };
      const dup = await db.select({ id: albums.id }).from(albums).where(eq(albums.slug, s.row.slug)).get();
      if (dup) throw new TrashError(tx.slugAlreadyUsedAnother3(s.row.slug));
      await db.insert(albums).values(s.row);
      const ids = (s.photos ?? []).map((p) => p.mediaId);
      const alive = ids.length ? (await db.select({ id: media.id }).from(media).where(inArray(media.id, ids)).all()).map((m) => m.id) : [];
      const ph = (s.photos ?? []).filter((p) => alive.includes(p.mediaId));
      if (ph.length) await db.insert(albumPhotos).values(ph).onConflictDoNothing();
      await revalidateSection("photos", [`/photos/${s.row.slug}`]);
      break;
    }
    case "subscriber": {
      const s = data as Snapshot<typeof subscribers.$inferSelect>;
      const dup = await db.select({ id: subscribers.id }).from(subscribers).where(eq(subscribers.emailHash, s.row.emailHash)).get();
      if (dup) throw new TrashError(tx.emailHasResubscribedCant);
      await db.insert(subscribers).values(s.row);
      break;
    }
    default:
      throw new TrashError(tx.unknownType);
  }
  await db.delete(trash).where(eq(trash.id, trashId));
  return t;
}

// ── purge (permanent) ─────────────────────────────────────────────────────────

export async function purgeTrash(trashId: number) {
  const db = await getDb();
  const t = await db.select().from(trash).where(eq(trash.id, trashId)).get();
  if (!t) return null;
  const id = Number(t.entityId);
  const data = JSON.parse(t.data) as Record<string, unknown>;
  if (t.entityType === "post") {
    const p = await db.select().from(posts).where(eq(posts.id, id)).get();
    if (p?.deletedAt) {
      await db.delete(postRevisions).where(and(eq(postRevisions.entityType, "post"), eq(postRevisions.entityId, id)));
      await db.delete(posts).where(eq(posts.id, id));
      await db.delete(searchDocs).where(eq(searchDocs.key, `post:${id}`));
    }
  } else if (t.entityType === "page") {
    const p = await db.select().from(pages).where(eq(pages.id, id)).get();
    if (p?.deletedAt) {
      await db.delete(postRevisions).where(and(eq(postRevisions.entityType, "page"), eq(postRevisions.entityId, id)));
      await db.delete(pages).where(eq(pages.id, id));
      await db.delete(searchDocs).where(eq(searchDocs.key, `page:${id}`));
    }
  } else if (t.entityType === "media") {
    const row = (data as { row: typeof media.$inferSelect }).row;
    try {
      const [settings, env] = await Promise.all([getSettings(), getEnv()]);
      const storage = await getStorage(settings.storage, env, row.driver as never);
      const sizes = JSON.parse(row.sizes ?? "{}") as Record<string, { key: string }>;
      for (const v of Object.values(sizes)) await storage.delete(v.key);
    } catch (e) {
      console.error("[trash] media blob delete failed", e);
    }
  }
  await db.delete(trash).where(eq(trash.id, trashId));
  return t;
}

/** Cron (hourly): purge items older than the retention window, a few per tick. */
export async function trashCleanup(retentionDays: number, limit = 20) {
  const db = await getDb();
  const cutoff = Date.now() - Math.max(1, retentionDays) * 86_400_000;
  const rows = await db.select({ id: trash.id }).from(trash).where(lt(trash.deletedAt, cutoff)).limit(limit).all();
  for (const r of rows) await purgeTrash(r.id);
  return rows.length;
}
