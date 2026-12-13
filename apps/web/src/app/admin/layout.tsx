import tx from "@locale/app/admin/layout";
import { sql } from "drizzle-orm";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/nav";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";

export const metadata: Metadata = { title: tx.admin, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Thin server shell: one session lookup + one count query, everything else is client UI. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireUserPage();
  const db = await getDb();
  const counts = (await db.get<{ posts: number; pages: number; media: number; pending: number; unread: number; works: number; links: number; down: number; trash: number; subscribers: number }>(
    sql`SELECT (SELECT count(*) FROM posts WHERE deleted_at IS NULL) AS posts, (SELECT count(*) FROM pages WHERE deleted_at IS NULL) AS pages, (SELECT count(*) FROM media) AS media,
        (SELECT count(*) FROM comments WHERE status = 'pending') AS pending,
        (SELECT count(*) FROM notifications WHERE user_id = ${user.id} AND read_at IS NULL) AS unread,
        (SELECT count(*) FROM works) AS works, (SELECT count(*) FROM friend_links) AS links,
        (SELECT count(*) FROM friend_links WHERE status = 'down' AND hidden = 0) AS down, (SELECT count(*) FROM trash) AS trash,
        (SELECT count(*) FROM subscribers WHERE status = 'confirmed') AS subscribers`,
  )) ?? { posts: 0, pages: 0, media: 0, pending: 0, unread: 0, works: 0, links: 0, down: 0, trash: 0, subscribers: 0 };
  return (
    <div className="adm">
      <AdminNav
        counts={counts}
        user={{ name: user.name, role: user.role }}
        perms={{
          users: can(user.role, "users.manage"), settings: can(user.role, "settings.manage"), comments: can(user.role, "comments.moderate"),
          security: can(user.role, "security.manage"), links: can(user.role, "links.manage"), works: can(user.role, "works.manage"),
          photos: can(user.role, "photos.manage"), audit: can(user.role, "audit.view"), subscribers: can(user.role, "subscribers.manage"),
          analytics: can(user.role, "analytics.view"), diagnostics: can(user.role, "diagnostics.view"), backup: can(user.role, "backup.manage"),
        }}
      />
      <div className="adm-main">{children}</div>
    </div>
  );
}
