/** UI strings for src/components/comments/island (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/comments/island";

const zh: typeof en = {
  couldntGetChallenge: "無法取得驗證",
  verificationWorkerCouldntRun: "驗證程式無法執行",
  verifying: "驗證中⋯",
  sending: "送出中⋯",
  sendFailed: "送出失敗",
  reply: "回覆",
  deletedComment: "已刪除的留言",
  commenting: "以",
  commentingAsSuffix: "身分留言",
  signOut: "登出",
  name: "暱稱",
  emailNotShown: "電子郵件（不公開）",
  email: "電子郵件",
  signGithub: "GitHub 登入",
  website: "網站",
  shareThoughtsSupportsBold: "寫下你的想法⋯ 支援 **粗體**、*斜體*、`程式碼`、> 引用、連結",
  comment: "留言內容",
  markdownSubsetProofWork: "Markdown 子集 · 送出前於瀏覽器完成工作量證明",
  cancel: "取消",
  sendReply: "送出回覆",
  postComment: "送出留言",
  likeFailed: "按讚失敗",
  commentPublished: "留言已發布。",
  commentSentWillAppear: "留言已送出，審核通過後會顯示在這裡。",
  commentWasDeleted: "此留言已刪除",
  author: "站長",
  comments: "留言",
  text2: (a: unknown) => `${a} 則`,
  commentsFailedLoad: "留言載入失敗。",
  noCommentsYet: "還沒有留言。",
  loadingComments: "載入留言⋯",
  commentsClosedPost: "此文章已關閉留言",
};

export default zh;
