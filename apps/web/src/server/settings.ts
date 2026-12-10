import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { settings } from "./db/schema";

export type SiteSettings = {
  title: string;
  description: string;
  url: string;
  heroTitle: string;
  heroIntro: string;
  issue: string;
  timezone: string;
  language: string;
};
export type SocialSettings = { github: string; twitter: string; email: string; mastodon: string };
export type StorageDriver = "github" | "s3" | "local" | "d1";
export type StorageSettings = {
  driver: StorageDriver | "";
  github: { owner: string; repo: string; branch: string; dir: string };
  s3: { endpoint: string; bucket: string; region: string; publicBaseUrl: string };
};
export type MediaSettings = { hotlinkAllow: string[]; allowEmptyReferer: boolean };

export type AllSettings = { site: SiteSettings; social: SocialSettings; storage: StorageSettings; media: MediaSettings };

export const DEFAULT_SETTINGS: AllSettings = {
  site: {
    title: "INKFRAME",
    description: "寫作、程式與影像的個人檔案。所有頁面皆為靜態輸出，只在內容變更時重新生成。",
    url: "",
    heroTitle: "把情緒\n留給內容本身。",
    heroIntro: "寫作、程式與影像的個人檔案。所有頁面皆為靜態輸出，只在內容變更時重新生成。",
    issue: "No. 001",
    timezone: "Asia/Taipei",
    language: "zh-Hant",
  },
  social: { github: "", twitter: "", email: "", mastodon: "" },
  storage: {
    driver: "",
    github: { owner: "", repo: "", branch: "main", dir: "media" },
    s3: { endpoint: "", bucket: "", region: "auto", publicBaseUrl: "" },
  },
  media: { hotlinkAllow: [], allowEmptyReferer: true },
};

export type SettingsKey = keyof AllSettings;

export async function getSettings(): Promise<AllSettings> {
  const db = await getDb();
  const rows = await db.select().from(settings).all();
  const out = structuredClone(DEFAULT_SETTINGS) as AllSettings;
  for (const r of rows) {
    if (!(r.key in out)) continue;
    try {
      const v = JSON.parse(r.value);
      const k = r.key as SettingsKey;
      (out as Record<string, unknown>)[k] = deepMerge(out[k] as unknown as Record<string, unknown>, v);
    } catch {
      /* ignore bad row */
    }
  }
  return out;
}

export async function saveSettings<K extends SettingsKey>(key: K, value: AllSettings[K]) {
  const db = await getDb();
  const json = JSON.stringify(value);
  await db
    .insert(settings)
    .values({ key, value: json, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: Date.now() } });
  memo = null;
}

/** Isolate-level memo for hot paths (media route). */
let memo: { at: number; value: AllSettings } | null = null;
export async function getSettingsMemo(ttlMs = 60_000) {
  if (memo && Date.now() - memo.at < ttlMs) return memo.value;
  memo = { at: Date.now(), value: await getSettings() };
  return memo.value;
}

export async function getSettingRow(key: string) {
  const db = await getDb();
  return db.select().from(settings).where(eq(settings.key, key)).get();
}

function deepMerge(base: Record<string, unknown>, patch: unknown): Record<string, unknown> {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const b = base[k];
    out[k] = b && typeof b === "object" && !Array.isArray(b) && v && typeof v === "object" && !Array.isArray(v) ? deepMerge(b as Record<string, unknown>, v) : v;
  }
  return out;
}
