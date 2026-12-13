/** UI strings for src/server/storage/index (English — the source of truth for the shape). */
const en = {
  githubStorageOwnerRepo: "GitHub storage owner / repo not configured",
  missingEnvironmentVariableGithub: "Missing environment variable GITHUB_STORAGE_TOKEN",
  githubUploadFailed: (a: unknown, b: unknown) => `GitHub upload failed ${a}: ${b}`,
  s3StorageEndpointBucket: "S3 storage endpoint / bucket not configured",
  missingS3AccessKey: "Missing S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY",
  s3UploadFailed: (a: unknown) => `S3 upload failed ${a}`,
  localDiskStorageOnly: "Local disk storage is only available in Docker / Node mode",
};

export default en;
