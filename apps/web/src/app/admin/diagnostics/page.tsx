import { Dot } from "@inkframe/ui";
import { ClearErrorsButton, PurgeButtons } from "@/components/admin/diag-actions";
import { Top } from "@/components/admin/top";
import { t } from "@/i18n/zh-Hant";
import { fmtDate, fmtTime, nowMs } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { gatherDiagnostics } from "@/server/diagnostics";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

const NEED = { required: "必要", recommended: "建議", optional: "選用" } as const;
const JOB: Record<string, string> = { publish: "排程發布", links: "友鏈檢查", works: "作品同步", search: "搜尋索引", mail: "寄信", backup: "備份", report: "週報", cleanup: "清理" };

function Meter({ value, max }: { value: number; max: number }) {
  const p = Math.min(100, (value / Math.max(1, max)) * 100);
  return <div className={`dg-meter${p >= 80 ? " hot" : ""}`} aria-hidden><i style={{ width: `${p}%` }} /></div>;
}

export default async function DiagnosticsPage() {
  const user = await requireUserPage();
  if (!can(user.role, "diagnostics.view")) return <div className="adm-body"><div className="err">權限不足：系統診斷僅限管理員。</div></div>;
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
        <h1>系統診斷</h1>
        <div className="dg-grid">
          <section>
            <h2>版本與執行環境</h2>
            <table className="dg-kv" data-testid="dg-version">
              <tbody>
                <tr><th>INKFRAME</th><td className="mono">v{d.version.app} · commit {d.version.commit}</td></tr>
                <tr><th>建置時間</th><td className="mono">{d.version.builtAt ? when(Date.parse(d.version.builtAt)) : "—"}</td></tr>
                <tr><th>Worker 版本</th><td className="mono">{d.version.cfVersion ?? "—（非 Cloudflare 或未綁定 version_metadata）"}{d.version.cfTag ? ` · ${d.version.cfTag}` : ""}</td></tr>
                <tr><th>執行環境</th><td>{d.version.runtime}</td></tr>
                <tr><th>資料庫結構</th><td className="mono">{d.version.schema.error ? <span className="accent">{d.version.schema.error}</span> : <>已套用 {d.version.schema.applied} 個 migration{d.version.schema.last ? `（最新 ${d.version.schema.last}）` : ""} · 程式需要 {d.version.schema.expected}</>}</td></tr>
                <tr><th>網站網址</th><td className="mono">{d.version.siteUrl || "—"}</td></tr>
              </tbody>
            </table>
          </section>
          <section>
            <h2>連線檢查</h2>
            <table className="dg-kv" data-testid="dg-checks">
              <tbody>
                {d.checks.map((c) => (
                  <tr key={c.name} data-ok={String(c.ok)}>
                    <th>{c.name}</th>
                    <td><Dot tone={c.ok === null ? "mid" : c.ok ? "on" : "off"} />{c.detail}{c.ms != null ? <span className="mono muted"> · {c.ms} ms</span> : null}</td>
                  </tr>
                ))}
                <tr>
                  <th>排程（Cron）</th>
                  <td><Dot tone={ageMin === null ? "off" : ageMin <= 25 ? "on" : "off"} />{lastRun ? `最近一次 ${when(lastRun.at)}（${ageMin} 分鐘前）` : "還沒有排程紀錄"}{ageMin !== null && ageMin > 25 ? <div className="muted">超過 25 分鐘沒有執行：請確認 Cron Trigger 與 CRON_SECRET。</div> : null}</td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>

        <div className="dg-grid">
          <section>
            <h2>免費額度估計（今日）</h2>
            <table className="dg-kv" data-testid="dg-usage">
              <tbody>
                <tr><th>D1 寫入列數（估）</th><td><b>{u.d1Writes.toLocaleString()}</b> / 100,000<Meter value={u.d1Writes} max={100_000} /><div className="muted" style={{ fontSize: 12 }}>統計 {u.analyticsWrites} · 排程 {u.cronWrites} · 其他 {u.otherWrites}（UTC {u.utcDay}，依本站計數推算）</div></td></tr>
                <tr><th>KV 寫入（估）</th><td><b>{u.kvWrites}</b> / 1,000<Meter value={u.kvWrites} max={1000} /><div className="muted" style={{ fontSize: 12 }}>以今日頁面重新生成次數推算；統計與限流不寫 KV。</div></td></tr>
                <tr><th>今日瀏覽</th><td className="mono">{u.views} 次 · {u.uniques} 位訪客（{u.siteDay}）</td></tr>
                <tr><th>排程執行</th><td className="mono">{u.cronRuns} 次（每 10 分鐘一次 ≈ 144 / 天）</td></tr>
                <tr><th>Email</th><td>{u.mail ? <>今日 {u.mail.today} / {u.mail.dailyCap}<Meter value={u.mail.today} max={u.mail.dailyCap} />本月 {u.mail.month} / {u.mail.monthlyCap}</> : <span className="muted">未設定 Resend，不寄信</span>}</td></tr>
                <tr><th>友鏈檢查</th><td className="mono">正常 {u.links.ok} · 失聯 {u.links.down} · 未檢查 {u.links.unknown} · 最近 {when(u.links.last)}</td></tr>
                <tr><th>GitHub 同步</th><td className="mono">{u.works.repos} 個 repo · 錯誤 {u.works.errors} · 最近 {when(u.works.last)} · {u.works.token ? "使用 token" : "未驗證（60 次/小時）"}{u.works.pausedUntil > now ? ` · 暫停至 ${when(u.works.pausedUntil)}` : ""}</td></tr>
                <tr><th>自動備份</th><td>{d.backup.configured ? (d.backup.last ? <><Dot tone={d.backup.last.ok ? "on" : "off"} />{d.backup.last.ok ? `成功 ${when(d.backup.last.at)}` : `失敗 ${when(d.backup.last.at)}：${d.backup.last.error}`}</> : "已設定，尚未執行") : <span className="muted">{d.backup.token ? "已關閉或未設定 repo" : "未設定 BACKUP_GITHUB_TOKEN"}</span>}{d.backup.running ? <div className="muted">進行中：已上傳 {d.backup.running.files} 個檔案，剩 {d.backup.running.pending} 個資料表</div> : null}</td></tr>
              </tbody>
            </table>
          </section>
          <section>
            <h2>環境變數 / Secrets</h2>
            <table className="tbl an-tbl" data-testid="dg-secrets">
              <thead><tr><th>名稱</th><th>用途</th><th style={{ whiteSpace: "nowrap" }}>狀態</th></tr></thead>
              <tbody>
                {d.secrets.map((s) => (
                  <tr key={s.name} data-secret={s.name} data-set={String(s.set)}>
                    <td className="mono">{s.name}</td>
                    <td style={{ fontSize: 13 }}>{s.purpose}<span className="mono muted"> · {NEED[s.need]}</span></td>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}><Dot tone={s.set ? "on" : s.need === "required" ? "off" : "mid"} />{s.set ? "已設定" : "未設定"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="help">只顯示是否存在，不顯示內容。</p>
          </section>
        </div>

        <section style={{ marginBottom: 24 }}>
          <h2 style={{ fontSize: 16 }}>最近排程（每個工作的耗時與結果）</h2>
          <table className="tbl an-tbl" data-testid="dg-runs">
            <thead><tr><th>時間</th><th style={{ textAlign: "right" }}>總耗時</th><th>工作</th></tr></thead>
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
              {!d.runs.length ? <tr><td colSpan={3} className="muted">還沒有排程紀錄。</td></tr> : null}
            </tbody>
          </table>
          <p className="help">保留 7 天。滑鼠移到工作上可看結果摘要。Workers 免費方案每次 CPU 上限 10 ms（網路等待不計）。</p>
        </section>

        <div className="dg-grid">
          <section>
            <h2 style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>最近錯誤 <ClearErrorsButton /></h2>
            <table className="tbl an-tbl" data-testid="dg-errors">
              <thead><tr><th>時間</th><th>來源</th><th>訊息</th></tr></thead>
              <tbody>
                {d.errors.map((e) => (
                  <tr key={e.id}>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}>{when(e.at)}</td>
                    <td className="mono">{e.source}</td>
                    <td><div className="dg-err">{e.message}{e.path ? ` · ${e.path}` : ""}</div></td>
                  </tr>
                ))}
                {!d.errors.length ? <tr><td colSpan={3} className="muted">沒有錯誤紀錄。</td></tr> : null}
              </tbody>
            </table>
            <p className="help">只記錄未預期的例外（每種錯誤每分鐘最多一筆），保留 14 天、最多 500 筆。</p>
          </section>
          <section>
            <h2>快取</h2>
            <div className="box" style={{ padding: 16, display: "grid", gap: 8 }}>
              <p className="help" style={{ margin: 0 }}>清除後，頁面在下一次被瀏覽時重新生成一次（ISR）。平常不需要手動清除：內容變更會自動只重新生成受影響的頁面。</p>
              <PurgeButtons canPurge={can(user.role, "site.revalidate")} />
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
