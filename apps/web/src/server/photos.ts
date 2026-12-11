import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { albumPhotos, albums, media } from "./db/schema";

/** Photo wall queries (ISR render only — never on a cache hit). */

export type Exif = {
  Make?: string; Model?: string; LensModel?: string; FNumber?: number; ExposureTime?: number; ISO?: number;
  FocalLength?: number; FocalLengthIn35mmFormat?: number; DateTimeOriginal?: string; latitude?: number; longitude?: number;
};
export type Photo = { id: number; shortId: string; width: number; height: number; alt: string | null; title: string | null; caption: string | null; exif: Exif | null; albumSlug: string; albumTitle: string; widths: number[] };

function parseExif(raw: string | null): Exif | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Exif;
  } catch {
    return null;
  }
}

export async function listPublicAlbums() {
  const db = await getDb();
  const rows = await db.select().from(albums).where(eq(albums.visibility, "public")).orderBy(asc(albums.sort), desc(albums.id)).all();
  if (!rows.length) return [];
  const counts = await db.select({ albumId: albumPhotos.albumId, mediaId: albumPhotos.mediaId, sort: albumPhotos.sort, shortId: media.shortId }).from(albumPhotos).innerJoin(media, eq(media.id, albumPhotos.mediaId)).where(inArray(albumPhotos.albumId, rows.map((r) => r.id))).orderBy(asc(albumPhotos.sort)).all();
  return rows.map((a) => {
    const ps = counts.filter((c) => c.albumId === a.id);
    const cover = (a.coverMediaId ? ps.find((p) => p.mediaId === a.coverMediaId) : null) ?? ps[0];
    return { id: a.id, title: a.title, slug: a.slug, description: a.description, count: ps.length, cover: cover?.shortId ?? null };
  });
}

export async function listPhotos(albumSlug?: string, limit = 400): Promise<{ album: typeof albums.$inferSelect | null; photos: Photo[] }> {
  const db = await getDb();
  let album: typeof albums.$inferSelect | null = null;
  if (albumSlug) {
    album = (await db.select().from(albums).where(and(eq(albums.slug, albumSlug), eq(albums.visibility, "public"))).get()) ?? null;
    if (!album) return { album: null, photos: [] };
  }
  const rows = await db
    .select({ m: media, caption: albumPhotos.caption, albumSlug: albums.slug, albumTitle: albums.title })
    .from(albumPhotos)
    .innerJoin(media, eq(media.id, albumPhotos.mediaId))
    .innerJoin(albums, eq(albums.id, albumPhotos.albumId))
    .where(album ? eq(albumPhotos.albumId, album.id) : eq(albums.visibility, "public"))
    .orderBy(album ? asc(albumPhotos.sort) : desc(media.id))
    .limit(limit)
    .all();
  const seen = new Set<number>();
  const photos: Photo[] = [];
  for (const r of rows) {
    if (seen.has(r.m.id)) continue;
    seen.add(r.m.id);
    const sizes = Object.values(JSON.parse(r.m.sizes ?? "{}") as Record<string, { w: number }>).map((s) => s.w).sort((a, b) => a - b);
    photos.push({ id: r.m.id, shortId: r.m.shortId, width: r.m.width ?? 1600, height: r.m.height ?? 1000, alt: r.m.alt, title: r.m.title, caption: r.caption, exif: parseExif(r.m.exif), albumSlug: r.albumSlug, albumTitle: r.albumTitle, widths: sizes });
  }
  return { album, photos };
}
