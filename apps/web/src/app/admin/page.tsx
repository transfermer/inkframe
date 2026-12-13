import tx from "@locale/app/admin/page";
import { Dot, LinkButton, Stat } from "@inkframe/ui";
import { desc, eq, isNull, sql } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { RevalidateButton } from "@/components/admin/revalidate-button";
import t from "@locale/common";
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
        <h1>{tx.goodMorning(user.name)}</h1>
        <div className="stats">
          <Stat value={s.published} label={tx.publishedPosts} />
          <Stat value={s.drafts} label={tx.drafts} />
          <Stat value={s.scheduled} label={tx.scheduled} />
          <Stat value={s.users} label={tx.users} />
        </div>
        <div className="two">
          <section>
            <h2>{tx.recentlyEdited}</h2>
            <table className="tbl">
              <tbody>
                {recent.map((p) => (
                  <tr key={p.id}>
                    <td><Dot tone={p.status === "published" ? "on" : p.status === "scheduled" ? "mid" : "off"} /><a className="t" href={`/admin/posts/${p.id}`}>{p.title}</a></td>
                    <td className="mono">{fmtDate(p.updatedAt, "full", settings.site.timezone)}</td>
                  </tr>
                ))}
                {!recent.length ? <tr><td className="muted">{tx.noPostsYet}</td></tr> : null}
              </tbody>
            </table>
          </section>
          <section>
            <h2>{tx.system}</h2>
            <table className="tbl">
              <tbody>
                <tr><td>{tx.runtime}</td><td className="mono">{platform.name === "cloudflare" ? "Cloudflare Workers" : "Node / Docker"}</td></tr>
                <tr><td>{tx.mediaStorage}</td><td className="mono">{driver}</td></tr>
                <tr><td>{tx.siteUrl}</td><td className="mono">{settings.site.url || env.SITE_URL || tx.notSet}</td></tr>
                <tr><td>{tx.cacheStrategy}</td><td className="mono">{tx.isrRegeneratedOnlyWhen}</td></tr>
                <tr><td>{tx.githubSign}</td><td className="mono">{env.GITHUB_CLIENT_ID ? tx.configured : tx.notConfigured}</td></tr>
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </>
  );
}
