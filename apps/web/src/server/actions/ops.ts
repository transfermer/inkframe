"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requirePermission } from "../auth/session";
import { audit } from "../audit";
import { runBackupJob } from "../backup";
import { getDb } from "../db";
import { FEED_PATHS, purgeSearchIndex, revalidateContent, revalidateSection } from "../revalidate";
import { invalidateSecurity } from "../security";
import { getSettings } from "../settings";
import { act, UserError } from "./_util";

const PURGE = { all: "全站頁面", search: "搜尋索引", sections: "友鏈 / 作品 / 相簿", feeds: "RSS / Atom / JSON Feed 與首頁" } as const;
export type PurgeKind = keyof typeof PURGE;

/** 系統診斷 → cache purge buttons. Marks ISR pages stale; each regenerates once on its next hit. */
export async function purgeCache(kind: PurgeKind) {
  return act(async () => {
    await requirePermission("site.revalidate");
    if (!(kind in PURGE)) throw new UserError("未知的快取類型");
    if (kind === "all") {
      revalidateContent();
      purgeSearchIndex();
      invalidateSecurity();
    } else if (kind === "search") purgeSearchIndex();
    else if (kind === "sections") {
      await revalidateSection("links");
      await revalidateSection("works");
      await revalidateSection("photos");
    } else for (const p of FEED_PATHS) revalidatePath(p);
    await audit({ action: "cache.purge", entityType: "site", label: `清除快取：${PURGE[kind]}` });
    return { at: Date.now() };
  });
}

export async function clearErrorLog() {
  return act(async () => {
    await requirePermission("diagnostics.view");
    const db = await getDb();
    await db.run(sql`DELETE FROM error_log`);
    await audit({ action: "diagnostics.clear_errors", entityType: "diagnostics", label: "清除錯誤紀錄" });
    return null;
  });
}

/** 備份 → 立即備份到 GitHub (one tick's worth; the cron continues a large export). */
export async function runBackupNow() {
  return act(async () => {
    await requirePermission("backup.manage");
    const settings = await getSettings();
    const r = (await runBackupJob(settings, { force: true })) as Record<string, unknown>;
    await audit({ action: "backup.github_run", entityType: "backup", label: "手動執行 GitHub 備份", summary: JSON.stringify(r).slice(0, 200) });
    if (r.skipped === "no-token") throw new UserError("尚未設定 BACKUP_GITHUB_TOKEN，無法推送到 GitHub。");
    if (r.skipped === "off") throw new UserError("自動備份已在設定中關閉，或未設定 repo。");
    if (r.error) throw new UserError(`備份失敗：${String(r.error).slice(0, 200)}`);
    return r;
  });
}
