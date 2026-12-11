/** Shared proof-of-work helpers (browser worker mirrors this in public/pow-worker.v1.js). */

/** Number of leading zero bits in a digest. */
export function leadingZeroBits(bytes: Uint8Array) {
  let n = 0;
  for (const b of bytes) {
    if (b === 0) {
      n += 8;
      continue;
    }
    return n + Math.clz32(b) - 24;
  }
  return n;
}

export type PowChallenge = {
  /** Opaque signed token: v1.<id>.<scope>.<difficulty>.<iat>.<exp>.<sig> */
  token: string;
  difficulty: number;
  expiresAt: number;
  issuedAt: number;
};

export type PowSolution = { token: string; nonce: string };
