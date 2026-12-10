import { ContentEditor } from "@/components/admin/content-editor";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";

export default async function NewPage() {
  const user = await requireUserPage();
  if (!can(user.role, "page.manage")) return <div className="adm-body"><div className="err">權限不足</div></div>;
  return (
    <ContentEditor
      kind="page"
      initial={{ title: "", slug: "", source: "", format: "mdx", status: "draft", visibility: "public", publishedAt: null, excerpt: null, seoTitle: null, seoDescription: null, ogImage: null, showInNav: false, navOrder: 0 }}
      revisions={[]}
      canPublish
      canDelete={false}
    />
  );
}
