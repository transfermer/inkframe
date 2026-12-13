/** UI strings for src/server/actions/auth (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/auth";

const zh: typeof en = {
  passkey: "通行金鑰",
  tooManyAttemptsTry: (a: unknown) => `嘗試次數過多，請 ${a} 分鐘後再試`,
  verificationTimedOutPlease: "驗證逾時，請重試",
  setupTokenNotConfigured: "伺服器尚未設定 SETUP_TOKEN（至少 12 字元）",
  setupHasAlreadyBeen: "系統已完成初始化",
  incorrectSetupToken: "SETUP_TOKEN 不正確",
  invalidGithubUsername: "GitHub 使用者名稱格式不正確",
  verificationFailed: "驗證失敗",
  passkeyVerificationFailed: "通行金鑰驗證失敗",
  passkeyNotFound: "找不到此通行金鑰",
  accountDisabled2: "帳號已停用",
  passkeySign: "通行金鑰登入",
  onlySignMethodLink: "這是你唯一的登入方式，請先綁定 GitHub 或新增另一把通行金鑰",
};

export default zh;
