import tx from "@locale/app/admin/links/page";
import { asc } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { LinksManager } from "@/components/admin/links-manager";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { friendLinks } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

export default async function LinksPage() {
  const user = await requireUserPage();
  if (!can(user.role, "links.manage")) return <div className="adm-body"><div className="err">{tx.permissionDenied}</div></div>;
  const db = await getDb();
  const [rows, settings] = await Promise.all([db.select().from(friendLinks).orderBy(asc(friendLinks.groupName), asc(friendLinks.sort), asc(friendLinks.id)).all(), getSettings()]);
  const down = rows.filter((r) => r.status === "down").length;
  return (
    <>
      <Top crumb={`${t.admin.groups.interact} / ${t.admin.nav.links}`}>
        <a className="mono" href="/links" target="_blank" rel="noreferrer">{tx.siteLinks}</a>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.links}</h1>
        <div className="stats">
          <div className="stat"><div className="v">{rows.length}</div><div className="k">{tx.links}</div></div>
          <div className="stat"><div className="v">{rows.filter((r) => r.status === "ok").length}</div><div className="k">{tx.ok}</div></div>
          <div className="stat"><div className="v" style={down ? { color: "var(--accent)" } : undefined}>{down}</div><div className="k">{tx.down}</div></div>
          <div className="stat"><div className="v">{settings.links.batchSize}{tx.n10Min}</div><div className="k">{tx.perScheduledCheck}</div></div>
        </div>
        <LinksManager rows={rows} settings={settings.links} tz={settings.site.timezone} canSettings={can(user.role, "settings.manage")} />
      </div>
    </>
  );
}
