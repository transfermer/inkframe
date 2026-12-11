"use server";

import { and, eq, ne } from "drizzle-orm";
import { isValidSlug, slugify } from "@/lib/slug";
import { requirePermission } from "../auth/session";
import { audit } from "../audit";
import { getDb } from "../db";
import { works } from "../db/schema";
import { REPO_RE, runWorksSync } from "../github-sync";
import { revalidateSection } from "../revalidate";
import { syncWorkSearch } from "../search";
import { getSettings } from "../settings";
import { trashWork } from "../trash";
import { act, UserError } from "./_util";

export type WorkInput = {
  id?: number; title: string; slug?: string; summary?: string; description?: string; cover?: string;
  tags: string[]; links: { label: string; url: string }[]; repo?: string; status: "draft" | "published";
  featured?: boolean; sort?: number; year?: number | null;
};

export async function saveWork(input: WorkInput) {
  return act(async () => {
    await requirePermission("works.manage");
    const db = await getDb();
    const title = input.title.trim().slice(0, 120);
    if (!title) throw new UserError("請填寫標題");
    const slug = slugify(input.slug || title);
    if (!slug || !isValidSlug(slug) || slug === "index") throw new UserError("網址代稱不可用");
    const dup = await db.select({ id: works.id }).from(works).where(input.id ? and(eq(works.slug, slug), ne(works.id, input.id)) : eq(works.slug, slug)).get();
    if (dup) throw new UserError("網址代稱已被其他作品使用");
    const repo = (input.repo ?? "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "").replace(/\/$/, "") || null;
    if (repo && !REPO_RE.test(repo)) throw new UserError("GitHub repo 格式應為 owner/name");
    const links = (input.links ?? [])
      .map((l) => ({ label: String(l.label ?? "").trim().slice(0, 40), url: String(l.url ?? "").trim().slice(0, 500) }))
      .filter((l) => l.url)
      .slice(0, 8);
    for (const l of links) if (!/^https?:\/\/[^\s]+$/i.test(l.url) && !l.url.startsWith("/")) throw new UserError(`連結網址不正確：${l.url}`);
    const cover = (input.cover ?? "").trim().slice(0, 500) || null;
    if (cover && !/^(https?:\/\/|\/m\/)/.test(cover)) throw new UserError("封面需為媒體庫短連結或 http(s) 網址");
    const values = {
      title, slug, summary: input.summary?.trim().slice(0, 300) || null, description: input.description?.slice(0, 20_000) || null, cover,
      tags: JSON.stringify([...new Set((input.tags ?? []).map((t) => t.trim().slice(0, 30)).filter(Boolean))].slice(0, 12)),
      links: JSON.stringify(links), repo, status: input.status === "published" ? ("published" as const) : ("draft" as const),
      featured: !!input.featured, sort: Math.round(Number(input.sort) || 0), year: input.year ? Math.round(Number(input.year)) || null : null, updatedAt: Date.now(),
    };
    const before = input.id ? await db.select().from(works).where(eq(works.id, input.id)).get() : null;
    if (input.id && !before) throw new UserError("找不到作品");
    let id = input.id;
    const repoChanged = before ? before.repo !== repo : !!repo;
    const reset = repoChanged ? { repoData: null, repoEtag: null, repoSyncedAt: null, repoError: null } : {};
    if (id) await db.update(works).set({ ...values, ...reset }).where(eq(works.id, id));
    else id = (await db.insert(works).values({ ...values, ...reset, createdAt: Date.now() }).returning({ id: works.id }).get()).id;
    // first sync of a newly bound repo happens right away (1 subrequest), later ones in the cron
    if (repo && repoChanged) await runWorksSync(await getSettings(), { ids: [id], force: true }).catch((e) => console.error("[works] sync", e));
    await syncWorkSearch(id);
    if (values.status === "published" || before?.status === "published") await revalidateSection("works", [`/works/${slug}`, before && before.slug !== slug ? `/works/${before.slug}` : ""].filter(Boolean));
    await audit({ action: !before ? "work.create" : before.status !== values.status ? (values.status === "published" ? "work.publish" : "work.unpublish") : "work.update", entityType: "work", entityId: id, label: title, before: before ?? null, after: values });
    return { id, slug };
  });
}

export async function deleteWork(id: number) {
  return act(async () => {
    const me = await requirePermission("works.manage");
    const w = await trashWork(id, me);
    if (!w) throw new UserError("找不到作品");
    await audit({ action: "work.trash", entityType: "work", entityId: id, label: w.title });
    return null;
  });
}

export async function syncWorksNow(ids: number[]) {
  return act(async () => {
    await requirePermission("works.manage");
    const r = await runWorksSync(await getSettings(), { ids, force: true });
    await audit({ action: "work.sync", entityType: "work", entityId: ids.slice(0, 20).join(","), label: "手動同步 GitHub", summary: `同步 ${r.synced}，變更 ${r.changed}` });
    return r;
  });
}
