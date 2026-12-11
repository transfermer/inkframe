/* INKFRAME proof-of-work solver (Web Worker). Finds nonce such that
   SHA-256(token + ":" + nonce) has >= difficulty leading zero bits.
   Uses WebCrypto; hashes are batched to amortise the async overhead. */
"use strict";
var enc = new TextEncoder();
function lz(b) {
  var n = 0;
  for (var i = 0; i < b.length; i++) {
    if (b[i] === 0) { n += 8; continue; }
    return n + Math.clz32(b[i]) - 24;
  }
  return n;
}
self.onmessage = async function (e) {
  var token = e.data.token, diff = e.data.difficulty, batch = 512, nonce = 0, t0 = Date.now();
  for (;;) {
    var jobs = [];
    for (var i = 0; i < batch; i++) jobs.push(crypto.subtle.digest("SHA-256", enc.encode(token + ":" + (nonce + i))));
    var res = await Promise.all(jobs);
    for (var j = 0; j < res.length; j++) {
      if (lz(new Uint8Array(res[j])) >= diff) {
        self.postMessage({ nonce: String(nonce + j), ms: Date.now() - t0, tries: nonce + j + 1 });
        return;
      }
    }
    nonce += batch;
    if (nonce % 65536 === 0) self.postMessage({ progress: nonce });
  }
};
