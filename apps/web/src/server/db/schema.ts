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
    role: text("role", { enum: ["admin", "editor", "author", "contributor", "guest"] }).notNull().default("contributor"),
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
    /** Phase 2: per-post comment switch (1 = open). */
    commentsEnabled: integer("comments_enabled", { mode: "boolean" }).notNull().default(true),
    /** Phase 2: browser-generated OG card (media short id) + the title/site key it was drawn from. */
    ogAuto: text("og_auto"),
    ogAutoKey: text("og_auto_key"),
    /** Phase 3: recycle bin (soft delete). Non-null = in 回收桶; status is forced to draft meanwhile. */
    deletedAt: integer("deleted_at"),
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
    type: text("type", { enum: ["mdx", "markdown", "html", "blocks"] }).notNull().default("mdx"),
    showInNav: integer("show_in_nav", { mode: "boolean" }).notNull().default(false),
    navOrder: integer("nav_order").notNull().default(0),
    /** Phase 3: recycle bin (soft delete). */
    deletedAt: integer("deleted_at"),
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

// ── Phase 2: comments, anti-spam, notifications ───────────────────────────────

export const comments = sqliteTable(
  "comments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    postId: integer("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
    parentId: integer("parent_id"),
    /** 0..2 (three visible levels). */
    depth: integer("depth").notNull().default(0),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    /** sha-256(lower(trim(email))) for anonymous guests; identity + avatar seed. Raw email is never stored. */
    emailHash: text("email_hash"),
    /** Raw Markdown-subset source; rendered + escaped in the browser (and admin). */
    body: text("body").notNull(),
    status: text("status", { enum: ["pending", "approved", "spam", "deleted"] }).notNull().default("pending"),
    likes: integer("likes").notNull().default(0),
    /** Kept for moderation (ban from comment). */
    ip: text("ip"),
    userAgent: text("user_agent"),
    spamReason: text("spam_reason"),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
    approvedAt: integer("approved_at"),
  },
  (t) => [
    index("comments_post_status_idx").on(t.postId, t.status, t.id),
    index("comments_status_idx").on(t.status, t.id),
    index("comments_parent_idx").on(t.parentId),
    index("comments_email_idx").on(t.emailHash),
  ],
);

/** One row per (comment, voter). voter = "c:<sha256(cookie)>" or "i:<hmac(ip)>"; both are checked. */
export const commentLikes = sqliteTable(
  "comment_likes",
  {
    commentId: integer("comment_id").notNull().references(() => comments.id, { onDelete: "cascade" }),
    voter: text("voter").notNull(),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.voter] })],
);

/** Trusted commenters skip moderation. identity = "u:<userId>" | "e:<emailHash>". */
export const commentTrust = sqliteTable("comment_trust", {
  identity: text("identity").primaryKey(),
  label: text("label"),
  createdBy: text("created_by"),
  createdAt: integer("created_at").notNull().default(now),
});

/** Single-use ledger for PoW challenges (row written at verify time). */
export const powUsed = sqliteTable("pow_used", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at").notNull(),
});

export const bans = sqliteTable(
  "bans",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", { enum: ["ip", "cidr"] }).notNull(),
    value: text("value").notNull(),
    reason: text("reason"),
    expiresAt: integer("expires_at"),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [uniqueIndex("bans_value_uq").on(t.value)],
);

export const wafRules = sqliteTable("waf_rules", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  field: text("field", { enum: ["ua", "path", "country", "ip"] }).notNull(),
  op: text("op", { enum: ["contains", "equals", "prefix", "regex"] }).notNull(),
  value: text("value").notNull(),
  action: text("action", { enum: ["block", "challenge"] }).notNull().default("block"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  note: text("note"),
  hits: integer("hits").notNull().default(0),
  createdAt: integer("created_at").notNull().default(now),
});

export const securityEvents = sqliteTable(
  "security_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at").notNull(),
    kind: text("kind").notNull(), // ban | waf | rate | pow | honeypot | fast | keyword | links
    ip: text("ip"),
    country: text("country"),
    path: text("path"),
    ua: text("ua"),
    detail: text("detail"),
  },
  (t) => [index("security_events_at_idx").on(t.at)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["comment_pending", "comment_reply", "moderation_result", "link_down", "link_up", "system"] }).notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    readAt: integer("read_at"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.readAt, t.id)],
);

// ── Phase 3a: audit, recycle bin, search, friend links, works, photo wall ─────

