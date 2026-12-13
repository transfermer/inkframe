import tx from "@locale/app/admin/users/page";
import { sql } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { UsersManager } from "@/components/admin/users-manager";
import t from "@locale/common";
import { can, type Role } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";

export default async function UsersPage() {
  const me = await requireUserPage();
  if (!can(me.role, "users.manage")) return <div className="adm-body"><div className="err">{tx.permissionDeniedOnlyAdmins}</div></div>;
  const db = await getDb();
  const rows = await db.all<{ id: string; name: string; githubLogin: string | null; role: Role; status: string; lastLoginAt: number | null; passkeys: number; sessions: number }>(sql`
    SELECT u.id, u.name, u.github_login AS githubLogin, u.role, u.status, u.last_login_at AS lastLoginAt,
      (SELECT count(*) FROM passkeys p WHERE p.user_id = u.id) AS passkeys,
      (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ${Date.now()}) AS sessions
    FROM users u ORDER BY u.created_at`);
  return (
    <>
      <Top crumb={t.admin.nav.users} />
      <div className="adm-body">
        <h1>{t.admin.nav.users}</h1>
        <UsersManager users={rows} meId={me.id} />
      </div>
    </>
  );
}
