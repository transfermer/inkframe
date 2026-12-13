/** UI strings for src/server/blocks (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/blocks";

const zh: typeof en = {
  textTooLongMax: (a: unknown) => `文字過長（上限 ${a} 字）`,
  slugsOnlyContainLetters: "代稱只能包含文字、數字、- 與 _",
  text: (a: unknown, b: unknown) => `${a}「${b}」`,
  text2: (a: unknown, b: unknown) => `${a}：${b}`,
  invalidFormat: "格式錯誤",
  invalidUrl: (a: unknown, b: unknown) => `${a}：網址格式不正確（${b}）`,
  notCompiledYetPlease: (a: unknown) => `${a}：尚未編譯，請重新儲存`,
  onlyYoutubeVimeoCodepen: (a: unknown) => `${a}：只支援 YouTube、Vimeo、CodePen、Spotify、Figma 的網址`,
  pageContentTooLarge: "頁面內容過大（上限約 1.5 MB）",
  invalidBlockData: "區塊資料格式錯誤",
  tooManyBlocksMax: (a: unknown) => `區塊過多（上限 ${a}）`,
  invalidBlock: (a: unknown) => `${a}：區塊格式錯誤`,
  duplicateBlockId: (a: unknown) => `${a}：區塊 id 重複`,
  columnsBlockCantContain: (a: unknown) => `${a}：欄內不能再放多欄區塊`,
  columnItem: (a: unknown, b: unknown, c: unknown) => `${a} 第 ${b} 欄第 ${c} 個`,
  block: (a: unknown) => `第 ${a} 個區塊`,
};

export default zh;
