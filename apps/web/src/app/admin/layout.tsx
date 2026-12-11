import { sql } from "drizzle-orm";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/nav";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";

export const metadata: Metadata = { title: "管理後台", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Thin server shell: one session lookup + one count query, everything else is client UI. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireUserPage();
  const db = await getDb();
  const counts = (await db.get<{ posts: number; pages: number; media: number; pending: number; unread: number }>(
    sql`SELECT (SELECT count(*) FROM posts) AS posts, (SELECT count(*) FROM pages) AS pages, (SELECT count(*) FROM media) AS media,
        (SELECT count(*) FROM comments WHERE status = 'pending') AS pending,
        (SELECT count(*) FROM notifications WHERE user_id = ${user.id} AND read_at IS NULL) AS unread`,
  )) ?? { posts: 0, pages: 0, media: 0, pending: 0, unread: 0 };
  return (
    <div className="adm">
      <AdminNav counts={counts} user={{ name: user.name, role: user.role }} canUsers={can(user.role, "users.manage")} canSettings={can(user.role, "settings.manage")} canComments={can(user.role, "comments.moderate")} canSecurity={can(user.role, "security.manage")} />
      <div className="adm-main">{children}</div>
    </div>
  );
}
