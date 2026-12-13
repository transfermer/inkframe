/** UI strings for src/app/admin/comments/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/admin/comments/page";

const zh: typeof en = {
  permissionDenied: "權限不足。",
  pending: (a: unknown) => `待審核 ${a}`,
  approved: (a: unknown) => `已核准 ${a}`,
  spam: (a: unknown) => `垃圾 ${a}`,
  all: "全部",
  searchContentNameIp: "搜尋內容、暱稱、IP",
  filter: "篩選",
  moderationMode: "審核模式：",
  moderateAll: "全部審核",
  skipPreviouslyApprovedAuthors: "曾通過者免審",
  filterSpamOnly: "僅過濾垃圾",
  commentsClosedSiteWide: " · 全站已關閉留言",
  previous: "← 上一頁",
  next: "下一頁 →",
};

export default zh;
