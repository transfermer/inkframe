/** UI strings for src/components/admin/work-editor (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/work-editor";

const zh: typeof en = {
  syncGithubNow: "立即同步 GitHub",
  syncedChanged: (a: unknown, b: unknown) => `已同步 ${a}，變更 ${b}`,
  workPublished: "已發布作品",
  draftSaved: "已儲存草稿",
  title: "標題",
  slug: "網址代稱",
  generatedFromTitle: "（依標題自動產生）",
  oneLineSummary: "一句話簡介",
  descriptionBlankLinesSeparate: "說明（段落以空行分隔，支援連結）",
  tagsCommaSeparated: "標籤（逗號分隔）",
  links: "連結",
  nameDemo: "名稱（Demo）",
  remove: "移除",
  addLink: "+ 新增連結",
  publish: "發布",
  switchDraft: "轉為草稿",
  saveDraft: "儲存草稿",
  update: "更新 →",
  publish2: "發布 →",
  delete: "刪除",
  moveTrash: "移至回收桶？",
  year: "年份",
  order: "排序",
  featuredShownFirst: "精選（排在最前）",
  cover: "封面",
  mHttps: "/m/… 或 https://",
  choose: "選擇",
  syncsOnceRightAfter: "綁定後立即同步一次，之後由排程更新。未設定 GITHUB_SYNC_TOKEN 時使用公開 API（每小時 60 次）。",
};

export default zh;
