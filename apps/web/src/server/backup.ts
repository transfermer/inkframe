import tx from "@locale/server/backup";
import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { ROLE_PERMISSIONS, type Role } from "@/lib/rbac";
import { getDb, getEnv, platform } from "./db";
import { runBatch } from "./db-batch";
import { users } from "./db/schema";
import { notify } from "./notify";
import { clearState, getState, setState } from "./ops";
import { outbound } from "./outbound";
import type { AllSettings } from "./settings";

/**
 * Phase 4 backup + restore.
 *
 * Format (NDJSON, UTF-8): line 1 = meta { format: "inkframe-backup", version, createdAt, ... },
 * then one line per row: { "t": "<table>", "r": { <column>: <value> } }. Raw column names, so the
 * restore is generic. BLOB values are { "$b64": "…" }. Sessions, passkeys, auth challenges, PoW
 * ids, rate limits, security events, notifications, OpenNext cache tables, visitor hashes, ops
 * logs and every settings key starting with "_" (generated secrets, internal state) are excluded.
 *
 * Everything is chunked so no single request does much work:
 *  - manual download: the browser pulls /admin/backup/export page by page and assembles the file;
 *  - restore: the browser parses the file and posts rows in small chunks;
 *  - automatic: the cron packs rows into ≤ 1 MiB part files (one Git blob each), ≤ 12 GitHub calls per tick, and
 *    resumes on the next tick (state in job_state) until it can commit.
 */

export const BACKUP_FORMAT = "inkframe-backup";
export const BACKUP_VERSION = 1;
export const SCHEMA_TAG = "0005_phase4_analytics_ops";

/** Restore order respects foreign keys (users → posts → post_tags …). */
export const BACKUP_TABLES = [
  "users", "categories", "tags", "posts", "pages", "post_revisions", "post_tags", "media", "media_blobs",
  "albums", "album_photos", "comments", "comment_likes", "comment_trust", "friend_links", "works", "search_docs",
  "trash", "audit_log", "subscribers", "mail_campaigns", "bans", "waf_rules", "settings", "analytics_paths", "analytics_dims",
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
export const isBackupTable = (t: string): t is BackupTable => (BACKUP_TABLES as readonly string[]).includes(t);

/** Tables that may hold rows on a freshly set-up site; restored as merge even in "empty" mode. */
export const ALWAYS_MERGE = new Set<BackupTable>(["users", "settings"]);

const IDENT = /^[a-z_][a-z0-9_]*$/;
const q = (id: string) => {
  if (!IDENT.test(id)) throw new Error("bad identifier");
  return `"${id}"`;
};

// ── column metadata (PRAGMA table_info, memoized per isolate) ──
type Col = { name: string; pk: number; type: string };
const colMemo = new Map<string, Col[]>();
export async function tableColumns(t: BackupTable): Promise<Col[]> {
  const hit = colMemo.get(t);
  if (hit) return hit;
  const db = await getDb();
  const rows = await db.all<{ name: string; pk: number; type: string }>(sql.raw(`PRAGMA table_info(${q(t)})`));
  const cols = rows.filter((r) => IDENT.test(r.name)).map((r) => ({ name: r.name, pk: Number(r.pk) || 0, type: String(r.type || "").toUpperCase() }));
  if (cols.length) colMemo.set(t, cols);
  return cols;
}
export const pkCols = (cols: Col[]) => cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);

// ── base64 helpers (Buffer on Node, btoa elsewhere) ──
function toB64(u8: Uint8Array) {
  if (typeof Buffer !== "undefined") return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString("base64");
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s: string): Uint8Array {
  if (typeof Buffer !== "undefined") return platform.name === "node" ? Buffer.from(s, "base64") : new Uint8Array(Buffer.from(s, "base64"));
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function encodeValue(v: unknown, col?: Col): unknown {
  if (v instanceof ArrayBuffer) return { $b64: toB64(new Uint8Array(v)) };
  if (ArrayBuffer.isView(v)) return { $b64: toB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (Array.isArray(v) && col?.type === "BLOB") return { $b64: toB64(Uint8Array.from(v as number[])) };
  return v;
}

export async function tableCounts(includeBlobs: boolean) {
  const db = await getDb();
  const out: { t: BackupTable; count: number }[] = [];
  for (const t of BACKUP_TABLES) {
    if (t === "media_blobs" && !includeBlobs) continue;
    const where = t === "settings" ? ` WHERE key NOT LIKE '\\_%' ESCAPE '\\'` : "";
    const row = await db.get<{ n: number }>(sql.raw(`SELECT count(*) AS n FROM ${q(t)}${where}`));
    out.push({ t, count: Number(row?.n) || 0 });
  }
  return out;
}

export async function backupMeta(settings: AllSettings, includeBlobs: boolean) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schema: SCHEMA_TAG,
    createdAt: new Date().toISOString(),
    site: { title: settings.site.title, url: settings.site.url },
    runtime: platform.name,
    includeBlobs,
    tables: await tableCounts(includeBlobs),
  };
}

