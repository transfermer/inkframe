/**
 * Sample content for INKFRAME.
 *   pnpm seed --sql seed.sql              → SQL file for `wrangler d1 execute DB --local --file seed.sql`
 *   pnpm seed --sqlite ./data/inkframe.db → apply directly to a SQLite file (Docker / next start)
 * Content is compiled with the same isomorphic pipeline the editor uses in the browser.
 */
import { writeFileSync } from "node:fs";
import { compileContent, type SourceType } from "../src/lib/mdx/compile";

const DAY = 86_400_000;
const now = Date.now();

const categories = [
  { id: 1, name: "技術", slug: "tech", parentId: null as number | null, sort: 0 },
  { id: 2, name: "架構", slug: "architecture", parentId: 1, sort: 0 },
  { id: 3, name: "設計", slug: "design", parentId: null, sort: 1 },
];
const tags = [
  { id: 1, name: "Next.js", slug: "nextjs" },
  { id: 2, name: "Cloudflare", slug: "cloudflare" },
  { id: 3, name: "設計", slug: "設計" },
  { id: 4, name: "搜尋", slug: "搜尋" },
  { id: 5, name: "SQLite", slug: "sqlite" },
];

const posts: { slug: string; title: string; category: number; tags: number[]; daysAgo: number; source: string; format: "mdx" | "md" }[] = [
  {
    slug: "workers-free-cms",
    title: "在 Workers 免費版上跑一個 CMS：10 ms 的設計取捨",
    category: 2,
    tags: [1, 2],
    daysAgo: 2,
    format: "mdx",
    source: `免費版每次請求只有 10 ms CPU。這個限制決定了整個系統的形狀：凡是能在瀏覽器完成的工作，就不交給伺服器。

## 把重活搬到前端

圖片在上傳前先於瀏覽器壓縮為 WebP，同時讀出 Exif；Markdown 與 MDX 也在儲存時由編輯器編譯成 HAST，伺服器只負責驗證與寫入。

\`\`\`ts title="server action"
export async function savePost(input: PostInput) {
  'use server'
  await requireRole('editor')
  await db.insert(posts).values(input)
  revalidatePath(\`/posts/\${input.slug}\`)
}
\`\`\`

<Note>公開頁面只在內容變更時重新生成，其餘時間與靜態頁面無異。</Note>

## 快取只在內容變更時失效

所有公開頁面都是 ISR：第一次請求時產生，之後從 KV 讀取；只有 Server Action 呼叫 \`revalidatePath\` 才會讓它失效。

<Callout title="為什麼不用時間型 revalidate？">時間型重新驗證會在沒有任何變更時也消耗 CPU 與 KV 寫入額度。</Callout>

<GitHubRepo repo="opennextjs/opennextjs-cloudflare" description="Next.js 的 Cloudflare 轉接器" language="TypeScript" />
`,
  },
  {
    slug: "twelve-column-grid",
    title: "國際主義排版的十二欄網格",
    category: 3,
    tags: [3],
    daysAgo: 13,
    format: "mdx",
    source: `為什麼內容站點應該回到網格、字級與留白。

## 網格是一種承諾

十二欄可以被 2、3、4、6 整除，讓側欄、正文與圖片都能對齊同一套節奏。

- 正文佔 7 欄，讓中文每行約 36–40 字
- 側欄 2 欄放日期與分類
- 粗黑線（2px）分隔區塊，取代陰影與圓角

> 形式追隨內容，而不是追隨潮流。
`,
  },
  {
    slug: "cjk-search-segmenter",
    title: "中文全文搜尋：Intl.Segmenter 加程式術語詞典",
    category: 2,
    tags: [4, 5],
    daysAgo: 26,
    format: "md",
    source: `在 D1 FTS5 上做中文與 camelCase 的混合索引。

## 分詞在儲存時完成

\`Intl.Segmenter\` 在瀏覽器內把中文切成詞，再把 \`getServerSideProps\` 這類術語拆成 \`get server side props\`，一起寫進索引欄位。

| 輸入 | 索引詞 |
| --- | --- |
| 內容管理系統 | 內容 管理 系統 |
| revalidateTag | revalidate tag |

這是 Phase 2 的功能，這篇先記錄設計。
`,
  },
];

