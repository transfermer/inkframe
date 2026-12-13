/** UI strings for src/server/trash (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/trash";

const zh: typeof en = {
  post: "文章",
  page: "頁面",
  media: "媒體",
  category: "分類",
  tag: "標籤",
  comment: "留言",
  link: "友鏈",
  work: "作品",
  album: "相簿",
  subscriber: "訂閱者",
  text3: (a: unknown, b: unknown) => `${a}：${b}`,
  untitled: "（無標題）",
  trashItemNotFound: "找不到回收桶項目",
  postNoLongerExists: "文章已不存在",
  pageNoLongerExists: "頁面已不存在",
  shortLinkAlreadyUse: "短連結已被使用，無法還原",
  slugAlreadyUsedAnother: (a: unknown) => `網址代稱 ${a} 已被其他分類使用`,
  tagAlreadyExists: (a: unknown) => `標籤 ${a} 已存在`,
  commentsPostNoLonger: "留言所屬的文章已不存在",
  slugAlreadyUsedAnother2: (a: unknown) => `網址代稱 ${a} 已被其他作品使用`,
  slugAlreadyUsedAnother3: (a: unknown) => `網址代稱 ${a} 已被其他相簿使用`,
  emailHasResubscribedCant: "此 Email 已重新訂閱，無法還原",
  unknownType: "未知類型",
};

export default zh;
