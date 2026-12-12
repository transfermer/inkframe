import { Dot, LinkButton } from "@inkframe/ui";
import { desc, isNull } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { t } from "@/i18n/zh-Hant";
import { fmtDate } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { pages } from "@/server/db/schema";

export default async function PagesList() {
  const user = await requireUserPage();
  if (!can(user.role, "page.manage")) return <div className="adm-body"><div className="err">權限不足：頁面管理需要「編輯」以上角色。</div></div>;
  const db = await getDb();
  const rows = await db.select().from(pages).where(isNull(pages.deletedAt)).orderBy(desc(pages.updatedAt)).all();
  return (
    <>
      <Top crumb={t.admin.nav.pages}>
        <LinkButton href="/admin/pages/new?type=blocks">＋ 區塊頁面</LinkButton>
        <LinkButton primary href="/admin/pages/new">{t.admin.actions.newPage}</LinkButton>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.pages}</h1>
        <p className="help" style={{ marginBottom: 16 }}>頁面支援 MDX / Markdown / 原始 HTML，或用區塊編輯器拖放組合（blocks）。刪除的頁面會先移到回收桶。</p>
        <table className="tbl">
          <thead><tr><th>標題</th><th>類型</th><th>狀態</th><th>導覽列</th><th>更新</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><a className="t" href={`/admin/pages/${p.id}`}>{p.title}</a><div className="mono muted" style={{ marginTop: 4 }}>/{p.slug}</div></td>
                <td className="mono">{p.type === "blocks" ? "區塊" : p.type}</td>
                <td className="mono"><Dot tone={p.status === "published" ? "on" : "off"} />{t.admin.status[p.status]}</td>
                <td className="mono">{p.showInNav ? `是 · ${p.navOrder}` : "—"}</td>
                <td className="mono">{fmtDate(p.updatedAt, "full")}</td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={5} className="muted">還沒有頁面</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
