/** UI strings for src/lib/client/og (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/lib/client/og";

const zh: typeof en = {
  untitled: "未命名",
  couldntGenerateOgImage: "無法產生 OG 圖片",
  ogImage: (a: unknown) => `${a}（OG 圖片）`,
};

export default zh;
