import "server-only";
import { analyticsCleanup, weeklyReport } from "./analytics";
import { auditCleanup } from "./audit";
import { runBackupJob } from "./backup";
import { runWorksSync } from "./github-sync";
import { runLinkChecks } from "./links";
import { runMailJobs, subscriberCleanup } from "./mail";
import { logError, opsCleanup, summarize, type JobTiming } from "./ops";
import { searchBackfill } from "./search";
import { securityCleanup } from "./security";
import { getSettings } from "./settings";
import { trashCleanup } from "./trash";

/**
 * Cron jobs, run by the 10-minute Cron Trigger after scheduled publishing.
 * Subrequest budget per tick (Workers Free: 50): links ≤ 2 × batch (default 6 → 12),
 * GitHub ≤ batch (default 4), Resend ≤ 3 calls (batch API, ≤ 100 mails each, daily cap),
 * backup ≤ 8 GitHub calls (Phase 4; spread over ticks when the export is large).
 * D1 calls are bindings, not subrequests. Every job is independent, failure-isolated and timed;
 * the timings land in cron_runs (shown on 系統診斷). Network waits do not count as CPU.
 */
export type CronOpts = { force?: boolean; only?: string | null; hourly?: boolean; /** UTC day the mail cap is counted on (manual runs / tests); default today. */ mailDay?: string | null };

export async function runPhase3Jobs(opts: CronOpts) {
  const settings = await getSettings();
  const want = (name: string) => !opts.only || opts.only.split(",").includes(name);
  const out: Record<string, unknown> = {};
  const timings: Record<string, JobTiming> = {};
  const job = async (name: string, fn: () => Promise<unknown>) => {
    if (!want(name)) return;
    const t0 = Date.now();
    try {
      out[name] = await fn();
      const err = (out[name] as { error?: string } | null)?.error;
      timings[name] = { ms: Date.now() - t0, ok: !err, summary: err ? String(err).slice(0, 160) : summarize(out[name]) };
    } catch (e) {
      console.error(`[cron:${name}]`, e);
      logError(`cron:${name}`, e);
      out[name] = { error: e instanceof Error ? e.message : String(e) };
      timings[name] = { ms: Date.now() - t0, ok: false, summary: (e instanceof Error ? e.message : String(e)).slice(0, 160) };
    }
  };
  await job("links", () => runLinkChecks(settings, { force: opts.force }));
  await job("works", () => runWorksSync(settings, { force: opts.force }));
  await job("search", () => searchBackfill(8));
  await job("mail", () => runMailJobs(settings, { day: opts.mailDay ?? undefined }));
  await job("backup", () => runBackupJob(settings, { force: opts.force }));
  await job("report", () => weeklyReport(settings, { force: opts.force && opts.only?.split(",").includes("report") }));
  if (opts.hourly || opts.force) {
    await job("cleanup", async () => {
      await securityCleanup();
      await auditCleanup(settings.trash.auditRetentionDays);
      await subscriberCleanup();
      await analyticsCleanup(settings);
      await opsCleanup();
      return { trashPurged: await trashCleanup(settings.trash.retentionDays) };
    });
  }
  return { out, timings };
}
