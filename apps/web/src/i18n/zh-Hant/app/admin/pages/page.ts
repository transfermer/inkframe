/** UI strings for src/app/admin/pages/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/admin/pages/page";

const zh: typeof en = {
  permissionDeniedManagingPages: "權限不足：頁面管理需要「編輯」以上角色。",
  blockPage: "＋ 區塊頁面",
  pagesSupportMdxMarkdown: "頁面支援 MDX / Markdown / 原始 HTML，或用區塊編輯器拖放組合（blocks）。刪除的頁面會先移到回收桶。",
  title: "標題",
  type: "類型",
  status: "狀態",
  navigation: "導覽列",
  updated: "更新",
  blocks: "區塊",
  yes: (a: unknown) => `是 · ${a}`,
  noPagesYet: "還沒有頁面",
};

export default zh;
