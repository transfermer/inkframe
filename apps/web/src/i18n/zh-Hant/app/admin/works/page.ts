/** UI strings for src/app/admin/works/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/admin/works/page";

const zh: typeof en = {
  permissionDenied: "權限不足。",
  newWork: "新增作品",
  worksLinkedGithubRepo: (a: unknown) => `綁定 GitHub repo 的作品會由排程每 ${a} 小時同步 stars / forks / 描述 / 語言 / topics / 最後推送（條件式請求，數值改變才重新生成頁面）。`,
  work: "作品",
  status: "狀態",
  sync: "同步",
  updated: "更新",
  published: "已發布",
  draft: "草稿",
  waitingSync: "等待同步",
  noWorksYet: "還沒有作品。",
};

export default zh;
