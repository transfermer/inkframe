"use server";

import tx from "@locale/server/actions/albums";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { isValidSlug, slugify } from "@/lib/slug";
import { requirePermission } from "../auth/session";
import { audit } from "../audit";
import { getDb } from "../db";
import { albumPhotos, albums, media } from "../db/schema";
import { revalidateSection } from "../revalidate";
import { trashAlbum } from "../trash";
import { act, UserError } from "./_util";

export type AlbumInput = { id?: number; title: string; slug?: string; description?: string; coverMediaId?: number | null; visibility: "public" | "hidden"; sort?: number };

export async function saveAlbum(input: AlbumInput) {
  return act(async () => {
    await requirePermission("photos.manage");
    const db = await getDb();
    const title = input.title.trim().slice(0, 80);
    if (!title) throw new UserError(tx.pleaseEnterAlbumName);
    const slug = slugify(input.slug || title);
    if (!slug || !isValidSlug(slug) || slug === "index") throw new UserError(tx.slugNotAllowed);
    const dup = await db.select({ id: albums.id }).from(albums).where(input.id ? and(eq(albums.slug, slug), ne(albums.id, input.id)) : eq(albums.slug, slug)).get();
    if (dup) throw new UserError(tx.slugAlreadyUsedAnother);
    const values = { title, slug, description: input.description?.trim().slice(0, 500) || null, coverMediaId: input.coverMediaId || null, visibility: input.visibility === "hidden" ? ("hidden" as const) : ("public" as const), sort: Math.round(Number(input.sort) || 0), updatedAt: Date.now() };
    const before = input.id ? await db.select().from(albums).where(eq(albums.id, input.id)).get() : null;
    if (input.id && !before) throw new UserError(tx.albumNotFound);
    let id = input.id;
    if (id) await db.update(albums).set(values).where(eq(albums.id, id));
    else id = (await db.insert(albums).values({ ...values, createdAt: Date.now() }).returning({ id: albums.id }).get()).id;
    await revalidateSection("photos", [`/photos/${slug}`, before && before.slug !== slug ? `/photos/${before.slug}` : ""].filter(Boolean));
    await audit({ action: input.id ? "album.update" : "album.create", entityType: "album", entityId: id, label: title, before: before ?? null, after: values });
    return { id, slug };
  });
}

export async function deleteAlbum(id: number) {
  return act(async () => {
    const me = await requirePermission("photos.manage");
    const a = await trashAlbum(id, me);
    if (!a) throw new UserError(tx.albumNotFound);
    await audit({ action: "album.trash", entityType: "album", entityId: id, label: a.title });
    return null;
  });
}

/** Replace the album's photo list (order = array order). Captions are kept per photo. */
export async function setAlbumPhotos(albumId: number, items: { mediaId: number; caption?: string | null }[]) {
  return act(async () => {
    await requirePermission("photos.manage");
    const db = await getDb();
    const a = await db.select().from(albums).where(eq(albums.id, albumId)).get();
    if (!a) throw new UserError(tx.albumNotFound);
    const ids = [...new Set(items.map((i) => Number(i.mediaId)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
    const exist = ids.length ? new Set((await db.select({ id: media.id }).from(media).where(inArray(media.id, ids)).all()).map((m) => m.id)) : new Set<number>();
    const before = await db.select({ n: sql<number>`count(*)` }).from(albumPhotos).where(eq(albumPhotos.albumId, albumId)).get();
    await db.delete(albumPhotos).where(eq(albumPhotos.albumId, albumId));
    const rows = items
      .filter((i) => exist.has(Number(i.mediaId)))
      .filter((i, idx, arr) => arr.findIndex((x) => x.mediaId === i.mediaId) === idx)
      .map((i, idx) => ({ albumId, mediaId: Number(i.mediaId), sort: idx, caption: i.caption?.trim().slice(0, 200) || null }));
    for (let i = 0; i < rows.length; i += 50) await db.insert(albumPhotos).values(rows.slice(i, i + 50));
    await db.update(albums).set({ updatedAt: Date.now() }).where(eq(albums.id, albumId));
    await revalidateSection("photos", [`/photos/${a.slug}`]);
    await audit({ action: "album.update", entityType: "album", entityId: albumId, label: a.title, summary: tx.updatePhotos, before: { photos: before?.n ?? 0 }, after: { photos: rows.length } });
    return { count: rows.length };
  });
}
