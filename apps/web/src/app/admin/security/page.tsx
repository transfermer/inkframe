import tx from "@locale/app/admin/security/page";
import { desc, sql } from "drizzle-orm";
import { SecurityManager } from "@/components/admin/security-manager";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { bans, commentTrust, securityEvents, wafRules } from "@/server/db/schema";
import { clientCtx } from "@/server/security";
import { getSettings } from "@/server/settings";

export default async function SecurityPage() {
  const user = await requireUserPage();
  if (!can(user.role, "security.manage")) return <div className="adm-body"><div className="err">{tx.permissionDeniedAdminsOnly}</div></div>;
  const db = await getDb();
  const [banRows, rules, events, trust, settings, ctx, stats] = await Promise.all([
    db.select().from(bans).orderBy(desc(bans.createdAt)).limit(300).all(),
    db.select().from(wafRules).orderBy(desc(wafRules.id)).all(),
    db.select().from(securityEvents).orderBy(desc(securityEvents.id)).limit(100).all(),
    db.select().from(commentTrust).orderBy(desc(commentTrust.createdAt)).limit(200).all(),
    getSettings(),
    clientCtx("/admin/security"),
    db.get<{ day: number; total: number }>(sql`SELECT (SELECT count(*) FROM security_events WHERE at > ${Date.now() - 86_400_000}) AS day, (SELECT count(*) FROM security_events) AS total`),
  ]);
  return (
    <>
      <Top crumb={`${t.admin.groups.system} / ${t.admin.nav.security}`}>
        <span className="mono muted">{tx.currentIp} <b data-testid="my-ip" style={{ color: "var(--ink)" }}>{ctx.ip}</b>{ctx.country ? ` · ${ctx.country}` : ""}</span>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.security}</h1>
        <p className="help" style={{ marginTop: -8, marginBottom: 20 }}>
          {tx.bansRulesOnlyApply}
        </p>
        <SecurityManager
          myIp={ctx.ip}
          bans={banRows}
          rules={rules}
          events={events}
          trust={trust}
          settings={{ security: settings.security, comments: settings.comments }}
          tz={settings.site.timezone}
          stats={stats ?? { day: 0, total: 0 }}
        />
      </div>
    </>
  );
}