/**
 * One page of one table as NDJSON lines. Pages by rowid; stops at maxRows or ~maxBytes.
 * next = rowid to continue after, or null when the table is done.
 */
export async function exportChunk(t: BackupTable, after: number, opts: { maxRows?: number; maxBytes?: number } = {}) {
  const maxRows = Math.min(1000, opts.maxRows ?? (t === "media_blobs" ? 25 : 400));
  const maxBytes = opts.maxBytes ?? 900_000;
  const db = await getDb();
  const cols = await tableColumns(t);
  const where = t === "settings" ? ` AND key NOT LIKE '\\_%' ESCAPE '\\'` : "";
  const rows = await db.all<Record<string, unknown>>(sql.raw(`SELECT rowid AS __rid, * FROM ${q(t)} WHERE rowid > ${Math.max(0, Math.floor(after))}${where} ORDER BY rowid LIMIT ${maxRows}`));
  const byName = new Map(cols.map((c) => [c.name, c]));
  let out = "";
  let last = after;
  let n = 0;
  for (const row of rows) {
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) if (k !== "__rid") r[k] = encodeValue(v, byName.get(k));
    out += JSON.stringify({ t, r }) + "\n";
    last = Number(row.__rid);
    n++;
    if (out.length >= maxBytes) break;
  }
  const done = rows.length < maxRows && n === rows.length;
  return { lines: out, rows: n, next: done ? null : last };
}

// ── Restore ──
export class RestoreError extends Error {}

function decodeRow(r: Record<string, unknown>, cols: Col[]) {
  const names: string[] = [];
  const values: unknown[] = [];
  for (const c of cols) {
    if (!(c.name in r)) continue;
    let v = r[c.name];
    if (v && typeof v === "object" && !Array.isArray(v) && typeof (v as { $b64?: unknown }).$b64 === "string") v = fromB64((v as { $b64: string }).$b64);
    else if (typeof v === "boolean") v = v ? 1 : 0;
    else if (v !== null && typeof v === "object") v = JSON.stringify(v);
    names.push(c.name);
    values.push(v);
  }
  return { names, values };
}

/** How many of these rows already exist (by primary key). Rows without a PK value count as new. */
export async function existingCount(t: BackupTable, rows: Record<string, unknown>[]) {
  const cols = await tableColumns(t);
  const pk = pkCols(cols);
  if (!pk.length || !rows.length) return 0;
  const db = await getDb();
  let found = 0;
  if (pk.length === 1) {
    const ids = rows.map((r) => r[pk[0]]).filter((v) => v !== undefined && v !== null) as (string | number)[];
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      const row = await db.get<{ n: number }>(sql`SELECT count(*) AS n FROM ${sql.raw(q(t))} WHERE ${sql.raw(q(pk[0]))} IN (${sql.join(part.map((v) => sql`${v}`), sql`, `)})`);
      found += Number(row?.n) || 0;
    }
    return found;
  }
  const per = Math.max(1, Math.floor(90 / pk.length));
  for (let i = 0; i < rows.length; i += per) {
    const part = rows.slice(i, i + per);
    const conds = part.map((r) => sql`(${sql.join(pk.map((c) => sql`${sql.raw(q(c))} = ${r[c] as string | number}`), sql` AND `)})`);
    const row = await db.get<{ n: number }>(sql`SELECT count(*) AS n FROM ${sql.raw(q(t))} WHERE ${sql.join(conds, sql` OR `)}`);
    found += Number(row?.n) || 0;
  }
  return found;
}

export async function tableIsEmpty(t: BackupTable) {
  const db = await getDb();
  const row = await db.get<{ n: number }>(sql.raw(`SELECT count(*) AS n FROM ${q(t)}${t === "settings" ? ` WHERE key NOT LIKE '\\_%' ESCAPE '\\'` : ""}`));
  return !Number(row?.n);
}

