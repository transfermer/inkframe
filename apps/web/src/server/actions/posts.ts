"use server";

import tx from "@locale/server/actions/posts";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { canOn, can } from "@/lib/rbac";
import { isValidSlug, slugify } from "@/lib/slug";
import { requireUser } from "../auth/session";
import { checkSource, listRevisionsFor, prepareHast, writeRevision } from "../content";
import { getDb, platform } from "../db";
import { removeMediaByShortId } from "../media-internal";
import { posts, postRevisions, postTags, tags } from "../db/schema";
import { purgeComments } from "../comments";
import { FEED_PATHS, revalidateContent } from "../revalidate";
import { audit } from "../audit";
import { enqueuePostMail } from "../mail";
import { syncPostSearch } from "../search";
import { trashPost } from "../trash";
import { act, UserError } from "./_util";

export type PostInput = {
  id?: number;
  title: string;
  slug: string;
  format: "md" | "mdx";
  source: string;
  hast: string | null;
  excerpt?: string | null;
  readingMinutes?: number;
  categoryId?: number | null;
  tags: string[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogImage?: string | null;
  cover?: string | null;
  visibility: "public" | "unlisted" | "private";
  intent: "autosave" | "save" | "publish" | "unpublish";
  /** epoch ms; in the future → scheduled */
  publishAt?: number | null;
  /** Phase 2 */
  commentsEnabled?: boolean;
  /** Browser-generated OG card (media short id) + key (title|site) it was drawn for. */
  ogAuto?: string | null;
  ogAutoKey?: string | null;
};

export type SavedPost = {
  id: number;
  slug: string;
  status: "draft" | "published" | "scheduled";
  version: number;
  updatedAt: number;
  liveUpdated: boolean;
};

async function uniqueSlug(base: string, selfId?: number) {
  const db = await getDb();
  let slug = base;
  for (let i = 2; i < 50; i++) {
    const hit = await db
      .select({ id: posts.id })
      .from(posts)
      .where(selfId ? and(eq(posts.slug, slug), ne(posts.id, selfId)) : eq(posts.slug, slug))
      .get();
    if (!hit) return slug;
    slug = `${base}-${i}`;
  }
  throw new UserError(tx.urlAlreadyUse);
}

async function syncTags(postId: number, names: string[]) {
  const db = await getDb();
  const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, 20);
  const ids: number[] = [];
  for (const name of clean) {
    const slug = slugify(name);
    if (!slug) continue;
    const existing = await db.select({ id: tags.id }).from(tags).where(eq(tags.slug, slug)).get();
    if (existing) ids.push(existing.id);
    else {
      const ins = await db.insert(tags).values({ name, slug }).returning({ id: tags.id }).get();
      ids.push(ins.id);
    }
  }
  await db.delete(postTags).where(eq(postTags.postId, postId));
  if (ids.length) await db.insert(postTags).values(ids.map((tagId) => ({ postId, tagId })));
}

