/** UI strings for src/server/trash (English — the source of truth for the shape). */
const en = {
  post: "Post",
  page: "Page",
  media: "Media",
  category: "Category",
  tag: "Tag",
  comment: "Comment",
  link: "Link",
  work: "Work",
  album: "Album",
  subscriber: "Subscriber",
  text3: (a: unknown, b: unknown) => `${a}: ${b}`,
  untitled: "(untitled)",
  trashItemNotFound: "Trash item not found",
  postNoLongerExists: "The post no longer exists",
  pageNoLongerExists: "The page no longer exists",
  shortLinkAlreadyUse: "The short link is already in use, can’t restore",
  slugAlreadyUsedAnother: (a: unknown) => `Slug ${a} is already used by another category`,
  tagAlreadyExists: (a: unknown) => `Tag ${a} already exists`,
  commentsPostNoLonger: "The comment’s post no longer exists",
  slugAlreadyUsedAnother2: (a: unknown) => `Slug ${a} is already used by another work`,
  slugAlreadyUsedAnother3: (a: unknown) => `Slug ${a} is already used by another album`,
  emailHasResubscribedCant: "This email has resubscribed, can’t restore",
  unknownType: "Unknown type",
};

export default en;