/** Insert rows, skipping any that collide with an existing primary key or unique index. */
export async function applyRows(t: BackupTable, rows: Record<string, unknown>[]) {
  const cols = await tableColumns(t);
  if (!cols.length) throw new RestoreError(tx.unknownTable(t));
  const stmts = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    if (t === "settings" && typeof r.key === "string" && r.key.startsWith("_")) continue;
    const { names, values } = decodeRow(r, cols);
    if (!names.length) continue;
    if (names.length > 99) throw new RestoreError(tx.tooManyColumns);
    stmts.push(sql`INSERT INTO ${sql.raw(q(t))} (${sql.raw(names.map(q).join(", "))}) VALUES (${sql.join(values.map((v) => sql`${v as string}`), sql`, `)}) ON CONFLICT DO NOTHING`);
  }
  let inserted = 0;
  for (let i = 0; i < stmts.length; i += 50) for (const n of await runBatch(stmts.slice(i, i + 50))) inserted += n;
  return { inserted, skipped: stmts.length - inserted };
}

// ── Automatic backup to a private GitHub repo ──
type FileRef = { path: string; sha: string; rows: number; bytes: number };
type RunState = { runId: string; startedAt: number; queue: string[]; t: string | null; after: number; part: number; files: FileRef[]; counts: Record<string, number>; attempts: number; error?: string };
export type LastBackup = { at: number; ok: boolean; commit?: string; files?: number; bytes?: number; rows?: number; durationMs?: number; error?: string; repo?: string; ticks?: number };

const MAX_CALLS = 8;
const CHUNK_BYTES = 900_000;
const TICK_BYTES = 2_500_000;

export function backupConfigured(settings: AllSettings, env: { BACKUP_GITHUB_TOKEN?: string }) {
  return !!env.BACKUP_GITHUB_TOKEN && settings.backup.enabled && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(settings.backup.repo);
}

async function admins() {
  const roles = (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => ROLE_PERMISSIONS[r].includes("backup.manage"));
  const db = await getDb();
  return (await db.select({ id: users.id }).from(users).where(and(inArray(users.role, roles), eq(users.status, "active"))).limit(20).all()).map((r) => r.id);
}

