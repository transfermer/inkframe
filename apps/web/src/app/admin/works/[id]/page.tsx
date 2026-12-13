import tx from "@locale/app/admin/works/[id]/page";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Top } from "@/components/admin/top";
import { WorkEditor } from "@/components/admin/work-editor";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { works } from "@/server/db/schema";
import { toPublicWork } from "@/server/works";

export default async function EditWork({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUserPage();
  if (!can(user.role, "works.manage")) return <div className="adm-body"><div className="err">{tx.permissionDenied}</div></div>;
  const raw = (await params).id;
  let initial = null;
  if (raw !== "new") {
    const id = Number(raw);
    if (!Number.isInteger(id)) notFound();
    const db = await getDb();
    const w = await db.select().from(works).where(eq(works.id, id)).get();
    if (!w) notFound();
    initial = toPublicWork(w);
  }
  return (
    <>
      <Top crumb={<><a href="/admin/works">{t.admin.nav.works}</a> / {initial ? initial.title : tx.new}</>}>
        {initial?.status === "published" ? <a className="mono" href={`/works/${initial.slug}`} target="_blank" rel="noreferrer">{tx.site}</a> : null}
      </Top>
      <div className="adm-body">
        <WorkEditor initial={initial} />
      </div>
    </>
  );
}
