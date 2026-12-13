/** UI strings for src/lib/seo (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/lib/seo";

const zh: typeof en = {
  titleShort1035: "標題偏短，建議 10–35 個中文字。",
  titleLongMayTruncated: "標題過長，搜尋結果可能被截斷。",
  missingDescription120160: "缺少描述，建議 120–160 字。",
  descriptionBitShort120: "描述略短，建議 120–160 字。",
  descriptionLongKeepUnder: "描述過長，建議 160 字以內。",
  useLowercaseEnglishHyphens: "網址建議使用英文小寫與連字號。",
  addLeastOneH2: "加入至少一個 H2 小標，幫助結構化。",
  bodyShort600Characters: "內文偏短（建議 600 字以上）。",
  imagesMissingAltText: (a: unknown) => `${a} 張圖片缺少替代文字。`,
  noOgImageCover: "尚未設定 OG 圖片或封面。",
};

export default zh;