class GhError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function runBackupJob(settings: AllSettings, opts: { force?: boolean } = {}) {
  const env = await getEnv();
  if (!env.BACKUP_GITHUB_TOKEN) return { skipped: "no-token" };
  if (!settings.backup.enabled || !settings.backup.repo) return { skipped: "off" };
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(settings.backup.repo)) return { error: tx.invalidBackupRepoFormat };
  let st = await getState<RunState>("backup:run");
  const last = await getState<LastBackup>("backup:last");
  const now = Date.now();
  if (!st) {
    const wait = last && !last.ok ? 3_600_000 : settings.backup.intervalHours * 3_600_000;
    if (!opts.force && last && now - last.at < wait) return { skipped: "not-due" };
    const queue = BACKUP_TABLES.filter((t) => t !== "media_blobs" || settings.backup.includeMedia);
    st = { runId: now.toString(36), startedAt: now, queue: [...queue], t: null, after: 0, part: 0, files: [], counts: {}, attempts: 0 };
  }
  const base = (env.GITHUB_API_BASE || "https://api.github.com").replace(/\/$/, "");
  const repoUrl = `${base}/repos/${settings.backup.repo}`;
  const branch = settings.backup.branch || "main";
  const dir = settings.backup.dir ? settings.backup.dir.replace(/^\/+|\/+$/g, "") + "/" : "";
  let calls = 0;
  const gh = async (method: string, path: string, body?: unknown) => {
    calls++;
    const res = await outbound(
      `${repoUrl}${path}`,
      {
        method,
        timeoutMs: 15_000,
        headers: {
          Authorization: `Bearer ${env.BACKUP_GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "INKFRAME-backup",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
      env,
    );
    const text = await res.text();
    if (!res.ok) throw new GhError(res.status, `GitHub ${method} ${path.split("?")[0]} → ${res.status}: ${text.slice(0, 160)}`);
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  };

  // last state whose files are all safely on GitHub: a failed blob upload must not mark its tables done
  let good: RunState = structuredClone(st);
  try {
    let bytesThisTick = 0;
    // 1) blobs: walk the tables in order and pack their rows into ≤ ~1 MiB part files (one Git blob
    //    each). Every line names its table, so small tables share a part: a typical blog is one blob.
    while ((st.t || st.queue.length) && calls < MAX_CALLS - 1 && bytesThisTick < TICK_BYTES) {
      let content = "";
      let rows = 0;
      while (content.length < CHUNK_BYTES && (st.t || st.queue.length)) {
        if (!st.t) {
          st.t = st.queue.shift() ?? null;
          st.after = 0;
          if (!st.t) break;
        }
        const t = st.t as BackupTable;
        const c = await exportChunk(t, st.after, { maxBytes: CHUNK_BYTES - content.length });
        content += c.lines;
        rows += c.rows;
        st.counts[t] = (st.counts[t] ?? 0) + c.rows;
        if (c.next === null || !c.rows) st.t = null;
        else st.after = c.next;
      }
      if (content) {
        st.part++;
        const blob = await gh("POST", "/git/blobs", { content, encoding: "utf-8" });
        st.files.push({ path: `${dir}part-${String(st.part).padStart(4, "0")}.ndjson`, sha: String(blob.sha), rows, bytes: content.length });
        bytesThisTick += content.length;
      }
      good = structuredClone(st);
    }
    // the commit needs up to 6 calls; keep a tick at ≤ MAX_CALLS + 4 GitHub requests
    if (st.t || st.queue.length || calls + 6 > MAX_CALLS + 4) {
      st.attempts = 0;
      await setState("backup:run", st);
      return { progress: st.files.length, pending: (st.t ? 1 : 0) + st.queue.length, calls };
    }
    // 2) commit: ref → base tree → full listing (to drop stale chunk files) → tree → commit → ref
    let head: string | null = null;
    let baseTree: string | null = null;
    try {
      const ref = await gh("GET", `/git/ref/heads/${branch}`);
      head = String((ref.object as { sha: string }).sha);
      const commit = await gh("GET", `/git/commits/${head}`);
      baseTree = String((commit.tree as { sha: string }).sha);
    } catch (e) {
      if (!(e instanceof GhError) || (e.status !== 404 && e.status !== 409)) throw e;
    }
    const keep = new Set(st.files.map((f) => f.path));
    keep.add(`${dir}manifest.json`);
    const stale: string[] = [];
    if (baseTree) {
      const tree = await gh("GET", `/git/trees/${baseTree}?recursive=1`);
      for (const e of (tree.tree as { path: string; type: string }[]) ?? []) {
        if (e.type === "blob" && e.path.startsWith(dir) && e.path.endsWith(".ndjson") && !keep.has(e.path)) stale.push(e.path);
      }
    }
    const totalRows = Object.values(st.counts).reduce((a, b) => a + b, 0);
    const totalBytes = st.files.reduce((a, f) => a + f.bytes, 0);
    const manifest = {
      format: BACKUP_FORMAT, version: BACKUP_VERSION, schema: SCHEMA_TAG, createdAt: new Date(st.startedAt).toISOString(), finishedAt: new Date().toISOString(),
      site: { title: settings.site.title, url: settings.site.url }, includeBlobs: settings.backup.includeMedia, tables: st.counts, files: st.files.map(({ path, rows, bytes }) => ({ path, rows, bytes })),
      restore: tx.adminBackupRestoreSelect,
    };
    const entries = [
      ...st.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", sha: f.sha })),
      { path: `${dir}manifest.json`, mode: "100644", type: "blob", content: JSON.stringify(manifest, null, 2) + "\n" },
      ...stale.map((p) => ({ path: p, mode: "100644", type: "blob", sha: null })),
    ];
    const tree = await gh("POST", "/git/trees", baseTree ? { base_tree: baseTree, tree: entries } : { tree: entries });
    const commit = await gh("POST", "/git/commits", {
      message: `INKFRAME backup ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · ${totalRows} rows`,
      tree: tree.sha,
      parents: head ? [head] : [],
    });
    if (head) await gh("PATCH", `/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
    else await gh("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });
    const result: LastBackup = { at: Date.now(), ok: true, commit: String(commit.sha), files: st.files.length, bytes: totalBytes, rows: totalRows, durationMs: Date.now() - st.startedAt, repo: settings.backup.repo };
    await setState("backup:last", result);
    await clearState("backup:run");
    return { ok: true, commit: String(commit.sha).slice(0, 12), files: st.files.length, rows: totalRows, calls };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    st = { ...good, attempts: st.attempts + 1 };
    if (st.attempts < 3) {
      st.error = msg;
      await setState("backup:run", st);
      return { error: msg, retry: st.attempts };
    }
    await clearState("backup:run");
    await setState("backup:last", { at: Date.now(), ok: false, error: msg, repo: settings.backup.repo } satisfies LastBackup);
    const ids = await admins();
    if (ids.length) await notify(ids.map((userId) => ({ userId, kind: "system" as const, title: tx.automaticBackupFailed, body: msg, link: "/admin/backup" })));
    return { error: msg, failed: true };
  }
}

export async function backupStatus() {
  const [run, last] = await Promise.all([getState<RunState>("backup:run"), getState<LastBackup>("backup:last")]);
  return {
    last,
    running: run ? { startedAt: run.startedAt, files: run.files.length, pending: (run.t ? 1 : 0) + run.queue.length, error: run.error ?? null, attempts: run.attempts } : null,
  };
}
