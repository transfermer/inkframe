/** UI strings for src/components/admin/analytics-chart (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/analytics-chart";

const zh: typeof en = {
  views: "瀏覽",
  uniqueVisitors: "不重複訪客",
  dailyViewsUniqueVisitors: (a: unknown) => `每日瀏覽與不重複訪客，共 ${a} 天`,
  viewsUnique: (a: unknown, b: unknown, c: unknown) => `${a}：瀏覽 ${b}、不重複 ${c}`,
};

export default zh;
