import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import { notifications } from "./db/schema";

/** Unread first, then newest. */
export async function listNotifications(userId: string, limit = 100) {
  const db = await getDb();
  return db
    .select({ id: notifications.id, kind: notifications.kind, title: notifications.title, body: notifications.body, link: notifications.link, readAt: notifications.readAt, createdAt: notifications.createdAt })
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(sql`${notifications.readAt} IS NOT NULL`, desc(notifications.id))
    .limit(limit)
    .all();
}
