-- OpenNext D1 tag cache (binding NEXT_TAG_CACHE_D1 points at the same database).
-- Schema matches @opennextjs/cloudflare D1NextModeTagCache.
CREATE TABLE IF NOT EXISTS revalidations (tag TEXT NOT NULL, revalidatedAt INTEGER NOT NULL, stale INTEGER, expire INTEGER default NULL, UNIQUE(tag) ON CONFLICT REPLACE);
