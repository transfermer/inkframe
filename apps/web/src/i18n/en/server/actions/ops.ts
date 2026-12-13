/** UI strings for src/server/actions/ops (English — the source of truth for the shape). */
const en = {
  allPages: "All pages",
  searchIndex: "Search index",
  linksWorksAlbums: "Links / works / albums",
  rssAtomJsonFeed: "RSS / Atom / JSON Feed and home page",
  unknownCacheType: "Unknown cache type",
  purgeCache: (a: unknown) => `Purge cache: ${a}`,
  clearErrorLog: "Clear error log",
  runGithubBackupManually: "Run GitHub backup manually",
  backupGithubTokenNot: "BACKUP_GITHUB_TOKEN is not set, so nothing can be pushed to GitHub.",
  automaticBackupTurnedOff: "Automatic backup is turned off in settings, or no repo is set.",
  backupFailed: (a: unknown) => `Backup failed: ${a}`,
};

export default en;
