/** UI strings for src/server/actions/posts (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/posts";

const zh: typeof en = {
  untitled: "未命名",
  urlAlreadyUse: "網址重複",
  invalidUrl: "網址格式不正確",
  postNotFound: "找不到文章",
  postTrashRestoreFirst: "此文章在回收桶中，請先還原",
  dontHavePermissionEdit2: "你沒有編輯此文章的權限",
  dontHavePermissionCreate: "你沒有新增文章的權限",
  dontHavePermissionPublish: "你沒有發布權限（投稿者請交由編輯發布）",
  dontHavePermissionDelete: "你沒有刪除此文章的權限",
  previousStatus: (a: unknown) => `原狀態 ${a}`,
  permissionDenied: "權限不足",
  revisionNotFound: "找不到版本",
  restoringPublishedPostRequires: "還原已發布文章需要發布權限",
  restoredFromV: (a: unknown) => `還原自 v${a}`,
  restoredFromVV: (a: unknown, b: unknown) => `還原自 v${a} → v${b}`,
  somePostsCantPublished: "部分文章沒有發布權限",
  invalidStatus: "狀態不正確",
  posts: (a: unknown) => `${a} 篇`,
};

export default zh;
