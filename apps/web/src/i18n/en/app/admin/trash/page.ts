/** UI strings for src/app/admin/trash/page (English — the source of truth for the shape). */
const en = {
  itemsPermanentlyDeletedAutomatically: (a: unknown) => `items · permanently deleted automatically after ${a} ${Number(a) === 1 ? "day" : "days"}`,
  deletedPostsPagesMedia: "Deleted posts, pages, media, categories, tags, comments, links, works and albums land here first. Restoring puts them back where they were (same id and URL); posts and pages get their original publish status back.",
  all: "All",
};

export default en;
