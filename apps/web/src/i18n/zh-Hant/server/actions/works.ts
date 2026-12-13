/** UI strings for src/server/actions/works (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/works";

const zh: typeof en = {
  pleaseEnterTitle: "請填寫標題",
  slugNotAllowed: "網址代稱不可用",
  slugAlreadyUsedAnother: "網址代稱已被其他作品使用",
  githubRepoMustOwner: "GitHub repo 格式應為 owner/name",
  invalidLinkUrl: (a: unknown) => `連結網址不正確：${a}`,
  coverMustMediaShort: "封面需為媒體庫短連結或 http(s) 網址",
  workNotFound: "找不到作品",
  manualGithubSync: "手動同步 GitHub",
  syncedChanged2: (a: unknown, b: unknown) => `同步 ${a}，變更 ${b}`,
};

export default zh;
