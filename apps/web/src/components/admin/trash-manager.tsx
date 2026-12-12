"use client";

import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmtDate, fmtTime } from "@/lib/format";
import { saveSettingsAction } from "@/server/actions/settings";
import { emptyTrash, purgeTrashItems, restoreTrashItems } from "@/server/actions/trash";
import type { AllSettings } from "@/server/settings";

type Row = { id: number; entityType: string; entityId: string; label: string; deletedByName: string | null; deletedAt: number };
const TYPE: Record<string, string> = { post: "文章", page: "頁面", media: "媒體", category: "分類", tag: "標籤", comment: "留言", link: "友鏈", work: "作品", album: "相簿", subscriber: "訂閱者" };

export function TrashManager({ rows, tz, retention, canSettings }: { rows: Row[]; tz: string; retention: AllSettings["trash"]; canSettings: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [ret, setRet] = useState(retention);
  const [now] = useState(() => Date.now());
  const toggle = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const run = (fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>, ok: (d: unknown) => string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: ok(r.data) } : { tone: "err", text: r.error });
      setSel(new Set());
      router.refresh();
    });
  const restore = (ids: number[]) => run(() => restoreTrashItems(ids), (d) => {
    const x = d as { restored: number; errors: string[] };
    return `已還原 ${x.restored} 項${x.errors.length ? `；${x.errors.join("；")}` : ""}`;
  });
  const purge = (ids: number[]) => confirm(`永久刪除 ${ids.length} 項？此動作無法復原。`) && run(() => purgeTrashItems(ids), (d) => `已永久刪除 ${(d as { purged: number }).purged} 項`);
  const left = (at: number) => Math.max(0, Math.ceil((at + ret.retentionDays * 86_400_000 - now) / 86_400_000));

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="bulk">
        <span className="mono">已選 {sel.size} 項</span>
        <Button small disabled={busy || !sel.size} onClick={() => restore([...sel])}>還原</Button>
        <Button small ghost disabled={busy || !sel.size} onClick={() => purge([...sel])}>永久刪除</Button>
        {canSettings && rows.length ? <Button small ghost disabled={busy} onClick={() => confirm("清空回收桶？全部項目將永久刪除。") && run(() => emptyTrash(), (d) => `已清空（${(d as { purged: number }).purged} 項）`)}>清空回收桶</Button> : null}
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th style={{ width: 32 }}><input type="checkbox" className="chk" aria-label="全選" checked={rows.length > 0 && sel.size === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
            <th>項目</th><th>類型</th><th>刪除者</th><th>刪除時間</th><th>自動刪除</th><th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-trash={`${r.entityType}:${r.entityId}`}>
              <td><input type="checkbox" className="chk" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`選取 ${r.label}`} /></td>
              <td><b>{r.label}</b><div className="mono muted">#{r.entityId}</div></td>
              <td><span className="tag">{TYPE[r.entityType] ?? r.entityType}</span></td>
              <td>{r.deletedByName || "—"}</td>
              <td className="mono">{fmtDate(r.deletedAt, "ymd", tz)} {fmtTime(r.deletedAt, tz)}</td>
              <td className="mono">{left(r.deletedAt)} 天後</td>
              <td className="row-acts" style={{ whiteSpace: "nowrap" }}>
                <button className="lnk" disabled={busy} onClick={() => restore([r.id])}>還原</button>{" · "}
                <button className="lnk" disabled={busy} onClick={() => purge([r.id])}>永久刪除</button>
              </td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={7} className="muted">回收桶是空的。</td></tr> : null}
        </tbody>
      </table>
      {canSettings ? (
        <section className="box" style={{ padding: 20, marginTop: 24, maxWidth: 560 }}>
          <b>保留期限</b>
          <div className="form-row" style={{ marginTop: 10 }}>
            <label className="fld v"><span>回收桶（天）</span><input className="input" type="number" min={1} value={ret.retentionDays} onChange={(e) => setRet({ ...ret, retentionDays: Number(e.target.value) })} /></label>
            <label className="fld v"><span>稽核日誌（天）</span><input className="input" type="number" min={7} value={ret.auditRetentionDays} onChange={(e) => setRet({ ...ret, auditRetentionDays: Number(e.target.value) })} /></label>
            <Button small disabled={busy} onClick={() => run(() => saveSettingsAction("trash", ret), () => "已儲存保留期限")}>儲存</Button>
          </div>
          <p className="help">排程（每小時第一次執行）會清除超過期限的項目與紀錄。</p>
        </section>
      ) : null}
    </>
  );
}
