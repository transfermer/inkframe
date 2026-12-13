/** UI strings for src/app/admin/audit/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/admin/audit/page";

const zh: typeof en = {
  field: "欄位",
  before: "之前",
  after: "之後",
  permissionDeniedAdminsOnly: "權限不足（僅管理員）。",
  entriesKeptDays: (a: unknown, b: unknown) => `共 ${a} 筆 · 保留 ${b} 天`,
  everyAdminChangePosts: "後台所有變更（文章、頁面、分類、媒體、留言、使用者、設定、安全、友鏈、作品、相簿）都會留下一筆紀錄：操作者、動作、對象、變更前後摘要與雜湊後的 IP。",
  actor: "操作者",
  allActors: "所有操作者",
  target: "對象",
  allTargets: "所有對象",
  text: (a: unknown) => `（${a}）`,
  action: "動作",
  allActions: "所有動作",
  from: "起日",
  to: "迄日",
  searchTargetContent: "搜尋對象 / 內容",
  filter: "篩選",
  clear: "清除",
  time: "時間",
  targetChange: "對象 / 變更",
  ipHash: "IP 雜湊",
  changes: "變更內容",
  noMatchingEntries: "沒有符合條件的紀錄",
  newer: "← 較新",
  older: "較舊 →",
};

export default zh;
