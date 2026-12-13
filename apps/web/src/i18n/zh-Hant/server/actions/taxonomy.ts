/** UI strings for src/server/actions/taxonomy (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/taxonomy";

const zh: typeof en = {
  nameCantEmpty: "名稱不可空白",
  categoryCantItsOwn: "不能把分類設為自己的子分類",
  categoryLevelsCantForm: "分類層級不可形成循環",
  slugAlreadyExists: "網址代稱已存在",
  categoryNotFound: "找不到分類",
  tagAlreadyExists: "標籤已存在",
  tagNotFound: "找不到標籤",
};

export default zh;
