import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type * as schema from "../db/schema";

/** Both D1 (async) and better-sqlite3 (sync) drivers satisfy this when awaited. */
export type DB = BaseSQLiteDatabase<"async", unknown, typeof schema>;

export type AppEnv = {
  SITE_URL?: string;
  SETUP_TOKEN?: string;
  CRON_SECRET?: string;
  INKFRAME_DEV_LOGIN?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GITHUB_STORAGE_TOKEN?: string;
  STORAGE_DRIVER?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  LOCAL_STORAGE_DIR?: string;
  /** HMAC key for PoW challenges + hashed IPs (≥ 32 chars). Falls back to a generated key stored in D1. */
  POW_SECRET?: string;
  /** Phase 3: optional token for the works ↔ GitHub repo sync (raises the 60 req/h limit). */
  GITHUB_SYNC_TOKEN?: string;
  /** Phase 3b: email via Resend. Both required to send; otherwise subscriptions are hidden. */
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  /** Phase 4: optional token for the automatic backup push (fine-grained, Contents read/write on the backup repo only). */
  BACKUP_GITHUB_TOKEN?: string;
  /** Cloudflare version metadata binding (wrangler.jsonc version_metadata). */
  CF_VERSION_METADATA?: { id: string; tag?: string; timestamp?: string };
  /** Tests only: API base overrides + allow outbound fetches to private addresses. */
  GITHUB_API_BASE?: string;
  RESEND_API_BASE?: string;
  INKFRAME_ALLOW_PRIVATE_FETCH?: string;
};

export interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

export interface BlobStore {
  put(key: string, data: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<{ data: Uint8Array; mime: string } | null>;
  delete(key: string): Promise<void>;
}

export interface Platform {
  name: "cloudflare" | "node";
  getDb(): Promise<DB>;
  getEnv(): Promise<AppEnv>;
  /** Optional KV for rate limits (Cloudflare only, when RATE_LIMIT_KV is bound). */
  getRateLimitKV(): Promise<KVLike | null>;
  /** Edge cache (Cloudflare Cache API). null on Node. */
  getEdgeCache(): Cache | null;
  /** Local disk blob store (Node/Docker only). */
  getLocalDisk(): Promise<BlobStore | null>;
  waitUntil(p: Promise<unknown>): void;
}
