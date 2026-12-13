/** UI strings for src/server/actions/ops (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/ops";

const zh: typeof en = {
  allPages: "全站頁面",
  searchIndex: "搜尋索引",
  linksWorksAlbums: "友鏈 / 作品 / 相簿",
  rssAtomJsonFeed: "RSS / Atom / JSON Feed 與首頁",
  unknownCacheType: "未知的快取類型",
  purgeCache: (a: unknown) => `清除快取：${a}`,
  clearErrorLog: "清除錯誤紀錄",
  runGithubBackupManually: "手動執行 GitHub 備份",
  backupGithubTokenNot: "尚未設定 BACKUP_GITHUB_TOKEN，無法推送到 GitHub。",
  automaticBackupTurnedOff: "自動備份已在設定中關閉，或未設定 repo。",
  backupFailed: (a: unknown) => `備份失敗：${a}`,
};

export default zh;
