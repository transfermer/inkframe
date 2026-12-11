/** Tiny IPv4 / IPv6 + CIDR helpers (no deps, pure string → bigint). */

function v4(ip: string): bigint | null {
  const m = ip.split(".");
  if (m.length !== 4) return null;
  let n = 0n;
  for (const p of m) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const x = Number(p);
    if (x > 255) return null;
    n = (n << 8n) | BigInt(x);
  }
  return n;
}

function v6(ip: string): bigint | null {
  let s = ip.toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  const pct = s.indexOf("%");
  if (pct >= 0) s = s.slice(0, pct);
  // IPv4-mapped tail (::ffff:1.2.3.4)
  const lastColon = s.lastIndexOf(":");
  if (s.includes(".") && lastColon >= 0) {
    const tail = v4(s.slice(lastColon + 1));
    if (tail == null) return null;
    s = `${s.slice(0, lastColon + 1)}${(tail >> 16n).toString(16)}:${(tail & 0xffffn).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  let n = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    n = (n << 16n) | BigInt(parseInt(g, 16));
  }
  return n;
}

export type ParsedIp = { v: 4 | 6; n: bigint };

export function parseIp(ip: string): ParsedIp | null {
  const s = ip.trim();
  const a = v4(s);
  if (a != null) return { v: 4, n: a };
  const b = v6(s);
  if (b != null) {
    // Treat IPv4-mapped IPv6 as IPv4 so 1.2.3.0/24 also matches ::ffff:1.2.3.4
    if (b >> 32n === 0xffffn) return { v: 4, n: b & 0xffffffffn };
    return { v: 6, n: b };
  }
  return null;
}

export type ParsedCidr = { v: 4 | 6; net: bigint; bits: number };

export function parseCidr(cidr: string): ParsedCidr | null {
  const [addr, bitsRaw] = cidr.trim().split("/");
  const ip = parseIp(addr ?? "");
  if (!ip) return null;
  const max = ip.v === 4 ? 32 : 128;
  const bits = bitsRaw === undefined ? max : Number(bitsRaw);
  if (!Number.isInteger(bits) || bits < 0 || bits > max) return null;
  const shift = BigInt(max - bits);
  return { v: ip.v, net: (ip.n >> shift) << shift, bits };
}

export function cidrContains(c: ParsedCidr, ip: ParsedIp) {
  if (c.v !== ip.v) return false;
  const max = c.v === 4 ? 32 : 128;
  const shift = BigInt(max - c.bits);
  return (ip.n >> shift) << shift === c.net;
}

/** Normalized textual form used as the ban key ("1.2.3.4", "2001:db8::/32"). */
export function normalizeBanValue(raw: string): { kind: "ip" | "cidr"; value: string } | null {
  const s = raw.trim();
  if (!s) return null;
  if (s.includes("/")) {
    const c = parseCidr(s);
    if (!c) return null;
    return { kind: "cidr", value: s.toLowerCase() };
  }
  const ip = parseIp(s);
  if (!ip) return null;
  return { kind: "ip", value: s.toLowerCase() };
}
