/** UI strings for src/components/admin/posts-bulk (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/posts-bulk";

const zh: typeof en = {
  publish: "發布",
  postsPublicPagesMarked: (a: unknown, b: unknown) => `已將 ${a} 篇文章${b}，公開頁面已標記重新生成。`,
  switchDraft: "轉為草稿",
  selected: "已選",
  bulkPublish: "批次發布",
  bulkSwitchDraft: "批次轉為草稿",
};

export default zh;
