import "server-only";
import { asc } from "drizzle-orm";
import { getDb } from "./db";
import { albums, categories, friendLinks, tags } from "./db/schema";
import { getSettings } from "./settings";

/** Select options for the page builder's dynamic blocks (admin render only). */
export async function builderOptions() {
  const db = await getDb();
  const [al, cats, tg, groups, settings] = await Promise.all([
    db.select({ slug: albums.slug, title: albums.title }).from(albums).orderBy(asc(albums.sort)).limit(100).all(),
    db.select({ slug: categories.slug, name: categories.name }).from(categories).orderBy(asc(categories.sort)).limit(200).all(),
    db.select({ slug: tags.slug, name: tags.name }).from(tags).limit(300).all(),
    db.selectDistinct({ g: friendLinks.groupName }).from(friendLinks).all(),
    getSettings(),
  ]);
  return { options: { albums: al, categories: cats, tags: tg, groups: groups.map((x) => x.g) }, tz: settings.site.timezone };
}
