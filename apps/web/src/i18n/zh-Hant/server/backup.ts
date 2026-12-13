/** UI strings for src/server/backup (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/backup";

const zh: typeof en = {
  unknownTable: (a: unknown) => `未知資料表 ${a}`,
  tooManyColumns: "欄位過多",
  invalidBackupRepoFormat: "備份 repo 格式不正確",
  adminBackupRestoreSelect: "後台 → 備份 → 還原：選取這個資料夾中所有 .ndjson 檔（可多選），先試算再還原。",
  automaticBackupFailed: "自動備份失敗",
};

export default zh;
