import tx from "@locale/server/blocks";
import "server-only";
import { z } from "zod";
import { embedSrc, safeHref } from "@/lib/blocks/embed";
import { BLOCK_META, defaultProps, MAX_BLOCKS, type Block, type BlocksDoc, type BlockType } from "@/lib/blocks/types";
import type { BlockData } from "@/components/blocks/view";
import { UserError } from "./actions/_util";
import { prepareHast } from "./content";

/**
 * Server side of the page builder: zod validation of the JSON the browser sends (never trusted:
 * unknown fields dropped, lengths capped, URLs checked, embeds whitelisted, rich-text HAST
 * re-sanitized) and the data the dynamic blocks need when a page is (re)generated.
 * Runs only in Server Actions and ISR renders, never per reader request.
 */

const MAX_DOC_BYTES = 1_500_000;

const s = (max: number) => z.string().max(max, tx.textTooLongMax(max));
const slugish = z.string().max(120).regex(/^[\p{L}\p{N}_-]*$/u, tx.slugsOnlyContainLetters);
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

const PROPS = {
  hero: z.object({ kicker: s(60), title: s(200), subtitle: s(600), image: s(500) }),
  richtext: z.object({ source: s(200_000), hast: z.string().max(1_400_000).nullable() }),
  image: z.object({ src: s(500), alt: s(300), caption: s(300), href: s(500), width: z.enum(["full", "wide", "narrow"]) }),
  photos: z.object({ title: s(80), album: slugish, limit: int(1, 48) }),
  works: z.object({ title: s(80), limit: int(1, 24), featuredOnly: z.boolean() }),
  posts: z.object({ title: s(80), category: slugish, tag: slugish, count: int(1, 30) }),
  links: z.object({ title: s(80), group: s(40) }),
  cta: z.object({ title: s(120), text: s(400), label: s(40), href: s(500), dark: z.boolean() }),
  columns: z.object({ count: z.union([z.literal(2), z.literal(3)]), ratio: z.enum(["equal", "wide-left", "wide-right"]) }),
  spacer: z.object({ size: int(0, 240), line: z.boolean() }),
  embed: z.object({ url: s(500), src: s(700), title: s(120), ratio: z.enum(["16:9", "4:3", "1:1"]) }),
} satisfies Record<BlockType, z.ZodType>;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/);
const leafTypes: BlockType[] = (Object.keys(PROPS) as BlockType[]).filter((t) => t !== "columns");
const raw = z.object({ id, type: z.enum(Object.keys(PROPS) as [BlockType, ...BlockType[]]), props: z.record(z.string(), z.unknown()).default({}), columns: z.array(z.array(z.unknown()).max(40)).max(3).optional() });

function label(b: { type: BlockType }, where: string) {
  return tx.text(where, BLOCK_META[b.type].label);
}

function fixProps(type: BlockType, input: Record<string, unknown>, where: string) {
  const r = PROPS[type].safeParse({ ...defaultProps(type), ...input });
  if (!r.success) throw new UserError(tx.text2(label({ type }, where), r.error.issues[0]?.message ?? tx.invalidFormat));
  const p = r.data as Record<string, unknown>;
  const url = (k: string, mailto: boolean) => {
    const v = safeHref(String(p[k] ?? ""), mailto);
    if (v === null) throw new UserError(tx.invalidUrl(label({ type }, where), String(p[k]).slice(0, 60)));
    p[k] = v;
  };
  switch (type) {
    case "hero":
      url("image", false);
      break;
    case "image":
      url("src", false);
      url("href", true);
      break;
    case "cta":
      url("href", true);
      break;
    case "richtext": {
      const src = String(p.source ?? "");
      if (src.trim() && !p.hast) throw new UserError(tx.notCompiledYetPlease(label({ type }, where)));
      p.hast = src.trim() ? prepareHast(p.hast as string) : null;
      break;
    }
    case "embed": {
      const u = String(p.url ?? "").trim();
      if (!u) p.src = "";
      else {
        const e = embedSrc(u);
        if (!e) throw new UserError(tx.onlyYoutubeVimeoCodepen(label({ type }, where)));
        p.url = u;
        p.src = e;
      }
      break;
    }
  }
  return p;
}

