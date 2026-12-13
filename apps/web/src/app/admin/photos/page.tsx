import tx from "@locale/app/admin/photos/page";
import { asc, desc, sql } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { AlbumsManager } from "@/components/admin/albums-manager";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { albums } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

export default async function PhotosAdmin() {
  const user = await requireUserPage();
  if (!can(user.role, "photos.manage")) return <div className="adm-body"><div className="err">{tx.permissionDenied}</div></div>;
  const db = await getDb();
  const [rows, counts, settings] = await Promise.all([
    db.select().from(albums).orderBy(asc(albums.sort), desc(albums.id)).all(),
    db.all<{ albumId: number; n: number; cover: string | null }>(sql`SELECT ap.album_id AS albumId, count(*) AS n, (SELECT m.short_id FROM album_photos x JOIN media m ON m.id = x.media_id WHERE x.album_id = ap.album_id ORDER BY x.sort LIMIT 1) AS cover FROM album_photos ap GROUP BY ap.album_id`),
    getSettings(),
  ]);
  return (
    <>
      <Top crumb={`${t.admin.groups.content} / ${t.admin.nav.photos}`}>
        <a className="mono" href="/photos" target="_blank" rel="noreferrer">{tx.sitePhotos}</a>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.photos}</h1>
        <p className="help" style={{ marginTop: -8, marginBottom: 16 }}>{tx.albumsMadeImagesFrom}</p>
        <AlbumsManager rows={rows.map((a) => ({ ...a, count: counts.find((c) => c.albumId === a.id)?.n ?? 0, cover: counts.find((c) => c.albumId === a.id)?.cover ?? null }))} keepGps={settings.photos.keepGps} canSettings={can(user.role, "settings.manage")} />
      </div>
    </>
  );
}
