"use server";

import tx from "@locale/server/actions/ops";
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

const PURGE = { all: tx.allPages, search: tx.searchIndex, sections: tx.linksWorksAlbums, feeds: tx.rssAtomJsonFeed } as const;
export type PurgeKind = keyof typeof PURGE;

/** 系統診斷 → cache purge buttons. Marks ISR pages stale; each regenerates once on its next hit. */
export async function purgeCache(kind: PurgeKind) {
  return act(async () => {
    await requirePermission("site.revalidate");
    if (!(kind in PURGE)) throw new UserError(tx.unknownCacheType);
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
    await audit({ action: "cache.purge", entityType: "site", label: tx.purgeCache(PURGE[kind]) });
    return { at: Date.now() };
  });
}

export async function clearErrorLog() {
  return act(async () => {
    await requirePermission("diagnostics.view");
    const db = await getDb();
    await db.run(sql`DELETE FROM error_log`);
    await audit({ action: "diagnostics.clear_errors", entityType: "diagnostics", label: tx.clearErrorLog });
    return null;
  });
}

/** 備份 → 立即備份到 GitHub (one tick's worth; the cron continues a large export). */
export async function runBackupNow() {
  return act(async () => {
    await requirePermission("backup.manage");
    const settings = await getSettings();
    const r = (await runBackupJob(settings, { force: true })) as Record<string, unknown>;
    await audit({ action: "backup.github_run", entityType: "backup", label: tx.runGithubBackupManually, summary: JSON.stringify(r).slice(0, 200) });
    if (r.skipped === "no-token") throw new UserError(tx.backupGithubTokenNot);
    if (r.skipped === "off") throw new UserError(tx.automaticBackupTurnedOff);
    if (r.error) throw new UserError(tx.backupFailed(String(r.error).slice(0, 200)));
    return r;
  });
}