/** Every admin mutation writes one row. diff = JSON { field: [before, after] } (values truncated). */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at").notNull(),
    actorId: text("actor_id"),
    actorName: text("actor_name"),
    /** "<entity>.<verb>", e.g. post.update, media.trash, settings.update */
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    entityLabel: text("entity_label"),
    summary: text("summary"),
    diff: text("diff"),
    ipHash: text("ip_hash"),
  },
  (t) => [index("audit_at_idx").on(t.at), index("audit_entity_idx").on(t.entityType, t.entityId), index("audit_actor_idx").on(t.actorId, t.at)],
);

/** 回收桶. Posts / pages keep their row (deleted_at set) and store only their previous status here;
 *  every other entity is removed from its table and its full snapshot lives in `data` until restore/purge. */
export const trash = sqliteTable(
  "trash",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    label: text("label").notNull(),
    data: text("data").notNull(),
    deletedBy: text("deleted_by"),
    deletedByName: text("deleted_by_name"),
    deletedAt: integer("deleted_at").notNull(),
  },
  (t) => [index("trash_at_idx").on(t.deletedAt), uniqueIndex("trash_entity_uq").on(t.entityType, t.entityId)],
);

/** One compact, pre-extracted document per public post/page/work, written at save time.
 *  The search index route only concatenates these rows (no parsing on the request path). */
export const searchDocs = sqliteTable(
  "search_docs",
  {
    key: text("key").primaryKey(), // post:12 | page:3 | work:5
    kind: text("kind").notNull(),
    refId: integer("ref_id").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    tags: text("tags").notNull().default(""),
    headings: text("headings").notNull().default(""),
    body: text("body").notNull().default(""),
    date: integer("date"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("search_docs_kind_idx").on(t.kind, t.refId)],
);

export const friendLinks = sqliteTable(
  "friend_links",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    avatar: text("avatar"),
    description: text("description"),
    groupName: text("group_name").notNull().default(""),
    sort: integer("sort").notNull().default(0),
    /** Manually hidden by the admin. */
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    /** unknown | ok | down (down = failCount ≥ threshold → 失聯) */
    status: text("status", { enum: ["unknown", "ok", "down"] }).notNull().default("unknown"),
    failCount: integer("fail_count").notNull().default(0),
    latencyMs: integer("latency_ms"),
    lastCode: integer("last_code"),
    lastError: text("last_error"),
    lastCheckedAt: integer("last_checked_at"),
    lastOkAt: integer("last_ok_at"),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [index("friend_links_check_idx").on(t.lastCheckedAt), index("friend_links_group_idx").on(t.groupName, t.sort)],
);

export const works = sqliteTable(
  "works",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    summary: text("summary"),
    /** Plain text / light Markdown (paragraphs, links), rendered escaped. */
    description: text("description"),
    cover: text("cover"),
    tags: text("tags").notNull().default("[]"),
    /** [{ label, url }] */
    links: text("links").notNull().default("[]"),
    /** owner/name, optional */
    repo: text("repo"),
    /** { stars, forks, description, language, topics, pushedAt, htmlUrl, archived } */
    repoData: text("repo_data"),
    repoEtag: text("repo_etag"),
    repoSyncedAt: integer("repo_synced_at"),
    repoError: text("repo_error"),
    status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    sort: integer("sort").notNull().default(0),
    year: integer("year"),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [uniqueIndex("works_slug_uq").on(t.slug), index("works_sync_idx").on(t.repoSyncedAt)],
);

export const albums = sqliteTable(
  "albums",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    coverMediaId: integer("cover_media_id"),
    visibility: text("visibility", { enum: ["public", "hidden"] }).notNull().default("public"),
    sort: integer("sort").notNull().default(0),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [uniqueIndex("albums_slug_uq").on(t.slug)],
);

export const albumPhotos = sqliteTable(
  "album_photos",
  {
    albumId: integer("album_id").notNull().references(() => albums.id, { onDelete: "cascade" }),
    mediaId: integer("media_id").notNull().references(() => media.id, { onDelete: "cascade" }),
    sort: integer("sort").notNull().default(0),
    caption: text("caption"),
  },
  (t) => [primaryKey({ columns: [t.albumId, t.mediaId] }), index("album_photos_media_idx").on(t.mediaId)],
);

// ── Phase 3b: email subscriptions (Resend) ─────────────────────────────────────

/** Double opt-in subscribers. The raw email is needed to send; it is never shown publicly. */
export const subscribers = sqliteTable(
  "subscribers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull(),
    emailHash: text("email_hash").notNull(),
    status: text("status", { enum: ["pending", "confirmed", "unsubscribed"] }).notNull().default("pending"),
    /** Random secret for the confirm + unsubscribe links (rotated on re-subscribe). */
    token: text("token").notNull(),
    /** { all: boolean, categories: slug[], tags: slug[] } */
    scope: text("scope").notNull().default('{"all":true,"categories":[],"tags":[]}'),
    ipHash: text("ip_hash"),
    confirmSentAt: integer("confirm_sent_at"),
    confirmedAt: integer("confirmed_at"),
    unsubscribedAt: integer("unsubscribed_at"),
    lastSentAt: integer("last_sent_at"),
    sentCount: integer("sent_count").notNull().default(0),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [uniqueIndex("subscribers_email_uq").on(t.emailHash), uniqueIndex("subscribers_token_uq").on(t.token), index("subscribers_status_idx").on(t.status, t.id)],
);

/** One new-post mailing per post (ever). The cron walks confirmed subscribers by id (cursor). */
export const mailCampaigns = sqliteTable(
  "mail_campaigns",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    postId: integer("post_id").notNull(),
    status: text("status", { enum: ["active", "done", "cancelled"] }).notNull().default("active"),
    cursor: integer("cursor").notNull().default(0),
    sent: integer("sent").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    lastError: text("last_error"),
    createdAt: integer("created_at").notNull().default(now),
    finishedAt: integer("finished_at"),
  },
  (t) => [uniqueIndex("mail_campaigns_post_uq").on(t.postId), index("mail_campaigns_status_idx").on(t.status, t.id)],
);

