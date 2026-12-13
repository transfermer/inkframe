import tx from "@locale/app/admin/media/page";
import { desc } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { MediaLibrary } from "@/components/admin/media-library";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb, getEnv } from "@/server/db";
import { media } from "@/server/db/schema";
import { getSettings } from "@/server/settings";
import { resolveDriver } from "@/server/storage";

export default async function MediaPage() {
  const user = await requireUserPage();
  const db = await getDb();
  const [rows, settings, env] = await Promise.all([db.select().from(media).orderBy(desc(media.id)).limit(200).all(), getSettings(), getEnv()]);
  return (
    <>
      <Top crumb={t.admin.nav.media}><span className="mono muted">{rows.length} {tx.items}</span></Top>
      <div className="adm-body">
        <h1>{t.admin.nav.media}</h1>
        {can(user.role, "media.upload") ? <MediaLibrary initial={rows} driver={resolveDriver(settings.storage, env)} keepGps={settings.photos.keepGps} /> : <div className="err">{tx.contributorsCantUploadMedia}</div>}
      </div>
    </>
  );
}
