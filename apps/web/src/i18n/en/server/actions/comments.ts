/** UI strings for src/server/actions/comments (English — the source of truth for the shape). */
const en = {
  unknownAction: "Unknown action",
  comments: (a: unknown) => `${a} ${Number(a) === 1 ? "comment" : "comments"}`,
  processed: (a: unknown, b: unknown) => `${a} processed${b}`,
  thoseWithoutRepliesMoved: " (those without replies moved to the trash)",
  commentNotFound: "Comment not found",
  commentHasNoIdentifiable: "This comment has no identifiable author",
  approvedPending: (a: unknown) => `Approved ${a} pending`,
};

export default en;
