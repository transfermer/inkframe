import { LANG_TAG } from "@/i18n/locale";
import tx from "@locale/server/settings";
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

export type CommentSettings = {
  /** Site-wide switch (per-post switch lives on the post). */
  enabled: boolean;
  /** all = every untrusted comment waits; known = auto-approve authors with an approved comment; none = only spam checks. */
  moderation: "all" | "known" | "none";
};
export type SecuritySettings = {
  /** One per line; plain substrings (case-insensitive) or /regex/. Matches → spam. */
  keywords: string[];
  maxLinks: number;
  minFillSec: number;
  powBase: number;
  powMax: number;
  powTtlMin: number;
  commentLimit: number;
  likeLimit: number;
  powLimit: number;
  /** Window for the three limits above, seconds. */
  rateWindowSec: number;
  eventRetentionDays: number;
};

/** Phase 3 */
export type TrashSettings = { retentionDays: number; auditRetentionDays: number };
export type LinksSettings = {
  /** false = 失聯 links stay listed but dimmed; true = hidden from /links. */
  hideDown: boolean;
  failThreshold: number;
  /** Links checked per cron tick (each costs ≤ 2 subrequests). */
  batchSize: number;
  intervalMin: number;
  timeoutMs: number;
  notify: boolean;
};
export type WorksSettings = { syncHours: number; batchSize: number };
export type PhotosSettings = { keepGps: boolean };
export type NavSettings = { works: boolean; photos: boolean; links: boolean; search: boolean; subscribe: boolean };
export type SubscribeSettings = {
  enabled: boolean;
  /** Resend free tier: 100/day, 3,000/month. Remaining mails spill to following days. */
  dailyCap: number;
  monthlyCap: number;
  batchSize: number;
  subscribeLimit: number;
};
export type NotifySettings = { emailOwner: boolean; ownerEmail: string };
/** Phase 4 */
export type AnalyticsSettings = {
  enabled: boolean;
  /** Days of daily counters kept (older rows deleted by the hourly cleanup). */
  retentionDays: number;
  /** Weekly in-site report notification (Monday, site timezone). */
  weeklyReport: boolean;
  /** Skip the beacon for signed-in visitors (owner / staff views). */
  excludeSignedIn: boolean;
};
export type BackupSettings = {
  /** Automatic push to a private GitHub repo (also needs the BACKUP_GITHUB_TOKEN secret). */
  enabled: boolean;
  /** owner/name */
  repo: string;
  branch: string;
  /** Folder inside the repo. */
  dir: string;
  intervalHours: number;
  /** Include media blobs stored in D1 (media_blobs) in the automatic backup. */
  includeMedia: boolean;
};

export type AllSettings = {
  site: SiteSettings; social: SocialSettings; storage: StorageSettings; media: MediaSettings; comments: CommentSettings; security: SecuritySettings;
  trash: TrashSettings; links: LinksSettings; works: WorksSettings; photos: PhotosSettings; nav: NavSettings; subscribe: SubscribeSettings; notify: NotifySettings;
  analytics: AnalyticsSettings; backup: BackupSettings;
};

export const DEFAULT_SETTINGS: AllSettings = {
  site: {
    title: "INKFRAME",
    description: tx.personalArchiveWritingCode,
    url: "",
    heroTitle: tx.leaveEmotionContentItself,
    heroIntro: tx.personalArchiveWritingCode,
    issue: "No. 001",
    timezone: "Asia/Taipei",
    language: LANG_TAG,
  },
  social: { github: "", twitter: "", email: "", mastodon: "" },
  storage: {
    driver: "",
    github: { owner: "", repo: "", branch: "main", dir: "media" },
    s3: { endpoint: "", bucket: "", region: "auto", publicBaseUrl: "" },
  },
  media: { hotlinkAllow: [], allowEmptyReferer: true },
  comments: { enabled: true, moderation: "all" },
  security: {
    keywords: [],
    maxLinks: 3,
    minFillSec: 3,
    powBase: 14,
    powMax: 22,
    powTtlMin: 30,
    commentLimit: 6,
    likeLimit: 40,
    powLimit: 40,
    rateWindowSec: 600,
    eventRetentionDays: 14,
  },
  trash: { retentionDays: 30, auditRetentionDays: 180 },
  links: { hideDown: false, failThreshold: 3, batchSize: 6, intervalMin: 60, timeoutMs: 5000, notify: true },
  works: { syncHours: 6, batchSize: 4 },
  photos: { keepGps: false },
  nav: { works: true, photos: true, links: true, search: true, subscribe: true },
  subscribe: { enabled: true, dailyCap: 90, monthlyCap: 3000, batchSize: 45, subscribeLimit: 5 },
  notify: { emailOwner: false, ownerEmail: "" },
  analytics: { enabled: true, retentionDays: 400, weeklyReport: true, excludeSignedIn: true },
  backup: { enabled: true, repo: "transfermer/inkframe-backup", branch: "main", dir: "inkframe", intervalHours: 24, includeMedia: true },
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
