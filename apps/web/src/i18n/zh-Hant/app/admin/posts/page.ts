/** UI strings for src/app/admin/posts/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/admin/posts/page";

const zh: typeof en = {
  all: (a: unknown) => `${a} / 全部`,
  all2: "全部",
  category: "分類",
  allCategories: "所有分類",
  tag: "標籤",
  allTags: "所有標籤",
  searchTitles: "搜尋標題",
  filter: "篩選",
  selectAll: "全選",
  title: "標題",
  status: "狀態",
  categoryTags: "分類 / 標籤",
  author: "作者",
  updated: "更新",
  select: (a: unknown) => `選取 ${a}`,
  noMatchingPosts: "沒有符合條件的文章",
  previous: "← 上一頁",
  next: "下一頁 →",
};

export default zh;
