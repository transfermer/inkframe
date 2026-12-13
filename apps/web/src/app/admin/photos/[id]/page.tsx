import tx from "@locale/app/admin/photos/[id]/page";
import { asc, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { AlbumEditor } from "@/components/admin/albums-manager";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { albumPhotos, albums, media } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

export default async function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUserPage();
  if (!can(user.role, "photos.manage")) return <div className="adm-body"><div className="err">{tx.permissionDenied}</div></div>;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const db = await getDb();
  const album = await db.select().from(albums).where(eq(albums.id, id)).get();
  if (!album) notFound();
  const [photos, library, settings] = await Promise.all([
    db.select({ mediaId: albumPhotos.mediaId, caption: albumPhotos.caption, shortId: media.shortId, exif: media.exif, title: media.title }).from(albumPhotos).innerJoin(media, eq(media.id, albumPhotos.mediaId)).where(eq(albumPhotos.albumId, id)).orderBy(asc(albumPhotos.sort)).all(),
    db.select({ id: media.id, shortId: media.shortId, title: media.title, exif: media.exif }).from(media).orderBy(desc(media.id)).limit(300).all(),
    getSettings(),
  ]);
  return (
    <>
      <Top crumb={<><a href="/admin/photos">{t.admin.nav.photos}</a> / {album.title}</>}>
        {album.visibility === "public" ? <a className="mono" href={`/photos/${album.slug}`} target="_blank" rel="noreferrer">{tx.site}</a> : null}
      </Top>
      <div className="adm-body">
        <AlbumEditor album={album} photos={photos} library={library} keepGps={settings.photos.keepGps} />
      </div>
    </>
  );
}
