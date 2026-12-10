import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import type { AppEnv, DB, KVLike, Platform } from "./types";

type CfEnv = AppEnv & { DB: D1Database; RATE_LIMIT_KV?: KVNamespace };

const dbCache = new WeakMap<object, DB>();

async function env(): Promise<CfEnv> {
  const ctx = await getCloudflareContext({ async: true });
  return ctx.env as unknown as CfEnv;
}

export const platform: Platform = {
  name: "cloudflare",
  async getDb() {
    const e = await env();
    let db = dbCache.get(e.DB);
    if (!db) {
      db = drizzle(e.DB, { schema }) as unknown as DB;
      dbCache.set(e.DB, db);
    }
    return db;
  },
  async getEnv() {
    return await env();
  },
  async getRateLimitKV() {
    const e = await env();
    return (e.RATE_LIMIT_KV as unknown as KVLike) ?? null;
  },
  getEdgeCache() {
    return typeof caches !== "undefined" && "default" in caches ? (caches as unknown as { default: Cache }).default : null;
  },
  async getLocalDisk() {
    return null;
  },
  waitUntil(p) {
    try {
      getCloudflareContext().ctx.waitUntil(p);
    } catch {
      void p;
    }
  },
};
