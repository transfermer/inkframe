/** UI strings for src/components/admin/mdx-pane (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/mdx-pane";

const zh: typeof en = {
  format: "格式",
  heading2: "標題 2",
  bold: "粗體",
  italic: "斜體",
  quote: "引用",
  codeBlock: "程式碼區塊",
  content: "內容",
  uploadFailed: "上傳失敗",
  imageUploadFailed: (a: unknown) => `圖片上傳失敗：${a}`,
};

export default zh;
