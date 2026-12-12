"use client";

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
  if (!res.ok) throw new Error(`無法取得備份資訊（${res.status}）`);
  const meta = (await res.json()) as Meta;
  const total = meta.tables.reduce((a, t) => a + t.count, 0);
  const parts: string[] = [JSON.stringify(meta) + "\n"];
  let done = 0;
  onProgress(0, total);
  for (const { t } of meta.tables) {
    let after = "0";
    for (let guard = 0; guard < 100_000; guard++) {
      const r = await fetch(`/admin/backup/export?t=${t}&after=${after}${blobs ? "&blobs=1" : ""}`, { cache: "no-store" });
      if (!r.ok) throw new Error(`匯出 ${t} 失敗（${r.status}）`);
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
      setProg({ label: "匯出中", done: 0, total: 1 });
      const { parts, rows } = await exportAll(blobs, (done, total) => setProg({ label: "匯出中", done, total }));
      saveFile(`inkframe-backup-${stamp()}.ndjson`, parts);
      setMsg({ tone: "ok", text: `已下載備份（${rows} 列${blobs ? "，含媒體檔" : ""}）` });
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "下載失敗" });
    } finally {
      setProg(null);
    }
  };

  const dryRun = async () => {
    setMsg(null);
    setChecks(null);
    setResult(null);
    const files = fileRef.current?.files;
    if (!files?.length) return setMsg({ tone: "err", text: "請先選擇備份檔（.ndjson，可多選）" });
    try {
      const p = await parseFiles(files);
      if (p.meta?.format && p.meta.format !== "inkframe-backup") throw new Error("不是 INKFRAME 備份檔");
      if (!p.total) throw new Error("檔案中沒有可還原的資料列");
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
          setProg({ label: "試算中", done, total: p.total });
        }
        out.push({ t, rows: rows.length, existing, empty });
      }
      setChecks(out);
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "無法讀取備份檔" });
    } finally {
      setProg(null);
    }
  };

  const restore = async () => {
    if (!parsed || !checks) return;
    if (confirmText.trim() !== "還原") return setMsg({ tone: "err", text: "請在確認欄輸入「還原」" });
    setMsg(null);
    try {
      // 1) safety net: download the current data first
      setProg({ label: "還原前自動備份", done: 0, total: 1 });
      const pre = await exportAll(view.hasBlobTable, (done, total) => setProg({ label: "還原前自動備份", done, total }), "pre-restore");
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
          setProg({ label: "還原中", done, total: parsed.total });
        }
        res.tables[t] = tr;
        res.inserted += tr.inserted;
        res.skipped += tr.skipped;
      }
      await post({ op: "end", mode, ...res });
      setResult(res);
      setMsg({ tone: "ok", text: `還原完成：新增 ${res.inserted} 列、略過 ${res.skipped} 列（已存在）。全站已標記重新生成。` });
      setConfirmText("");
      router.refresh();
    } catch (e) {
      setMsg({ tone: "err", text: `還原中止：${e instanceof Error ? e.message : "未知錯誤"}（已寫入的資料列會保留；可再用合併模式重跑）` });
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
        setMsg({ tone: "ok", text: d.commit ? `已推送到 GitHub（commit ${String(d.commit)}，${d.files} 個檔案）` : d.progress != null ? `備份進行中：已上傳 ${d.progress} 個檔案，排程會在下一輪繼續` : "已執行" });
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
          <h2>下載備份</h2>
          <p className="help" style={{ margin: 0 }}>匯出全部內容為一個 NDJSON 檔（文章、頁面、版本、分類標籤、媒體資料、相簿、留言、友鏈、作品、訂閱者、設定、封鎖規則、稽核與統計）。不含登入工作階段、Passkey、密鑰與暫存資料。瀏覽器分段下載，伺服器每次只處理一小段。</p>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={blobs} onChange={(e) => setBlobs(e.target.checked)} /> 包含存在 D1 的媒體檔（media_blobs，檔案較大）</label>
          <div><Button primary small disabled={working} onClick={download}>下載備份 ↓</Button></div>
        </section>
        <section className="bk-card" data-testid="bk-github">
          <h2>自動備份到 GitHub</h2>
          <div className="mono">
            <Dot tone={view.configured ? "on" : "off"} />
            {view.configured ? `每 ${settings.intervalHours} 小時 → ${settings.repo}@${settings.branch}/${settings.dir || ""}` : !view.token ? "未設定 BACKUP_GITHUB_TOKEN" : !settings.enabled ? "已關閉" : "未設定 repo"}
          </div>
          {view.last ? (
            <div data-testid="bk-last" data-ok={String(view.last.ok)}>
              <Dot tone={view.last.ok ? "on" : "off"} />
              {view.last.ok ? `上次成功：${view.lastWhen} · ${view.last.rows} 列 · ${view.last.files} 個檔案 · commit ${view.last.commit?.slice(0, 10)}` : `上次失敗：${view.lastWhen} · ${view.last.error}`}
            </div>
          ) : <div className="muted">尚未執行過自動備份。</div>}
          {view.running ? <div className="muted">進行中：已上傳 {view.running.files} 個檔案，剩 {view.running.pending} 個資料表{view.running.error ? `（重試 ${view.running.attempts}：${view.running.error}）` : ""}</div> : null}
          <div><Button small disabled={working || !view.configured} onClick={pushNow}>立即備份到 GitHub</Button></div>
          {canSettings ? (
            <form
              style={{ display: "grid", gap: 8, borderTop: "1.5px solid var(--ink)", paddingTop: 10 }}
              data-testid="bk-settings"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await saveSettingsAction("backup", s);
                  setMsg(r.ok ? { tone: "ok", text: "已儲存備份設定" } : { tone: "err", text: r.error });
                  router.refresh();
                });
              }}
            >
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> 啟用自動備份（需要 BACKUP_GITHUB_TOKEN）</label>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                <label className="fld v"><span>私有 repo（owner/name）</span><input name="repo" value={s.repo} onChange={(e) => setS({ ...s, repo: e.target.value })} /></label>
                <label className="fld v"><span>分支</span><input name="branch" value={s.branch} onChange={(e) => setS({ ...s, branch: e.target.value })} /></label>
                <label className="fld v"><span>資料夾</span><input name="dir" value={s.dir} onChange={(e) => setS({ ...s, dir: e.target.value })} /></label>
                <label className="fld v"><span>間隔（小時）</span><input name="intervalHours" type="number" min={1} value={String(s.intervalHours)} onChange={(e) => setS({ ...s, intervalHours: Number(e.target.value) })} /></label>
              </div>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.includeMedia} onChange={(e) => setS({ ...s, includeMedia: e.target.checked })} /> 包含 D1 媒體檔</label>
              <p className="help" style={{ margin: 0 }}>每次覆寫資料夾內的檔案，舊版本保留在 git 歷史。資料量大時分多輪排程上傳，全部完成才 commit。失敗會發站內通知。建議使用只限此 repo「Contents 讀寫」的 fine-grained token。</p>
              <div><Button small type="submit" disabled={working}>儲存設定</Button></div>
            </form>
          ) : null}
        </section>
      </div>

      <section className="bk-card" data-testid="bk-restore">
        <h2>還原</h2>
        <p className="help" style={{ margin: 0 }}>選擇下載的備份檔，或 GitHub 備份資料夾中的所有 .ndjson 檔（可多選）。先試算差異，不會寫入；確認後會先自動下載一份目前資料的備份，再分段寫入。</p>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <input ref={fileRef} type="file" accept=".ndjson,.json,.jsonl,application/x-ndjson,application/json" multiple data-testid="bk-file" onChange={() => { setChecks(null); setResult(null); }} />
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" name="mode" checked={mode === "merge"} onChange={() => setMode("merge")} /> 合併（略過已存在的 id）</label>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" name="mode" checked={mode === "empty"} onChange={() => setMode("empty")} /> 還原到空白站</label>
          <Button small disabled={working} onClick={dryRun}>試算差異</Button>
        </div>
        {checks && parsed ? (
          <>
            <div className="mono">
              {parsed.files.length} 個檔案 · {parsed.total} 列{parsed.meta?.createdAt ? ` · 備份時間 ${String(parsed.meta.createdAt).slice(0, 19).replace("T", " ")}` : ""}{parsed.unknown ? ` · ${parsed.unknown} 行無法辨識` : ""}
            </div>
            <table className="tbl an-tbl bk-diff" data-testid="bk-diff">
              <thead><tr><th>資料表</th><th style={{ textAlign: "right" }}>檔案中</th><th style={{ textAlign: "right" }}>已存在（略過）</th><th style={{ textAlign: "right" }}>將新增</th></tr></thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.t} data-table={c.t} data-add={c.existing >= 0 ? c.rows - c.existing : 0}>
                    <td className="mono">{c.t}{c.existing < 0 ? <span className="muted">（不支援，略過）</span> : null}</td>
                    <td className="n">{c.rows}</td>
                    <td className="n">{c.existing < 0 ? "—" : c.existing}</td>
                    <td className="n"><b>{c.existing < 0 ? 0 : c.rows - c.existing}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mono" data-testid="bk-summary">合計：將新增 {willAdd} 列，略過 {willSkip} 列</div>
            {blockedEmpty.length ? <div className="warn">「還原到空白站」需要這些資料表是空的：{blockedEmpty.join("、")}。請改用合併模式。</div> : null}
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input className="input" style={{ width: 200 }} placeholder="輸入「還原」確認" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} data-testid="bk-confirm" />
              <Button primary small disabled={working || !willAdd || blockedEmpty.length > 0 || confirmText.trim() !== "還原"} onClick={restore}>開始還原</Button>
            </div>
          </>
        ) : null}
        {result ? (
          <table className="tbl an-tbl bk-diff" data-testid="bk-result">
            <thead><tr><th>資料表</th><th style={{ textAlign: "right" }}>新增</th><th style={{ textAlign: "right" }}>略過</th></tr></thead>
            <tbody>{Object.entries(result.tables).map(([t, v]) => <tr key={t}><td className="mono">{t}</td><td className="n">{v.inserted}</td><td className="n">{v.skipped}</td></tr>)}</tbody>
          </table>
        ) : null}
      </section>
    </>
  );
}
