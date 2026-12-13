import tx from "@locale/components/mdx";
import type { ReactNode } from "react";

/** Server-rendered whitelisted MDX components (keyed by their hast tag). */

function Note({ title, type, children }: { title?: string; type?: string; children?: ReactNode }) {
  return (
    <aside className="mdx-note" data-type={type}>
      <b className="k">{title ?? "<Note>"}</b>
      {children}
    </aside>
  );
}

function Callout({ title, children }: { title?: string; type?: string; children?: ReactNode }) {
  return (
    <aside className="mdx-callout">
      <div className="t">
        <span className="dot" />
        {title ?? tx.tip}
      </div>
      <div>{children}</div>
    </aside>
  );
}

function Figure({ src, alt, caption }: { src?: string; alt?: string; caption?: string }) {
  if (!src) return null;
  const isMedia = src.startsWith("/m/");
  return (
    <figure className="mdx-figure">
      <img
        src={src}
        srcSet={isMedia ? `${src}?w=640 640w, ${src}?w=1280 1280w, ${src}?w=1920 1920w` : undefined}
        sizes={isMedia ? "(max-width: 960px) 100vw, 760px" : undefined}
        alt={alt ?? ""}
        loading="lazy"
        decoding="async"
      />
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

function GitHubRepo({ repo, description, language, stars }: { repo?: string; description?: string; language?: string; stars?: string }) {
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  return (
    <a className="mdx-repo" href={`https://github.com/${repo}`} rel="noopener noreferrer">
      <div>
        <b>{repo}</b>
        {description ? <p>{description}</p> : null}
      </div>
      <div className="mono">
        {language ? <span className="tag">{language}</span> : null} {stars ? `★ ${stars}` : "GitHub →"}
      </div>
    </a>
  );
}

export const mdxComponents = {
  "mdx-note": Note,
  "mdx-callout": Callout,
  "mdx-figure": Figure,
  "mdx-github-repo": GitHubRepo,
};
