"use server";

import { requirePermission } from "../auth/session";
import { revalidateContent } from "../revalidate";
import { saveSettings, type AllSettings, type SettingsKey } from "../settings";
import { act, UserError } from "./_util";

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");

export async function saveSettingsAction<K extends SettingsKey>(key: K, value: AllSettings[K]) {
  return act(async () => {
    await requirePermission("settings.manage");
    if (!["site", "social", "storage", "media"].includes(key)) throw new UserError("未知設定");
    let clean: unknown = value;
    if (key === "site") {
      const v = value as AllSettings["site"];
      if (v.url && !/^https?:\/\/[^\s]+$/.test(v.url)) throw new UserError("網站網址格式不正確");
      clean = {
        title: str(v.title, 80), description: str(v.description, 300), url: str(v.url, 200).replace(/\/$/, ""),
        heroTitle: str(v.heroTitle, 120), heroIntro: str(v.heroIntro, 300), issue: str(v.issue, 30),
        timezone: str(v.timezone, 60) || "Asia/Taipei", language: str(v.language, 20) || "zh-Hant",
      };
      try {
        new Intl.DateTimeFormat("en", { timeZone: (clean as { timezone: string }).timezone });
      } catch {
        throw new UserError("時區名稱不正確");
      }
    }
    if (key === "media") {
      const v = value as AllSettings["media"];
      clean = { hotlinkAllow: (v.hotlinkAllow ?? []).map((h) => str(h, 120).trim().toLowerCase()).filter(Boolean).slice(0, 50), allowEmptyReferer: !!v.allowEmptyReferer };
    }
    if (key === "storage") {
      const v = value as AllSettings["storage"];
      if (v.driver && !["github", "s3", "local", "d1"].includes(v.driver)) throw new UserError("未知儲存驅動");
      clean = {
        driver: v.driver,
        github: { owner: str(v.github?.owner, 100), repo: str(v.github?.repo, 100), branch: str(v.github?.branch, 100) || "main", dir: str(v.github?.dir, 100) },
        s3: { endpoint: str(v.s3?.endpoint, 200), bucket: str(v.s3?.bucket, 100), region: str(v.s3?.region, 40) || "auto", publicBaseUrl: str(v.s3?.publicBaseUrl, 200) },
      };
    }
    await saveSettings(key, clean as AllSettings[K]);
    if (key === "site" || key === "social") revalidateContent();
    return null;
  });
}

export async function revalidateAll() {
  return act(async () => {
    await requirePermission("site.revalidate");
    revalidateContent();
    return { at: Date.now() };
  });
}
