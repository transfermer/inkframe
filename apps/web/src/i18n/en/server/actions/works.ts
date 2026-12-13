/** UI strings for src/server/actions/works (English — the source of truth for the shape). */
const en = {
  pleaseEnterTitle: "Please enter a title",
  slugNotAllowed: "Slug not allowed",
  slugAlreadyUsedAnother: "Slug is already used by another work",
  githubRepoMustOwner: "GitHub repo must be owner/name",
  invalidLinkUrl: (a: unknown) => `Invalid link URL: ${a}`,
  coverMustMediaShort: "Cover must be a media short link or an http(s) URL",
  workNotFound: "Work not found",
  manualGithubSync: "Manual GitHub sync",
  syncedChanged2: (a: unknown, b: unknown) => `Synced ${a}, ${b} changed`,
};

export default en;
