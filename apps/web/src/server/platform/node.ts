import "server-only";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import * as schema from "../db/schema";
import type { AppEnv, BlobStore, DB, Platform } from "./types";

const g = globalThis as unknown as { __inkframeDb?: DB };

function openDb(): DB {
  if (g.__inkframeDb) return g.__inkframeDb;
  const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "inkframe.db");
  mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  const migrationsFolder = process.env.MIGRATIONS_DIR || findMigrations();
  if (process.env.INKFRAME_AUTO_MIGRATE !== "0" && migrationsFolder) migrate(db, { migrationsFolder });
  g.__inkframeDb = db as unknown as DB;
  return g.__inkframeDb;
}

function findMigrations(): string | null {
  for (const p of ["migrations", "../migrations", "../../migrations"]) {
    const abs = path.resolve(process.cwd(), p);
    if (existsSync(path.join(abs, "meta", "_journal.json"))) return abs;
  }
  return null;
}

function diskStore(): BlobStore {
  const root = process.env.LOCAL_STORAGE_DIR || path.join(process.cwd(), "data", "uploads");
  const resolve = (key: string) => {
    const p = path.resolve(root, key);
    if (!p.startsWith(path.resolve(root) + path.sep)) throw new Error("bad key");
    return p;
  };
  return {
    async put(key, data, mime) {
      const p = resolve(key);
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.writeFile(p, data);
      await fs.writeFile(p + ".mime", mime);
    },
    async get(key) {
      const p = resolve(key);
      try {
        const [data, mime] = await Promise.all([fs.readFile(p), fs.readFile(p + ".mime", "utf8").catch(() => "application/octet-stream")]);
        return { data: new Uint8Array(data), mime };
      } catch {
        return null;
      }
    },
    async delete(key) {
      const p = resolve(key);
      await fs.rm(p, { force: true });
      await fs.rm(p + ".mime", { force: true });
    },
  };
}

export const platform: Platform = {
  name: "node",
  async getDb() {
    return openDb();
  },
  async getEnv() {
    return process.env as AppEnv;
  },
  async getRateLimitKV() {
    return null;
  },
  getEdgeCache() {
    return null;
  },
  async getLocalDisk() {
    return diskStore();
  },
  waitUntil(p) {
    p.catch((e) => console.error("[waitUntil]", e));
  },
};
