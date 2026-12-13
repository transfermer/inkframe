"use server";

import { LANG_TAG } from "@/i18n/locale";
import tx from "@locale/server/actions/settings";
import { requirePermission } from "../auth/session";
import { revalidateContent } from "../revalidate";
import { saveSettings, type AllSettings, type SettingsKey } from "../settings";
import { audit } from "../audit";
import { getSettings } from "../settings";
import { act, UserError } from "./_util";

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt;
};

export async function saveSettingsAction<K extends SettingsKey>(key: K, value: AllSettings[K]) {
  return act(async () => {
    await requirePermission("settings.manage");
    if (!["site", "social", "storage", "media", "trash", "links", "works", "photos", "nav", "subscribe", "notify", "analytics", "backup"].includes(key)) throw new UserError(tx.unknownSetting);
    const prev = (await getSettings())[key];
    let clean: unknown = value;
    if (key === "site") {
      const v = value as AllSettings["site"];
      if (v.url && !/^https?:\/\/[^\s]+$/.test(v.url)) throw new UserError(tx.invalidSiteUrl);
      clean = {
        title: str(v.title, 80), description: str(v.description, 300), url: str(v.url, 200).replace(/\/$/, ""),
        heroTitle: str(v.heroTitle, 120), heroIntro: str(v.heroIntro, 300), issue: str(v.issue, 30),
        timezone: str(v.timezone, 60) || "Asia/Taipei", language: str(v.language, 20) || LANG_TAG,
      };
      try {
        new Intl.DateTimeFormat("en", { timeZone: (clean as { timezone: string }).timezone });
      } catch {
        throw new UserError(tx.invalidTimeZoneName);
      }
    }
    if (key === "media") {
      const v = value as AllSettings["media"];
      clean = { hotlinkAllow: (v.hotlinkAllow ?? []).map((h) => str(h, 120).trim().toLowerCase()).filter(Boolean).slice(0, 50), allowEmptyReferer: !!v.allowEmptyReferer };
    }
    if (key === "storage") {
      const v = value as AllSettings["storage"];
      if (v.driver && !["github", "s3", "local", "d1"].includes(v.driver)) throw new UserError(tx.unknownStorageDriver);
      clean = {
        driver: v.driver,
        github: { owner: str(v.github?.owner, 100), repo: str(v.github?.repo, 100), branch: str(v.github?.branch, 100) || "main", dir: str(v.github?.dir, 100) },
        s3: { endpoint: str(v.s3?.endpoint, 200), bucket: str(v.s3?.bucket, 100), region: str(v.s3?.region, 40) || "auto", publicBaseUrl: str(v.s3?.publicBaseUrl, 200) },
      };
    }
    if (key === "trash") {
      const v = value as AllSettings["trash"];
      clean = { retentionDays: num(v.retentionDays, 1, 3650, 30), auditRetentionDays: num(v.auditRetentionDays, 7, 3650, 180) };
    }
    if (key === "links") {
      const v = value as AllSettings["links"];
      clean = {
        hideDown: !!v.hideDown, failThreshold: num(v.failThreshold, 1, 50, 3), batchSize: num(v.batchSize, 1, 20, 6),
        intervalMin: num(v.intervalMin, 10, 10_080, 60), timeoutMs: num(v.timeoutMs, 1000, 15_000, 5000), notify: !!v.notify,
      };
    }
    if (key === "works") {
      const v = value as AllSettings["works"];
      clean = { syncHours: num(v.syncHours, 1, 720, 6), batchSize: num(v.batchSize, 1, 20, 4) };
    }
    if (key === "photos") clean = { keepGps: !!(value as AllSettings["photos"]).keepGps };
    if (key === "nav") {
      const v = value as AllSettings["nav"];
      clean = { works: !!v.works, photos: !!v.photos, links: !!v.links, search: !!v.search, subscribe: !!v.subscribe };
    }
    if (key === "subscribe") {
      const v = value as AllSettings["subscribe"];
      clean = { enabled: !!v.enabled, dailyCap: num(v.dailyCap, 1, 100_000, 90), monthlyCap: num(v.monthlyCap, 1, 3_000_000, 3000), batchSize: num(v.batchSize, 1, 100, 45), subscribeLimit: num(v.subscribeLimit, 1, 100, 5) };
    }
    if (key === "notify") {
      const v = value as AllSettings["notify"];
      const email = str(v.ownerEmail, 200).trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError(tx.invalidEmailAddress);
      clean = { emailOwner: !!v.emailOwner, ownerEmail: email };
    }
    if (key === "analytics") {
      const v = value as AllSettings["analytics"];
      clean = { enabled: !!v.enabled, retentionDays: num(v.retentionDays, 7, 3650, 400), weeklyReport: !!v.weeklyReport, excludeSignedIn: !!v.excludeSignedIn };
    }
    if (key === "backup") {
      const v = value as AllSettings["backup"];
      const repo = str(v.repo, 140).trim();
      if (repo && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new UserError(tx.backupRepoMustOwner);
      const branch = str(v.branch, 100).trim() || "main";
      if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.includes("..")) throw new UserError(tx.invalidBranchName);
      const dir = str(v.dir, 100).trim().replace(/^\/+|\/+$/g, "");
      if (dir && (!/^[A-Za-z0-9._/-]+$/.test(dir) || dir.includes(".."))) throw new UserError(tx.invalidFolderName);
      clean = { enabled: !!v.enabled, repo, branch, dir, intervalHours: num(v.intervalHours, 1, 24 * 30, 24), includeMedia: !!v.includeMedia };
    }
    await saveSettings(key, clean as AllSettings[K]);
    // site / social / nav are baked into every static page; the rest only affect their own section
    if (key === "site" || key === "social" || key === "nav" || key === "analytics") revalidateContent();
    if (key === "subscribe") (await import("next/cache")).revalidatePath("/subscribe/index");
    if (key === "links") {
      const { revalidateSection } = await import("../revalidate");
      await revalidateSection("links");
    }
    await audit({ action: "settings.update", entityType: "settings", entityId: key, label: tx.settings(key), before: prev as unknown as Record<string, unknown>, after: clean as Record<string, unknown> });
    return null;
  });
}

export async function revalidateAll() {
  return act(async () => {
    await requirePermission("site.revalidate");
    revalidateContent();
    const { purgeSearchIndex } = await import("../revalidate");
    purgeSearchIndex();
    await audit({ action: "site.revalidate", entityType: "site", label: tx.regenerateFullSite });
    return { at: Date.now() };
  });
}
