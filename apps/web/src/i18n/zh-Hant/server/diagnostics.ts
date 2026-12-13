/** UI strings for src/server/diagnostics (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/diagnostics";

const zh: typeof en = {
  schedulerCronTriggerCalls: "排程（Cron Trigger）呼叫內部 /api/cron/publish",
  keyPowChallengesIp: "PoW 挑戰與 IP 雜湊的金鑰（未設定時使用資料庫產生的金鑰）",
  createsFirstAdminRemoved: "首次建立管理員；建立後可移除",
  githubOauthSign: "GitHub OAuth 登入",
  githubMediaStorageDriver: "GitHub 媒體儲存驅動",
  s3R2CompatibleMedia: "S3 / R2 相容媒體儲存",
  worksGithubRepoSync: "作品 ↔ GitHub repo 同步（私有 repo / 提高速率上限）",
  emailSubscriptionsOwnerNotifications: "Email 訂閱與站長通知（Resend）",
  senderAddressMustOwn: "寄件地址（需為 Resend 驗證過的自有網域）",
  automaticBackupPushesPrivate: "自動備份推送到私有 GitHub repo",
  d1Db: "D1（DB）",
  select1Ok: "SELECT 1 正常",
  kvIsrCache: "KV（ISR 快取）",
  readOkReadOnly: "讀取正常（只讀，不寫入）",
  nextIncCacheKv: "未綁定 NEXT_INC_CACHE_KV",
  nodeBuildDoesntUse: "Node 版不使用 KV（快取在本機檔案系統）",
  mediaBlobsFilesMb: (a: unknown, b: unknown) => `media_blobs ${a} 個檔案 · ${b} MB`,
  missingGithubStorageToken: "缺少 GITHUB_STORAGE_TOKEN 或 owner / repo 設定",
  default: "(預設)",
  missingS3KeysBucket: "缺少 S3 金鑰或 bucket 設定",
  localDiskNodeDocker: "本機磁碟（Node / Docker）",
  noLocalDiskRuntime: "此執行環境沒有本機磁碟",
  mediaStorage: (a: unknown) => `媒體儲存（${a}）`,
  cloudflareWorkers: (a: unknown) => `Cloudflare Workers（${a}）`,
};

export default zh;
