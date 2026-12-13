/** UI strings for src/server/actions/pages (English — the source of truth for the shape). */
const en = {
  urlNotAvailableReserved: "URL not available (reserved word or invalid format)",
  urlAlreadyUsedAnother: "URL is already used by another page",
  pageNotFound: "Page not found",
  pageTrashRestoreFirst: "This page is in the trash, restore it first",
  blockPagesRegularPages: "Block pages and regular pages can’t be converted into each other",
  untitledPage: "Untitled page",
  previousStatus: (a: unknown) => `Previous status ${a}`,
  revisionNotFound: "Revision not found",
  restoredFromV: (a: unknown) => `Restored from v${a}`,
  restoredFromVV: (a: unknown, b: unknown) => `Restored from v${a} → v${b}`,
  pageContentTooLarge: "Page content too large",
};

export default en;
