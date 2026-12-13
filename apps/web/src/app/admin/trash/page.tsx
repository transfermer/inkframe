import tx from "@locale/app/admin/trash/page";
import { and, desc, eq, inArray, or, type SQL } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { TrashManager } from "@/components/admin/trash-manager";
import t from "@locale/common";
import { can, trashPermFor } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { trash } from "@/server/db/schema";
import { getSettings } from "@/server/settings";
import { TRASH_LABEL } from "@/server/trash";

export default async function TrashPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const user = await requireUserPage();
  const sp = await searchParams;
  const db = await getDb();
  // Phase 4 RBAC: list only the item types this role could restore / purge (e.g. subscriber emails stay admin-only).
  const allowed = [...Object.keys(TRASH_LABEL), "_other"].filter((k) => can(user.role, trashPermFor(k)));
  const typeCond: SQL | undefined = sp.type && sp.type in TRASH_LABEL ? eq(trash.entityType, sp.type) : undefined;
  const where = can(user.role, "settings.manage") ? typeCond : and(
        typeCond,
        or(
          inArray(trash.entityType, allowed.length ? allowed : ["__none__"]),
          can(user.role, "post.delete.own") ? and(eq(trash.entityType, "post"), eq(trash.deletedBy, user.id)) : undefined,
        ),
      );
  const [rows, settings] = await Promise.all([
    db.select({ id: trash.id, entityType: trash.entityType, entityId: trash.entityId, label: trash.label, deletedByName: trash.deletedByName, deletedAt: trash.deletedAt }).from(trash).where(where).orderBy(desc(trash.deletedAt)).limit(300).all(),
    getSettings(),
  ]);
  return (
    <>
      <Top crumb={`${t.admin.groups.system} / ${t.admin.nav.trash}`}>
        <span className="mono muted">{rows.length} {tx.itemsPermanentlyDeletedAutomatically(settings.trash.retentionDays)}</span>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.trash}</h1>
        <p className="help" style={{ marginTop: -8, marginBottom: 16 }}>
          {tx.deletedPostsPagesMedia}
        </p>
        <div className="seg" style={{ marginBottom: 16 }}>
          <a href="/admin/trash" className={!sp.type ? "on" : undefined}>{tx.all}</a>
          {Object.entries(TRASH_LABEL).map(([k, v]) => <a key={k} href={`/admin/trash?type=${k}`} className={sp.type === k ? "on" : undefined}>{v}</a>)}
        </div>
        <TrashManager rows={rows} tz={settings.site.timezone} retention={settings.trash} canSettings={can(user.role, "settings.manage")} />
      </div>
    </>
  );
}