/** Validate + normalise a blocks document; returns the JSON string to store. */
export function validateBlocksSource(source: string): string {
  if (source.length > MAX_DOC_BYTES) throw new UserError(tx.pageContentTooLarge);
  let doc: unknown;
  try {
    doc = JSON.parse(source);
  } catch {
    throw new UserError(tx.invalidBlockData);
  }
  const top = z.object({ v: z.literal(1).default(1), blocks: z.array(z.unknown()).max(MAX_BLOCKS, tx.tooManyBlocksMax(MAX_BLOCKS)) }).safeParse(doc);
  if (!top.success) throw new UserError(top.error.issues[0]?.message ?? tx.invalidBlockData);
  const seen = new Set<string>();
  let total = 0;
  const one = (x: unknown, where: string, nested: boolean): Block => {
    const r = raw.safeParse(x);
    if (!r.success) throw new UserError(tx.invalidBlock(where));
    const b = r.data;
    if (seen.has(b.id)) throw new UserError(tx.duplicateBlockId(where));
    seen.add(b.id);
    if (++total > MAX_BLOCKS) throw new UserError(tx.tooManyBlocksMax(MAX_BLOCKS));
    if (nested && !leafTypes.includes(b.type)) throw new UserError(tx.columnsBlockCantContain(where));
    const props = fixProps(b.type, b.props, where);
    const out = { id: b.id, type: b.type, props } as Block;
    if (b.type === "columns") {
      const count = (props as { count: 2 | 3 }).count;
      const cols = (b.columns ?? []).slice(0, count);
      while (cols.length < count) cols.push([]);
      out.columns = cols.map((col, ci) => col.map((c, i) => one(c, tx.columnItem(where, ci + 1, i + 1), true)));
    }
    return out;
  };
  const blocks = top.data.blocks.map((b, i) => one(b, tx.block(i + 1), false));
  const out: BlocksDoc = { v: 1, blocks };
  const json = JSON.stringify(out);
  if (json.length > MAX_DOC_BYTES) throw new UserError(tx.pageContentTooLarge);
  return json;
}

// ── data for dynamic blocks (ISR render + admin preview) ──────────────────────

function walk(blocks: Block[], fn: (b: Block) => void) {
  for (const b of blocks) {
    fn(b);
    if (b.columns) for (const col of b.columns) walk(col, fn);
  }
}

export async function loadBlocksData(doc: BlocksDoc): Promise<Record<string, BlockData>> {
  const out: Record<string, BlockData> = {};
  const need = new Set<string>();
  walk(doc.blocks, (b) => need.add(b.type));
  if (![...need].some((t) => ["posts", "works", "photos", "links"].includes(t))) return out;
  const [{ listPublishedPosts, getCategoryBySlug, getTagBySlug }, { listPublicWorks }, { listPhotos }, { listPublicLinks }, { getSettings }] = await Promise.all([
    import("./queries"), import("./works"), import("./photos"), import("./links"), import("./settings"),
  ]);
  const works = need.has("works") ? await listPublicWorks(200) : [];
  const links = need.has("links") ? await listPublicLinks((await getSettings()).links.hideDown) : [];
  const jobs: Promise<void>[] = [];
  walk(doc.blocks, (b) => {
    if (b.type === "posts") {
      const p = b.props;
      jobs.push(
        (async () => {
          const [cat, tag] = await Promise.all([p.category ? getCategoryBySlug(p.category) : null, p.tag ? getTagBySlug(p.tag) : null]);
          if ((p.category && !cat) || (p.tag && !tag)) {
            out[b.id] = { kind: "posts", items: [] };
            return;
          }
          const r = await listPublishedPosts({ limit: Math.min(30, p.count || 5), categoryId: cat?.id, tagId: tag?.id });
          out[b.id] = { kind: "posts", items: r.items, more: cat ? `/category/${cat.slug}` : tag ? `/tag/${tag.slug}` : "/page/1" };
        })(),
      );
    } else if (b.type === "works") {
      out[b.id] = { kind: "works", items: works.filter((w) => !b.props.featuredOnly || w.featured).slice(0, b.props.limit || 6) };
    } else if (b.type === "links") {
      out[b.id] = { kind: "links", items: links.filter((l) => !b.props.group || l.groupName === b.props.group).map((l) => ({ id: l.id, name: l.name, url: l.url, avatar: l.avatar, description: l.description, status: l.status })) };
    } else if (b.type === "photos") {
      const p = b.props;
      jobs.push(
        (async () => {
          const r = await listPhotos(p.album || undefined, Math.min(48, p.limit || 8));
          out[b.id] = {
            kind: "photos",
            album: r.album ? { slug: r.album.slug, title: r.album.title } : null,
            items: r.photos.map((x) => ({ shortId: x.shortId, width: x.width, height: x.height, alt: x.alt ?? x.title ?? "", widths: x.widths })),
          };
        })(),
      );
    }
  });
  await Promise.all(jobs);
  return out;
}