/** Sent-mail counter per UTC day (Resend free tier: 100/day, 3,000/month). */
export const mailDaily = sqliteTable("mail_daily", {
  day: text("day").primaryKey(),
  count: integer("count").notNull().default(0),
});

// ── Phase 4: analytics, ops (cron runs, error log, job state) ─────────────────

/** Cookie-less page views: one counter row per day (site timezone) × path. uniques = first view
 *  of that path by a daily salted visitor hash (see analytics_seen). */
export const analyticsPaths = sqliteTable(
  "analytics_paths",
  {
    day: text("day").notNull(),
    path: text("path").notNull(),
    views: integer("views").notNull().default(0),
    uniques: integer("uniques").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.path] }), index("analytics_paths_path_idx").on(t.path, t.day)],
);

/** Other dimensions per day. kind = "cdb" (key "country|device|browser", uniques = site-level
 *  unique visitors) or "ref" (key = external referrer host). One row per combination keeps a hit
 *  at ≤ 3 counter upserts. */
export const analyticsDims = sqliteTable(
  "analytics_dims",
  {
    day: text("day").notNull(),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    views: integer("views").notNull().default(0),
    uniques: integer("uniques").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.kind, t.key] })],
);

/** Daily salted visitor hashes (HMAC(secret, day|ip|ua) truncated; no IP stored). Only used to
 *  count uniques; rows older than 2 days are deleted by the cron. n = nonce of the inserting hit. */
export const analyticsSeen = sqliteTable(
  "analytics_seen",
  {
    day: text("day").notNull(),
    k: text("k").notNull(),
    n: text("n").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.k] })],
);

/** One row per cron tick: total duration + per-job { ms, ok, summary } JSON. Kept 7 days. */
export const cronRuns = sqliteTable(
  "cron_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at").notNull(),
    ms: integer("ms").notNull(),
    ok: integer("ok", { mode: "boolean" }).notNull().default(true),
    jobs: text("jobs").notNull().default("{}"),
  },
  (t) => [index("cron_runs_at_idx").on(t.at)],
);

/** Small server error log (unexpected exceptions only), throttled per isolate, cleaned by cron. */
export const errorLog = sqliteTable(
  "error_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at").notNull(),
    source: text("source").notNull(),
    message: text("message").notNull(),
    detail: text("detail"),
    path: text("path"),
  },
  (t) => [index("error_log_at_idx").on(t.at)],
);

/** Durable state for multi-tick jobs (backup progress, weekly report, last results). */
export const jobState = sqliteTable("job_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export type User = typeof users.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type Page = typeof pages.$inferSelect;
export type Media = typeof media.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Tag = typeof tags.$inferSelect;
export type Revision = typeof postRevisions.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type AuditRow = typeof auditLog.$inferSelect;
export type TrashRow = typeof trash.$inferSelect;
export type FriendLink = typeof friendLinks.$inferSelect;
export type Work = typeof works.$inferSelect;
export type Album = typeof albums.$inferSelect;
export type Subscriber = typeof subscribers.$inferSelect;
export type MailCampaign = typeof mailCampaigns.$inferSelect;
