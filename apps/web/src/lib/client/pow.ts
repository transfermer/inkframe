/** Fetch a PoW challenge for `scope` and solve it in the Web Worker (public/pow-worker.v1.js). */
export type PowToken = { token: string; nonce: string };

export function solvePow(scope: string): { promise: Promise<PowToken>; cancel: () => void } {
  let worker: Worker | null = null;
  const promise = fetch("/api/pow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope }) })
    .then(async (r) => {
      const j = (await r.json()) as { token: string; difficulty: number; error?: string };
      if (!r.ok) throw new Error(j.error || "無法取得驗證");
      return j;
    })
    .then(
      (c) =>
        new Promise<PowToken>((resolve, reject) => {
          worker = new Worker("/pow-worker.v1.js");
          worker.onmessage = (e: MessageEvent<{ nonce?: string }>) => {
            if (e.data.nonce) {
              resolve({ token: c.token, nonce: e.data.nonce });
              worker?.terminate();
            }
          };
          worker.onerror = () => reject(new Error("驗證程式無法執行"));
          worker.postMessage({ token: c.token, difficulty: c.difficulty });
        }),
    );
  promise.catch(() => {});
  return { promise, cancel: () => worker?.terminate() };
}
