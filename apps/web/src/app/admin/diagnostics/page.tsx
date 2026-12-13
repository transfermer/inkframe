import tx from "@locale/app/admin/diagnostics/page";
import { Dot } from "@inkframe/ui";
import { ClearErrorsButton, PurgeButtons } from "@/components/admin/diag-actions";
import { Top } from "@/components/admin/top";
import t from "@locale/common";
import { fmtDate, fmtTime, nowMs } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { gatherDiagnostics } from "@/server/diagnostics";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

const NEED = { required: tx.required, recommended: tx.recommended, optional: tx.optional } as const;
const JOB: Record<string, string> = { publish: tx.scheduledPublishing, links: tx.linkChecks, works: tx.worksSync, search: tx.searchIndex, mail: tx.mail, backup: tx.backup, report: tx.weeklyReport, cleanup: tx.cleanup };

function Meter({ value, max }: { value: number; max: number }) {
  const p = Math.min(100, (value / Math.max(1, max)) * 100);
  return <div className={`dg-meter${p >= 80 ? " hot" : ""}`} aria-hidden><i style={{ width: `${p}%` }} /></div>;
}

export default async function DiagnosticsPage() {
  const user = await requireUserPage();
  if (!can(user.role, "diagnostics.view")) return <div className="adm-body"><div className="err">{tx.permissionDeniedDiagnosticsAdmin}</div></div>;
  const settings = await getSettings();
  const tz = settings.site.timezone;
  const d = await gatherDiagnostics(settings);
  const lastRun = d.runs[0];
  const now = nowMs();
  const ageMin = lastRun ? Math.round((now - lastRun.at) / 60000) : null;
  const when = (ms: number | null | undefined) => (ms ? `${fmtDate(ms, "ymd", tz)} ${fmtTime(ms, tz)}` : "—");
  const u = d.usage;
  return (
    <>
      <Top crumb={`${t.admin.groups.system} / ${t.admin.nav.diagnostics}`}>
        <span className="mono muted">{d.version.target} · v{d.version.app} · {d.version.commit}</span>
      </Top>
      <div className="adm-body">
        <h1>{tx.diagnostics}</h1>
        <div className="dg-grid">
          <section>
            <h2>{tx.versionRuntime}</h2>
            <table className="dg-kv" data-testid="dg-version">
              <tbody>
                <tr><th>INKFRAME</th><td className="mono">v{d.version.app} · commit {d.version.commit}</td></tr>
                <tr><th>{tx.built}</th><td className="mono">{d.version.builtAt ? when(Date.parse(d.version.builtAt)) : "—"}</td></tr>
                <tr><th>{tx.workerVersion}</th><td className="mono">{d.version.cfVersion ?? tx.notCloudflareVersionMetadata}{d.version.cfTag ? ` · ${d.version.cfTag}` : ""}</td></tr>
                <tr><th>{tx.runtime}</th><td>{d.version.runtime}</td></tr>
                <tr><th>{tx.databaseSchema}</th><td className="mono">{d.version.schema.error ? <span className="accent">{d.version.schema.error}</span> : <>{tx.migrationsAppliedCodeExpects(d.version.schema.applied, d.version.schema.last ? tx.latest(d.version.schema.last) : "")} {d.version.schema.expected}</>}</td></tr>
                <tr><th>{tx.siteUrl}</th><td className="mono">{d.version.siteUrl || "—"}</td></tr>
              </tbody>
            </table>
          </section>
          <section>
            <h2>{tx.connectivity}</h2>
            <table className="dg-kv" data-testid="dg-checks">
              <tbody>
                {d.checks.map((c) => (
                  <tr key={c.name} data-ok={String(c.ok)}>
                    <th>{c.name}</th>
                    <td><Dot tone={c.ok === null ? "mid" : c.ok ? "on" : "off"} />{c.detail}{c.ms != null ? <span className="mono muted"> · {c.ms} ms</span> : null}</td>
                  </tr>
                ))}
                <tr>
                  <th>{tx.schedulerCron}</th>
                  <td><Dot tone={ageMin === null ? "off" : ageMin <= 25 ? "on" : "off"} />{lastRun ? tx.lastRunMinAgo(when(lastRun.at), ageMin) : tx.noSchedulerRunsRecorded}{ageMin !== null && ageMin > 25 ? <div className="muted">{tx.noRunOver25}</div> : null}</td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>

        <div className="dg-grid">
          <section>
            <h2>{tx.freeTierUsageEstimate}</h2>
            <table className="dg-kv" data-testid="dg-usage">
              <tbody>
                <tr><th>{tx.d1RowsWrittenEst}</th><td><b>{u.d1Writes.toLocaleString()}</b> / 100,000<Meter value={u.d1Writes} max={100_000} /><div className="muted" style={{ fontSize: 12 }}>{tx.analyticsSchedulerOtherUtc(u.analyticsWrites, u.cronWrites, u.otherWrites, u.utcDay)}</div></td></tr>
                <tr><th>{tx.kvWritesEst}</th><td><b>{u.kvWrites}</b> / 1,000<Meter value={u.kvWrites} max={1000} /><div className="muted" style={{ fontSize: 12 }}>{tx.estimatedFromTodaysPage}</div></td></tr>
                <tr><th>{tx.viewsToday}</th><td className="mono">{u.views} {tx.viewsVisitors(u.uniques, u.siteDay)}</td></tr>
                <tr><th>{tx.schedulerRuns}</th><td className="mono">{u.cronRuns} {tx.runsEvery10Minutes}</td></tr>
                <tr><th>Email</th><td>{u.mail ? <>{tx.today(u.mail.today)} {u.mail.dailyCap}<Meter value={u.mail.today} max={u.mail.dailyCap} />{tx.month(u.mail.month)} {u.mail.monthlyCap}</> : <span className="muted">{tx.resendNotConfiguredNo}</span>}</td></tr>
                <tr><th>{tx.linkChecks}</th><td className="mono">{tx.okDownUncheckedLast(u.links.ok, u.links.down, u.links.unknown)} {when(u.links.last)}</td></tr>
                <tr><th>{tx.githubSync}</th><td className="mono">{u.works.repos} {tx.reposErrorsLast(u.works.errors, when(u.works.last))} {u.works.token ? tx.usingToken : tx.unauthenticated60Hour}{u.works.pausedUntil > now ? tx.pausedUntil(when(u.works.pausedUntil)) : ""}</td></tr>
                <tr><th>{tx.automaticBackup}</th><td>{d.backup.configured ? (d.backup.last ? <><Dot tone={d.backup.last.ok ? "on" : "off"} />{d.backup.last.ok ? tx.succeeded(when(d.backup.last.at)) : tx.failed(when(d.backup.last.at), d.backup.last.error)}</> : tx.configuredNotRunYet) : <span className="muted">{d.backup.token ? tx.offRepoNotSet : tx.backupGithubTokenNot}</span>}{d.backup.running ? <div className="muted">{tx.progressFilesUploadedTables(d.backup.running.files, d.backup.running.pending)}</div> : null}</td></tr>
              </tbody>
            </table>
          </section>
          <section>
            <h2>{tx.environmentVariablesSecrets}</h2>
            <table className="tbl an-tbl" data-testid="dg-secrets">
              <thead><tr><th>{tx.name}</th><th>{tx.purpose}</th><th style={{ whiteSpace: "nowrap" }}>{tx.status}</th></tr></thead>
              <tbody>
                {d.secrets.map((s) => (
                  <tr key={s.name} data-secret={s.name} data-set={String(s.set)}>
                    <td className="mono">{s.name}</td>
                    <td style={{ fontSize: 13 }}>{s.purpose}<span className="mono muted"> · {NEED[s.need]}</span></td>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}><Dot tone={s.set ? "on" : s.need === "required" ? "off" : "mid"} />{s.set ? tx.set : tx.notSet}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="help">{tx.onlyShowsWhetherEach}</p>
          </section>
        </div>

        <section style={{ marginBottom: 24 }}>
          <h2 style={{ fontSize: 16 }}>{tx.recentSchedulerRunsTime}</h2>
          <table className="tbl an-tbl" data-testid="dg-runs">
            <thead><tr><th>{tx.time}</th><th style={{ textAlign: "right" }}>{tx.total}</th><th>{tx.jobs}</th></tr></thead>
            <tbody>
              {d.runs.map((r) => (
                <tr key={r.id} data-ok={String(r.ok)}>
                  <td className="mono" style={{ whiteSpace: "nowrap" }}><Dot tone={r.ok ? "on" : "off"} />{when(r.at)}</td>
                  <td className="n">{r.ms} ms</td>
                  <td style={{ fontSize: 13 }}>
                    {Object.entries(r.jobs).map(([k, j]) => (
                      <span key={k} data-job={k} title={j.summary ?? ""} style={{ marginRight: 12, whiteSpace: "nowrap", color: j.ok ? undefined : "var(--accent)" }}>
                        {JOB[k] ?? k} <span className="mono">{j.ms}ms</span>{j.ok ? "" : " ✕"}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
              {!d.runs.length ? <tr><td colSpan={3} className="muted">{tx.noSchedulerRunsRecorded2}</td></tr> : null}
            </tbody>
          </table>
          <p className="help">{tx.kept7DaysHover}</p>
        </section>

        <div className="dg-grid">
          <section>
            <h2 style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>{tx.recentErrors} <ClearErrorsButton /></h2>
            <table className="tbl an-tbl" data-testid="dg-errors">
              <thead><tr><th>{tx.time}</th><th>{tx.source}</th><th>{tx.message}</th></tr></thead>
              <tbody>
                {d.errors.map((e) => (
                  <tr key={e.id}>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}>{when(e.at)}</td>
                    <td className="mono">{e.source}</td>
                    <td><div className="dg-err">{e.message}{e.path ? ` · ${e.path}` : ""}</div></td>
                  </tr>
                ))}
                {!d.errors.length ? <tr><td colSpan={3} className="muted">{tx.noErrorsRecorded}</td></tr> : null}
              </tbody>
            </table>
            <p className="help">{tx.onlyUnexpectedExceptionsRecorded}</p>
          </section>
          <section>
            <h2>{tx.cache}</h2>
            <div className="box" style={{ padding: 16, display: "grid", gap: 8 }}>
              <p className="help" style={{ margin: 0 }}>{tx.afterClearingPagesRegenerated}</p>
              <PurgeButtons canPurge={can(user.role, "site.revalidate")} />
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
