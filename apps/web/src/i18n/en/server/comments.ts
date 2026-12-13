/** UI strings for src/server/comments (English — the source of truth for the shape). */
const en = {
  commentTooShort: "Comment is too short",
  commentTooLongMax: "Comment is too long (max 5000 characters)",
  pleaseEnterNameUp: "Please enter a name (up to 40 characters)",
  invalidEmailAddress: "Invalid email address",
  postNotFound: "Post not found",
  commentsClosedPost: "Comments are closed for this post",
  commentRepliedDoesntExist: "The comment you replied to doesn’t exist",
  tooManyLinksMax: (a: unknown) => `Too many links (max ${a})`,
  keyword: (a: unknown) => `Keyword: ${a}`,
  newCommentAwaitingModeration: (a: unknown) => `New comment awaiting moderation on “${a}”`,
  text: (a: unknown, b: unknown) => `${a}: ${b}`,
  repliedComment: (a: unknown, b: unknown) => `${a} replied to your comment on “${b}”`,
  commentWasApproved: (a: unknown) => `Your comment on “${a}” was approved`,
  commentWasNotApproved: (a: unknown) => `Your comment on “${a}” was not approved`,
};

export default en;
