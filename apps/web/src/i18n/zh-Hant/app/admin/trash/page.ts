/** UI strings for src/app/admin/trash/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/admin/trash/page";

const zh: typeof en = {
  itemsPermanentlyDeletedAutomatically: (a: unknown) => `個項目 · ${a} 天後自動永久刪除`,
  deletedPostsPagesMedia: "刪除的文章、頁面、媒體、分類、標籤、留言、友鏈、作品與相簿會先放在這裡。還原會放回原本的位置（同一個 id 與網址）；文章與頁面還原後恢復原本的發布狀態。",
  all: "全部",
};

export default zh;
