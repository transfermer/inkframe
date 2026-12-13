/** UI strings for src/server/actions/trash (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/trash";

const zh: typeof en = {
  text2: "；",
  emptyTrash: "清空回收桶",
  permissionDenied: (a: unknown) => `${a}：權限不足`,
  restoreFromTrash: "從回收桶還原",
  text3: (a: unknown, b: unknown) => `${a}：${b}`,
  deletePermanently2: (a: unknown) => `永久刪除（${a}）`,
  nothingDeletePermissionDenied: "沒有可刪除的項目（權限不足？）",
  items: (a: unknown) => `${a} 項`,
};

export default zh;
