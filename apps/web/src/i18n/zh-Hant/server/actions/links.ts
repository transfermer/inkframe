/** UI strings for src/server/actions/links (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/links";

const zh: typeof en = {
  url: "網址",
  pleaseEnter: (a: unknown) => `請填寫${a}`,
  mustHttpSUrl: (a: unknown) => `${a}需為 http(s) 網址`,
  pleaseEnterName: "請填寫名稱",
  avatar: "頭像",
  linkNotFound: "找不到友鏈",
  reorder: "重新排序",
  rows: (a: unknown) => `${a} 筆`,
  manualCheck: "手動檢查",
  checkedStatusChanges2: (a: unknown, b: unknown) => `檢查 ${a}，狀態變更 ${b}`,
};

export default zh;
