/** UI strings for src/components/admin/users-manager (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/users-manager";

const zh: typeof en = {
  allPermissionsIncludingUsers: "全部權限，含使用者、設定、安全、備份還原與系統診斷",
  managesAllContentPosts: "管理所有內容（文章、頁面、媒體、友鏈、作品、相簿）、審核評論、查看統計",
  writesPublishesDeletesTheir: "撰寫、發布與刪除自己的文章，上傳媒體",
  writesDraftsTheirOwn: "撰寫自己的文章草稿，交由編輯發布",
  commentersSignedGithubNo: "以 GitHub 登入的留言者，無後台權限",
  failed: "失敗",
  user: "使用者",
  role: "角色",
  status: "狀態",
  sign: "登入方式",
  you: "（你）",
  active: "啟用",
  invited: "已邀請",
  disabled: "停用",
  keysSessions: (a: unknown) => `金鑰 · ${a} 工作階段`,
  cancelInvite: "取消邀請",
  disableUserSignThem: "停用並登出此使用者？",
  signOutEverywhere: "登出全部",
  inviteGithubUsername: "以 GitHub 使用者名稱邀請",
  githubUsername: "GitHub 使用者名稱",
  theyBecomeActiveAfter: "對方以 GitHub 登入後自動啟用，之後可在「我的帳號」加入通行金鑰。",
  roles: "角色說明",
  text: "：",
  permissionsCheckedOneOne: "權限在伺服器端逐一檢查（每個 Server Action 與 API），隱藏按鈕只是介面提示。至少保留一位啟用中的管理員。",
  permissionMatrix: "權限矩陣",
  permission: "權限",
  allowed: "允許",
  notAllowed: "不允許",
};

export default zh;
