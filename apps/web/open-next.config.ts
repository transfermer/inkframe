import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

/**
 * Workers Free friendly caching:
 * - Incremental cache: Workers KV (binding NEXT_INC_CACHE_KV). No R2 needed.
 * - Tag cache: D1 "next mode" (binding NEXT_TAG_CACHE_D1) for revalidateTag/revalidatePath.
 * - Queue: memory queue (self service binding). INKFRAME never uses time-based
 *   revalidation, so the queue only sees rare stale hits; no Durable Objects required.
 */
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
  tagCache: d1NextTagCache,
  queue: memoryQueue,
  enableCacheInterception: true,
});
