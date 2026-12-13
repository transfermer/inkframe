"use client";

import tx from "@locale/components/admin/links-manager";
import { Button, Dot } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmtDate, fmtTime } from "@/lib/format";
import { checkLinksNow, deleteLink, reorderLinks, saveLink, type LinkInput } from "@/server/actions/links";
import { saveSettingsAction } from "@/server/actions/settings";
import type { FriendLink } from "@/server/db/schema";
import type { AllSettings } from "@/server/settings";

const EMPTY: LinkInput = { name: "", url: "", avatar: "", description: "", groupName: "", sort: 0, hidden: false };
const STATUS: Record<string, { tone: "on" | "off" | "mid"; label: string }> = { ok: { tone: "on", label: tx.ok }, down: { tone: "off", label: tx.down }, unknown: { tone: "mid", label: tx.unchecked } };

export function LinksManager({ rows, settings, tz, canSettings }: { rows: FriendLink[]; settings: AllSettings["links"]; tz: string; canSettings: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [form, setForm] = useState<LinkInput>(EMPTY);
  const [s, setS] = useState(settings);
  const [drag, setDrag] = useState<number | null>(null);
  const run = (fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>, ok: string | ((d: unknown) => string), after?: () => void) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: typeof ok === "function" ? ok(r.data) : ok } : { tone: "err", text: r.error });
      if (r.ok) after?.();
      router.refresh();
    });
  const f = (k: keyof LinkInput) => ({ value: String(form[k] ?? ""), onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }) });
  const groups = [...new Set(rows.map((r) => r.groupName))];

  function onDrop(target: FriendLink) {
    if (drag == null || drag === target.id) return;
    const list = rows.filter((r) => r.groupName === target.groupName && r.id !== drag);
    const moved = rows.find((r) => r.id === drag)!;
    const idx = list.findIndex((r) => r.id === target.id);
    list.splice(idx, 0, moved);
    run(() => reorderLinks(list.map((r, i) => ({ id: r.id, sort: i * 10, groupName: target.groupName }))), tx.reordered);
    setDrag(null);
  }

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="sec-grid2">
        <section>
          <h2 style={{ marginTop: 0 }}>{form.id ? tx.editLink : tx.newLink}</h2>
          <form
            className="box link-form"
            style={{ padding: 16, display: "grid", gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              run(() => saveLink({ ...form, sort: Number(form.sort) || 0 }), form.id ? tx.linkUpdated : tx.linkAdded(form.name), () => setForm(EMPTY));
            }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label className="fld"><span>{tx.name}</span><input className="input" name="name" required {...f("name")} /></label>
              <label className="fld"><span>{tx.url}</span><input className="input" name="url" required placeholder="https://" {...f("url")} /></label>
              <label className="fld"><span>{tx.avatarUrl}</span><input className="input" name="avatar" placeholder={tx.httpsM} {...f("avatar")} /></label>
              <label className="fld"><span>{tx.group}</span><input className="input" name="group" list="link-groups" {...f("groupName")} /></label>
            </div>
            <datalist id="link-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
            <label className="fld"><span>{tx.description}</span><input className="input" name="description" {...f("description")} /></label>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <label className="fld" style={{ width: 120 }}><span>{tx.order}</span><input className="input" type="number" {...f("sort")} /></label>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={!!form.hidden} onChange={(e) => setForm({ ...form, hidden: e.target.checked })} /> {tx.hidden}</label>
              <span style={{ flex: 1 }} />
              {form.id ? <Button small ghost type="button" onClick={() => setForm(EMPTY)}>{tx.cancel}</Button> : null}
              <Button small primary type="submit" disabled={busy}>{form.id ? tx.save : tx.add}</Button>
            </div>
          </form>
        </section>
        <section>
          <h2 style={{ marginTop: 0 }}>{tx.healthChecks}</h2>
          <div className="box" style={{ padding: 16 }}>
            <p className="help" style={{ marginTop: 0 }}>
              {tx.schedulerChecksUpLinks(s.batchSize, s.intervalMin, s.timeoutMs / 1000, s.failThreshold)}
            </p>
            {canSettings ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                  <label className="fld v"><span>{tx.perRun}</span><input className="input" type="number" value={s.batchSize} onChange={(e) => setS({ ...s, batchSize: Number(e.target.value) })} /></label>
                  <label className="fld v"><span>{tx.intervalMin}</span><input className="input" type="number" value={s.intervalMin} onChange={(e) => setS({ ...s, intervalMin: Number(e.target.value) })} /></label>
                  <label className="fld v"><span>{tx.downThreshold}</span><input className="input" type="number" value={s.failThreshold} onChange={(e) => setS({ ...s, failThreshold: Number(e.target.value) })} /></label>
                  <label className="fld v"><span>{tx.timeoutMs}</span><input className="input" type="number" value={s.timeoutMs} onChange={(e) => setS({ ...s, timeoutMs: Number(e.target.value) })} /></label>
                </div>
                <label style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 10 }}><input type="checkbox" checked={s.hideDown} onChange={(e) => setS({ ...s, hideDown: e.target.checked })} /> {tx.hideDownLinksSite}</label>
                <label style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6 }}><input type="checkbox" checked={s.notify} onChange={(e) => setS({ ...s, notify: e.target.checked })} /> {tx.sendSiteNotificationWhen}</label>
                <div style={{ marginTop: 10 }}><Button small disabled={busy} onClick={() => run(() => saveSettingsAction("links", s), tx.checkSettingsSaved)}>{tx.saveSettings}</Button></div>
              </>
            ) : null}
          </div>
        </section>
      </div>

      <div className="bulk" style={{ marginTop: 24 }}>
        <span className="mono">{tx.dragRowsReorderWithin}</span>
        <Button small disabled={busy || !rows.length} onClick={() => run(() => checkLinksNow(rows.map((r) => r.id).slice(0, 20)), (d) => { const x = d as { checked: number; changed: number }; return tx.checkedStatusChanges(x.checked, x.changed); })}>{tx.checkAllNow}</Button>
      </div>
      <table className="tbl links-tbl">
        <thead><tr><th>{tx.links}</th><th>{tx.group}</th><th>{tx.status}</th><th>{tx.latency}</th><th>{tx.lastSuccess}</th><th>{tx.lastChecked}</th><th /></tr></thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.id} data-link={l.id} draggable onDragStart={() => setDrag(l.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(l)} style={{ opacity: l.hidden ? 0.5 : 1, cursor: "grab" }}>
              <td>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  {l.avatar ? <img src={l.avatar} alt="" width={28} height={28} style={{ border: "1.5px solid var(--ink)", objectFit: "cover" }} /> : <span className="link-av">{l.name.slice(0, 1)}</span>}
                  <div><b>{l.name}</b>{l.hidden ? <span className="muted"> {tx.hidden2}</span> : null}<div className="mono muted" style={{ textTransform: "none" }}>{l.url}</div></div>
                </div>
              </td>
              <td>{l.groupName || "—"}</td>
              <td className="mono" data-status={l.status}>
                <Dot tone={STATUS[l.status].tone} />{STATUS[l.status].label}
                {l.failCount ? <div className="muted">{tx.consecutiveFailures} {l.failCount}</div> : null}
                {l.lastError && l.status !== "ok" ? <div className="muted" style={{ textTransform: "none" }}>{l.lastError}</div> : null}
              </td>
              <td className="mono">{l.latencyMs != null ? `${l.latencyMs} ms` : "—"}</td>
              <td className="mono">{l.lastOkAt ? `${fmtDate(l.lastOkAt, "md", tz)} ${fmtTime(l.lastOkAt, tz)}` : "—"}</td>
              <td className="mono">{l.lastCheckedAt ? `${fmtDate(l.lastCheckedAt, "md", tz)} ${fmtTime(l.lastCheckedAt, tz)}` : "—"}{l.lastCode ? ` · ${l.lastCode}` : ""}</td>
              <td className="row-acts" style={{ whiteSpace: "nowrap" }}>
                <button className="lnk" onClick={() => setForm({ id: l.id, name: l.name, url: l.url, avatar: l.avatar ?? "", description: l.description ?? "", groupName: l.groupName, sort: l.sort, hidden: l.hidden })}>{tx.edit}</button>{" · "}
                <button className="lnk" disabled={busy} onClick={() => run(() => checkLinksNow([l.id]), (d) => { const x = d as { changed: number }; return x.changed ? tx.statusUpdated(l.name) : tx.checked(l.name); })}>{tx.check}</button>{" · "}
                <button className="lnk" disabled={busy} onClick={() => confirm(tx.deleteRestorableFromTrash(l.name)) && run(() => deleteLink(l.id), tx.movedTrash)}>{tx.delete}</button>
              </td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={7} className="muted">{tx.noLinksYet}</td></tr> : null}
        </tbody>
      </table>
    </>
  );
}
