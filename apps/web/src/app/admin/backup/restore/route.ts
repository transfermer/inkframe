import tx from "@locale/app/admin/backup/restore/route";
import { NextResponse } from "next/server";
import { AuthError, requirePermission } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { ALWAYS_MERGE, applyRows, BACKUP_FORMAT, existingCount, isBackupTable, RestoreError, tableIsEmpty } from "@/server/backup";
import { readJson, sameOrigin } from "@/server/http";
import { logError } from "@/server/ops";
import { FEED_PATHS, purgeSearchIndex, revalidateContent } from "@/server/revalidate";
import { invalidateSecurity } from "@/server/security";

export const dynamic = "force-dynamic";

const NS = { "Cache-Control": "private, no-store" };
const j = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: NS });

type Body =
  | { op: "check"; t: string; rows: Record<string, unknown>[] }
  | { op: "begin"; mode: "merge" | "empty"; file: string; rows: number; tables: string[]; meta?: { format?: string; createdAt?: string } }
  | { op: "apply"; t: string; mode: "merge" | "empty"; first?: boolean; rows: Record<string, unknown>[] }
  | { op: "end"; mode: "merge" | "empty"; inserted: number; skipped: number; tables: Record<string, { inserted: number; skipped: number }> };

/**
 * POST /admin/backup/restore — chunked restore driven by the browser (admin only, same-origin).
 *  check: how many rows of this chunk already exist (dry run, no writes)
 *  begin / end: audit + (end) regenerate the whole site
 *  apply: insert rows, skipping existing ids / unique keys. mode "empty" refuses a content table
 *         that already has rows (users and settings are always merged).
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return j({ error: "Forbidden" }, 403);
  try {
    await requirePermission("backup.manage");
  } catch (e) {
    if (e instanceof AuthError) return j({ error: tx.permissionDenied }, 403);
    throw e;
  }
  const body = await readJson<Body>(req, 4_000_000);
  if (!body || typeof body !== "object") return j({ error: tx.invalidFormatContentToo }, 400);
  try {
    if (body.op === "check" || body.op === "apply") {
      if (!isBackupTable(body.t)) return j({ error: tx.unsupportedTable(String(body.t).slice(0, 40)) }, 400);
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 1000) : [];
      if (body.op === "check") return j({ t: body.t, rows: rows.length, existing: await existingCount(body.t, rows), empty: await tableIsEmpty(body.t) });
      if (body.mode === "empty" && body.first && !ALWAYS_MERGE.has(body.t) && !(await tableIsEmpty(body.t))) {
        return j({ error: tx.notEmptySoRestore(body.t) }, 409);
      }
      return j({ t: body.t, ...(await applyRows(body.t, rows)) });
    }
    if (body.op === "begin") {
      if (body.meta && body.meta.format && body.meta.format !== BACKUP_FORMAT) return j({ error: tx.notInkframeBackupFile }, 400);
      await audit({ action: "backup.restore_begin", entityType: "backup", label: String(body.file ?? "").slice(0, 120) || tx.backupFile, summary: tx.rowsTables(body.mode === "empty" ? tx.emptySite : tx.merge, Number(body.rows) || 0, (body.tables ?? []).length, body.meta?.createdAt ? tx.backedUp(String(body.meta.createdAt).slice(0, 19)) : "") });
      return j({ ok: true });
    }
    if (body.op === "end") {
      invalidateSecurity();
      revalidateContent([...FEED_PATHS, "/links/index", "/works/index", "/photos/index", "/subscribe/index"]);
      purgeSearchIndex();
      const diff = Object.fromEntries(Object.entries(body.tables ?? {}).slice(0, 40).map(([k, v]) => [k, [tx.skip(Number(v?.skipped) || 0), tx.add(Number(v?.inserted) || 0)]]));
      await audit({ action: "backup.restore", entityType: "backup", label: tx.restoreComplete, summary: tx.addedRowsSkippedRows(body.mode === "empty" ? tx.emptySite : tx.merge, Number(body.inserted) || 0, Number(body.skipped) || 0), diff });
      return j({ ok: true });
    }
    return j({ error: "unknown op" }, 400);
  } catch (e) {
    if (e instanceof RestoreError) return j({ error: e.message }, 400);
    logError("backup/restore", e);
    return j({ error: tx.restoreFailed(e instanceof Error ? e.message.slice(0, 200) : tx.unknownError) }, 500);
  }
}
