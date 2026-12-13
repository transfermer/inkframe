import tx from "@locale/app/admin/preview/[kind]/[id]/page";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { canOn } from "@/lib/rbac";
import { RenderHast } from "@/lib/mdx/render";
import { BlocksView } from "@/components/blocks/view";
import { parseDoc } from "@/lib/blocks/types";
import { loadBlocksData } from "@/server/blocks";
import { getSettings } from "@/server/settings";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { pages, posts } from "@/server/db/schema";

/** Draft preview (signed-in only, never cached). */
export default async function Preview({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await requireUserPage();
  const { kind, id } = await params;
  const db = await getDb();
  const row =
    kind === "post" ? await db.select().from(posts).where(eq(posts.id, Number(id))).get()
    : kind === "page" ? await db.select().from(pages).where(eq(pages.id, Number(id))).get()
    : undefined;
  if (!row) notFound();
  if (kind === "post" && !canOn(user, "edit", row.authorId)) notFound();
  if (kind === "page" && "type" in row && row.type === "blocks") {
    const doc = parseDoc(row.source);
    const [data, settings] = await Promise.all([loadBlocksData(doc), getSettings()]);
    return (
      <div style={{ gridColumn: "1 / -1" }}>
        <div className="top"><span className="crumb">{tx.previewNotPubliclyCached(row.status === "published" ? tx.published : tx.draft)}</span><a className="btn sm" href={`/admin/pages/${id}`}>{tx.backEditor}</a></div>
        <main className="wrap blk-page"><BlocksView doc={doc} data={data} tz={settings.site.timezone} /></main>
      </div>
    );
  }
  return (
    <div style={{ gridColumn: "1 / -1" }}>
      <div className="top"><span className="crumb">{tx.previewNotPubliclyCached(row.status === "published" ? tx.published : tx.draft)}</span><a className="btn sm" href={`/admin/${kind}s/${id}`}>{tx.backEditor}</a></div>
      <main className="wrap">
        <header className="art-h g12"><div className="meta" /><h1>{row.title}</h1>{row.excerpt ? <p className="lede">{row.excerpt}</p> : null}</header>
        <div className="art-b g12"><aside /><div className="prose"><RenderHast hast={row.hast} /></div></div>
      </main>
    </div>
  );
}
