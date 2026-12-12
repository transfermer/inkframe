import { Tag } from "@inkframe/ui";
import { t } from "@/i18n/zh-Hant";
import { fmtDate, pad2 } from "@/lib/format";
import type { PostListItem } from "@/server/queries";

export function PostRows({ items, start = 1, tz }: { items: PostListItem[]; start?: number; tz: string }) {
  if (!items.length) return <div className="empty">{t.site.noPosts}</div>;
  return (
    <>
      {items.map((p, i) => (
        <article className="row" key={p.id}>
          <span className="n">{pad2(start + i)}</span>
          <div>
            <h3>
              <a href={`/posts/${p.slug}`}>{p.title}</a>
            </h3>
            {p.excerpt ? <p>{p.excerpt}</p> : null}
          </div>
          <div className="tags">
            {p.tags.slice(0, 3).map((tg) => (
              <Tag key={tg.slug} href={`/tag/${tg.slug}`}>{tg.name}</Tag>
            ))}
          </div>
          <div className="d">{fmtDate(p.publishedAt, "md", tz)}</div>
        </article>
      ))}
    </>
  );
}
