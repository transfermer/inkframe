import tx from "@locale/app/admin/pages/[id]/page";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/content-editor";
import { PageBuilderLoader } from "@/components/admin/page-builder-loader";
import { builderOptions } from "@/server/builder-options";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { listRevisionsFor } from "@/server/content";
import { getDb } from "@/server/db";
import { pages } from "@/server/db/schema";

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUserPage();
  if (!can(user.role, "page.manage")) return <div className="adm-body"><div className="err">{tx.permissionDenied}</div></div>;
  const id = Number((await params).id);
  const db = await getDb();
  const p = Number.isInteger(id) ? await db.select().from(pages).where(eq(pages.id, id)).get() : undefined;
  if (!p) notFound();
  if (p.deletedAt) return <div className="adm-body"><div className="err">{tx.pageHasBeenMoved}</div><p style={{ marginTop: 12 }}><a className="btn sm" href="/admin/trash">{tx.restoreFromTrash}</a></p></div>;
  const revs = await listRevisionsFor("page", id);
  if (p.type === "blocks") {
    const { options, tz } = await builderOptions();
    return (
      <PageBuilderLoader
        initial={{ id: p.id, title: p.title, slug: p.slug, source: p.source, status: p.status, visibility: p.visibility, excerpt: p.excerpt, seoTitle: p.seoTitle, seoDescription: p.seoDescription, ogImage: p.ogImage, showInNav: p.showInNav, navOrder: p.navOrder, updatedAt: p.updatedAt }}
        revisions={revs}
        options={options}
        tz={tz}
      />
    );
  }
  return (
    <ContentEditor
      kind="page"
      initial={{
        id: p.id, title: p.title, slug: p.slug, source: p.source, format: p.type, status: p.status, visibility: p.visibility, publishedAt: p.publishedAt,
        excerpt: p.excerpt, seoTitle: p.seoTitle, seoDescription: p.seoDescription, ogImage: p.ogImage, showInNav: p.showInNav, navOrder: p.navOrder, updatedAt: p.updatedAt,
      }}
      revisions={revs}
      canPublish
      canDelete
    />
  );
}
