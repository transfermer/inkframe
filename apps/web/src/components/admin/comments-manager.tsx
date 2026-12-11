"use client";

import { Button, Dot } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Identicon } from "@/components/comments/island";
import { renderCommentMarkdown } from "@/lib/comment-md";
import { fmtDate } from "@/lib/format";
import { moderateComments, trustCommentAuthor } from "@/server/actions/comments";
import { addBan } from "@/server/actions/security";

export type AdminComment = {
  id: number; postId: number; postTitle: string; postSlug: string; name: string; github: string | null; staff: boolean; ident: string | null;
  body: string; status: "pending" | "approved" | "spam" | "deleted"; likes: number; ip: string | null; ua: string | null; spamReason: string | null;
  createdAt: number; replyTo: string | null; trusted: boolean;
};

const ST = { pending: "待審核", approved: "已核准", spam: "垃圾", deleted: "已刪除" } as const;

export function CommentsManager({ rows, tz, canBan }: { rows: AdminComment[]; tz: string; canBan: boolean }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, start] = useTransition();
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: ok } : { tone: "err", text: r.error ?? "失敗" });
      if (r.ok) setSel(new Set());
      router.refresh();
    });
  const bulk = (action: "approve" | "spam" | "delete") => {
    if (action === "delete" && !confirm(`刪除 ${sel.size} 則留言？沒有回覆的留言會移至回收桶。`)) return;
    run(() => moderateComments([...sel], action), `已處理 ${sel.size} 則留言`);
  };

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="bulk">
        <span className="mono">已選 {sel.size}</span>
        <Button small disabled={!sel.size || busy} onClick={() => bulk("approve")}>核准</Button>
        <Button small disabled={!sel.size || busy} onClick={() => bulk("spam")}>標為垃圾</Button>
        <Button small ghost disabled={!sel.size || busy} onClick={() => bulk("delete")}>刪除</Button>
      </div>
      <table className="tbl cm-tbl">
        <thead>
          <tr>
            <th style={{ width: 32 }}><input type="checkbox" className="chk" aria-label="全選" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
            <th style={{ width: 200 }}>作者</th>
            <th>留言</th>
            <th style={{ width: 180 }}>文章</th>
            <th style={{ width: 110 }}>狀態</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} data-id={c.id}>
              <td><input type="checkbox" className="chk" aria-label={`選取 #${c.id}`} checked={sel.has(c.id)} onChange={() => toggle(c.id)} /></td>
              <td>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Identicon seed={c.ident ?? String(c.id)} size={28} />
                  <div>
                    <b>{c.name}</b>
                    {c.staff ? <span className="tag cm-staff">站長</span> : null}
                    {c.trusted ? <span className="tag cm-staff">信任</span> : null}
                    <div className="mono muted" style={{ textTransform: "none" }}>{c.github ? `@${c.github}` : c.ident ? `訪客 · ${c.ident}` : "訪客"}</div>
                  </div>
                </div>
                <div className="mono muted" style={{ marginTop: 6, textTransform: "none" }} title={c.ua ?? ""}>{c.ip ?? "—"}</div>
              </td>
              <td>
                {c.replyTo ? <div className="mono muted">回覆 {c.replyTo}</div> : null}
                <div className="cbody" dangerouslySetInnerHTML={{ __html: renderCommentMarkdown(c.body) }} />
                <div className="mono muted" style={{ marginTop: 6 }}>#{c.id} · {fmtDate(c.createdAt, "full", tz)} · ▲ {c.likes}{c.spamReason ? ` · ${c.spamReason}` : ""}</div>
                <div className="row-acts">
                  {c.status !== "approved" ? <button className="lnk" disabled={busy} onClick={() => run(() => moderateComments([c.id], "approve"), "已核准")}>核准</button> : null}
                  {c.status !== "spam" ? <button className="lnk" disabled={busy} onClick={() => run(() => moderateComments([c.id], "spam"), "已標為垃圾")}>垃圾</button> : null}
                  {c.status === "approved" ? <button className="lnk" disabled={busy} onClick={() => run(() => moderateComments([c.id], "pending"), "已退回待審")}>退回待審</button> : null}
                  <button className="lnk" disabled={busy} onClick={() => confirm("刪除此留言？") && run(() => moderateComments([c.id], "delete"), "已刪除")}>刪除</button>
                  {!c.trusted && !c.staff ? <button className="lnk" disabled={busy} onClick={() => run(() => trustCommentAuthor(c.id), "已信任此作者，之後的留言自動核准")}>信任作者</button> : null}
                  {canBan && c.ip ? <button className="lnk" disabled={busy} onClick={() => { const reason = prompt(`封鎖 ${c.ip}，原因：`, "垃圾留言"); if (reason !== null) run(() => addBan({ value: c.ip!, reason, hours: 24 * 30 }), `已封鎖 ${c.ip}（30 天）`); }}>封鎖 IP</button> : null}
                </div>
              </td>
              <td><a href={`/posts/${c.postSlug}#c-${c.id}`} target="_blank" rel="noreferrer">{c.postTitle}</a></td>
              <td className="mono"><Dot tone={c.status === "pending" ? "on" : c.status === "approved" ? "mid" : "off"} />{ST[c.status]}</td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={5} className="muted">沒有留言</td></tr> : null}
        </tbody>
      </table>
    </>
  );
}
