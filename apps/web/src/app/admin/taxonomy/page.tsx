import tx from "@locale/app/admin/taxonomy/page";
import { sql } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { TaxonomyManager } from "@/components/admin/taxonomy-manager";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";

export default async function TaxonomyPage() {
  const user = await requireUserPage();
  if (!can(user.role, "taxonomy.manage")) return <div className="adm-body"><div className="err">{tx.permissionDeniedRequiresEditor}</div></div>;
  const db = await getDb();
  const [cats, tags] = await Promise.all([
    db.all<{ id: number; name: string; slug: string; parentId: number | null; description: string | null; sort: number; count: number }>(
      sql`SELECT c.id, c.name, c.slug, c.parent_id AS parentId, c.description, c.sort, (SELECT count(*) FROM posts p WHERE p.category_id = c.id AND p.deleted_at IS NULL) AS count FROM categories c`,
    ),
    db.all<{ id: number; name: string; slug: string; count: number }>(
      sql`SELECT t.id, t.name, t.slug, (SELECT count(*) FROM post_tags pt WHERE pt.tag_id = t.id) AS count FROM tags t ORDER BY t.name`,
    ),
  ]);
  return (
    <>
      <Top crumb={t.admin.nav.taxonomy} />
      <div className="adm-body">
        <h1>{t.admin.nav.taxonomy}</h1>
        <TaxonomyManager cats={cats} tags={tags} />
      </div>
    </>
  );
}
