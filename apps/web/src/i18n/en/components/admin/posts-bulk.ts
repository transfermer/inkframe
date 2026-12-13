/** UI strings for src/components/admin/posts-bulk (English — the source of truth for the shape). */
const en = {
  publish: "Publish",
  postsPublicPagesMarked: (a: unknown, b: unknown) => `${b}: ${a} ${Number(a) === 1 ? "post" : "posts"}; public pages marked for regeneration.`,
  switchDraft: "Switch to draft",
  selected: "Selected",
  bulkPublish: "Bulk publish",
  bulkSwitchDraft: "Bulk switch to draft",
};

export default en;
