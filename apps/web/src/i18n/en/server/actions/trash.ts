/** UI strings for src/server/actions/trash (English — the source of truth for the shape). */
const en = {
  text2: "; ",
  emptyTrash: "Empty trash",
  permissionDenied: (a: unknown) => `${a}: permission denied`,
  restoreFromTrash: "Restore from trash",
  text3: (a: unknown, b: unknown) => `${a}: ${b}`,
  deletePermanently2: (a: unknown) => `Delete permanently (${a})`,
  nothingDeletePermissionDenied: "Nothing to delete (permission denied?)",
  items: (a: unknown) => `${a} ${Number(a) === 1 ? "item" : "items"}`,
};

export default en;
