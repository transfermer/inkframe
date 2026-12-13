import tx from "@locale/app/admin/pages/page";
import { Dot, LinkButton } from "@inkframe/ui";
import { desc, isNull } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { fmtDate } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { pages } from "@/server/db/schema";

export default async function PagesList() {
  const user = await requireUserPage();
  if (!can(user.role, "page.manage")) return <div className="adm-body"><div className="err">{tx.permissionDeniedManagingPages}</div></div>;
  const db = await getDb();
  const rows = await db.select().from(pages).where(isNull(pages.deletedAt)).orderBy(desc(pages.updatedAt)).all();
  return (
    <>
      <Top crumb={t.admin.nav.pages}>
        <LinkButton href="/admin/pages/new?type=blocks">{tx.blockPage}</LinkButton>
        <LinkButton primary href="/admin/pages/new">{t.admin.actions.newPage}</LinkButton>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.pages}</h1>
        <p className="help" style={{ marginBottom: 16 }}>{tx.pagesSupportMdxMarkdown}</p>
        <table className="tbl">
          <thead><tr><th>{tx.title}</th><th>{tx.type}</th><th>{tx.status}</th><th>{tx.navigation}</th><th>{tx.updated}</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><a className="t" href={`/admin/pages/${p.id}`}>{p.title}</a><div className="mono muted" style={{ marginTop: 4 }}>/{p.slug}</div></td>
                <td className="mono">{p.type === "blocks" ? tx.blocks : p.type}</td>
                <td className="mono"><Dot tone={p.status === "published" ? "on" : "off"} />{t.admin.status[p.status]}</td>
                <td className="mono">{p.showInNav ? tx.yes(p.navOrder) : "—"}</td>
                <td className="mono">{fmtDate(p.updatedAt, "full")}</td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={5} className="muted">{tx.noPagesYet}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
