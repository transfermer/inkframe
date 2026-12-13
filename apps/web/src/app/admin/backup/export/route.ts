import tx from "@locale/app/admin/backup/export/route";
import { NextResponse } from "next/server";
import { AuthError, requirePermission } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { backupMeta, exportChunk, isBackupTable } from "@/server/backup";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

const NS = { "Cache-Control": "private, no-store" };

/**
 * GET /admin/backup/export?op=meta[&blobs=1] → JSON meta (table list + counts), audited.
 * GET /admin/backup/export?t=<table>&after=<rowid> → one NDJSON page; header x-backup-next = cursor
 * or "" when the table is done. The browser walks every table and assembles the download, so
 * each request stays small (Workers Free CPU budget). Admin only (backup.manage).
 */
export async function GET(req: Request) {
  try {
    await requirePermission("backup.manage");
  } catch (e) {
    if (e instanceof AuthError) return new NextResponse("Forbidden", { status: 403, headers: NS });
    throw e;
  }
  const sp = new URL(req.url).searchParams;
  const blobs = sp.get("blobs") === "1";
  if (sp.get("op") === "meta") {
    // audit first, so the exported audit_log already contains this download and the counts match the file
    await audit({ action: "backup.download", entityType: "backup", label: tx.downloadBackup, summary: `${blobs ? tx.mediaFiles : tx.withoutMediaFiles}${sp.get("reason") === "pre-restore" ? tx.preRestoreBackup : ""}` });
    const meta = await backupMeta(await getSettings(), blobs);
    return NextResponse.json(meta, { headers: NS });
  }
  const t = sp.get("t") ?? "";
  if (!isBackupTable(t) || (t === "media_blobs" && !blobs)) return NextResponse.json({ error: "unknown table" }, { status: 400, headers: NS });
  const after = Math.max(0, Number(sp.get("after")) || 0);
  const c = await exportChunk(t, after);
  return new NextResponse(c.lines, {
    headers: { ...NS, "Content-Type": "application/x-ndjson; charset=utf-8", "x-backup-next": c.next === null ? "" : String(c.next), "x-backup-rows": String(c.rows) },
  });
}
