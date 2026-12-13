"use client";

import tx from "@locale/components/admin/comments-manager";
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

const ST = { pending: tx.pending2, approved: tx.approved2, spam: tx.spam2, deleted: tx.deleted } as const;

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
      setMsg(r.ok ? { tone: "ok", text: ok } : { tone: "err", text: r.error ?? tx.failed });
      if (r.ok) setSel(new Set());
      router.refresh();
    });
  const bulk = (action: "approve" | "spam" | "delete") => {
    if (action === "delete" && !confirm(tx.deleteCommentsCommentsWithout(sel.size))) return;
    run(() => moderateComments([...sel], action), tx.processedComments(sel.size));
  };

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="bulk">
        <span className="mono">{tx.selected} {sel.size}</span>
        <Button small disabled={!sel.size || busy} onClick={() => bulk("approve")}>{tx.approve}</Button>
        <Button small disabled={!sel.size || busy} onClick={() => bulk("spam")}>{tx.markSpam}</Button>
        <Button small ghost disabled={!sel.size || busy} onClick={() => bulk("delete")}>{tx.delete}</Button>
      </div>
      <table className="tbl cm-tbl">
        <thead>
          <tr>
            <th style={{ width: 32 }}><input type="checkbox" className="chk" aria-label={tx.selectAll} checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
            <th style={{ width: 200 }}>{tx.author}</th>
            <th>{tx.comment}</th>
            <th style={{ width: 180 }}>{tx.post}</th>
            <th style={{ width: 110 }}>{tx.status}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} data-id={c.id}>
              <td><input type="checkbox" className="chk" aria-label={tx.select(c.id)} checked={sel.has(c.id)} onChange={() => toggle(c.id)} /></td>
              <td>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Identicon seed={c.ident ?? String(c.id)} size={28} />
                  <div>
                    <b>{c.name}</b>
                    {c.staff ? <span className="tag cm-staff">{tx.author2}</span> : null}
                    {c.trusted ? <span className="tag cm-staff">{tx.trust}</span> : null}
                    <div className="mono muted" style={{ textTransform: "none" }}>{c.github ? `@${c.github}` : c.ident ? tx.guest(c.ident) : tx.guest2}</div>
                  </div>
                </div>
                <div className="mono muted" style={{ marginTop: 6, textTransform: "none" }} title={c.ua ?? ""}>{c.ip ?? "—"}</div>
              </td>
              <td>
                {c.replyTo ? <div className="mono muted">{tx.reply} {c.replyTo}</div> : null}
                <div className="cbody" dangerouslySetInnerHTML={{ __html: renderCommentMarkdown(c.body) }} />
                <div className="mono muted" style={{ marginTop: 6 }}>#{c.id} · {fmtDate(c.createdAt, "full", tz)} · ▲ {c.likes}{c.spamReason ? ` · ${c.spamReason}` : ""}</div>
                <div className="row-acts">
                  {c.status !== "approved" ? <button className="lnk" disabled={busy} onClick={() => run(() => moderateComments([c.id], "approve"), tx.approved2)}>{tx.approve}</button> : null}
                  {c.status !== "spam" ? <button className="lnk" disabled={busy} onClick={() => run(() => moderateComments([c.id], "spam"), tx.markedSpam)}>{tx.spam2}</button> : null}
                  {c.status === "approved" ? <button className="lnk" disabled={busy} onClick={() => run(() => moderateComments([c.id], "pending"), tx.returnedPending)}>{tx.returnPending}</button> : null}
                  <button className="lnk" disabled={busy} onClick={() => confirm(tx.deleteComment) && run(() => moderateComments([c.id], "delete"), tx.deleted)}>{tx.delete}</button>
                  {!c.trusted && !c.staff ? <button className="lnk" disabled={busy} onClick={() => run(() => trustCommentAuthor(c.id), tx.authorTrustedFutureComments)}>{tx.trustAuthor}</button> : null}
                  {canBan && c.ip ? <button className="lnk" disabled={busy} onClick={() => { const reason = prompt(tx.banReason(c.ip), tx.spamComments); if (reason !== null) run(() => addBan({ value: c.ip!, reason, hours: 24 * 30 }), tx.banned30Days(c.ip)); }}>{tx.banIp}</button> : null}
                </div>
              </td>
              <td><a href={`/posts/${c.postSlug}#c-${c.id}`} target="_blank" rel="noreferrer">{c.postTitle}</a></td>
              <td className="mono"><Dot tone={c.status === "pending" ? "on" : c.status === "approved" ? "mid" : "off"} />{ST[c.status]}</td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={5} className="muted">{tx.noComments}</td></tr> : null}
        </tbody>
      </table>
    </>
  );
}
