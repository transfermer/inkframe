import tx from "@locale/components/works";
import { Tag } from "@inkframe/ui";
import { fmtDate } from "@/lib/format";
import type { RepoData } from "@/server/github-sync";
import type { PublicWork } from "@/server/works";

export function RepoCard({ repo, data, tz }: { repo: string; data: RepoData | null; tz: string }) {
  return (
    <a className="repo-card" href={data?.htmlUrl || `https://github.com/${repo}`} target="_blank" rel="noopener">
      <div className="mono repo-name">{repo}{data?.archived ? " · ARCHIVED" : ""}</div>
      {data?.description ? <p>{data.description}</p> : null}
      {data ? (
        <div className="repo-stats mono">
          <span>{`★ ${data.stars.toLocaleString("en")}`}</span>
          <span>{`⑂ ${data.forks.toLocaleString("en")}`}</span>
          {data.language ? <span>{data.language}</span> : null}
          {data.pushedAt ? <span>{tx.updated(fmtDate(Date.parse(data.pushedAt), "ymd", tz))}</span> : null}
        </div>
      ) : <div className="mono muted">{tx.notSyncedYet}</div>}
      {data?.topics.length ? <div className="repo-topics">{data.topics.slice(0, 6).map((t) => <span key={t} className="tag">{t}</span>)}</div> : null}
    </a>
  );
}

export function WorkCard({ w }: { w: PublicWork }) {
  return (
    <article className="work-card">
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
  );
}

/** Light text: paragraphs + autolinked http(s) URLs, everything escaped by React. */
export function PlainText({ text }: { text: string }) {
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return (
    <>
      {paras.map((p, i) => (
        <p key={i}>
          {p.split(/(https?:\/\/[^\s<>"]+)/g).map((seg, j) => (/^https?:\/\//.test(seg) ? <a key={j} href={seg} rel="noopener nofollow">{seg}</a> : <span key={j}>{seg}</span>))}
        </p>
      ))}
    </>
  );
}
