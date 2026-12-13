import tx from "@locale/app/admin/comments/page";
import { and, desc, eq, inArray, like, ne, or, sql, type SQL } from "drizzle-orm";
import { CommentsManager, type AdminComment } from "@/components/admin/comments-manager";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { comments, commentTrust, posts, users } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

type SP = Promise<{ status?: string; q?: string; page?: string }>;
const STATUSES = ["pending", "approved", "spam", "all"] as const;

export default async function CommentsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUserPage();
  if (!can(user.role, "comments.moderate")) return <div className="adm-body"><div className="err">{tx.permissionDenied}</div></div>;
  const sp = await searchParams;
  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as (typeof STATUSES)[number]) : "pending";
  const page = Math.max(1, Number(sp.page) || 1);
  const db = await getDb();
  const where: SQL[] = [];
  if (status !== "all") where.push(eq(comments.status, status));
  else where.push(ne(comments.status, "deleted"));
  if (sp.q) {
    const q = `%${sp.q.slice(0, 60)}%`;
    where.push(or(like(comments.body, q), like(comments.authorName, q), like(comments.ip, q))!);
  }
  const [rows, counts, settings] = await Promise.all([
    db
      .select({
        id: comments.id, postId: comments.postId, parentId: comments.parentId, depth: comments.depth, name: comments.authorName, emailHash: comments.emailHash,
        userId: comments.userId, body: comments.body, status: comments.status, likes: comments.likes, ip: comments.ip, ua: comments.userAgent,
        spamReason: comments.spamReason, createdAt: comments.createdAt, postTitle: posts.title, postSlug: posts.slug, githubLogin: users.githubLogin, role: users.role,
      })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .leftJoin(users, eq(users.id, comments.userId))
      .where(and(...where))
      .orderBy(desc(comments.id))
      .limit(50)
      .offset((page - 1) * 50)
      .all(),
    db.get<{ pending: number; approved: number; spam: number }>(
      sql`SELECT (SELECT count(*) FROM comments WHERE status='pending') AS pending, (SELECT count(*) FROM comments WHERE status='approved') AS approved, (SELECT count(*) FROM comments WHERE status='spam') AS spam`,
    ),
    getSettings(),
  ]);
  const ids = [...new Set(rows.flatMap((r) => [r.userId ? `u:${r.userId}` : null, r.emailHash ? `e:${r.emailHash}` : null]).filter((x): x is string => !!x))];
  const trusted = new Set(ids.length ? (await db.select({ identity: commentTrust.identity }).from(commentTrust).where(inArray(commentTrust.identity, ids)).all()).map((r) => r.identity) : []);
  const parentIds = [...new Set(rows.map((r) => r.parentId).filter((x): x is number => !!x))];
  const parents = parentIds.length ? await db.select({ id: comments.id, name: comments.authorName }).from(comments).where(inArray(comments.id, parentIds)).all() : [];
  const list: AdminComment[] = rows.map((r) => ({
    id: r.id, postId: r.postId, postTitle: r.postTitle, postSlug: r.postSlug, name: r.name, github: r.githubLogin, staff: !!r.role && r.role !== "guest",
    ident: r.emailHash ? r.emailHash.slice(0, 8) : null, body: r.body, status: r.status, likes: r.likes, ip: r.ip, ua: r.ua, spamReason: r.spamReason,
    createdAt: r.createdAt, replyTo: r.parentId ? parents.find((p) => p.id === r.parentId)?.name ?? `#${r.parentId}` : null,
    trusted: (r.userId && trusted.has(`u:${r.userId}`)) || (r.emailHash && trusted.has(`e:${r.emailHash}`)) ? true : false,
  }));
  const c = counts ?? { pending: 0, approved: 0, spam: 0 };
  const label = { pending: tx.pending(c.pending), approved: tx.approved(c.approved), spam: tx.spam(c.spam), all: tx.all };
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ status, q: sp.q, ...patch })) if (v) p.set(k, v);
    return `/admin/comments?${p.toString()}`;
  };
  return (
    <>
      <Top crumb={`${t.admin.nav.comments} / ${label[status].replace(/ \d+$/, "")}`}>
        <a className="btn sm" href="/admin/security">{t.admin.nav.security} →</a>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.comments}</h1>
        <div className="filters">
          <div className="seg">
            {STATUSES.map((s) => <a key={s} href={qs({ status: s, page: undefined })} className={status === s ? "on" : undefined}>{label[s]}</a>)}
          </div>
          <form method="get" className="filters" style={{ margin: 0 }}>
            <input type="hidden" name="status" value={status} />
            <input className="input" name="q" placeholder={tx.searchContentNameIp} defaultValue={sp.q ?? ""} style={{ width: 220 }} />
            <button className="btn sm" type="submit">{tx.filter}</button>
          </form>
          <span className="mono muted" style={{ marginLeft: "auto" }}>{tx.moderationMode}{{ all: tx.moderateAll, known: tx.skipPreviouslyApprovedAuthors, none: tx.filterSpamOnly }[settings.comments.moderation]}{settings.comments.enabled ? "" : tx.commentsClosedSiteWide}</span>
        </div>
        <CommentsManager rows={list} tz={settings.site.timezone} canBan={can(user.role, "security.manage")} />
        <div className="pager mono">
          {page > 1 ? <a href={qs({ page: String(page - 1) })}>{tx.previous}</a> : <span />}
          {rows.length === 50 ? <a href={qs({ page: String(page + 1) })}>{tx.next}</a> : <span />}
        </div>
      </div>
    </>
  );
}
