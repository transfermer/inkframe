/** UI strings for src/components/search/panel (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/search/panel";

const zh: typeof en = {
  search: "搜尋",
  loading: "載入中⋯",
  posts: "文章",
  pages: "頁面",
  works: "作品",
  couldntLoadSearchIndex: "無法載入搜尋索引",
  searchPostsTagsCode: "搜尋文章、標籤、程式碼關鍵字⋯",
  posts2: "篇",
  noResults: (a: unknown) => `找不到「${a}」的相關內容。`,
  selectEnterOpenEsc: "↑↓ 選擇 · Enter 開啟 · Esc 關閉 · 支援中文、C++ / .NET / camelCase / snake_case",
};

export default zh;
