import tx from "@locale/app/admin/posts/[id]/page";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/content-editor";
import { can, canOn } from "@/lib/rbac";
import { pathViews } from "@/server/analytics";
import { getSettings } from "@/server/settings";
import { requireUserPage } from "@/server/auth/session";
import { ogContext } from "@/server/og-context";
import { listRevisionsFor } from "@/server/content";
import { getDb } from "@/server/db";
import { categories, posts, postTags, tags } from "@/server/db/schema";

export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUserPage();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const db = await getDb();
  const post = await db.select().from(posts).where(eq(posts.id, id)).get();
  if (!post) notFound();
  if (post.deletedAt) return <div className="adm-body"><div className="err">{tx.postHasBeenMoved}</div><p style={{ marginTop: 12 }}><a className="btn sm" href="/admin/trash">{tx.restoreFromTrash}</a></p></div>;
  if (!canOn(user, "edit", post.authorId)) {
    return <div className="adm-body"><div className="err">{tx.dontHavePermissionEdit}</div></div>;
  }
  const showViews = can(user.role, "analytics.view") && post.status === "published";
  const [cats, tagRows, revs, og, views] = await Promise.all([
    db.select({ id: categories.id, name: categories.name, parentId: categories.parentId }).from(categories).orderBy(categories.sort, categories.name).all(),
    db.select({ name: tags.name }).from(postTags).innerJoin(tags, eq(tags.id, postTags.tagId)).where(eq(postTags.postId, id)).all(),
    listRevisionsFor("post", id),
    ogContext(user.role),
    showViews ? getSettings().then((s) => pathViews(`/posts/${post.slug}`, s.site.timezone)) : Promise.resolve(null),
  ]);
  return (
    <ContentEditor
      kind="post"
      initial={{
        id: post.id, title: post.title, slug: post.slug, source: post.source, format: post.format, status: post.status, visibility: post.visibility,
        publishedAt: post.publishedAt, excerpt: post.excerpt, categoryId: post.categoryId, tags: tagRows.map((x) => x.name),
        seoTitle: post.seoTitle, seoDescription: post.seoDescription, ogImage: post.ogImage, cover: post.cover, updatedAt: post.updatedAt,
        commentsEnabled: post.commentsEnabled, ogAuto: post.ogAuto, ogAutoKey: post.ogAutoKey,
      }}
      categories={cats}
      revisions={revs}
      canPublish={canOn(user, "publish", post.authorId)}
      canDelete={canOn(user, "delete", post.authorId)}
      og={og}
      views={views}
    />
  );
}
