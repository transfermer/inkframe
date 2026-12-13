/** UI strings for src/app/admin/subscribers/export/route (English — the source of truth for the shape). */
const en = {
  exportCsv: "Export CSV",
  rows: (a: unknown, b: unknown) => `${a} ${Number(a) === 1 ? "row" : "rows"}${b}`,
  text: (a: unknown) => ` (${a})`,
};

export default en;
