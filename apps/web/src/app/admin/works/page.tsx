import tx from "@locale/app/admin/works/page";
import { Dot, LinkButton } from "@inkframe/ui";
import { asc, desc } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { WorksSyncButton } from "@/components/admin/work-editor";
import t from "@locale/common";
import { fmtDate, fmtTime } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { works } from "@/server/db/schema";
import { getSettings } from "@/server/settings";
import { toPublicWork } from "@/server/works";

export default async function WorksList() {
  const user = await requireUserPage();
  if (!can(user.role, "works.manage")) return <div className="adm-body"><div className="err">{tx.permissionDenied}</div></div>;
  const db = await getDb();
  const [rows, settings] = await Promise.all([db.select().from(works).orderBy(desc(works.featured), asc(works.sort), desc(works.id)).all(), getSettings()]);
  const tz = settings.site.timezone;
  return (
    <>
      <Top crumb={`${t.admin.groups.content} / ${t.admin.nav.works}`}>
        <WorksSyncButton ids={rows.filter((r) => r.repo).map((r) => r.id)} />
        <LinkButton primary href="/admin/works/new">{tx.newWork}</LinkButton>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.works}</h1>
        <p className="help" style={{ marginTop: -8, marginBottom: 16 }}>
          {tx.worksLinkedGithubRepo(settings.works.syncHours)}
        </p>
        <table className="tbl">
          <thead><tr><th style={{ width: "40%" }}>{tx.work}</th><th>{tx.status}</th><th>GitHub</th><th>{tx.sync}</th><th>{tx.updated}</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const w = toPublicWork(r);
              return (
                <tr key={r.id}>
                  <td><a className="t" href={`/admin/works/${r.id}`}>{r.featured ? "★ " : ""}{r.title}</a><div className="mono muted" style={{ marginTop: 4 }}>/works/{r.slug}</div></td>
                  <td className="mono"><Dot tone={r.status === "published" ? "on" : "off"} />{r.status === "published" ? tx.published : tx.draft}</td>
                  <td className="mono">{r.repo ? <>{r.repo}{w.repoData ? <div className="muted">★ {w.repoData.stars} · ⑂ {w.repoData.forks}{w.repoData.language ? ` · ${w.repoData.language}` : ""}</div> : null}</> : "—"}</td>
                  <td className="mono">{r.repoError ? <span style={{ color: "var(--accent)" }}>{r.repoError}</span> : r.repoSyncedAt ? `${fmtDate(r.repoSyncedAt, "md", tz)} ${fmtTime(r.repoSyncedAt, tz)}` : r.repo ? tx.waitingSync : "—"}</td>
                  <td className="mono">{fmtDate(r.updatedAt, "ymd", tz)}</td>
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={5} className="muted">{tx.noWorksYet}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
