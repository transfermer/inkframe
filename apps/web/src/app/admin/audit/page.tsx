import tx from "@locale/app/admin/audit/page";
import { and, desc, eq, gte, like, lte, or, sql, type SQL } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { fmtDate, fmtTime } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { AUDIT_ENTITY, AUDIT_VERB } from "@/server/audit";
import { getDb } from "@/server/db";
import { auditLog } from "@/server/db/schema";
import { getSettings } from "@/server/settings";

type SP = Promise<{ actor?: string; entity?: string; verb?: string; q?: string; from?: string; to?: string; page?: string }>;

const PAGE = 50;

function verbOf(action: string) {
  const v = action.split(".")[1] ?? action;
  return AUDIT_VERB[v] ?? v;
}

function DiffTable({ json }: { json: string }) {
  let d: Record<string, [unknown, unknown]> = {};
  try {
    d = JSON.parse(json) as Record<string, [unknown, unknown]>;
  } catch {
    return <code>{json.slice(0, 300)}</code>;
  }
  const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return (
    <table className="tbl audit-diff">
      <thead><tr><th>{tx.field}</th><th>{tx.before}</th><th>{tx.after}</th></tr></thead>
      <tbody>
        {Object.entries(d).map(([k, v]) => (
          <tr key={k}>
            <td className="mono">{k}</td>
            <td className="del">{show(Array.isArray(v) ? v[0] : v)}</td>
            <td className="add">{show(Array.isArray(v) ? v[1] : "")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function AuditPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUserPage();
  if (!can(user.role, "audit.view")) return <div className="adm-body"><div className="err">{tx.permissionDeniedAdminsOnly}</div></div>;
  const sp = await searchParams;
  const db = await getDb();
  const settings = await getSettings();
  const tz = settings.site.timezone;
  const where: SQL[] = [];
  if (sp.actor) where.push(eq(auditLog.actorId, sp.actor));
  if (sp.entity) where.push(eq(auditLog.entityType, sp.entity));
  if (sp.verb) where.push(like(auditLog.action, `%.${sp.verb.replace(/[%_]/g, "")}`));
  if (sp.q) {
    const q = `%${sp.q.slice(0, 60).replace(/[%_]/g, "")}%`;
    where.push(or(like(auditLog.entityLabel, q), like(auditLog.summary, q), like(auditLog.entityId, q), like(auditLog.diff, q))!);
  }
  const day = (s: string | undefined, end: boolean) => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const ms = Date.parse(`${s}T${end ? "23:59:59" : "00:00:00"}Z`);
    return Number.isFinite(ms) ? ms : null;
  };
  const from = day(sp.from, false);
  const to = day(sp.to, true);
  if (from) where.push(gte(auditLog.at, from));
  if (to) where.push(lte(auditLog.at, to));
  const page = Math.max(1, Number(sp.page) || 1);
  const [rows, actors, entities, total] = await Promise.all([
    db.select().from(auditLog).where(where.length ? and(...where) : undefined).orderBy(desc(auditLog.id)).limit(PAGE).offset((page - 1) * PAGE).all(),
    db.all<{ id: string; name: string }>(sql`SELECT actor_id AS id, max(actor_name) AS name FROM audit_log WHERE actor_id IS NOT NULL GROUP BY actor_id ORDER BY name LIMIT 100`),
    db.all<{ e: string; n: number }>(sql`SELECT entity_type AS e, count(*) AS n FROM audit_log GROUP BY entity_type ORDER BY n DESC`),
    db.get<{ n: number }>(sql`SELECT count(*) AS n FROM audit_log`),
  ]);
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/audit${s ? `?${s}` : ""}`;
  };
  return (
    <>
      <Top crumb={`${t.admin.groups.system} / ${t.admin.nav.audit}`}>
        <span className="mono muted">{tx.entriesKeptDays(total?.n ?? 0, settings.trash.auditRetentionDays)}</span>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.audit}</h1>
        <p className="help" style={{ marginTop: -8, marginBottom: 16 }}>{tx.everyAdminChangePosts}</p>
        <form method="get" className="filters" style={{ flexWrap: "wrap" }}>
          <select className="select" name="actor" defaultValue={sp.actor ?? ""} aria-label={tx.actor}>
            <option value="">{tx.allActors}</option>
            {actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select className="select" name="entity" defaultValue={sp.entity ?? ""} aria-label={tx.target}>
            <option value="">{tx.allTargets}</option>
            {entities.map((e) => <option key={e.e} value={e.e}>{AUDIT_ENTITY[e.e] ?? e.e}{tx.text(e.n)}</option>)}
          </select>
          <select className="select" name="verb" defaultValue={sp.verb ?? ""} aria-label={tx.action}>
            <option value="">{tx.allActions}</option>
            {Object.entries(AUDIT_VERB).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="input" type="date" name="from" defaultValue={sp.from ?? ""} aria-label={tx.from} />
          <input className="input" type="date" name="to" defaultValue={sp.to ?? ""} aria-label={tx.to} />
          <input className="input" name="q" placeholder={tx.searchTargetContent} defaultValue={sp.q ?? ""} style={{ width: 200 }} />
          <button className="btn sm" type="submit">{tx.filter}</button>
          {Object.values(sp).some(Boolean) ? <a className="lnk" href="/admin/audit">{tx.clear}</a> : null}
        </form>
        <table className="tbl audit">
          <thead><tr><th style={{ width: 150 }}>{tx.time}</th><th>{tx.actor}</th><th>{tx.action}</th><th style={{ width: "40%" }}>{tx.targetChange}</th><th>{tx.ipHash}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-action={r.action}>
                <td className="mono">{fmtDate(r.at, "ymd", tz)}<div className="muted">{fmtTime(r.at, tz)}</div></td>
                <td>{r.actorName ?? "—"}</td>
                <td>
                  <span className="tag">{AUDIT_ENTITY[r.entityType] ?? r.entityType}</span> {verbOf(r.action)}
                </td>
                <td>
                  <div><b>{r.entityLabel ?? (r.entityId ? `#${r.entityId}` : "—")}</b>{r.summary ? <span className="muted"> · {r.summary}</span> : null}</div>
                  {r.diff ? (
                    <details className="audit-d">
                      <summary className="mono">{tx.changes}</summary>
                      <DiffTable json={r.diff} />
                    </details>
                  ) : null}
                </td>
                <td className="mono muted" title={r.ipHash ?? ""}>{r.ipHash ? r.ipHash.slice(0, 10) : "—"}</td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={5} className="muted">{tx.noMatchingEntries}</td></tr> : null}
          </tbody>
        </table>
        <div className="pager mono">
          {page > 1 ? <a href={qs({ page: String(page - 1) })}>{tx.newer}</a> : <span />}
          {rows.length === PAGE ? <a href={qs({ page: String(page + 1) })}>{tx.older}</a> : <span />}
        </div>
      </div>
    </>
  );
}
