/** UI strings for src/components/admin/diag-actions (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/diag-actions";

const zh: typeof en = {
  searchIndex: "搜尋索引",
  clearedRegeneratedNextView: (a: unknown) => `已清除：${a}（下一次瀏覽時重新生成）`,
  requiresRegeneratePurgeCache: "需要「重新生成 / 清除快取」權限。",
  purgeFullSiteCache: "清除全站快取",
  allPages: "全站頁面",
  feedsHomePage: "Feeds 與首頁",
  linksWorksAlbums: "友鏈 / 作品 / 相簿",
  clearLog: "清除紀錄",
  clearAllErrorRecords: "清除所有錯誤紀錄？",
};

export default zh;
