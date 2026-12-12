import "server-only";
import { auditCleanup } from "./audit";
import { runWorksSync } from "./github-sync";
import { runLinkChecks } from "./links";
import { runMailJobs, subscriberCleanup } from "./mail";
import { searchBackfill } from "./search";
import { securityCleanup } from "./security";
import { getSettings } from "./settings";
import { trashCleanup } from "./trash";

/**
 * Phase 3 cron jobs, run by the 10-minute Cron Trigger after scheduled publishing.
 * Subrequest budget per tick (Workers Free: 50): links ≤ 2 × batch (default 6 → 12),
 * GitHub ≤ batch (default 4), Resend ≤ 3 calls (batch API, ≤ 100 mails each, daily cap). D1 calls are bindings, not subrequests.
 * Every job is independent and failure-isolated; network waits do not count as CPU.
 */
export type CronOpts = { force?: boolean; only?: string | null; hourly?: boolean; /** UTC day the mail cap is counted on (manual runs / tests); default today. */ mailDay?: string | null };

export async function runPhase3Jobs(opts: CronOpts) {
  const settings = await getSettings();
  const want = (name: string) => !opts.only || opts.only.split(",").includes(name);
  const out: Record<string, unknown> = {};
  const job = async (name: string, fn: () => Promise<unknown>) => {
    if (!want(name)) return;
    try {
      out[name] = await fn();
    } catch (e) {
      console.error(`[cron:${name}]`, e);
      out[name] = { error: e instanceof Error ? e.message : String(e) };
    }
  };
  await job("links", () => runLinkChecks(settings, { force: opts.force }));
  await job("works", () => runWorksSync(settings, { force: opts.force }));
  await job("search", () => searchBackfill(8));
  await job("mail", () => runMailJobs(settings, { day: opts.mailDay ?? undefined }));
  if (opts.hourly || opts.force) {
    await job("cleanup", async () => {
      await securityCleanup();
      await auditCleanup(settings.trash.auditRetentionDays);
      await subscriberCleanup();
      return { trashPurged: await trashCleanup(settings.trash.retentionDays) };
    });
  }
  return out;
}
