import tx from "@locale/app/api/me/route";
import { and, eq, isNull, sql } from "drizzle-orm";
import { destroyCurrentSession, getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { notifications } from "@/server/db/schema";
import { isStaff } from "@/lib/rbac";
import { json, sameOrigin } from "@/server/http";
import { guard } from "@/server/security";

export const dynamic = "force-dynamic";

/** Who is signed in (called by the comment island only when the if_g hint cookie exists). */
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return json({ user: null });
  const db = await getDb();
  const r = await db.select({ n: sql<number>`count(*)` }).from(notifications).where(and(eq(notifications.userId, u.id), isNull(notifications.readAt))).get();
  return json({ user: { name: u.name, avatar: u.avatarUrl, staff: isStaff(u.role), unread: r?.n ?? 0 } });
}

/** Sign out from the reader side. */
export async function DELETE(req: Request) {
  const g = await guard("/api/me");
  if (!g.ok) return json({ error: tx.blocked }, 403);
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  await destroyCurrentSession();
  return json({ ok: true });
}
