import { Dot, LinkButton, Stat } from "@inkframe/ui";
import { desc, eq, isNull, sql } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { RevalidateButton } from "@/components/admin/revalidate-button";
import { t } from "@/i18n/zh-Hant";
import { fmtDate } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb, getEnv, platform } from "@/server/db";
import { posts, users } from "@/server/db/schema";
import { getSettings } from "@/server/settings";
import { resolveDriver } from "@/server/storage";

export default async function Dashboard() {
  const user = await requireUserPage();
  const db = await getDb();
  const [stats, recent, settings, env] = await Promise.all([
    db.get<{ published: number; drafts: number; scheduled: number; users: number }>(sql`SELECT
      (SELECT count(*) FROM posts WHERE status='published') AS published,
      (SELECT count(*) FROM posts WHERE status='draft' AND deleted_at IS NULL) AS drafts,
      (SELECT count(*) FROM posts WHERE status='scheduled') AS scheduled,
      (SELECT count(*) FROM users WHERE status='active') AS users`),
    db.select({ id: posts.id, title: posts.title, status: posts.status, updatedAt: posts.updatedAt, author: users.name }).from(posts).leftJoin(users, eq(users.id, posts.authorId)).where(isNull(posts.deletedAt)).orderBy(desc(posts.updatedAt)).limit(8).all(),
    getSettings(),
    getEnv(),
  ]);
  const s = stats ?? { published: 0, drafts: 0, scheduled: 0, users: 0 };
  const driver = resolveDriver(settings.storage, env);
  return (
    <>
      <Top crumb={t.admin.nav.dashboard}>
        {can(user.role, "site.revalidate") ? <RevalidateButton /> : null}
        <LinkButton primary href="/admin/posts/new">{t.admin.actions.newPost}</LinkButton>
      </Top>
      <div className="adm-body">
        <h1>早安，{user.name}。</h1>
        <div className="stats">
          <Stat value={s.published} label="已發布文章" />
          <Stat value={s.drafts} label="草稿" />
          <Stat value={s.scheduled} label="排程中" />
          <Stat value={s.users} label="使用者" />
        </div>
        <div className="two">
          <section>
            <h2>最近編輯</h2>
            <table className="tbl">
              <tbody>
                {recent.map((p) => (
                  <tr key={p.id}>
                    <td><Dot tone={p.status === "published" ? "on" : p.status === "scheduled" ? "mid" : "off"} /><a className="t" href={`/admin/posts/${p.id}`}>{p.title}</a></td>
                    <td className="mono">{fmtDate(p.updatedAt, "full", settings.site.timezone)}</td>
                  </tr>
                ))}
                {!recent.length ? <tr><td className="muted">還沒有文章</td></tr> : null}
              </tbody>
            </table>
          </section>
          <section>
            <h2>系統</h2>
            <table className="tbl">
              <tbody>
                <tr><td>執行平台</td><td className="mono">{platform.name === "cloudflare" ? "Cloudflare Workers" : "Node / Docker"}</td></tr>
                <tr><td>媒體儲存</td><td className="mono">{driver}</td></tr>
                <tr><td>網站網址</td><td className="mono">{settings.site.url || env.SITE_URL || "（未設定）"}</td></tr>
                <tr><td>快取策略</td><td className="mono">ISR · 僅內容變更時重新生成</td></tr>
                <tr><td>GitHub 登入</td><td className="mono">{env.GITHUB_CLIENT_ID ? "已設定" : "未設定"}</td></tr>
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </>
  );
}
