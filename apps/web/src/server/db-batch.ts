import "server-only";
import type { SQL } from "drizzle-orm";
import { getDb, getEnv, platform } from "./db";

type D1Stmt = { bind(...v: unknown[]): D1Stmt };
type D1Like = { prepare(q: string): D1Stmt; batch(s: D1Stmt[]): Promise<{ meta?: { changes?: number } }[]> };

/**
 * Run statements as ONE D1 batch (one round-trip, one implicit transaction) on Cloudflare, or
 * sequentially on SQLite (Node). Uses the raw D1 binding: drizzle's batch() only accepts query
 * builders, not raw sql`` objects. Returns the number of changed rows per statement.
 */
export async function runBatch(stmts: SQL[]): Promise<number[]> {
  if (!stmts.length) return [];
  const db = await getDb();
  if (platform.name === "cloudflare") {
    const env = (await getEnv()) as unknown as { DB: D1Like };
    const dialect = (db as unknown as { dialect: { sqlToQuery(s: SQL): { sql: string; params: unknown[] } } }).dialect;
    const prepared = stmts.map((s) => {
      const q = dialect.sqlToQuery(s);
      const params = q.params.map((v) => (v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v));
      return env.DB.prepare(q.sql).bind(...params);
    });
    const res = await env.DB.batch(prepared);
    return res.map((r) => Number(r?.meta?.changes) || 0);
  }
  const out: number[] = [];
  for (const s of stmts) {
    const r = (await db.run(s)) as unknown as { changes?: number };
    out.push(Number(r?.changes) || 0);
  }
  return out;
}
