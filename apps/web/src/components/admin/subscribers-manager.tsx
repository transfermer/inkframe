"use client";

import { Button, Dot } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmtDate, fmtTime } from "@/lib/format";
import { saveSettingsAction } from "@/server/actions/settings";
import { cancelCampaign, deleteSubscribers } from "@/server/actions/subscribers";
import type { AllSettings } from "@/server/settings";

type Row = {
  id: number; email: string; status: "pending" | "confirmed" | "unsubscribed"; scope: string; createdAt: number; confirmedAt: number | null;
  unsubscribedAt: number | null; lastSentAt: number | null; sentCount: number; confirmSentAt: number | null;
};
type Camp = { id: number; postId: number; status: string; sent: number; failed: number; lastError: string | null; createdAt: number; finishedAt: number | null; title: string | null; slug: string | null };

const STATUS: Record<Row["status"], { tone: "on" | "off" | "mid"; label: string }> = {
  confirmed: { tone: "on", label: "已確認" }, pending: { tone: "mid", label: "待確認" }, unsubscribed: { tone: "off", label: "已取消" },
};
const CAMP: Record<string, string> = { active: "寄送中", done: "完成", cancelled: "已停止" };

function scopeText(s: string) {
  try {
    const v = JSON.parse(s) as { all?: boolean; categories?: string[]; tags?: string[] };
    if (v.all !== false || (!v.categories?.length && !v.tags?.length)) return "全部文章";
    return [...(v.categories ?? []).map((c) => `分類 ${c}`), ...(v.tags ?? []).map((t) => `#${t}`)].join("、");
  } catch {
    return "全部文章";
  }
}

