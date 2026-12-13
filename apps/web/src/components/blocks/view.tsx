import tx from "@locale/components/blocks/view";
import { Tag } from "@inkframe/ui";
import { Fragment, type ReactNode } from "react";
import { COLUMN_TEMPLATE, type Block, type BlocksDoc } from "@/lib/blocks/types";
import { RenderHast } from "@/lib/mdx/render";
import { PostRows } from "@/components/post-rows";
import type { PostListItem } from "@/server/queries";
import type { PublicWork } from "@/server/works";

/**
 * Pure renderer for block pages. Used by the static (ISR) page AND the admin live preview,
 * so both draw exactly the same markup with the same design tokens. No data fetching here:
 * dynamic blocks get their rows from `data` (server: src/server/blocks.ts loadBlocksData).
 */

export type BlockData =
  | { kind: "posts"; items: PostListItem[]; more?: string }
  | { kind: "works"; items: PublicWork[] }
  | { kind: "links"; items: { id: number; name: string; url: string; avatar: string | null; description: string | null; status: string }[] }
  | { kind: "photos"; album: { slug: string; title: string } | null; items: { shortId: string; width: number; height: number; alt: string; widths: number[] }[] };

type Ctx = { data: Record<string, BlockData | undefined>; tz: string; preview?: boolean };

function Head({ title, more }: { title: string; more?: ReactNode }) {
  if (!title && !more) return null;
  return (
    <div className="blk-h">
      <span>{title}</span>
      {more}
    </div>
  );
}

function Empty({ ctx, text }: { ctx: Ctx; text: string }) {
  return ctx.preview ? <div className="empty">{text}</div> : null;
}

