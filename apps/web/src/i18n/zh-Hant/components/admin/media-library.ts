/** UI strings for src/components/admin/media-library (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/media-library";

const zh: typeof en = {
  dropImagesHereClick: "拖放圖片到這裡，或點擊選擇檔案",
  exifReadBrowserResized: (a: unknown, b: unknown) => `在瀏覽器內讀取 Exif（${a}）、縮放為 640 / 1280 / 1920 並壓縮為 WebP，再上傳到「${b}」儲存。`,
  keepGps: "保留 GPS",
  noGps: "不含 GPS",
  altTextAlt: "替代文字 (alt)",
  altText: "替代文字",
  copied: "已複製",
  delete: "刪除",
  moveTrashPagesUse: "移至回收桶？在還原前，已引用的頁面會出現破圖。",
  noMediaYet: "還沒有媒體。",
};

export default zh;
