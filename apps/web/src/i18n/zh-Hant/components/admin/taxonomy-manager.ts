/** UI strings for src/components/admin/taxonomy-manager (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/taxonomy-manager";

const zh: typeof en = {
  failed: "失敗",
  categoriesTree: "分類（樹狀）",
  name: "名稱",
  slug: "代稱",
  posts: "文章",
  edit: "編輯",
  delete: "刪除",
  deleteCategoryItsPosts: (a: unknown) => `刪除分類「${a}」？文章會變成未分類（可從回收桶還原）。`,
  noCategoriesYet: "尚無分類",
  edit2: (a: unknown) => `編輯：${a}`,
  newCategory: "新增分類",
  slugUrl: "代稱（網址）",
  leaveEmptyGenerate: "留空自動產生",
  parentCategory: "上層分類",
  noneTopLevel: "（無，頂層）",
  description: "描述",
  order: "排序",
  save: "儲存",
  cancel: "取消",
  tags: "標籤",
  newTagName: "新標籤名稱",
  add: "+ 新增",
  rename: "改名",
  renameTag: "重新命名標籤",
  deleteTagRestorableFrom: (a: unknown) => `刪除標籤「${a}」？（可從回收桶還原）`,
  noTagsYet: "尚無標籤",
};

export default zh;
