"use client";

import tx from "@locale/components/admin/trash-manager";
import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmtDate, fmtTime } from "@/lib/format";
import { saveSettingsAction } from "@/server/actions/settings";
import { emptyTrash, purgeTrashItems, restoreTrashItems } from "@/server/actions/trash";
import type { AllSettings } from "@/server/settings";

type Row = { id: number; entityType: string; entityId: string; label: string; deletedByName: string | null; deletedAt: number };
const TYPE: Record<string, string> = { post: tx.post, page: tx.page, media: tx.media, category: tx.category, tag: tx.tag, comment: tx.comment, link: tx.link, work: tx.work, album: tx.album, subscriber: tx.subscriber };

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
    return tx.restoredItems(x.restored, x.errors.length ? tx.text(x.errors.join(tx.text2)) : "");
  });
  const purge = (ids: number[]) => confirm(tx.permanentlyDeleteItemsCant(ids.length)) && run(() => purgeTrashItems(ids), (d) => tx.permanentlyDeletedItems((d as { purged: number }).purged));
  const left = (at: number) => Math.max(0, Math.ceil((at + ret.retentionDays * 86_400_000 - now) / 86_400_000));

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="bulk">
        <span className="mono">{tx.selected(sel.size)}</span>
        <Button small disabled={busy || !sel.size} onClick={() => restore([...sel])}>{tx.restore}</Button>
        <Button small ghost disabled={busy || !sel.size} onClick={() => purge([...sel])}>{tx.deletePermanently}</Button>
        {canSettings && rows.length ? <Button small ghost disabled={busy} onClick={() => confirm(tx.emptyTrashEveryItem) && run(() => emptyTrash(), (d) => tx.emptiedItems((d as { purged: number }).purged))}>{tx.emptyTrash}</Button> : null}
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th style={{ width: 32 }}><input type="checkbox" className="chk" aria-label={tx.selectAll} checked={rows.length > 0 && sel.size === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
            <th>{tx.item}</th><th>{tx.type}</th><th>{tx.deleted}</th><th>{tx.deleted2}</th><th>{tx.autoDelete}</th><th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-trash={`${r.entityType}:${r.entityId}`}>
              <td><input type="checkbox" className="chk" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={tx.select(r.label)} /></td>
              <td><b>{r.label}</b><div className="mono muted">#{r.entityId}</div></td>
              <td><span className="tag">{TYPE[r.entityType] ?? r.entityType}</span></td>
              <td>{r.deletedByName || "—"}</td>
              <td className="mono">{fmtDate(r.deletedAt, "ymd", tz)} {fmtTime(r.deletedAt, tz)}</td>
              <td className="mono">{left(r.deletedAt)} {tx.days}</td>
              <td className="row-acts" style={{ whiteSpace: "nowrap" }}>
                <button className="lnk" disabled={busy} onClick={() => restore([r.id])}>{tx.restore}</button>{" · "}
                <button className="lnk" disabled={busy} onClick={() => purge([r.id])}>{tx.deletePermanently}</button>
              </td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={7} className="muted">{tx.trashEmpty}</td></tr> : null}
        </tbody>
      </table>
      {canSettings ? (
        <section className="box" style={{ padding: 20, marginTop: 24, maxWidth: 560 }}>
          <b>{tx.retention}</b>
          <div className="form-row" style={{ marginTop: 10 }}>
            <label className="fld v"><span>{tx.trashDays}</span><input className="input" type="number" min={1} value={ret.retentionDays} onChange={(e) => setRet({ ...ret, retentionDays: Number(e.target.value) })} /></label>
            <label className="fld v"><span>{tx.auditLogDays}</span><input className="input" type="number" min={7} value={ret.auditRetentionDays} onChange={(e) => setRet({ ...ret, auditRetentionDays: Number(e.target.value) })} /></label>
            <Button small disabled={busy} onClick={() => run(() => saveSettingsAction("trash", ret), () => tx.retentionSaved)}>{tx.save}</Button>
          </div>
          <p className="help">{tx.schedulerFirstRunEach}</p>
        </section>
      ) : null}
    </>
  );
}
