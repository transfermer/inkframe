import tx from "@locale/server/github-sync";
import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getDb, getEnv } from "./db";
import { settings as settingsTable, works, type Work } from "./db/schema";
import { outbound } from "./outbound";
import { revalidateSection } from "./revalidate";
import { syncWorkSearch } from "./search";
import type { AllSettings } from "./settings";

/**
 * Works ↔ GitHub repo sync (cron). Per tick: at most `batchSize` repos whose last sync is
 * older than `syncHours`. Conditional requests (If-None-Match + stored ETag): a 304 costs
 * nothing against the GitHub rate limit. Unauthenticated (60 req/h per IP) unless the
 * optional GITHUB_SYNC_TOKEN secret is set. When x-ratelimit-remaining runs low or a 403/429
 * arrives, syncing pauses until x-ratelimit-reset. Pages regenerate ONLY when values change.
 */

export type RepoData = { stars: number; forks: number; description: string | null; language: string | null; topics: string[]; pushedAt: string | null; htmlUrl: string; archived: boolean; homepage: string | null };

export const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

const RATE_KEY = "_gh_rate";

async function pausedUntil(): Promise<number> {
  const db = await getDb();
  const r = await db.select().from(settingsTable).where(eq(settingsTable.key, RATE_KEY)).get();
  return r ? Number(JSON.parse(r.value)) || 0 : 0;
}
async function pause(until: number) {
  const db = await getDb();
  const v = JSON.stringify(until);
  await db.insert(settingsTable).values({ key: RATE_KEY, value: v, updatedAt: Date.now() }).onConflictDoUpdate({ target: settingsTable.key, set: { value: v, updatedAt: Date.now() } });
}

export function parseRepo(j: Record<string, unknown>): RepoData {
  return {
    stars: Number(j.stargazers_count) || 0,
    forks: Number(j.forks_count) || 0,
    description: typeof j.description === "string" ? j.description.slice(0, 300) : null,
    language: typeof j.language === "string" ? j.language.slice(0, 40) : null,
    topics: Array.isArray(j.topics) ? (j.topics as unknown[]).filter((t): t is string => typeof t === "string").slice(0, 12) : [],
    pushedAt: typeof j.pushed_at === "string" ? j.pushed_at : null,
    htmlUrl: typeof j.html_url === "string" ? j.html_url : "",
    archived: !!j.archived,
    homepage: typeof j.homepage === "string" && /^https?:\/\//.test(j.homepage) ? j.homepage.slice(0, 300) : null,
  };
}

type One = { status: "changed" | "same" | "not_modified" | "error" | "rate"; error?: string };

export async function syncWork(w: Work, env: Awaited<ReturnType<typeof getEnv>>): Promise<One> {
  if (!w.repo || !REPO_RE.test(w.repo)) return { status: "error", error: tx.invalidRepoFormat };
  const db = await getDb();
  const base = (env.GITHUB_API_BASE || "https://api.github.com").replace(/\/$/, "");
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "INKFRAME-works-sync" };
  if (env.GITHUB_SYNC_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_SYNC_TOKEN}`;
  if (w.repoEtag && w.repoData) headers["If-None-Match"] = w.repoEtag;
  const now = Date.now();
  let res: Response;
  try {
    res = await outbound(`${base}/repos/${w.repo}`, { headers, timeoutMs: 8000 }, env);
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 120) : tx.connectionFailed;
    await db.update(works).set({ repoSyncedAt: now, repoError: msg }).where(eq(works.id, w.id));
    return { status: "error", error: msg };
  }
  const remaining = Number(res.headers.get("x-ratelimit-remaining") ?? "99");
  const reset = Number(res.headers.get("x-ratelimit-reset") ?? "0") * 1000;
  if (res.status === 403 || res.status === 429) {
    await pause(reset > now ? reset : now + 3_600_000);
    return { status: "rate" };
  }
  if (remaining <= 2 && reset > now) await pause(reset);
  if (res.status === 304) {
    await db.update(works).set({ repoSyncedAt: now, repoError: null }).where(eq(works.id, w.id));
    return { status: "not_modified" };
  }
  if (!res.ok) {
    const msg = res.status === 404 ? tx.repoNotFoundPrivate : `GitHub HTTP ${res.status}`;
    await db.update(works).set({ repoSyncedAt: now, repoError: msg }).where(eq(works.id, w.id));
    return { status: "error", error: msg };
  }
  const data = parseRepo((await res.json()) as Record<string, unknown>);
  const json = JSON.stringify(data);
  const changed = json !== w.repoData;
  await db.update(works).set({ repoData: json, repoEtag: res.headers.get("etag"), repoSyncedAt: now, repoError: null }).where(eq(works.id, w.id));
  return { status: changed ? "changed" : "same" };
}

export async function runWorksSync(settings: AllSettings, opts: { force?: boolean; ids?: number[] } = {}) {
  const s = settings.works;
  const now = Date.now();
  if (!opts.force && (await pausedUntil()) > now) return { synced: 0, changed: 0, paused: true };
  const env = await getEnv();
  const db = await getDb();
  const due = await db
    .select()
    .from(works)
    .where(
      opts.ids?.length
        ? and(isNotNull(works.repo), inArray(works.id, opts.ids.slice(0, 20)))
        : and(isNotNull(works.repo), opts.force ? undefined : or(isNull(works.repoSyncedAt), lt(works.repoSyncedAt, now - s.syncHours * 3_600_000))),
    )
    .orderBy(sql`${works.repoSyncedAt} IS NOT NULL`, asc(works.repoSyncedAt))
    .limit(Math.min(20, s.batchSize))
    .all();
  let changed = 0;
  const paths: string[] = [];
  for (const w of due) {
    const r = await syncWork(w, env);
    if (r.status === "rate") break;
    if (r.status === "changed") {
      changed++;
      if (w.status === "published") {
        paths.push(`/works/${w.slug}`);
        await syncWorkSearch(w.id, false);
      }
    }
  }
  if (paths.length) {
    await revalidateSection("works", paths);
    const { purgeSearchIndex } = await import("./revalidate");
    purgeSearchIndex();
  }
  return { synced: due.length, changed, paused: false };
}
