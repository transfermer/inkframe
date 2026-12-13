/** UI strings for src/server/actions/links (English — the source of truth for the shape). */
const en = {
  url: "URL",
  pleaseEnter: (a: unknown) => `Please enter ${a}`,
  mustHttpSUrl: (a: unknown) => `${a} must be an http(s) URL`,
  pleaseEnterName: "Please enter a name",
  avatar: "Avatar",
  linkNotFound: "Link not found",
  reorder: "Reorder",
  rows: (a: unknown) => `${a} ${Number(a) === 1 ? "row" : "rows"}`,
  manualCheck: "Manual check",
  checkedStatusChanges2: (a: unknown, b: unknown) => `Checked ${a}, ${b} status changes`,
};

export default en;
