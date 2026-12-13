import tx from "@locale/app/admin/posts/page";
import { Dot, LinkButton, Tag } from "@inkframe/ui";
import { and, desc, eq, inArray, isNull, like, sql, type SQL } from "drizzle-orm";
import { PostsBulkBar } from "@/components/admin/posts-bulk";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { fmtDate } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { categories, posts, postTags, tags, users } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

type SP = Promise<{ status?: string; category?: string; tag?: string; q?: string; page?: string }>;

export default async function PostsList({ searchParams }: { searchParams: SP }) {
  const user = await requireUserPage();
  const sp = await searchParams;
  const db = await getDb();
  const where: SQL[] = [isNull(posts.deletedAt)];
  if (sp.status && ["draft", "published", "scheduled"].includes(sp.status)) where.push(eq(posts.status, sp.status as "draft"));
  if (sp.category) where.push(eq(posts.categoryId, Number(sp.category)));
  if (sp.tag) where.push(sql`${posts.id} IN (SELECT post_id FROM post_tags WHERE tag_id = ${Number(sp.tag)})`);
  if (sp.q) where.push(like(posts.title, `%${sp.q.slice(0, 60)}%`));
  if (!can(user.role, "post.edit.any")) where.push(eq(posts.authorId, user.id));
  const page = Math.max(1, Number(sp.page) || 1);
  const [rows, cats, allTags, settings] = await Promise.all([
    db
      .select({ id: posts.id, title: posts.title, slug: posts.slug, status: posts.status, visibility: posts.visibility, publishedAt: posts.publishedAt, updatedAt: posts.updatedAt, author: users.name, category: categories.name })
      .from(posts)
      .leftJoin(users, eq(users.id, posts.authorId))
      .leftJoin(categories, eq(categories.id, posts.categoryId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(posts.updatedAt))
      .limit(50)
      .offset((page - 1) * 50)
      .all(),
    db.select().from(categories).orderBy(categories.name).all(),
    db.select().from(tags).orderBy(tags.name).all(),
    getSettings(),
  ]);
  const tagRows = rows.length
    ? await db.select({ postId: postTags.postId, name: tags.name }).from(postTags).innerJoin(tags, eq(tags.id, postTags.tagId)).where(inArray(postTags.postId, rows.map((r) => r.id))).all()
    : [];
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { ...sp, ...patch, page: undefined };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/posts${s ? `?${s}` : ""}`;
  };
  const st = t.admin.status;
  return (
    <>
      <Top crumb={tx.all(t.admin.nav.posts)}>
        <LinkButton primary href="/admin/posts/new">{t.admin.actions.newPost}</LinkButton>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.posts}</h1>
        <div className="filters">
          <div className="seg">
            <a href={qs({ status: undefined })} className={!sp.status ? "on" : undefined}>{tx.all2}</a>
            <a href={qs({ status: "published" })} className={sp.status === "published" ? "on" : undefined}>{st.published}</a>
            <a href={qs({ status: "draft" })} className={sp.status === "draft" ? "on" : undefined}>{st.draft}</a>
            <a href={qs({ status: "scheduled" })} className={sp.status === "scheduled" ? "on" : undefined}>{st.scheduled}</a>
          </div>
          <form method="get" className="filters" style={{ margin: 0 }}>
            {sp.status ? <input type="hidden" name="status" value={sp.status} /> : null}
            <select className="select" name="category" defaultValue={sp.category ?? ""} aria-label={tx.category}>
              <option value="">{tx.allCategories}</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className="select" name="tag" defaultValue={sp.tag ?? ""} aria-label={tx.tag}>
              <option value="">{tx.allTags}</option>
              {allTags.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input className="input" name="q" placeholder={tx.searchTitles} defaultValue={sp.q ?? ""} style={{ width: 200 }} />
            <button className="btn sm" type="submit">{tx.filter}</button>
          </form>
        </div>
        <PostsBulkBar />
        <table className="tbl">
          <thead>
            <tr><th style={{ width: 32 }}><input type="checkbox" className="chk" data-all aria-label={tx.selectAll} /></th><th style={{ width: "46%" }}>{tx.title}</th><th>{tx.status}</th><th>{tx.categoryTags}</th><th>{tx.author}</th><th>{tx.updated}</th></tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><input type="checkbox" className="chk" name="pid" value={p.id} aria-label={tx.select(p.title)} /></td>
                <td>
                  <a className="t" href={`/admin/posts/${p.id}`}>{p.title}</a>
                  <div className="mono muted" style={{ marginTop: 4 }}>/posts/{p.slug}</div>
                </td>
                <td className="mono">
                  <Dot tone={p.status === "published" ? "on" : p.status === "scheduled" ? "mid" : "off"} />
                  {st[p.status]}
                  {p.visibility !== "public" ? <div className="muted">{t.admin.visibility[p.visibility]}</div> : null}
                </td>
                <td>
                  <div style={{ fontSize: 13, marginBottom: 4 }}>{p.category ?? "—"}</div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {tagRows.filter((x) => x.postId === p.id).map((x) => <Tag key={x.name}>{x.name}</Tag>)}
                  </div>
                </td>
                <td>{p.author ?? "—"}</td>
                <td className="mono">{fmtDate(p.status === "published" ? p.publishedAt : p.updatedAt, "full", settings.site.timezone)}</td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={6} className="muted">{tx.noMatchingPosts}</td></tr> : null}
          </tbody>
        </table>
        <div className="pager mono">
          {page > 1 ? <a href={`${qs({})}${qs({}).includes("?") ? "&" : "?"}page=${page - 1}`}>{tx.previous}</a> : <span />}
          {rows.length === 50 ? <a href={`${qs({})}${qs({}).includes("?") ? "&" : "?"}page=${page + 1}`}>{tx.next}</a> : <span />}
        </div>
      </div>
    </>
  );
}
