import { ContentEditor } from "@/components/admin/content-editor";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { ogContext } from "@/server/og-context";
import { getDb } from "@/server/db";
import { categories } from "@/server/db/schema";

export default async function NewPost() {
  const user = await requireUserPage();
  const db = await getDb();
  const og = await ogContext(user.role);
  const cats = await db.select({ id: categories.id, name: categories.name, parentId: categories.parentId }).from(categories).orderBy(categories.sort, categories.name).all();
  return (
    <ContentEditor
      kind="post"
      initial={{ title: "", slug: "", source: "", format: "mdx", status: "draft", visibility: "public", publishedAt: null, excerpt: null, categoryId: null, tags: [], seoTitle: null, seoDescription: null, ogImage: null, cover: null }}
      categories={cats}
      revisions={[]}
      canPublish={can(user.role, "post.publish.own")}
      canDelete={false}
      og={og}
    />
  );
}
