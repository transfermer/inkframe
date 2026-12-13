import { LANG_TAG } from "@/i18n/locale";

export const DEFAULT_TZ = "Asia/Taipei";

export function fmtDate(ms: number | null | undefined, style: "md" | "ymd" | "full" = "ymd", tz = DEFAULT_TZ) {
  if (!ms) return "—";
  const d = new Date(ms);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  if (style === "md") return `${p.month}.${p.day}`;
  if (style === "full") return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  return `${p.year}-${p.month}-${p.day}`;
}

export function fmtTime(ms: number | null | undefined, tz = DEFAULT_TZ) {
  if (!ms) return "—";
  return new Intl.DateTimeFormat(LANG_TAG, { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/** Server components: current time (kept out of render bodies for the purity lint). */
export const nowMs = () => Date.now();

/** a••••@example.com — for logs, the recycle bin and the audit trail. */
export function maskEmail(email: string) {
  const [u, d] = email.split("@");
  if (!d) return "••••";
  return `${u.slice(0, 1)}${"•".repeat(Math.min(4, Math.max(1, u.length - 1)))}@${d}`;
}
