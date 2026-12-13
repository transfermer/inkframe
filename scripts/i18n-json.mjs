#!/usr/bin/env node
/**
 * Dump a locale's dictionary as JSON for the Python smoke tests:
 *   node scripts/i18n-json.mjs [en|zh-Hant]   (default: $INKFRAME_LOCALE or en)
 * Output: { "<ns>.<key>": "text" } where <ns> is "common" or the source path, e.g.
 *   "components/admin/backup-manager.restoreComplete". Functions are called with placeholder strings "{0}", "{1}", …
 * so Python can fill them; English plural branches are exported as extra "<key>#one<i>" entries.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const loc = process.argv[2] || process.env.INKFRAME_LOCALE || "en";
if (loc !== "en" && loc !== "zh-Hant") { console.error(`unknown locale ${loc}`); process.exit(2); }
const dir = path.resolve(import.meta.dirname, "../apps/web/src/i18n", loc);
const out = {};
const flat = (o, at) => {
  for (const [k, v] of Object.entries(o)) {
    const p = `${at}.${k}`;
    if (typeof v === "function") {
      // Placeholders print as "{i}" but compare as numbers, so plural branches can be probed:
      // "<key>" is the form for counts != 1, "<key>#one<i>" (only when different) for arg i == 1.
      const ph = (i, n) => ({ toString: () => `{${i}}`, valueOf: () => n });
      const many = v(...Array.from({ length: v.length }, (_, i) => ph(i, 2)));
      out[p] = many;
      for (let j = 0; j < v.length; j++) {
        const one = v(...Array.from({ length: v.length }, (_, i) => ph(i, i === j ? 1 : 2)));
        if (one !== many) out[`${p}#one${j}`] = one;
      }
    }
    else if (v && typeof v === "object") flat(v, p);
    else out[p] = v;
  }
};
for (const f of fs.readdirSync(dir, { recursive: true }).map((f) => f.split(path.sep).join("/")).filter((f) => f.endsWith(".ts") && f !== "index.ts").sort()) {
  flat((await import(pathToFileURL(path.join(dir, f)).href)).default, f.slice(0, -3));
}
process.stdout.write(JSON.stringify(out));
