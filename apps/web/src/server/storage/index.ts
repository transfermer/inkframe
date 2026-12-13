import tx from "@locale/server/storage/index";
import "server-only";
import { eq } from "drizzle-orm";
import { AwsClient } from "aws4fetch";
import { getDb, platform } from "../db";
import { mediaBlobs } from "../db/schema";
import type { AppEnv } from "../platform/types";
import type { StorageDriver, StorageSettings } from "../settings";

export type StoredObject = { body: ReadableStream | Uint8Array; mime: string; size?: number };

export interface StorageAdapter {
  driver: StorageDriver;
  put(key: string, data: Uint8Array, mime: string): Promise<{ url?: string }>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

export class StorageConfigError extends Error {}

function toBase64(data: Uint8Array) {
  if (typeof Buffer !== "undefined") return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("base64");
  let s = "";
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Default driver: commit files to a GitHub repo via the contents API (fine-grained token, Contents: read & write). */
function githubAdapter(cfg: StorageSettings["github"], token: string | undefined): StorageAdapter {
  if (!cfg.owner || !cfg.repo) throw new StorageConfigError(tx.githubStorageOwnerRepo);
  if (!token) throw new StorageConfigError(tx.missingEnvironmentVariableGithub);
  const base = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/`;
  const branch = cfg.branch || "main";
  const full = (key: string) => [cfg.dir?.replace(/^\/|\/$/g, ""), key].filter(Boolean).join("/");
  const h = (accept = "application/vnd.github+json") => ({
    Authorization: `Bearer ${token}`,
    Accept: accept,
    "User-Agent": "inkframe-cms",
    "X-GitHub-Api-Version": "2022-11-28",
  });
  return {
    driver: "github",
    async put(key, data) {
      const res = await fetch(base + full(key).split("/").map(encodeURIComponent).join("/"), {
        method: "PUT",
        headers: { ...h(), "Content-Type": "application/json" },
        body: JSON.stringify({ message: `media: ${key}`, content: toBase64(data), branch }),
      });
      if (!res.ok) throw new Error(tx.githubUploadFailed(res.status, (await res.text()).slice(0, 200)));
      return {};
    },
    async get(key) {
      const res = await fetch(`${base}${full(key).split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`, {
        headers: h("application/vnd.github.raw+json"),
      });
      if (!res.ok || !res.body) return null;
      return { body: res.body, mime: "", size: Number(res.headers.get("content-length") ?? 0) || undefined };
    },
    async delete(key) {
      const url = base + full(key).split("/").map(encodeURIComponent).join("/");
      const meta = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers: h() });
      if (!meta.ok) return;
      const { sha } = (await meta.json()) as { sha: string };
      await fetch(url, { method: "DELETE", headers: { ...h(), "Content-Type": "application/json" }, body: JSON.stringify({ message: `media: delete ${key}`, sha, branch }) });
    },
  };
}

/** S3-compatible (R2 / B2 / OSS / MinIO). Path-style requests signed with aws4fetch. */
function s3Adapter(cfg: StorageSettings["s3"], env: AppEnv): StorageAdapter {
  if (!cfg.endpoint || !cfg.bucket) throw new StorageConfigError(tx.s3StorageEndpointBucket);
  if (!env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) throw new StorageConfigError(tx.missingS3AccessKey);
  const client = new AwsClient({ accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY, service: "s3", region: cfg.region || "auto" });
  const url = (key: string) => `${cfg.endpoint.replace(/\/$/, "")}/${cfg.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return {
    driver: "s3",
    async put(key, data, mime) {
      const res = await client.fetch(url(key), { method: "PUT", body: data as unknown as BodyInit, headers: { "Content-Type": mime } });
      if (!res.ok) throw new Error(tx.s3UploadFailed(res.status));
      return { url: cfg.publicBaseUrl ? `${cfg.publicBaseUrl.replace(/\/$/, "")}/${key}` : undefined };
    },
    async get(key) {
      const res = await client.fetch(url(key));
      if (!res.ok || !res.body) return null;
      return { body: res.body, mime: res.headers.get("content-type") ?? "" };
    },
    async delete(key) {
      await client.fetch(url(key), { method: "DELETE" });
    },
  };
}

/** Blobs inside D1/SQLite. Zero-config fallback for local dev and tiny sites (≤ ~1.5 MB per file). */
function dbAdapter(): StorageAdapter {
  return {
    driver: "d1",
    async put(key, data, mime) {
      const db = await getDb();
      await db.insert(mediaBlobs).values({ key, mime, data: Buffer.from(data) }).onConflictDoUpdate({ target: mediaBlobs.key, set: { mime, data: Buffer.from(data) } });
      return {};
    },
    async get(key) {
      const db = await getDb();
      const row = await db.select().from(mediaBlobs).where(eq(mediaBlobs.key, key)).get();
      if (!row) return null;
      const d = row.data as unknown as ArrayBuffer | Uint8Array;
      return { body: d instanceof Uint8Array ? d : new Uint8Array(d), mime: row.mime };
    },
    async delete(key) {
      const db = await getDb();
      await db.delete(mediaBlobs).where(eq(mediaBlobs.key, key));
    },
  };
}

async function localAdapter(): Promise<StorageAdapter> {
  const disk = await platform.getLocalDisk();
  if (!disk) throw new StorageConfigError(tx.localDiskStorageOnly);
  return {
    driver: "local",
    async put(key, data, mime) {
      await disk.put(key, data, mime);
      return {};
    },
    async get(key) {
      const o = await disk.get(key);
      return o ? { body: o.data, mime: o.mime } : null;
    },
    delete: (key) => disk.delete(key),
  };
}

export function resolveDriver(cfg: StorageSettings, env: AppEnv): StorageDriver {
  const d = (cfg.driver || env.STORAGE_DRIVER || "github") as StorageDriver;
  return (["github", "s3", "local", "d1"] as const).includes(d) ? d : "github";
}

export async function getStorage(cfg: StorageSettings, env: AppEnv, driver = resolveDriver(cfg, env)): Promise<StorageAdapter> {
  switch (driver) {
    case "github":
      return githubAdapter(cfg.github, env.GITHUB_STORAGE_TOKEN);
    case "s3":
      return s3Adapter(cfg.s3, env);
    case "local":
      return localAdapter();
    case "d1":
      return dbAdapter();
  }
}
