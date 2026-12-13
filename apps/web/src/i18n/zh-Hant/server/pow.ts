/** UI strings for src/server/pow (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/pow";

const zh: typeof en = {
  invalidVerificationDataPlease: "驗證資料無效，請重新整理後再試",
  verificationExpiredPleaseSubmit: "驗證已過期，請再送出一次",
  verificationDataMismatch: "驗證資料不符",
  submittedTooFastPlease: "送出太快了，請稍候再試",
  verificationNotPassed: "驗證未通過",
  verificationWasAlreadyUsed: "此驗證已使用過，請再送出一次",
};

export default zh;
