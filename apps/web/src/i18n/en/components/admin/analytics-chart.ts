/** UI strings for src/components/admin/analytics-chart (English — the source of truth for the shape). */
const en = {
  views: "Views",
  uniqueVisitors: "Unique visitors",
  dailyViewsUniqueVisitors: (a: unknown) => `Daily views and unique visitors, ${a} ${Number(a) === 1 ? "day" : "days"}`,
  viewsUnique: (a: unknown, b: unknown, c: unknown) => `${a}: ${b} views, ${c} unique`,
};

export default en;