const pages = [
  {
    slug: "about",
    title: "關於",
    type: "mdx" as const,
    source: `INKFRAME 是一個可以完全跑在 Cloudflare Workers 免費額度上的內容管理系統。

<Callout title="技術棧">Next.js 16 · OpenNext · D1 · KV · Passkeys</Callout>
`,
  },
];

const q = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return `'${String(v).replace(/'/g, "''")}'`;
};
const ins = (table: string, row: Record<string, unknown>) =>
  `INSERT OR REPLACE INTO ${table} (${Object.keys(row).map((k) => `"${k}"`).join(", ")}) VALUES (${Object.values(row).map(q).join(", ")});`;

async function main() {
  const args = process.argv.slice(2);
  const sqlOut = args.includes("--sql") ? args[args.indexOf("--sql") + 1] : null;
  const sqlitePath = args.includes("--sqlite") ? args[args.indexOf("--sqlite") + 1] : null;
  if (!sqlOut && !sqlitePath) {
    console.error("usage: seed --sql <file> | --sqlite <db file>");
    process.exit(1);
  }
  const stmts: string[] = [];
  for (const c of categories) stmts.push(ins("categories", { id: c.id, name: c.name, slug: c.slug, parent_id: c.parentId, sort: c.sort, description: null }));
  for (const t of tags) stmts.push(ins("tags", t));
  let id = 1;
  for (const p of posts) {
    const compiled = await compileContent(p.source, p.format as SourceType);
    const at = now - p.daysAgo * DAY;
    const hast = JSON.stringify(compiled.hast);
    stmts.push(
      ins("posts", {
        id, title: p.title, slug: p.slug, excerpt: compiled.excerpt, source: p.source, hast, status: "published", visibility: "public",
        published_at: at, created_at: at, updated_at: at, format: p.format, category_id: p.category, reading_minutes: compiled.readingMinutes,
        seo_description: compiled.excerpt,
      }),
    );
    stmts.push(ins("post_revisions", { entity_type: "post", entity_id: id, version: 1, title: p.title, source: p.source, hast, kind: "publish", note: "範例內容", created_at: at }));
    for (const t of p.tags) stmts.push(ins("post_tags", { post_id: id, tag_id: t }));
    id++;
  }
  let pid = 1;
  for (const p of pages) {
    const compiled = await compileContent(p.source, p.type);
    stmts.push(
      ins("pages", {
        id: pid++, title: p.title, slug: p.slug, type: p.type, source: p.source, hast: JSON.stringify(compiled.hast), status: "published", visibility: "public",
        published_at: now, created_at: now, updated_at: now, show_in_nav: 1, nav_order: 99, excerpt: compiled.excerpt,
      }),
    );
  }
  stmts.push(ins("settings", { key: "site", value: JSON.stringify({ issue: "No. 042" }), updated_at: now }));

  if (sqlOut) {
    writeFileSync(sqlOut, stmts.join("\n") + "\n");
    console.log(`wrote ${stmts.length} statements → ${sqlOut}`);
  }
  if (sqlitePath) {
    const { default: Database } = await import("better-sqlite3");
    const { drizzle } = await import("drizzle-orm/better-sqlite3");
    const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
    const path = await import("node:path");
    const db = new Database(sqlitePath);
    migrate(drizzle(db), { migrationsFolder: path.resolve(import.meta.dirname, "../../../migrations") });
    db.exec("BEGIN");
    for (const s of stmts) db.exec(s);
    db.exec("COMMIT");
    console.log(`seeded ${sqlitePath}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
