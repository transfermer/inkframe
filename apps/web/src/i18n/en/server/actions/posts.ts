/** UI strings for src/server/actions/posts (English — the source of truth for the shape). */
const en = {
  untitled: "Untitled",
  urlAlreadyUse: "URL already in use",
  invalidUrl: "Invalid URL",
  postNotFound: "Post not found",
  postTrashRestoreFirst: "This post is in the trash, restore it first",
  dontHavePermissionEdit2: "You don’t have permission to edit this post",
  dontHavePermissionCreate: "You don’t have permission to create posts",
  dontHavePermissionPublish: "You don’t have permission to publish (contributors: ask an editor to publish)",
  dontHavePermissionDelete: "You don’t have permission to delete this post",
  previousStatus: (a: unknown) => `Previous status ${a}`,
  permissionDenied: "Permission denied",
  revisionNotFound: "Revision not found",
  restoringPublishedPostRequires: "Restoring a published post requires publish permission",
  restoredFromV: (a: unknown) => `Restored from v${a}`,
  restoredFromVV: (a: unknown, b: unknown) => `Restored from v${a} → v${b}`,
  somePostsCantPublished: "Some posts can’t be published with your permissions",
  invalidStatus: "Invalid status",
  posts: (a: unknown) => `${a} ${Number(a) === 1 ? "post" : "posts"}`,
};

export default en;
