import type { ReactNode } from "react";

export function Top({ crumb, children }: { crumb: ReactNode; children?: ReactNode }) {
  return (
    <div className="top">
      <span className="crumb">{crumb}</span>
      <div className="acts">{children}</div>
    </div>
  );
}
