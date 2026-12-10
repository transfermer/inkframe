import "server-only";
import { count } from "drizzle-orm";
import { getDb } from "../db";
import { users } from "../db/schema";

export async function hasAnyUser() {
  const db = await getDb();
  const r = await db.select({ n: count() }).from(users).get();
  return (r?.n ?? 0) > 0;
}
