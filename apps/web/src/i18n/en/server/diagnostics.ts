/** UI strings for src/server/diagnostics (English — the source of truth for the shape). */
const en = {
  schedulerCronTriggerCalls: "Scheduler (Cron Trigger) calls the internal /api/cron/publish",
  keyPowChallengesIp: "Key for PoW challenges and IP hashes (a database-generated key is used when unset)",
  createsFirstAdminRemoved: "Creates the first admin; can be removed afterwards",
  githubOauthSign: "GitHub OAuth sign-in",
  githubMediaStorageDriver: "GitHub media storage driver",
  s3R2CompatibleMedia: "S3 / R2-compatible media storage",
  worksGithubRepoSync: "Works ↔ GitHub repo sync (private repos / higher rate limit)",
  emailSubscriptionsOwnerNotifications: "Email subscriptions and owner notifications (Resend)",
  senderAddressMustOwn: "Sender address (must be your own Resend-verified domain)",
  automaticBackupPushesPrivate: "Automatic backup pushes to a private GitHub repo",
  d1Db: "D1 (DB)",
  select1Ok: "SELECT 1 OK",
  kvIsrCache: "KV (ISR cache)",
  readOkReadOnly: "Read OK (read-only, no writes)",
  nextIncCacheKv: "NEXT_INC_CACHE_KV not bound",
  nodeBuildDoesntUse: "The Node build doesn’t use KV (cache lives on the local file system)",
  mediaBlobsFilesMb: (a: unknown, b: unknown) => `media_blobs ${a} ${Number(a) === 1 ? "file" : "files"} · ${b} MB`,
  missingGithubStorageToken: "Missing GITHUB_STORAGE_TOKEN or owner / repo settings",
  default: "(default)",
  missingS3KeysBucket: "Missing S3 keys or bucket settings",
  localDiskNodeDocker: "Local disk (Node / Docker)",
  noLocalDiskRuntime: "No local disk in this runtime",
  mediaStorage: (a: unknown) => `Media storage (${a})`,
  cloudflareWorkers: (a: unknown) => `Cloudflare Workers (${a})`,
};

export default en;
