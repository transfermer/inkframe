import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { ROLE_PERMISSIONS, type Role } from "@/lib/rbac";
import { getDb } from "./db";
import { notifications, users } from "./db/schema";

/**
 * Notification fan-out. Phase 2 ships ONE channel: the in-site notification center
 * (rows in `notifications`). Email / WebPush are future channels: implement
 * NotificationChannel and add it to CHANNELS — callers do not change.
 */
export type NotificationKind = "comment_pending" | "comment_reply" | "moderation_result" | "link_down" | "link_up" | "system";
export type OutgoingNotification = { userId: string; kind: NotificationKind; title: string; body?: string | null; link?: string | null };

export interface NotificationChannel {
  readonly name: string;
  send(batch: OutgoingNotification[]): Promise<void>;
}

const inSite: NotificationChannel = {
  name: "in-site",
  async send(batch) {
    if (!batch.length) return;
    const db = await getDb();
    const now = Date.now();
    await db.insert(notifications).values(batch.map((n) => ({ userId: n.userId, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 500) ?? null, link: n.link?.slice(0, 300) ?? null, createdAt: now })));
  },
};

/** Stubs (disabled this phase): emailChannel, webPushChannel. */
const CHANNELS: NotificationChannel[] = [inSite];

export async function notify(batch: OutgoingNotification[]) {
  for (const ch of CHANNELS) {
    try {
      await ch.send(batch);
    } catch (e) {
      console.error(`[notify:${ch.name}]`, e);
    }
  }
}

/** Active users whose role carries comments.moderate. */
export async function moderatorIds(): Promise<string[]> {
  const roles = (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => ROLE_PERMISSIONS[r].includes("comments.moderate"));
  const db = await getDb();
  const rows = await db.select({ id: users.id }).from(users).where(and(inArray(users.role, roles), eq(users.status, "active"))).limit(50).all();
  return rows.map((r) => r.id);
}
