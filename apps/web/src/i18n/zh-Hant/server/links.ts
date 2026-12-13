/** UI strings for src/server/links (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/links";

const zh: typeof en = {
  timedOut: "逾時",
  connectionFailed: "連線失敗",
  linkDown: (a: unknown) => `友鏈「${a}」失聯`,
  consecutiveChecksFailed: (a: unknown, b: unknown) => `連續 ${a} 次檢查失敗：${b}`,
  linkBackUp: (a: unknown) => `友鏈「${a}」恢復連線`,
};

export default zh;