function One({ b, ctx }: { b: Block; ctx: Ctx }) {
  const attrs = { "data-block": b.type, "data-block-id": b.id };
  switch (b.type) {
    case "hero": {
      const p = b.props;
      return (
        <section className={`blk blk-hero${p.image ? " has-img" : ""}`} {...attrs}>
          {p.image ? null : <div className="mono muted">{p.kicker}</div>}
          <div>
            {p.image && p.kicker ? <div className="mono muted" style={{ marginBottom: 12 }}>{p.kicker}</div> : null}
            <h1>{p.title}</h1>
            {p.image && p.subtitle ? <p className="sub" style={{ marginTop: 16 }}>{p.subtitle}</p> : null}
          </div>
          {p.image ? <img src={p.image} alt="" /> : <p className="sub">{p.subtitle}</p>}
        </section>
      );
    }
    case "richtext":
      return (
        <section className="blk prose blk-text" {...attrs}>
          {b.props.hast ? <RenderHast hast={b.props.hast} /> : <Empty ctx={ctx} text={tx.emptyTextBlock} />}
        </section>
      );
    case "image": {
      const p = b.props;
      if (!p.src) return <Empty ctx={ctx} text={tx.noImageSelectedYet} />;
      const img = <img src={p.src} alt={p.alt} loading="lazy" />;
      return (
        <figure className={`blk blk-img w-${p.width}`} {...attrs}>
          {p.href ? <a href={p.href}>{img}</a> : img}
          {p.caption ? <figcaption>{p.caption}</figcaption> : null}
        </figure>
      );
    }
    case "photos": {
      const d = ctx.data[b.id];
      const items = d?.kind === "photos" ? d.items : [];
      const album = d?.kind === "photos" ? d.album : null;
      return (
        <section className="blk" {...attrs}>
          <Head title={b.props.title} more={<a href={album ? `/photos/${album.slug}` : "/photos"}>{tx.allPhotos}</a>} />
          {items.length ? (
            <div className="blk-gal">
              {items.map((x) => (
                <a key={x.shortId} href={album ? `/photos/${album.slug}` : "/photos"}>
                  <img src={`/m/${x.shortId}?w=${x.widths.find((w) => w >= 640) ?? x.widths[x.widths.length - 1] ?? 640}`} alt={x.alt} loading="lazy" width={x.width} height={x.height} />
                </a>
              ))}
            </div>
          ) : (
            <Empty ctx={ctx} text={tx.albumHasNoPhotos} />
          )}
        </section>
      );
    }
    case "works": {
      const d = ctx.data[b.id];
      const items = d?.kind === "works" ? d.items : [];
      return (
        <section className="blk" {...attrs}>
          <Head title={b.props.title} more={<a href="/works">{tx.allWorks}</a>} />
          {items.length ? (
            <div className="works-grid">
              {items.map((w) => (
                <article className="work-card" key={w.id}>
                  <a href={`/works/${w.slug}`} className="work-cover">
                    {w.cover ? <img src={w.cover} alt="" loading="lazy" /> : <span className="mono">{w.title.slice(0, 2)}</span>}
                  </a>
                  <div className="work-body">
                    <div className="mono muted">{[w.year, w.featured ? tx.featured : null, w.repoData ? `★ ${w.repoData.stars}` : null].filter(Boolean).join(" · ")}</div>
                    <h3><a href={`/works/${w.slug}`}>{w.title}</a></h3>
                    {w.summary ? <p>{w.summary}</p> : null}
                    <div className="tags">{w.tags.slice(0, 4).map((t) => <Tag key={t}>{t}</Tag>)}</div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty ctx={ctx} text={tx.noPublishedWorks} />
          )}
        </section>
      );
    }
    case "posts": {
      const d = ctx.data[b.id];
      const items = d?.kind === "posts" ? d.items : [];
      return (
        <section className="blk" {...attrs}>
          <Head title={b.props.title} more={d?.kind === "posts" && d.more ? <a href={d.more}>{tx.more}</a> : undefined} />
          <div className="list">
            <PostRows items={items} tz={ctx.tz} />
          </div>
        </section>
      );
    }
    case "links": {
      const d = ctx.data[b.id];
      const items = d?.kind === "links" ? d.items : [];
      return (
        <section className="blk" {...attrs}>
          <Head title={b.props.title} more={<a href="/links">{tx.allLinks2}</a>} />
          {items.length ? (
            <div className="links-grid">
              {items.map((l) => (
                <a key={l.id} className={`link-card${l.status === "down" ? " down" : ""}`} href={l.url} target="_blank" rel="noopener" data-status={l.status}>
                  {l.avatar ? <img src={l.avatar} alt="" width={48} height={48} loading="lazy" /> : <span className="link-av big">{l.name.slice(0, 1)}</span>}
                  <div>
                    <b>{l.name}</b>
                    {l.description ? <p>{l.description}</p> : null}
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <Empty ctx={ctx} text={tx.noLinks} />
          )}
        </section>
      );
    }
    case "cta": {
      const p = b.props;
      return (
        <section className={`blk blk-cta${p.dark ? " dark" : ""}`} {...attrs}>
          <div>
            <h3>{p.title}</h3>
            {p.text ? <p style={{ marginTop: 8 }}>{p.text}</p> : null}
          </div>
          {p.label && p.href ? <a className={`btn${p.dark ? "" : " pri"}`} href={p.href}>{p.label}</a> : null}
        </section>
      );
    }
    case "columns": {
      const p = b.props;
      const cols = (b.columns ?? []).slice(0, p.count);
      return (
        <section className="blk blk-cols" style={{ gridTemplateColumns: COLUMN_TEMPLATE[p.ratio]?.[p.count] ?? "1fr 1fr" }} {...attrs}>
          {cols.map((col, i) => (
            <div key={i} className="blk-col">
              {col.map((c) => <One key={c.id} b={c} ctx={ctx} />)}
            </div>
          ))}
        </section>
      );
    }
    case "spacer":
      return <div className="blk-sp" style={{ height: b.props.size, borderBottom: b.props.line ? "var(--b)" : undefined, marginBottom: b.props.line ? b.props.size : 0 }} aria-hidden {...attrs} />;
    case "embed": {
      const p = b.props;
      if (!p.src) return <Empty ctx={ctx} text={tx.noEmbedUrlSet} />;
      return (
        <section className="blk" {...attrs}>
          <div className="blk-embed" style={{ aspectRatio: p.ratio.replace(":", " / ") }}>
            <iframe src={p.src} title={p.title || tx.embeddedContent} loading="lazy" allow="encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" />
          </div>
        </section>
      );
    }
    default:
      return null;
  }
}

export function BlocksView({ doc, data, tz, preview }: { doc: BlocksDoc; data: Record<string, BlockData | undefined>; tz: string; preview?: boolean }) {
  const ctx: Ctx = { data, tz, preview };
  return (
    <div className="blocks">
      {doc.blocks.map((b) => (
        <Fragment key={b.id}>
          <One b={b} ctx={ctx} />
        </Fragment>
      ))}
    </div>
  );
}
