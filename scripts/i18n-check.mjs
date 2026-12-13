#!/usr/bin/env node
/**
 * i18n guard (run in CI / before push):  node scripts/i18n-check.mjs
 *  1. No CJK characters in apps/web/src outside src/i18n/ — comments are ignored (scanned with the
 *     TypeScript scanner), so only string literals, template text, JSX text and regexes count.
 *     Genuinely needed CJK goes in ALLOW below with a reason.
 *  2. Key parity: every src/i18n/zh-Hant/<ns>.ts has exactly the keys of src/i18n/en/<ns>.ts
 *     (en is the source of truth), same value kind (string / function / object) and same arity.
 *     A namespace is the source path of the file that uses it (one module per file keeps client
 *     and worker chunks as small as inline strings were), plus the shared "common".
 *  3. Every `import tx from "@locale/<ns>"` in src points at an existing namespace.
 * Exits 1 on any failure. Needs Node >= 22.18 (type stripping) for step 2.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "apps/web/src");
const I18N = path.join(SRC, "i18n");
const ts = createRequire(path.join(ROOT, "apps/web/package.json"))("typescript");
const CJK = /[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;

/** file (relative to apps/web/src) → exact token text allowed, with the reason. */
const ALLOW = [
  { file: "components/admin/work-editor.tsx", token: "/[,，]/", why: "tag input splits on ASCII and full-width commas (user input, not UI text)" },
];

let failed = 0;
const walk = (d, out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (p !== I18N) walk(p, out); } else if (/\.(ts|tsx|js|mjs|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
};
const allowUsed = new Set();
for (const f of walk(SRC)) {
  const text = fs.readFileSync(f, "utf8");
  if (!CJK.test(text)) continue;
  const rel = path.relative(SRC, f);
  // A full parse is the reliable way to tell JSX text, regexes and comments apart.
  const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if (n.kind >= ts.SyntaxKind.FirstToken && n.kind <= ts.SyntaxKind.LastToken || ts.isJsxText(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || n.kind === ts.SyntaxKind.RegularExpressionLiteral || ts.isIdentifier(n)) {
      const tok = n.getText(sf);
      if (CJK.test(tok)) {
        const a = ALLOW.find((x) => x.file === rel && x.token === tok);
        if (a) allowUsed.add(a);
        else { const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf)); console.log(`CJK  ${rel}:${line + 1}  ${tok.trim().slice(0, 80)}`); failed++; }
      }
      if (!ts.isJsxText(n)) return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
for (const a of ALLOW) if (!allowUsed.has(a)) console.log(`note: allowlist entry no longer needed: ${a.file} ${a.token}`);

// ---- key parity
const kind = (v) => (typeof v === "function" ? `fn/${v.length}` : v && typeof v === "object" ? "obj" : typeof v);
function compare(ns, en, zh, at = "") {
  for (const k of Object.keys(en)) {
    const p = at ? `${at}.${k}` : k;
    if (!(k in zh)) { console.log(`MISSING  zh-Hant/${ns}: ${p}`); failed++; continue; }
    if (kind(en[k]) !== kind(zh[k])) { console.log(`KIND     ${ns}: ${p} en=${kind(en[k])} zh=${kind(zh[k])}`); failed++; }
    else if (kind(en[k]) === "obj") compare(ns, en[k], zh[k], p);
  }
  for (const k of Object.keys(zh)) if (!(k in en)) { console.log(`EXTRA    zh-Hant/${ns}: ${at ? at + "." : ""}${k}`); failed++; }
}
const nsList = (loc) => fs.readdirSync(path.join(I18N, loc), { recursive: true }).map((f) => f.split(path.sep).join("/")).filter((f) => f.endsWith(".ts") && f !== "index.ts").map((f) => f.slice(0, -3)).sort();
const enNs = nsList("en"), zhNs = nsList("zh-Hant");
for (const n of enNs) if (!zhNs.includes(n)) { console.log(`MISSING  namespace zh-Hant/${n}.ts`); failed++; }
for (const n of zhNs) if (!enNs.includes(n)) { console.log(`EXTRA    namespace zh-Hant/${n}.ts`); failed++; }
let keys = 0;
const count = (o) => Object.values(o).reduce((s, v) => s + (kind(v) === "obj" ? count(v) : 1), 0);
for (const n of enNs.filter((x) => zhNs.includes(x))) {
  const en = (await import(pathToFileURL(path.join(I18N, "en", n + ".ts")).href)).default;
  const zh = (await import(pathToFileURL(path.join(I18N, "zh-Hant", n + ".ts")).href)).default;
  keys += count(en);
  compare(n, en, zh);
}
// every @locale import resolves
for (const f of walk(SRC)) {
  for (const m of fs.readFileSync(f, "utf8").matchAll(/from "@locale\/([^"]+)"/g)) if (!enNs.includes(m[1])) { console.log(`IMPORT   ${path.relative(SRC, f)}: @locale/${m[1]} has no dictionary`); failed++; }
}
// index files must list every namespace
for (const loc of ["en", "zh-Hant"]) {
  const idx = fs.readFileSync(path.join(I18N, loc, "index.ts"), "utf8");
  for (const n of enNs) if (!idx.includes(`from "./${n}"`)) { console.log(`INDEX    ${loc}/index.ts does not import ${n}`); failed++; }
}
console.log(failed ? `i18n-check: ${failed} problem(s)` : `i18n-check: OK — no CJK outside src/i18n (allowlist ${ALLOW.length}), ${enNs.length} namespaces, ${keys} keys in parity`);
process.exit(failed ? 1 : 0);
