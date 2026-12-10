import { sql } from "drizzle-orm";
import { blob, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** All timestamps are unix epoch milliseconds (UTC). */
const now = sql`(unixepoch() * 1000)`;

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email"),
    githubId: integer("github_id"),
    githubLogin: text("github_login"), // lower-case login, used for invites
    avatarUrl: text("avatar_url"),
    role: text("role", { enum: ["admin", "editor", "author", "contributor"] }).notNull().default("contributor"),
    status: text("status", { enum: ["active", "invited", "disabled"] }).notNull().default("active"),
    createdAt: integer("created_at").notNull().default(now),
    lastLoginAt: integer("last_login_at"),
  },
  (t) => [uniqueIndex("users_github_id_uq").on(t.githubId), uniqueIndex("users_github_login_uq").on(t.githubLogin)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha-256(token) hex; the raw token only lives in the cookie
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull().default(now),
    lastSeenAt: integer("last_seen_at").notNull().default(now),
    expiresAt: integer("expires_at").notNull(),
    userAgent: text("user_agent"),
    ip: text("ip"),
    method: text("method"), // passkey | github | setup | dev
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey(), // credential id (base64url)
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(), // base64url COSE key
    counter: integer("counter").notNull().default(0),
    transports: text("transports"), // json string[]
    deviceType: text("device_type"),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull().default(false),
    name: text("name"),
    createdAt: integer("created_at").notNull().default(now),
    lastUsedAt: integer("last_used_at"),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
);

export const authChallenges = sqliteTable("auth_challenges", {
  id: text("id").primaryKey(),
  challenge: text("challenge").notNull(),
  kind: text("kind", { enum: ["register", "login", "oauth"] }).notNull(),
  userId: text("user_id"),
  expiresAt: integer("expires_at").notNull(),
});

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    parentId: integer("parent_id"),
    description: text("description"),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("categories_slug_uq").on(t.slug), index("categories_parent_idx").on(t.parentId)],
);

export const tags = sqliteTable(
  "tags",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
  },
  (t) => [uniqueIndex("tags_slug_uq").on(t.slug)],
);

const contentColumns = {
  title: text("title").notNull().default(""),
  slug: text("slug").notNull(),
  excerpt: text("excerpt"),
  source: text("source").notNull().default(""),
  /** Sanitized HAST JSON compiled in the browser at save time and re-sanitized on the server. */
  hast: text("hast"),
  status: text("status", { enum: ["draft", "published", "scheduled"] }).notNull().default("draft"),
  visibility: text("visibility", { enum: ["public", "unlisted", "private"] }).notNull().default("public"),
  publishedAt: integer("published_at"),
  seoTitle: text("seo_title"),
  seoDescription: text("seo_description"),
  ogImage: text("og_image"),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: integer("created_at").notNull().default(now),
  updatedAt: integer("updated_at").notNull().default(now),
};

export const posts = sqliteTable(
  "posts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ...contentColumns,
    format: text("format", { enum: ["md", "mdx"] }).notNull().default("mdx"),
    cover: text("cover"),
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    readingMinutes: integer("reading_minutes").notNull().default(1),
  },
  (t) => [
    uniqueIndex("posts_slug_uq").on(t.slug),
    index("posts_status_pub_idx").on(t.status, t.publishedAt),
    index("posts_category_idx").on(t.categoryId),
  ],
);

export const pages = sqliteTable(
  "pages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ...contentColumns,
    type: text("type", { enum: ["mdx", "markdown", "html"] }).notNull().default("mdx"),
    showInNav: integer("show_in_nav", { mode: "boolean" }).notNull().default(false),
    navOrder: integer("nav_order").notNull().default(0),
  },
  (t) => [uniqueIndex("pages_slug_uq").on(t.slug)],
);

/** Versioning for posts and pages (entity_type = post | page). Every save creates a row;
 *  autosaves update the newest autosave row instead of stacking. */
export const postRevisions = sqliteTable(
  "post_revisions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entityType: text("entity_type", { enum: ["post", "page"] }).notNull().default("post"),
    entityId: integer("entity_id").notNull(),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    source: text("source").notNull(),
    hast: text("hast"),
    kind: text("kind", { enum: ["manual", "autosave", "publish", "restore"] }).notNull().default("manual"),
    note: text("note"),
    authorId: text("author_id"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("revisions_entity_idx").on(t.entityType, t.entityId, t.version)],
);

export const postTags = sqliteTable(
  "post_tags",
  {
    postId: integer("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
    tagId: integer("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] }), index("post_tags_tag_idx").on(t.tagId)],
);

export const media = sqliteTable(
  "media",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shortId: text("short_id").notNull(),
    key: text("key").notNull(), // storage key of the largest variant
    driver: text("driver").notNull(),
    url: text("url"), // origin url when the driver has a public one
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    /** { "640": { key, w, h, bytes }, ... } */
    sizes: text("sizes"),
    /** Exif subset extracted in the browser (camera, lens, exposure, takenAt, gps stripped by default). */
    exif: text("exif"),
    alt: text("alt"),
    title: text("title"),
    uploaderId: text("uploader_id"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [uniqueIndex("media_short_uq").on(t.shortId)],
);

/** Blob store for the `d1` storage driver (zero-config fallback / local dev). */
export const mediaBlobs = sqliteTable("media_blobs", {
  key: text("key").primaryKey(),
  mime: text("mime").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(), // json
  updatedAt: integer("updated_at").notNull().default(now),
});

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: integer("reset_at").notNull(),
});

export type User = typeof users.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type Page = typeof pages.$inferSelect;
export type Media = typeof media.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Tag = typeof tags.$inferSelect;
export type Revision = typeof postRevisions.$inferSelect;
