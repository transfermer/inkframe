/** UI strings for src/server/actions/media (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/media";

const zh: typeof en = {
  incompleteUploadData: "上傳資料不完整",
  unsupportedFileFormat: "不支援的檔案格式",
  svgNotAcceptedSecurity: "基於安全考量暫不接受 SVG",
  singleSizeExceeds4: "單一尺寸超過 4 MB，請先壓縮",
  fileContentDoesntMatch: "檔案內容與格式不符",
  sizes: (a: unknown, b: unknown) => `${a} 個尺寸 · ${b}`,
  mediaNotFound: "找不到媒體",
  permissionDenied: "權限不足",
};

export default zh;
