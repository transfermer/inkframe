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

/**
 * Phase 3b: optional email to the site owner about pending comments (設定 notify.emailOwner,
 * off by default). Sent in the background (waitUntil) so comment submission never waits on
 * Resend; counts toward the same daily cap as subscriptions. WebPush remains a future channel.
 */
const ownerEmail: NotificationChannel = {
  name: "owner-email",
  async send(batch) {
    const pending = batch.filter((n) => n.kind === "comment_pending");
    if (!pending.length) return;
    const [{ getSettings }, { getEnv, platform }, mail] = await Promise.all([import("./settings"), import("./db"), import("./mail")]);
    const [settings, env] = await Promise.all([getSettings(), getEnv()]);
    const cfg = mail.mailConfig(env);
    if (!cfg || !settings.notify.emailOwner || !settings.notify.ownerEmail) return;
    // one mail per comment, not per moderator (the in-site channel fans out per user)
    const seen = new Set<string>();
    const items = pending.filter((n) => (seen.has(n.title + n.body) ? false : (seen.add(n.title + n.body), true)));
    platform.waitUntil(
      (async () => {
        const q = await mail.quota(settings);
        if (q.left <= 0) return;
        const base = (settings.site.url || env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
        const r = await mail.sendMails(cfg, env, [mail.ownerCommentMail(settings.site.title, base, settings.notify.ownerEmail, items)]);
        if (!r.ok) console.error("[notify:owner-email]", r.status, r.error);
      })(),
    );
  },
};

const CHANNELS: NotificationChannel[] = [inSite, ownerEmail];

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