export async function savePost(input: PostInput) {
  return act<SavedPost>(async () => {
    const user = await requireUser();
    const db = await getDb();
    checkSource(input.source);
    const now = Date.now();
    const title = input.title.trim().slice(0, 200) || tx.untitled;
    const rawSlug = slugify(input.slug || input.title) || `post-${now.toString(36)}`;
    if (!isValidSlug(rawSlug)) throw new UserError(tx.invalidUrl);
    const hast = prepareHast(input.hast);

    let existing = input.id ? await db.select().from(posts).where(eq(posts.id, input.id)).get() : undefined;
    if (input.id && !existing) throw new UserError(tx.postNotFound);
    if (existing?.deletedAt) throw new UserError(tx.postTrashRestoreFirst);

    if (existing) {
      if (!canOn(user, "edit", existing.authorId)) throw new UserError(tx.dontHavePermissionEdit2);
    } else if (!can(user.role, "post.create")) throw new UserError(tx.dontHavePermissionCreate);

    const wantsPublish = input.intent === "publish";
    if ((wantsPublish || input.intent === "unpublish") && !canOn(user, "publish", existing?.authorId ?? user.id)) {
      throw new UserError(tx.dontHavePermissionPublish);
    }

    // Autosave on a live post never touches the live row: it is kept as a revision only.
    if (existing && existing.status !== "draft" && input.intent === "autosave") {
      const version = await writeRevision({ entityType: "post", entityId: existing.id, title, source: input.source, hast, kind: "autosave", authorId: user.id });
      return { id: existing.id, slug: existing.slug, status: existing.status, version, updatedAt: now, liveUpdated: false };
    }

    const slug = await uniqueSlug(rawSlug, existing?.id);
    let status = existing?.status ?? "draft";
    let publishedAt = existing?.publishedAt ?? null;
    if (wantsPublish) {
      const at = input.publishAt ?? null;
      if (at && at > now + 60_000) {
        status = "scheduled";
        publishedAt = at;
      } else {
        status = "published";
        publishedAt = existing?.status === "published" && existing.publishedAt ? existing.publishedAt : at && at <= now ? at : now;
      }
    } else if (input.intent === "unpublish") {
      status = "draft";
    }

    const values = {
      title,
      slug,
      format: input.format,
      source: input.source,
      hast,
      excerpt: (input.excerpt ?? "").slice(0, 300) || null,
      readingMinutes: Math.max(1, Math.min(600, input.readingMinutes ?? 1)),
      categoryId: input.categoryId ?? null,
      seoTitle: input.seoTitle?.slice(0, 200) || null,
      seoDescription: input.seoDescription?.slice(0, 400) || null,
      ogImage: input.ogImage?.slice(0, 500) || null,
      cover: input.cover?.slice(0, 500) || null,
      commentsEnabled: input.commentsEnabled ?? existing?.commentsEnabled ?? true,
      ogAuto: input.ogAuto === undefined ? existing?.ogAuto ?? null : input.ogAuto && /^[a-z0-9]{6,16}$/.test(input.ogAuto) ? input.ogAuto : null,
      ogAutoKey: input.ogAutoKey === undefined ? existing?.ogAutoKey ?? null : input.ogAutoKey?.slice(0, 300) || null,
      visibility: input.visibility,
      status,
      publishedAt,
      updatedAt: now,
    } as const;

    let id: number;
    if (existing) {
      await db.update(posts).set(values).where(eq(posts.id, existing.id));
      id = existing.id;
    } else {
      const ins = await db.insert(posts).values({ ...values, authorId: user.id, createdAt: now }).returning({ id: posts.id }).get();
      id = ins.id;
      existing = undefined;
    }
    await syncTags(id, input.tags);
    // a new auto OG card replaces the previous one (still referenced nowhere else)
    if (existing?.ogAuto && values.ogAuto !== existing.ogAuto && existing.ogAuto !== values.ogImage && existing.ogAuto !== values.cover) {
      const old = existing.ogAuto;
      platform.waitUntil(removeMediaByShortId(old).catch((e) => console.error("[og] cleanup", e)));
    }

    const kind = input.intent === "publish" ? "publish" : input.intent === "autosave" ? "autosave" : "manual";
    const version = await writeRevision({ entityType: "post", entityId: id, title, source: input.source, hast, kind, authorId: user.id });

    const wasLive = existing?.status === "published";
    const isLive = status === "published";
    if (wasLive || isLive) {
      revalidateContent([`/posts/${slug}`, existing ? `/posts/${existing.slug}` : "", ...FEED_PATHS].filter(Boolean));
      purgeComments(id);
    }
    if (wasLive || isLive) await syncPostSearch(id);
    // Phase 3b: first time public → one new-post mailing (sent by the cron, within the daily cap)
    if (!wasLive && isLive) await enqueuePostMail(id).catch((e) => console.error("[mail] enqueue", e));
    if (input.intent !== "autosave") {
      const verb = !existing ? "create" : input.intent === "publish" ? (status === "scheduled" ? "schedule" : "publish") : input.intent === "unpublish" ? "unpublish" : "update";
      const pick = (r: Record<string, unknown> | undefined) => r && { title: r.title, slug: r.slug, status: r.status, visibility: r.visibility, categoryId: r.categoryId, publishedAt: r.publishedAt, seoTitle: r.seoTitle, seoDescription: r.seoDescription, ogImage: r.ogImage, cover: r.cover, commentsEnabled: r.commentsEnabled, excerpt: r.excerpt, source: r.source };
      await audit({ action: `post.${verb}`, entityType: "post", entityId: id, label: title, summary: `v${version}`, before: pick(existing as Record<string, unknown> | undefined) ?? null, after: pick(values as unknown as Record<string, unknown>) });
    }
    return { id, slug, status, version, updatedAt: now, liveUpdated: wasLive || isLive };
  });
}

export async function deletePost(id: number) {
  return act(async () => {
    const user = await requireUser();
    const db = await getDb();
    const p = await db.select().from(posts).where(eq(posts.id, id)).get();
    if (!p) throw new UserError(tx.postNotFound);
    if (!canOn(user, "delete", p.authorId)) throw new UserError(tx.dontHavePermissionDelete);
    // Phase 3: soft delete → 回收桶 (restore / permanent delete there)
    await trashPost(id, user);
    await audit({ action: "post.trash", entityType: "post", entityId: id, label: p.title, summary: tx.previousStatus(p.status) });
    return null;
  });
}

