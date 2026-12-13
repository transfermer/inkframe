/** UI strings for src/app/admin/backup/restore/route (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../../en/app/admin/backup/restore/route";

const zh: typeof en = {
  permissionDenied: "權限不足",
  invalidFormatContentToo: "格式不正確或內容過大",
  unsupportedTable: (a: unknown) => `不支援的資料表 ${a}`,
  notEmptySoRestore: (a: unknown) => `「${a}」不是空的，無法用「還原到空白站」模式；請改用合併模式。`,
  notInkframeBackupFile: "不是 INKFRAME 備份檔",
  backupFile: "備份檔",
  rowsTables: (a: unknown, b: unknown, c: unknown, d: unknown) => `${a} · ${b} 列 · ${c} 個資料表${d}`,
  emptySite: "空白站",
  merge: "合併",
  backedUp: (a: unknown) => ` · 備份於 ${a}`,
  skip: (a: unknown) => `略過 ${a}`,
  add: (a: unknown) => `新增 ${a}`,
  restoreComplete: "還原完成",
  addedRowsSkippedRows: (a: unknown, b: unknown, c: unknown) => `${a} · 新增 ${b} 列 · 略過 ${c} 列`,
  restoreFailed: (a: unknown) => `還原失敗：${a}`,
  unknownError: "未知錯誤",
};

export default zh;
