/** UI strings for src/server/actions/users (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/users";

const zh: typeof en = {
  invalidGithubUsername: "GitHub 使用者名稱格式不正確",
  invalidRole: "角色不正確",
  githubAccountAlreadyList: "此 GitHub 帳號已在名單中",
  leastOneActiveAdmin: "至少需要保留一位啟用中的管理員",
  userNotFound: "找不到使用者",
  cantDisableYourself: "不能停用自己",
  deleteInvite: "刪除邀請",
  permissionDenied: "權限不足",
  revokeAllOtherSessions: "撤銷其他所有工作階段",
};

export default zh;
