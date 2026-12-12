import { ContentEditor } from "@/components/admin/content-editor";
import { PageBuilderLoader } from "@/components/admin/page-builder-loader";
import { builderOptions } from "@/server/builder-options";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";

export default async function NewPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const user = await requireUserPage();
  if (!can(user.role, "page.manage")) return <div className="adm-body"><div className="err">權限不足</div></div>;
  if ((await searchParams).type === "blocks") {
    const { options, tz } = await builderOptions();
    const starter = JSON.stringify({
      v: 1,
      blocks: [
        { id: "hero1", type: "hero", props: { kicker: "ABOUT", title: "新的區塊頁面", subtitle: "用左側的區塊組合這一頁。", image: "" } },
        { id: "text1", type: "richtext", props: { source: "在這裡輸入文字。", hast: null } },
      ],
    });
    return (
      <PageBuilderLoader
        initial={{ title: "", slug: "", source: starter, status: "draft", visibility: "public", excerpt: null, seoTitle: null, seoDescription: null, ogImage: null, showInNav: false, navOrder: 0 }}
        revisions={[]}
        options={options}
        tz={tz}
      />
    );
  }
  return (
    <ContentEditor
      kind="page"
      initial={{ title: "", slug: "", source: "", format: "mdx", status: "draft", visibility: "public", publishedAt: null, excerpt: null, seoTitle: null, seoDescription: null, ogImage: null, showInNav: false, navOrder: 0 }}
      revisions={[]}
      canPublish
      canDelete
    />
  );
}
