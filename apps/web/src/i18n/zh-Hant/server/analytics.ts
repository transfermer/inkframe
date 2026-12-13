/** UI strings for src/server/analytics (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/analytics";

const zh: typeof en = {
  new: "新",
  other: "其他",
  viewsUniqueVisitors: (a: unknown, b: unknown, c: unknown, d: unknown, e: unknown, f: unknown) => `${a} ～ ${b}：瀏覽 ${c}（${d}）、不重複訪客 ${e}（${f}）。`,
  top: (a: unknown) => `熱門：${a}`,
  text3: (a: unknown, b: unknown) => `${a}（${b}）`,
  text4: "、",
  noPageViewsWeek: "這週沒有瀏覽紀錄。",
  weeklyAnalyticsReportFrom: (a: unknown) => `每週統計報告 ${a} 起`,
};

export default zh;
