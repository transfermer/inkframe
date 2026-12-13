"use client";

import tx from "@locale/components/admin/subscribers-manager";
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
  confirmed: { tone: "on", label: tx.confirmed }, pending: { tone: "mid", label: tx.pending }, unsubscribed: { tone: "off", label: tx.unsubscribed },
};
const CAMP: Record<string, string> = { active: tx.sending, done: tx.done, cancelled: tx.stopped };

function scopeText(s: string) {
  try {
    const v = JSON.parse(s) as { all?: boolean; categories?: string[]; tags?: string[] };
    if (v.all !== false || (!v.categories?.length && !v.tags?.length)) return tx.allPosts;
    return [...(v.categories ?? []).map((c) => tx.category(c)), ...(v.tags ?? []).map((t) => `#${t}`)].join(tx.text2);
  } catch {
    return tx.allPosts;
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
  const del = (ids: number[]) => confirm(tx.moveSubscribersTrash(ids.length)) && run(() => deleteSubscribers(ids), (d) => tx.movedTrash((d as { deleted: number }).deleted));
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
          <input className="input" name="q" style={{ width: 280 }} placeholder={tx.searchEmail} value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button small type="submit">{tx.search}</Button>
        </form>
        <span style={{ flex: 1 }} />
        <span className="mono">{tx.selected(sel.size)}</span>
        <Button small ghost disabled={busy || !sel.size} onClick={() => del([...sel])}>{tx.deleteMoveTrash}</Button>
      </div>
      <table className="tbl sub-tbl">
        <thead>
          <tr>
            <th style={{ width: 32 }}><input type="checkbox" className="chk" aria-label={tx.selectAll} checked={rows.length > 0 && sel.size === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
            <th>Email</th><th>{tx.status}</th><th>{tx.scope}</th><th>{tx.subscribed}</th><th>{tx.sent}</th><th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-sub={r.email} data-status={r.status}>
              <td><input type="checkbox" className="chk" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={tx.select(r.email)} /></td>
              <td><b>{r.email}</b><div className="mono muted">#{r.id}</div></td>
              <td className="mono">
                <Dot tone={STATUS[r.status].tone} />{STATUS[r.status].label}
                {r.status === "pending" && !r.confirmSentAt ? <div className="muted" title={tx.todaysQuotaUsedUp}>{tx.confirmationEmailQueued}</div> : null}
              </td>
              <td><span className="scope">{scopeText(r.scope)}</span></td>
              <td className="mono">{fmtDate(r.createdAt, "ymd", tz)} {fmtTime(r.createdAt, tz)}</td>
              <td className="mono">{r.sentCount}{r.lastSentAt ? <div className="muted">{fmtDate(r.lastSentAt, "md", tz)}</div> : null}</td>
              <td><Button small ghost disabled={busy} onClick={() => del([r.id])}>{tx.delete}</Button></td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={7} className="muted">{q || status ? tx.noMatchingSubscribers : tx.noSubscribersYet}</td></tr> : null}
        </tbody>
      </table>
      {rows.length >= 300 ? <p className="help">{tx.onlyLatest300Shown}</p> : null}

      <div className="sec-grid2" style={{ marginTop: 32 }}>
        <section>
          <h2 style={{ marginTop: 0 }}>{tx.sendLog}</h2>
          <table className="tbl" data-testid="campaigns">
            <thead><tr><th>{tx.post}</th><th>{tx.status}</th><th>{tx.sent}</th><th>{tx.created}</th><th /></tr></thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id} data-camp={c.postId} data-camp-status={c.status}>
                  <td>{c.slug ? <a className="t" href={`/posts/${c.slug}`} target="_blank" rel="noreferrer">{c.title}</a> : <span className="muted">{tx.postDeleted}</span>}{c.lastError ? <div className="muted" style={{ fontSize: 12 }}>{c.lastError}</div> : null}</td>
                  <td className="mono"><Dot tone={c.status === "active" ? "on" : c.status === "done" ? "mid" : "off"} />{CAMP[c.status] ?? c.status}</td>
                  <td className="mono">{c.sent}{c.failed ? <span className="muted"> {tx.failed} {c.failed}</span> : null}</td>
                  <td className="mono">{fmtDate(c.createdAt, "md", tz)} {fmtTime(c.createdAt, tz)}{c.finishedAt ? <div className="muted">{tx.done} {fmtDate(c.finishedAt, "md", tz)}</div> : null}</td>
                  <td>{c.status === "active" ? <Button small ghost disabled={busy} onClick={() => confirm(tx.stopSendingRemainingSubscribers) && run(() => cancelCampaign(c.id), () => tx.sendingStopped)}>{tx.stop}</Button> : null}</td>
                </tr>
              ))}
              {!campaigns.length ? <tr><td colSpan={5} className="muted">{tx.nothingSentYetPost}</td></tr> : null}
            </tbody>
          </table>
          <p className="help">{tx.schedulerSendsBatchEvery}</p>
        </section>
        <section>
          <h2 style={{ marginTop: 0 }}>{tx.subscriptionSettings}</h2>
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
                }, () => tx.subscriptionSettingsSaved);
              }}
            >
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="enabled" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> {tx.openEmailSubscriptionsAlso}</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label className="fld v"><span>{tx.dailyLimitEmails}</span><input name="dailyCap" min={1} {...num("dailyCap")} /></label>
                <label className="fld v"><span>{tx.monthlyLimitEmails}</span><input name="monthlyCap" min={1} {...num("monthlyCap")} /></label>
                <label className="fld v"><span>{tx.emailsPerBatch100}</span><input name="batchSize" min={1} max={100} {...num("batchSize")} /></label>
                <label className="fld v"><span>{tx.subscriptionsPerIpPer}</span><input name="subscribeLimit" min={1} {...num("subscribeLimit")} /></label>
              </div>
              <p className="help" style={{ margin: 0 }}>{tx.resendFreeTier100}</p>
              <hr style={{ border: 0, borderTop: "1.5px solid var(--ink)", margin: "8px 0" }} />
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="emailOwner" checked={n.emailOwner} onChange={(e) => setN({ ...n, emailOwner: e.target.checked })} /> {tx.emailOwnerWhenComments}</label>
              <label className="fld v"><span>{tx.ownerEmail}</span><input name="ownerEmail" type="email" value={n.ownerEmail} onChange={(e) => setN({ ...n, ownerEmail: e.target.value })} placeholder="you@example.com" /></label>
              <p className="help" style={{ margin: 0 }}>{tx.ownerNotificationsShareDaily}</p>
              <div><Button small primary type="submit" disabled={busy}>{tx.saveSettings}</Button></div>
            </form>
          ) : (
            <p className="muted">{tx.onlyAdminsSettingsPermission}</p>
          )}
        </section>
      </div>
    </>
  );
}
