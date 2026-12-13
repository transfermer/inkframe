/** UI strings for src/components/admin/nav (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/nav";

const zh: typeof en = {
  permissionDenied: "權限不足",
  pending: (a: unknown) => `${a} 則未處理`,
  site: "前台 ↗",
};

export default zh;
