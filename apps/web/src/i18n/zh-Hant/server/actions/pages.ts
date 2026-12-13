/** UI strings for src/server/actions/pages (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/pages";

const zh: typeof en = {
  urlNotAvailableReserved: "網址不可用（保留字或格式錯誤）",
  urlAlreadyUsedAnother: "網址已被其他頁面使用",
  pageNotFound: "找不到頁面",
  pageTrashRestoreFirst: "此頁面在回收桶中，請先還原",
  blockPagesRegularPages: "區塊頁面與一般頁面不能互相轉換",
  untitledPage: "未命名頁面",
  previousStatus: (a: unknown) => `原狀態 ${a}`,
  revisionNotFound: "找不到版本",
  restoredFromV: (a: unknown) => `還原自 v${a}`,
  restoredFromVV: (a: unknown, b: unknown) => `還原自 v${a} → v${b}`,
  pageContentTooLarge: "頁面內容過大",
};

export default zh;
