/** UI strings for src/app/api/comment/route (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/api/comment/route";

const zh: typeof en = {
  invalidData: "資料格式錯誤",
  connectionHasBeenBlocked: "你的連線已被封鎖",
  tooManyCommentsTry: (a: unknown) => `留言太頻繁，請 ${a} 分鐘後再試`,
  submitFailed: "提交失敗",
};

export default zh;
