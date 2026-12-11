"use client";

import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmtDate } from "@/lib/format";
import { deleteReadNotifications, markNotificationsRead } from "@/server/actions/notifications";

export type NotificationRow = { id: number; kind: string; title: string; body: string | null; link: string | null; readAt: number | null; createdAt: number };

const KIND: Record<string, string> = { comment_pending: "待審留言", comment_reply: "回覆", moderation_result: "審核結果", link_down: "友鏈失聯", link_up: "友鏈恢復", system: "系統" };

export function NotificationsList({ rows, tz }: { rows: NotificationRow[]; tz: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const unread = rows.filter((r) => !r.readAt).length;
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (!r.ok) setErr(r.error ?? "失敗");
      router.refresh();
    });
  return (
    <>
      {err ? <div className="err">{err}</div> : null}
      <div className="filters">
        <span className="mono" data-testid="unread-count">未讀 {unread}</span>
        <Button small disabled={!unread || busy} onClick={() => run(() => markNotificationsRead())}>全部標為已讀</Button>
        <Button small ghost disabled={busy || rows.every((r) => !r.readAt)} onClick={() => run(() => deleteReadNotifications())}>刪除已讀</Button>
      </div>
      <ul className="ntf">
        {rows.map((n) => (
          <li key={n.id} className={n.readAt ? "read" : "unread"} data-id={n.id}>
            <span className="dot" aria-label={n.readAt ? "已讀" : "未讀"} />
            <div>
              <div className="mono muted">{KIND[n.kind] ?? n.kind} · {fmtDate(n.createdAt, "full", tz)}</div>
              <div className="t">{n.link ? <a href={n.link} onClick={() => { if (!n.readAt) void markNotificationsRead([n.id]); }}>{n.title}</a> : n.title}</div>
              {n.body ? <div className="b">{n.body}</div> : null}
            </div>
            {!n.readAt ? <button className="lnk" disabled={busy} onClick={() => run(() => markNotificationsRead([n.id]))}>標為已讀</button> : <span />}
          </li>
        ))}
        {!rows.length ? <li className="read"><span /><div className="muted">沒有通知</div><span /></li> : null}
      </ul>
      <p className="help">目前僅提供站內通知；Email 與 Web Push 通道預留介面，尚未啟用。</p>
    </>
  );
}
