/** UI strings for src/components/admin/use-upload (English — the source of truth for the shape). */
const en = {
  compressing: (a: unknown) => `Compressing: ${a}`,
  uploadingSizesKb: (a: unknown, b: unknown, c: unknown) => `Uploading: ${a} (${b} ${Number(b) === 1 ? "size" : "sizes"}, ${c} KB)`,
  uploadFailed: "Upload failed",
};

export default en;
