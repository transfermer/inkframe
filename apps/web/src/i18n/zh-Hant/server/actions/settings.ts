/** UI strings for src/server/actions/settings (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/settings";

const zh: typeof en = {
  unknownSetting: "未知設定",
  invalidSiteUrl: "網站網址格式不正確",
  invalidTimeZoneName: "時區名稱不正確",
  unknownStorageDriver: "未知儲存驅動",
  invalidEmailAddress: "Email 格式不正確",
  backupRepoMustOwner: "備份 repo 格式應為 owner/name",
  invalidBranchName: "分支名稱不正確",
  invalidFolderName: "資料夾名稱不正確",
  settings: (a: unknown) => `設定：${a}`,
  regenerateFullSite: "重新生成全站",
};

export default zh;
