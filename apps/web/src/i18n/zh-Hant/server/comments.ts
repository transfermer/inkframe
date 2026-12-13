/** UI strings for src/server/comments (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/comments";

const zh: typeof en = {
  commentTooShort: "留言內容太短",
  commentTooLongMax: "留言內容過長（上限 5000 字）",
  pleaseEnterNameUp: "請填寫暱稱（40 字以內）",
  invalidEmailAddress: "電子郵件格式不正確",
  postNotFound: "找不到文章",
  commentsClosedPost: "此文章已關閉留言",
  commentRepliedDoesntExist: "回覆的留言不存在",
  tooManyLinksMax: (a: unknown) => `連結過多（最多 ${a} 個）`,
  keyword: (a: unknown) => `關鍵字：${a}`,
  newCommentAwaitingModeration: (a: unknown) => `「${a}」有新留言待審核`,
  text: (a: unknown, b: unknown) => `${a}：${b}`,
  repliedComment: (a: unknown, b: unknown) => `${a} 回覆了你在「${b}」的留言`,
  commentWasApproved: (a: unknown) => `你在「${a}」的留言已通過審核`,
  commentWasNotApproved: (a: unknown) => `你在「${a}」的留言未通過審核`,
};

export default zh;
