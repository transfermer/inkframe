/** UI strings for src/server/storage/index (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/storage/index";

const zh: typeof en = {
  githubStorageOwnerRepo: "GitHub 儲存尚未設定 owner / repo",
  missingEnvironmentVariableGithub: "缺少環境變數 GITHUB_STORAGE_TOKEN",
  githubUploadFailed: (a: unknown, b: unknown) => `GitHub 上傳失敗 ${a}: ${b}`,
  s3StorageEndpointBucket: "S3 儲存尚未設定 endpoint / bucket",
  missingS3AccessKey: "缺少 S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY",
  s3UploadFailed: (a: unknown) => `S3 上傳失敗 ${a}`,
  localDiskStorageOnly: "本機磁碟儲存只在 Docker / Node 模式可用",
};

export default zh;
