/** UI strings for src/server/actions/comments (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/comments";

const zh: typeof en = {
  unknownAction: "未知操作",
  comments: (a: unknown) => `${a} 則留言`,
  processed: (a: unknown, b: unknown) => `${a} 則已處理${b}`,
  thoseWithoutRepliesMoved: "（無回覆者移至回收桶）",
  commentNotFound: "找不到留言",
  commentHasNoIdentifiable: "此留言沒有可識別的作者",
  approvedPending: (a: unknown) => `核准待審 ${a} 則`,
};

export default zh;
