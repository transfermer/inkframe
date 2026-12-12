/**
 * Page builder ("blocks" pages). Isomorphic: used by the admin editor (browser), the server
 * validator (src/server/blocks.ts) and the static renderer (components/blocks/view.tsx).
 *
 * Stored as JSON in pages.source with pages.type = "blocks" (pages.hast stays NULL):
 *   { "v": 1, "blocks": [ { "id", "type", "props", "columns"? } ] }
 * `columns` only on type "columns" (one nesting level: no columns inside columns).
 * Rich-text blocks carry their Markdown/MDX in props.source and the browser-compiled,
 * server-re-sanitized HAST JSON in props.hast, so rendering never parses Markdown on the Worker.
 */

export const BLOCK_TYPES = ["hero", "richtext", "image", "photos", "works", "posts", "links", "cta", "columns", "spacer", "embed"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export type HeroProps = { kicker: string; title: string; subtitle: string; image: string };
export type RichTextProps = { source: string; hast: string | null };
export type ImageProps = { src: string; alt: string; caption: string; href: string; width: "full" | "wide" | "narrow" };
export type PhotosProps = { title: string; album: string; limit: number };
export type WorksProps = { title: string; limit: number; featuredOnly: boolean };
export type PostsProps = { title: string; category: string; tag: string; count: number };
export type LinksProps = { title: string; group: string };
export type CtaProps = { title: string; text: string; label: string; href: string; dark: boolean };
export type ColumnsProps = { count: 2 | 3; ratio: "equal" | "wide-left" | "wide-right" };
export type SpacerProps = { size: number; line: boolean };
export type EmbedProps = { url: string; src: string; title: string; ratio: "16:9" | "4:3" | "1:1" };

export type PropsOf = {
  hero: HeroProps; richtext: RichTextProps; image: ImageProps; photos: PhotosProps; works: WorksProps; posts: PostsProps;
  links: LinksProps; cta: CtaProps; columns: ColumnsProps; spacer: SpacerProps; embed: EmbedProps;
};

export type Block<T extends BlockType = BlockType> = T extends BlockType
  ? { id: string; type: T; props: PropsOf[T]; columns?: Block[][] }
  : never;
export type BlocksDoc = { v: 1; blocks: Block[] };

export const MAX_BLOCKS = 120;

export const BLOCK_META: Record<BlockType, { label: string; hint: string }> = {
  hero: { label: "Hero 主視覺", hint: "大標題、副標與可選圖片" },
  richtext: { label: "文字（Markdown / MDX）", hint: "支援 MDX 元件，如 <Note>" },
  image: { label: "圖片", hint: "單張圖片與說明" },
  photos: { label: "相簿 / 圖庫", hint: "顯示某個相簿的相片" },
  works: { label: "作品格", hint: "作品集卡片" },
  posts: { label: "文章列表", hint: "依分類、標籤、數量" },
  links: { label: "友鏈", hint: "友情連結（可指定分組）" },
  cta: { label: "CTA / 按鈕", hint: "標題、說明與按鈕" },
  columns: { label: "多欄", hint: "2–3 欄，欄內可放區塊" },
  spacer: { label: "間距", hint: "空白或分隔線" },
  embed: { label: "嵌入", hint: "YouTube / Vimeo / CodePen / Spotify / Figma" },
};

export function defaultProps<T extends BlockType>(type: T): PropsOf[T] {
  const d: PropsOf = {
    hero: { kicker: "", title: "新的標題", subtitle: "", image: "" },
    richtext: { source: "在這裡輸入文字。支援 **Markdown** 與 MDX 元件。", hast: null },
    image: { src: "", alt: "", caption: "", href: "", width: "wide" },
    photos: { title: "相片", album: "", limit: 8 },
    works: { title: "作品", limit: 6, featuredOnly: false },
    posts: { title: "最新文章", category: "", tag: "", count: 5 },
    links: { title: "友鏈", group: "" },
    cta: { title: "一起合作？", text: "", label: "聯絡我", href: "/", dark: false },
    columns: { count: 2, ratio: "equal" },
    spacer: { size: 48, line: false },
    embed: { url: "", src: "", title: "嵌入內容", ratio: "16:9" },
  };
  return structuredClone(d[type]);
}

export function newBlockId() {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return "b" + Array.from(a, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

export function newBlock<T extends BlockType>(type: T): Block {
  const b = { id: newBlockId(), type, props: defaultProps(type) } as unknown as Block;
  if (type === "columns") b.columns = [[], []];
  return b;
}

/** Deep copy with fresh ids (duplicate). */
export function cloneBlock(b: Block): Block {
  return { ...structuredClone(b), id: newBlockId(), ...(b.columns ? { columns: b.columns.map((col) => col.map(cloneBlock)) } : {}) } as Block;
}

export function parseDoc(source: string | null | undefined): BlocksDoc {
  try {
    const v = JSON.parse(source ?? "") as BlocksDoc;
    if (v && Array.isArray(v.blocks)) return { v: 1, blocks: v.blocks };
  } catch {
    /* not JSON */
  }
  return { v: 1, blocks: [] };
}

export const COLUMN_TEMPLATE: Record<ColumnsProps["ratio"], Record<2 | 3, string>> = {
  equal: { 2: "1fr 1fr", 3: "1fr 1fr 1fr" },
  "wide-left": { 2: "2fr 1fr", 3: "2fr 1fr 1fr" },
  "wide-right": { 2: "1fr 2fr", 3: "1fr 1fr 2fr" },
};
