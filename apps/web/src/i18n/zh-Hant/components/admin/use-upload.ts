/** UI strings for src/components/admin/use-upload (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/use-upload";

const zh: typeof en = {
  compressing: (a: unknown) => `壓縮中：${a}`,
  uploadingSizesKb: (a: unknown, b: unknown, c: unknown) => `上傳中：${a}（${b} 種尺寸，${c} KB）`,
  uploadFailed: "上傳失敗",
};

export default zh;
