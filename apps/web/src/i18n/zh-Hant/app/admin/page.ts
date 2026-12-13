/** UI strings for src/app/admin/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/app/admin/page";

const zh: typeof en = {
  goodMorning: (a: unknown) => `早安，${a}。`,
  publishedPosts: "已發布文章",
  drafts: "草稿",
  scheduled: "排程中",
  users: "使用者",
  recentlyEdited: "最近編輯",
  noPostsYet: "還沒有文章",
  system: "系統",
  runtime: "執行平台",
  mediaStorage: "媒體儲存",
  siteUrl: "網站網址",
  notSet: "（未設定）",
  cacheStrategy: "快取策略",
  isrRegeneratedOnlyWhen: "ISR · 僅內容變更時重新生成",
  githubSign: "GitHub 登入",
  configured: "已設定",
  notConfigured: "未設定",
};

export default zh;
