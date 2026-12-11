"use server";

import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { requireAnyUser } from "../auth/session";
import { getDb } from "../db";
import { notifications } from "../db/schema";
import { act } from "./_util";

/** ids = undefined → mark all of mine read. */
export async function markNotificationsRead(ids?: number[]) {
  return act(async () => {
    const me = await requireAnyUser();
    const db = await getDb();
    const now = Date.now();
    const where = ids?.length
      ? and(eq(notifications.userId, me.id), inArray(notifications.id, ids.slice(0, 500)), isNull(notifications.readAt))
      : and(eq(notifications.userId, me.id), isNull(notifications.readAt));
    const r = await db.update(notifications).set({ readAt: now }).where(where).returning({ id: notifications.id }).all();
    return { marked: r.length };
  });
}

export async function deleteReadNotifications() {
  return act(async () => {
    const me = await requireAnyUser();
    const db = await getDb();
    await db.delete(notifications).where(and(eq(notifications.userId, me.id), isNotNull(notifications.readAt)));
    return null;
  });
}