/** Phase 4 RBAC: revisions are readable only by someone who may edit the entity. */
async function assertCanReadRevisions(user: Awaited<ReturnType<typeof requireUser>>, entityType: string, entityId: number) {
  const db = await getDb();
  if (entityType === "page") {
    if (!can(user.role, "page.manage")) throw new UserError(tx.permissionDenied);
    return;
  }
  if (entityType !== "post") throw new UserError(tx.revisionNotFound);
  const p = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, entityId)).get();
  if (!p) throw new UserError(tx.postNotFound);
  if (!canOn(user, "edit", p.authorId)) throw new UserError(tx.permissionDenied);
}

export async function getRevisions(entityType: "post" | "page", entityId: number) {
  return act(async () => {
    const user = await requireUser();
    await assertCanReadRevisions(user, entityType, entityId);
    return listRevisionsFor(entityType, entityId);
  });
}

export async function getRevisionSource(revisionId: number) {
  return act(async () => {
    const user = await requireUser();
    const db = await getDb();
    const r = await db
      .select({ id: postRevisions.id, version: postRevisions.version, title: postRevisions.title, source: postRevisions.source, entityType: postRevisions.entityType, entityId: postRevisions.entityId, createdAt: postRevisions.createdAt, kind: postRevisions.kind })
      .from(postRevisions)
      .where(eq(postRevisions.id, revisionId))
      .get();
    if (!r) throw new UserError(tx.revisionNotFound);
    await assertCanReadRevisions(user, r.entityType, r.entityId);
    return r;
  });
}

/** Restore copies an old revision into the live row (for drafts) or into a new revision (for live posts, then publish). */
export async function restoreRevision(revisionId: number) {
  return act(async () => {
    const user = await requireUser();
    const db = await getDb();
    const r = await db.select().from(postRevisions).where(eq(postRevisions.id, revisionId)).get();
    if (!r || r.entityType !== "post") throw new UserError(tx.revisionNotFound);
    const p = await db.select().from(posts).where(eq(posts.id, r.entityId)).get();
    if (!p) throw new UserError(tx.postNotFound);
    if (p.deletedAt) throw new UserError(tx.postTrashRestoreFirst);
    if (!canOn(user, "edit", p.authorId)) throw new UserError(tx.permissionDenied);
    const live = p.status === "published";
    if (live && !canOn(user, "publish", p.authorId)) throw new UserError(tx.restoringPublishedPostRequires);
    await db.update(posts).set({ title: r.title, source: r.source, hast: r.hast, updatedAt: Date.now() }).where(eq(posts.id, p.id));
    const version = await writeRevision({ entityType: "post", entityId: p.id, title: r.title, source: r.source, hast: r.hast, kind: "restore", authorId: user.id, note: tx.restoredFromV(r.version) });
    if (live) {
      revalidateContent([`/posts/${p.slug}`, ...FEED_PATHS]);
      await syncPostSearch(p.id);
    }
    await audit({ action: "post.revision_restore", entityType: "post", entityId: p.id, label: r.title, summary: tx.restoredFromVV(r.version, version), before: { title: p.title, source: p.source }, after: { title: r.title, source: r.source } });
    return { version, title: r.title, source: r.source };
  });
}

export async function bulkSetStatus(ids: number[], status: "draft" | "published") {
  return act(async () => {
    const user = await requireUser();
    const db = await getDb();
    const rows = await db.select().from(posts).where(and(inArray(posts.id, ids.slice(0, 100)), isNull(posts.deletedAt))).orderBy(desc(posts.id)).all();
    for (const p of rows) {
      if (!canOn(user, "publish", p.authorId)) throw new UserError(tx.somePostsCantPublished);
    }
    if (!["draft", "published"].includes(status)) throw new UserError(tx.invalidStatus);
    const now = Date.now();
    let changed = 0;
    for (const p of rows) {
      if (p.status === status) continue;
      await db.update(posts).set({ status, publishedAt: status === "published" ? p.publishedAt ?? now : p.publishedAt, updatedAt: now }).where(eq(posts.id, p.id));
      changed++;
    }
    if (changed) {
      revalidateContent([...rows.map((p) => `/posts/${p.slug}`), ...FEED_PATHS]);
      for (const p of rows) purgeComments(p.id);
      for (const p of rows) await syncPostSearch(p.id, false);
      if (status === "published") for (const p of rows) await enqueuePostMail(p.id).catch(() => false);
      const { purgeSearchIndex } = await import("../revalidate");
      purgeSearchIndex();
      await audit({ action: "post.bulk_status", entityType: "post", entityId: rows.map((p) => p.id).join(","), label: tx.posts(changed), summary: `→ ${status}`, diff: Object.fromEntries(rows.filter((p) => p.status !== status).map((p) => [p.title.slice(0, 40), [p.status, status]])) });
    }
    return { changed };
  });
}