export function SubscribersManager({ rows, campaigns, q, status, tz, sub, notify, canSettings }: {
  rows: Row[]; campaigns: Camp[]; q: string; status: string | null; tz: string;
  sub: AllSettings["subscribe"]; notify: AllSettings["notify"]; canSettings: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [s, setS] = useState(sub);
  const [n, setN] = useState(notify);
  const [query, setQuery] = useState(q);
  const toggle = (id: number) => setSel((x) => { const y = new Set(x); if (y.has(id)) y.delete(id); else y.add(id); return y; });
  const run = (fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>, ok: (d: unknown) => string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: ok(r.data) } : { tone: "err", text: r.error });
      if (r.ok) setSel(new Set());
      router.refresh();
    });
  const del = (ids: number[]) => confirm(`將 ${ids.length} 位訂閱者移至回收桶？`) && run(() => deleteSubscribers(ids), (d) => `已移至回收桶（${(d as { deleted: number }).deleted} 位）`);
  const num = (k: keyof typeof s) => ({ type: "number", value: String(s[k]), onChange: (e: { target: { value: string } }) => setS({ ...s, [k]: Number(e.target.value) }) });

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
        <form
          style={{ display: "flex", gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            const p = new URLSearchParams();
            if (status) p.set("status", status);
            if (query.trim()) p.set("q", query.trim());
            router.push(`/admin/subscribers${p.size ? `?${p}` : ""}`);
          }}
        >
          <input className="input" name="q" style={{ width: 280 }} placeholder="搜尋 Email" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button small type="submit">搜尋</Button>
        </form>
        <span style={{ flex: 1 }} />
        <span className="mono">已選 {sel.size} 位</span>
        <Button small ghost disabled={busy || !sel.size} onClick={() => del([...sel])}>刪除（移至回收桶）</Button>
      </div>
      <table className="tbl sub-tbl">
        <thead>
          <tr>
            <th style={{ width: 32 }}><input type="checkbox" className="chk" aria-label="全選" checked={rows.length > 0 && sel.size === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
            <th>Email</th><th>狀態</th><th>訂閱範圍</th><th>訂閱時間</th><th>已寄</th><th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-sub={r.email} data-status={r.status}>
              <td><input type="checkbox" className="chk" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`選取 ${r.email}`} /></td>
              <td><b>{r.email}</b><div className="mono muted">#{r.id}</div></td>
              <td className="mono">
                <Dot tone={STATUS[r.status].tone} />{STATUS[r.status].label}
                {r.status === "pending" && !r.confirmSentAt ? <div className="muted" title="今日額度已滿，確認信由排程補寄">確認信排隊中</div> : null}
              </td>
              <td><span className="scope">{scopeText(r.scope)}</span></td>
              <td className="mono">{fmtDate(r.createdAt, "ymd", tz)} {fmtTime(r.createdAt, tz)}</td>
              <td className="mono">{r.sentCount}{r.lastSentAt ? <div className="muted">{fmtDate(r.lastSentAt, "md", tz)}</div> : null}</td>
              <td><Button small ghost disabled={busy} onClick={() => del([r.id])}>刪除</Button></td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={7} className="muted">{q || status ? "沒有符合的訂閱者" : "還沒有訂閱者"}</td></tr> : null}
        </tbody>
      </table>
      {rows.length >= 300 ? <p className="help">只顯示最新 300 位；用搜尋或匯出 CSV 看全部。</p> : null}

      <div className="sec-grid2" style={{ marginTop: 32 }}>
        <section>
          <h2 style={{ marginTop: 0 }}>寄送紀錄</h2>
          <table className="tbl" data-testid="campaigns">
            <thead><tr><th>文章</th><th>狀態</th><th>已寄</th><th>建立</th><th /></tr></thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id} data-camp={c.postId} data-camp-status={c.status}>
                  <td>{c.slug ? <a className="t" href={`/posts/${c.slug}`} target="_blank" rel="noreferrer">{c.title}</a> : <span className="muted">（文章已刪除）</span>}{c.lastError ? <div className="muted" style={{ fontSize: 12 }}>{c.lastError}</div> : null}</td>
                  <td className="mono"><Dot tone={c.status === "active" ? "on" : c.status === "done" ? "mid" : "off"} />{CAMP[c.status] ?? c.status}</td>
                  <td className="mono">{c.sent}{c.failed ? <span className="muted"> · 失敗 {c.failed}</span> : null}</td>
                  <td className="mono">{fmtDate(c.createdAt, "md", tz)} {fmtTime(c.createdAt, tz)}{c.finishedAt ? <div className="muted">完成 {fmtDate(c.finishedAt, "md", tz)}</div> : null}</td>
                  <td>{c.status === "active" ? <Button small ghost disabled={busy} onClick={() => confirm("停止寄送？剩下的訂閱者不會收到這篇文章。") && run(() => cancelCampaign(c.id), () => "已停止寄送")}>停止</Button> : null}</td>
                </tr>
              ))}
              {!campaigns.length ? <tr><td colSpan={5} className="muted">還沒有寄送過。文章第一次公開發布時，會自動排入寄送。</td></tr> : null}
            </tbody>
          </table>
          <p className="help">排程每 10 分鐘寄一批（Resend 批次 API，每次最多 3 個請求），超過每日 / 每月上限的信順延到隔天（以 UTC 日期計）。</p>
        </section>
        <section>
          <h2 style={{ marginTop: 0 }}>訂閱設定</h2>
          {canSettings ? (
            <form
              className="box sub-settings"
              style={{ padding: 16, display: "grid", gap: 8 }}
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const a = await saveSettingsAction("subscribe", s);
                  if (!a.ok) return a;
                  return saveSettingsAction("notify", n);
                }, () => "已儲存訂閱設定");
              }}
            >
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="enabled" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> 開放 Email 訂閱（需同時設定 RESEND_API_KEY / RESEND_FROM）</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label className="fld v"><span>每日上限（封）</span><input name="dailyCap" min={1} {...num("dailyCap")} /></label>
                <label className="fld v"><span>每月上限（封）</span><input name="monthlyCap" min={1} {...num("monthlyCap")} /></label>
                <label className="fld v"><span>每批封數（≤ 100）</span><input name="batchSize" min={1} max={100} {...num("batchSize")} /></label>
                <label className="fld v"><span>每 IP 每小時訂閱次數</span><input name="subscribeLimit" min={1} {...num("subscribeLimit")} /></label>
              </div>
              <p className="help" style={{ margin: 0 }}>Resend 免費層：每天 100 封、每月 3,000 封。預設每日 90 封，保留額度給確認信與站長通知。</p>
              <hr style={{ border: 0, borderTop: "1.5px solid var(--ink)", margin: "8px 0" }} />
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="emailOwner" checked={n.emailOwner} onChange={(e) => setN({ ...n, emailOwner: e.target.checked })} /> 有留言待審核時寄信給站長</label>
              <label className="fld v"><span>站長 Email</span><input name="ownerEmail" type="email" value={n.ownerEmail} onChange={(e) => setN({ ...n, ownerEmail: e.target.value })} placeholder="you@example.com" /></label>
              <p className="help" style={{ margin: 0 }}>站長通知與訂閱信共用每日上限。</p>
              <div><Button small primary type="submit" disabled={busy}>儲存設定</Button></div>
            </form>
          ) : (
            <p className="muted">只有具「設定」權限的管理員可以修改。</p>
          )}
        </section>
      </div>
    </>
  );
}
