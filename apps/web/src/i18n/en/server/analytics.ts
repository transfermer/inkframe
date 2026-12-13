/** UI strings for src/server/analytics (English — the source of truth for the shape). */
const en = {
  new: "new",
  other: "Other",
  viewsUniqueVisitors: (a: unknown, b: unknown, c: unknown, d: unknown, e: unknown, f: unknown) => `${a} – ${b}: ${c} views (${d}), ${e} unique visitors (${f}).`,
  top: (a: unknown) => `Top: ${a}`,
  text3: (a: unknown, b: unknown) => `${a} (${b})`,
  text4: ", ",
  noPageViewsWeek: "No page views this week.",
  weeklyAnalyticsReportFrom: (a: unknown) => `Weekly analytics report from ${a}`,
};

export default en;
