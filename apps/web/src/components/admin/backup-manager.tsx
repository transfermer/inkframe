"use client";

import tx from "@locale/components/admin/backup-manager";
import { Button, Dot } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { runBackupNow } from "@/server/actions/ops";
import { saveSettingsAction } from "@/server/actions/settings";
import type { AllSettings } from "@/server/settings";

type Meta = { format: string; version: number; createdAt: string; tables: { t: string; count: number }[] };
type Row = Record<string, unknown>;
type Parsed = { meta: Partial<Meta> | null; byTable: Map<string, Row[]>; total: number; unknown: number; files: string[] };
type Check = { t: string; rows: number; existing: number; empty: boolean };

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})/, "$1-");

function saveFile(name: string, parts: BlobPart[]) {
  const url = URL.createObjectURL(new Blob(parts, { type: "application/x-ndjson" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Pull every table page by page (small requests) and assemble one NDJSON file in the browser. */
async function exportAll(blobs: boolean, onProgress: (done: number, total: number) => void, reason?: string) {
  const res = await fetch(`/admin/backup/export?op=meta${blobs ? "&blobs=1" : ""}${reason ? `&reason=${reason}` : ""}`, { cache: "no-store" });
  if (!res.ok) throw new Error(tx.couldntLoadBackupInfo(res.status));
  const meta = (await res.json()) as Meta;
  const total = meta.tables.reduce((a, t) => a + t.count, 0);
  const parts: string[] = [JSON.stringify(meta) + "\n"];
  let done = 0;
  onProgress(0, total);
  for (const { t } of meta.tables) {
    let after = "0";
    for (let guard = 0; guard < 100_000; guard++) {
      const r = await fetch(`/admin/backup/export?t=${t}&after=${after}${blobs ? "&blobs=1" : ""}`, { cache: "no-store" });
      if (!r.ok) throw new Error(tx.exportFailed(t, r.status));
      const text = await r.text();
      if (text) parts.push(text);
      done += Number(r.headers.get("x-backup-rows") ?? 0);
      onProgress(done, total);
      const next = r.headers.get("x-backup-next") ?? "";
      if (!next) break;
      after = next;
    }
  }
  return { parts, meta, rows: done };
}

async function parseFiles(files: FileList): Promise<Parsed> {
  const byTable = new Map<string, Row[]>();
  let meta: Partial<Meta> | null = null;
  let total = 0;
  let unknown = 0;
  const names: string[] = [];
  for (const f of Array.from(files)) {
    names.push(f.name);
    const text = await f.text();
    const trimmed = text.trim();
    if (trimmed.startsWith("{") && trimmed.includes('"format"') && !trimmed.includes("\n{")) {
      // manifest.json from the GitHub backup folder
      try {
        const m = JSON.parse(trimmed);
        if (m.format) meta = meta ?? m;
        continue;
      } catch {
        /* fall through to NDJSON */
      }
    }
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      let o: { t?: string; r?: Row; format?: string };
      try {
        o = JSON.parse(line);
      } catch {
        unknown++;
        continue;
      }
      if (o.format) {
        meta = meta ?? (o as Partial<Meta>);
        continue;
      }
      if (!o.t || !o.r || typeof o.r !== "object") {
        unknown++;
        continue;
      }
      const list = byTable.get(o.t) ?? [];
      list.push(o.r);
      byTable.set(o.t, list);
      total++;
    }
  }
  return { meta, byTable, total, unknown, files: names };
}

/** Split rows into request-sized chunks (≤ 200 rows, ≤ ~1.5 MB JSON). */
function chunks(rows: Row[], maxRows = 200, maxBytes = 1_500_000) {
  const out: Row[][] = [];
  let cur: Row[] = [];
  let bytes = 0;
  for (const r of rows) {
    const b = JSON.stringify(r).length;
    if (cur.length && (cur.length >= maxRows || bytes + b > maxBytes)) {
      out.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(r);
    bytes += b;
  }
  if (cur.length) out.push(cur);
  return out;
}

async function post(body: unknown) {
  const r = await fetch("/admin/backup/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(String(j.error ?? `HTTP ${r.status}`));
  return j;
}

export type BackupView = {
  configured: boolean;
  token: boolean;
  last: { at: number; ok: boolean; commit?: string; files?: number; bytes?: number; rows?: number; error?: string; repo?: string; durationMs?: number } | null;
  running: { startedAt: number; files: number; pending: number; error: string | null; attempts: number } | null;
  hasBlobTable: boolean;
  lastWhen: string;
};

export function BackupManager({ order, view, settings, canSettings }: { order: string[]; view: BackupView; settings: AllSettings["backup"]; canSettings: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [blobs, setBlobs] = useState(true);
  const [prog, setProg] = useState<{ label: string; done: number; total: number } | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [mode, setMode] = useState<"merge" | "empty">("merge");
  const [confirmText, setConfirmText] = useState("");
  const [result, setResult] = useState<{ inserted: number; skipped: number; tables: Record<string, { inserted: number; skipped: number }> } | null>(null);
  const [s, setS] = useState(settings);
  const fileRef = useRef<HTMLInputElement>(null);
  const working = busy || !!prog;

  const download = async () => {
    setMsg(null);
    try {
      setProg({ label: tx.exporting, done: 0, total: 1 });
      const { parts, rows } = await exportAll(blobs, (done, total) => setProg({ label: tx.exporting, done, total }));
      saveFile(`inkframe-backup-${stamp()}.ndjson`, parts);
      setMsg({ tone: "ok", text: tx.backupDownloadedRows(rows, blobs ? tx.mediaFiles2 : "") });
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : tx.downloadFailed });
    } finally {
      setProg(null);
    }
  };

  const dryRun = async () => {
    setMsg(null);
    setChecks(null);
    setResult(null);
    const files = fileRef.current?.files;
    if (!files?.length) return setMsg({ tone: "err", text: tx.chooseBackupFilesFirst });
    try {
      const p = await parseFiles(files);
      if (p.meta?.format && p.meta.format !== "inkframe-backup") throw new Error(tx.notInkframeBackupFile);
      if (!p.total) throw new Error(tx.noRestorableRowsFiles);
      setParsed(p);
      const out: Check[] = [];
      const tables = [...p.byTable.keys()].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
      let done = 0;
      for (const t of tables) {
        const rows = p.byTable.get(t)!;
        if (!order.includes(t)) {
          out.push({ t, rows: rows.length, existing: -1, empty: false });
          continue;
        }
        let existing = 0;
        let empty = true;
        for (const c of chunks(rows, 400, 1_500_000)) {
          const r = await post({ op: "check", t, rows: c });
          existing += Number(r.existing) || 0;
          empty = !!r.empty;
          done += c.length;
          setProg({ label: tx.dryRun, done, total: p.total });
        }
        out.push({ t, rows: rows.length, existing, empty });
      }
      setChecks(out);
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : tx.couldntReadBackupFile });
    } finally {
      setProg(null);
    }
  };

  const restore = async () => {
    if (!parsed || !checks) return;
    if (confirmText.trim() !== tx.restore) return setMsg({ tone: "err", text: tx.typeRestoreConfirmationBox });
    setMsg(null);
    try {
      // 1) safety net: download the current data first
      setProg({ label: tx.preRestoreBackup2, done: 0, total: 1 });
      const pre = await exportAll(view.hasBlobTable, (done, total) => setProg({ label: tx.preRestoreBackup2, done, total }), "pre-restore");
      saveFile(`inkframe-pre-restore-${stamp()}.ndjson`, pre.parts);
      // 2) apply in foreign-key order
      const tables = checks.filter((c) => c.existing >= 0).map((c) => c.t).sort((a, b) => order.indexOf(a) - order.indexOf(b));
      await post({ op: "begin", mode, file: parsed.files.join(", "), rows: parsed.total, tables, meta: parsed.meta ?? undefined });
      const res = { inserted: 0, skipped: 0, tables: {} as Record<string, { inserted: number; skipped: number }> };
      let done = 0;
      for (const t of tables) {
        let first = true;
        const tr = { inserted: 0, skipped: 0 };
        for (const c of chunks(parsed.byTable.get(t)!)) {
          const r = await post({ op: "apply", t, mode, first, rows: c });
          first = false;
          tr.inserted += Number(r.inserted) || 0;
          tr.skipped += Number(r.skipped) || 0;
          done += c.length;
          setProg({ label: tx.restoring, done, total: parsed.total });
        }
        res.tables[t] = tr;
        res.inserted += tr.inserted;
        res.skipped += tr.skipped;
      }
      await post({ op: "end", mode, ...res });
      setResult(res);
      setMsg({ tone: "ok", text: tx.restoreCompleteAddedRows(res.inserted, res.skipped) });
      setConfirmText("");
      router.refresh();
    } catch (e) {
      setMsg({ tone: "err", text: tx.restoreAbortedRowsAlready(e instanceof Error ? e.message : tx.unknownError) });
    } finally {
      setProg(null);
    }
  };

  const pushNow = () =>
    start(async () => {
      setMsg(null);
      const r = await runBackupNow();
      if (!r.ok) setMsg({ tone: "err", text: r.error });
      else {
        const d = r.data as Record<string, unknown>;
        setMsg({ tone: "ok", text: d.commit ? tx.pushedGithubCommitFiles(String(d.commit), d.files) : d.progress != null ? tx.backupProgressFilesUploaded(d.progress) : tx.done });
      }
      router.refresh();
    });

  const willAdd = checks?.reduce((a, c) => a + (c.existing >= 0 ? c.rows - c.existing : 0), 0) ?? 0;
  const willSkip = checks?.reduce((a, c) => a + Math.max(0, c.existing), 0) ?? 0;
  const blockedEmpty = mode === "empty" ? (checks ?? []).filter((c) => c.existing >= 0 && !c.empty && c.t !== "users" && c.t !== "settings").map((c) => c.t) : [];

  return (
    <>
      {msg ? <div className={msg.tone} role="status" data-testid="bk-msg">{msg.text}</div> : null}
      {prog ? (
        <div style={{ margin: "12px 0" }} data-testid="bk-progress">
          <div className="mono">{prog.label} {prog.done} / {prog.total}</div>
          <div className="bk-prog"><i style={{ width: `${Math.min(100, (prog.done / Math.max(1, prog.total)) * 100)}%` }} /></div>
        </div>
      ) : null}
      <div className="bk-steps">
        <section className="bk-card" data-testid="bk-download">
          <h2>{tx.downloadBackup}</h2>
          <p className="help" style={{ margin: 0 }}>{tx.exportAllContentOne}</p>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={blobs} onChange={(e) => setBlobs(e.target.checked)} /> {tx.includeMediaFilesStored}</label>
          <div><Button primary small disabled={working} onClick={download}>{tx.downloadBackup2}</Button></div>
        </section>
        <section className="bk-card" data-testid="bk-github">
          <h2>{tx.automaticBackupGithub}</h2>
          <div className="mono">
            <Dot tone={view.configured ? "on" : "off"} />
            {view.configured ? tx.everyHours(settings.intervalHours, settings.repo, settings.branch, settings.dir || "") : !view.token ? tx.backupGithubTokenNot : !settings.enabled ? tx.off : tx.repoNotSet}
          </div>
          {view.last ? (
            <div data-testid="bk-last" data-ok={String(view.last.ok)}>
              <Dot tone={view.last.ok ? "on" : "off"} />
              {view.last.ok ? tx.lastSuccessRowsFiles(view.lastWhen, view.last.rows, view.last.files, view.last.commit?.slice(0, 10)) : tx.lastFailure(view.lastWhen, view.last.error)}
            </div>
          ) : <div className="muted">{tx.noAutomaticBackupHas}</div>}
          {view.running ? <div className="muted">{tx.progressFilesUploadedTables(view.running.files, view.running.pending)}{view.running.error ? tx.retry(view.running.attempts, view.running.error) : ""}</div> : null}
          <div><Button small disabled={working || !view.configured} onClick={pushNow}>{tx.backUpGithubNow}</Button></div>
          {canSettings ? (
            <form
              style={{ display: "grid", gap: 8, borderTop: "1.5px solid var(--ink)", paddingTop: 10 }}
              data-testid="bk-settings"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await saveSettingsAction("backup", s);
                  setMsg(r.ok ? { tone: "ok", text: tx.backupSettingsSaved } : { tone: "err", text: r.error });
                  router.refresh();
                });
              }}
            >
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> {tx.enableAutomaticBackupNeeds}</label>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                <label className="fld v"><span>{tx.privateRepoOwnerName}</span><input name="repo" value={s.repo} onChange={(e) => setS({ ...s, repo: e.target.value })} /></label>
                <label className="fld v"><span>{tx.branch}</span><input name="branch" value={s.branch} onChange={(e) => setS({ ...s, branch: e.target.value })} /></label>
                <label className="fld v"><span>{tx.folder}</span><input name="dir" value={s.dir} onChange={(e) => setS({ ...s, dir: e.target.value })} /></label>
                <label className="fld v"><span>{tx.intervalHours}</span><input name="intervalHours" type="number" min={1} value={String(s.intervalHours)} onChange={(e) => setS({ ...s, intervalHours: Number(e.target.value) })} /></label>
              </div>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.includeMedia} onChange={(e) => setS({ ...s, includeMedia: e.target.checked })} /> {tx.includeD1MediaFiles}</label>
              <p className="help" style={{ margin: 0 }}>{tx.filesFolderOverwrittenEach}</p>
              <div><Button small type="submit" disabled={working}>{tx.saveSettings}</Button></div>
            </form>
          ) : null}
        </section>
      </div>

      <section className="bk-card" data-testid="bk-restore">
        <h2>{tx.restore}</h2>
        <p className="help" style={{ margin: 0 }}>{tx.chooseDownloadedBackupFile}</p>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <input ref={fileRef} type="file" accept=".ndjson,.json,.jsonl,application/x-ndjson,application/json" multiple data-testid="bk-file" onChange={() => { setChecks(null); setResult(null); }} />
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" name="mode" checked={mode === "merge"} onChange={() => setMode("merge")} /> {tx.mergeSkipExistingIds}</label>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" name="mode" checked={mode === "empty"} onChange={() => setMode("empty")} /> {tx.restoreEmptySite}</label>
          <Button small disabled={working} onClick={dryRun}>{tx.dryRunDiff}</Button>
        </div>
        {checks && parsed ? (
          <>
            <div className="mono">
              {parsed.files.length} {tx.filesRows(parsed.total)}{parsed.meta?.createdAt ? tx.backedUp2(String(parsed.meta.createdAt).slice(0, 19).replace("T", " ")) : ""}{parsed.unknown ? tx.unrecognisedLines(parsed.unknown) : ""}
            </div>
            <table className="tbl an-tbl bk-diff" data-testid="bk-diff">
              <thead><tr><th>{tx.table}</th><th style={{ textAlign: "right" }}>{tx.file}</th><th style={{ textAlign: "right" }}>{tx.existsSkip}</th><th style={{ textAlign: "right" }}>{tx.willAdd}</th></tr></thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.t} data-table={c.t} data-add={c.existing >= 0 ? c.rows - c.existing : 0}>
                    <td className="mono">{c.t}{c.existing < 0 ? <span className="muted">{tx.unsupportedSkipped}</span> : null}</td>
                    <td className="n">{c.rows}</td>
                    <td className="n">{c.existing < 0 ? "—" : c.existing}</td>
                    <td className="n"><b>{c.existing < 0 ? 0 : c.rows - c.existing}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mono" data-testid="bk-summary">{tx.totalWillAddRows(willAdd, willSkip)}</div>
            {blockedEmpty.length ? <div className="warn">{tx.restoreEmptySiteNeeds(blockedEmpty.join(tx.text))}</div> : null}
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input className="input" style={{ width: 200 }} placeholder={tx.typeRestoreConfirm} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} data-testid="bk-confirm" />
              <Button primary small disabled={working || !willAdd || blockedEmpty.length > 0 || confirmText.trim() !== tx.restore} onClick={restore}>{tx.startRestore}</Button>
            </div>
          </>
        ) : null}
        {result ? (
          <table className="tbl an-tbl bk-diff" data-testid="bk-result">
            <thead><tr><th>{tx.table}</th><th style={{ textAlign: "right" }}>{tx.add2}</th><th style={{ textAlign: "right" }}>{tx.skip2}</th></tr></thead>
            <tbody>{Object.entries(result.tables).map(([t, v]) => <tr key={t}><td className="mono">{t}</td><td className="n">{v.inserted}</td><td className="n">{v.skipped}</td></tr>)}</tbody>
          </table>
        ) : null}
      </section>
    </>
  );
}
