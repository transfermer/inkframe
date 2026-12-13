/** UI strings for src/server/actions/security (English — the source of truth for the shape). */
const en = {
  invalidIpCidr: "Invalid IP or CIDR",
  invalidField: "Invalid field",
  invalidMatchType: "Invalid match type",
  invalidAction: "Invalid action",
  pleaseEnterMatchValue: "Please enter a match value",
  invalidRegularExpression: "Invalid regular expression",
  invalidKeywordRegularExpression: (a: unknown) => `Invalid keyword regular expression: ${a}`,
  securityCommentSettings: "Security and comment settings",
  clearEventLog: "Clear event log",
  manualCleanup: "Manual cleanup",
};

export default en;
