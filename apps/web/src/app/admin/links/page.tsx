import { asc } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { LinksManager } from "@/components/admin/links-manager";
import { t } from "@/i18n/zh-Hant";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { friendLinks } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

export default async function LinksPage() {
  const user = await requireUserPage();
  if (!can(user.role, "links.manage")) return <div className="adm-body"><div className="err">權限不足。</div></div>;
  const db = await getDb();
  const [rows, settings] = await Promise.all([db.select().from(friendLinks).orderBy(asc(friendLinks.groupName), asc(friendLinks.sort), asc(friendLinks.id)).all(), getSettings()]);
  const down = rows.filter((r) => r.status === "down").length;
  return (
    <>
      <Top crumb={`${t.admin.groups.interact} / ${t.admin.nav.links}`}>
        <a className="mono" href="/links" target="_blank" rel="noreferrer">前台 /links ↗</a>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.links}</h1>
        <div className="stats">
          <div className="stat"><div className="v">{rows.length}</div><div className="k">友鏈</div></div>
          <div className="stat"><div className="v">{rows.filter((r) => r.status === "ok").length}</div><div className="k">正常</div></div>
          <div className="stat"><div className="v" style={down ? { color: "var(--accent)" } : undefined}>{down}</div><div className="k">失聯</div></div>
          <div className="stat"><div className="v">{settings.links.batchSize}/10 分</div><div className="k">每次排程檢查</div></div>
        </div>
        <LinksManager rows={rows} settings={settings.links} tz={settings.site.timezone} canSettings={can(user.role, "settings.manage")} />
      </div>
    </>
  );
}
