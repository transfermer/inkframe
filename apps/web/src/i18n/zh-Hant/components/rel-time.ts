/** UI strings for src/components/rel-time (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/components/rel-time";

const zh: typeof en = {
  justNow: "剛剛",
  minAgo: (a: unknown) => `${a} 分鐘前`,
  hAgo: (a: unknown) => `${a} 小時前`,
  dAgo: (a: unknown) => `${a} 天前`,
};

export default zh;
