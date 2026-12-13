"use client";

import tx from "@locale/components/notifications-list";
import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmtDate } from "@/lib/format";
import { deleteReadNotifications, markNotificationsRead } from "@/server/actions/notifications";

export type NotificationRow = { id: number; kind: string; title: string; body: string | null; link: string | null; readAt: number | null; createdAt: number };

const KIND: Record<string, string> = { comment_pending: tx.pendingComment, comment_reply: tx.reply, moderation_result: tx.moderationResult, link_down: tx.linkDown, link_up: tx.linkRecovered, system: tx.system };

export function NotificationsList({ rows, tz }: { rows: NotificationRow[]; tz: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const unread = rows.filter((r) => !r.readAt).length;
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (!r.ok) setErr(r.error ?? tx.failed);
      router.refresh();
    });
  return (
    <>
      {err ? <div className="err">{err}</div> : null}
      <div className="filters">
        <span className="mono" data-testid="unread-count">{tx.unread} {unread}</span>
        <Button small disabled={!unread || busy} onClick={() => run(() => markNotificationsRead())}>{tx.markAllRead}</Button>
        <Button small ghost disabled={busy || rows.every((r) => !r.readAt)} onClick={() => run(() => deleteReadNotifications())}>{tx.deleteRead}</Button>
      </div>
      <ul className="ntf">
        {rows.map((n) => (
          <li key={n.id} className={n.readAt ? "read" : "unread"} data-id={n.id}>
            <span className="dot" aria-label={n.readAt ? tx.read : tx.unread} />
            <div>
              <div className="mono muted">{KIND[n.kind] ?? n.kind} · {fmtDate(n.createdAt, "full", tz)}</div>
              <div className="t">{n.link ? <a href={n.link} onClick={() => { if (!n.readAt) void markNotificationsRead([n.id]); }}>{n.title}</a> : n.title}</div>
              {n.body ? <div className="b">{n.body}</div> : null}
            </div>
            {!n.readAt ? <button className="lnk" disabled={busy} onClick={() => run(() => markNotificationsRead([n.id]))}>{tx.markRead}</button> : <span />}
          </li>
        ))}
        {!rows.length ? <li className="read"><span /><div className="muted">{tx.noNotifications}</div><span /></li> : null}
      </ul>
      <p className="help">{tx.onlySiteNotificationsAvailable}</p>
    </>
  );
}
