import tx from "@locale/app/admin/account/page";
import { and, desc, eq, gt } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { AccountPanel } from "@/components/admin/account-panel";
import t from "@locale/common";
import { nowMs } from "@/lib/format";
import { requireUserPage } from "@/server/auth/session";
import { getDb, getEnv } from "@/server/db";
import { passkeys, sessions, users } from "@/server/db/schema";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string; linked?: string; error?: string }> }) {
  const me = await requireUserPage();
  const sp = await searchParams;
  const db = await getDb();
  const [pks, sess, row, env] = await Promise.all([
    db.select({ id: passkeys.id, name: passkeys.name, createdAt: passkeys.createdAt, lastUsedAt: passkeys.lastUsedAt, deviceType: passkeys.deviceType, backedUp: passkeys.backedUp }).from(passkeys).where(eq(passkeys.userId, me.id)).all(),
    db.select({ id: sessions.id, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt, userAgent: sessions.userAgent, ip: sessions.ip, method: sessions.method }).from(sessions).where(and(eq(sessions.userId, me.id), gt(sessions.expiresAt, nowMs()))).orderBy(desc(sessions.lastSeenAt)).all(),
    db.select({ githubId: users.githubId }).from(users).where(eq(users.id, me.id)).get(),
    getEnv(),
  ]);
  return (
    <>
      <Top crumb={t.admin.nav.account} />
      <div className="adm-body">
        <h1>{t.admin.nav.account}</h1>
        {sp.welcome ? <div className="ok">{tx.adminAccountCreatedAdd}</div> : null}
        {sp.linked ? <div className="ok">{tx.githubLinked}</div> : null}
        {sp.error === "github_taken" ? <div className="err">{tx.githubAccountAlreadyLinked}</div> : null}
        <AccountPanel
          userId={me.id}
          me={{ name: me.name, email: me.email, githubLogin: me.githubLogin, githubLinked: !!row?.githubId }}
          passkeys={pks}
          sessions={sess.map((s) => ({ ...s, current: s.id === me.sessionId }))}
          githubConfigured={!!env.GITHUB_CLIENT_ID}
        />
      </div>
    </>
  );
}
