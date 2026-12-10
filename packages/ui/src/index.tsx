import type { ComponentPropsWithoutRef, ReactNode } from "react";

/** Shared presentational primitives for the front site and the admin.
 *  All styles live in ./styles.css (design tokens + components). */

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");

export function Logo({ as = "span", href, className }: { as?: "span" | "a"; href?: string; className?: string }) {
  const inner = (
    <>
      INKFRAME<span>.</span>
    </>
  );
  if (as === "a") return <a href={href ?? "/"} className={cx("logo", className)}>{inner}</a>;
  return <span className={cx("logo", className)}>{inner}</span>;
}

type BtnVariant = { primary?: boolean; small?: boolean; ghost?: boolean };

export function Button({ primary, small, ghost, className, ...rest }: ComponentPropsWithoutRef<"button"> & BtnVariant) {
  return <button {...rest} className={cx("btn", primary && "pri", small && "sm", ghost && "ghost", className)} />;
}

export function LinkButton({ primary, small, ghost, className, ...rest }: ComponentPropsWithoutRef<"a"> & BtnVariant) {
  return <a {...rest} className={cx("btn", primary && "pri", small && "sm", ghost && "ghost", className)} />;
}

export function Tag({ children, href, className }: { children: ReactNode; href?: string; className?: string }) {
  if (href) return <a href={href} className={cx("tag", className)}>{children}</a>;
  return <span className={cx("tag", className)}>{children}</span>;
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}

/** Status dot. `on` = accent (the only place the accent colour is used). */
export function Dot({ tone = "on", label }: { tone?: "on" | "off" | "mid"; label?: string }) {
  return <span className={cx("dot", tone !== "on" && tone)} aria-label={label} role={label ? "img" : undefined} />;
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="fld">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Panel({ title, children, last }: { title: ReactNode; children: ReactNode; last?: boolean }) {
  return (
    <section className="pn" style={last ? { borderBottom: 0 } : undefined}>
      <h5>{title}</h5>
      {children}
    </section>
  );
}

export function Mono({ children, className, muted }: { children: ReactNode; className?: string; muted?: boolean }) {
  return <span className={cx("mono", muted && "muted", className)}>{children}</span>;
}

export function Stat({ value, label }: { value: ReactNode; label: ReactNode }) {
  return (
    <div className="stat">
      <div className="v">{value}</div>
      <div className="k">{label}</div>
    </div>
  );
}

export function ScoreBar({ score }: { score: number }) {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <div className="score">
      <span className="big">{s}</span>
      <div className="bar" aria-hidden>
        <i style={{ width: `${s}%` }} />
      </div>
    </div>
  );
}

export { cx };
