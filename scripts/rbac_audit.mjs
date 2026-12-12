#!/usr/bin/env node
/**
 * Static RBAC audit: every exported Server Action and every admin route handler must call a server-side
 * guard (requirePermission / requireUser / requireRole / requireAnyUser). Public entry points are
 * listed explicitly with the reason they are public.
 *   node scripts/rbac_audit.mjs   → prints the table, exit 1 if anything is unguarded
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../apps/web/src");
const PUBLIC = {
  setupAdmin: "first admin, requires SETUP_TOKEN and no existing admin",
  passkeyLoginOptions: "sign-in", passkeyLoginVerify: "sign-in", logout: "ends the caller's own session",
};
const GUARD = /require(Permission|User|Role|AnyUser)\(/;
let bad = 0;
const rows = [];
const actionsDir = path.join(root, "server/actions");
for (const f of readdirSync(actionsDir).filter((x) => x.endsWith(".ts") && !x.startsWith("_"))) {
  const src = readFileSync(path.join(actionsDir, f), "utf8");
  const parts = src.split(/(?=^export async function )/m).slice(1);
  for (const p of parts) {
    const name = p.match(/^export async function (\w+)/)[1];
    const guard = (p.match(/require(Permission|User|Role|AnyUser)\(([^)]*)\)/) || [])[0];
    const status = guard ? "guarded" : PUBLIC[name] ? "public" : "UNGUARDED";
    if (status === "UNGUARDED") bad++;
    rows.push([`actions/${f}`, name, guard ?? PUBLIC[name] ?? "—", status]);
  }
}
function walk(d) {
  for (const e of readdirSync(d)) {
    const p = path.join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (e === "route.ts") {
      const src = readFileSync(p, "utf8");
      const rel = path.relative(root, p);
      const guarded = GUARD.test(src);
      const pub = rel.endsWith("admin/logout/route.ts");
      if (!guarded && !pub) bad++;
      rows.push([rel, "route", (src.match(GUARD) || [""])[0] || (pub ? "logout" : "—"), guarded ? "guarded" : pub ? "public" : "UNGUARDED"]);
    }
  }
}
walk(path.join(root, "app/admin"));
for (const r of rows) console.log(r.join("\t"));
console.log(`\n${rows.length} entry points, ${bad} unguarded`);
process.exit(bad ? 1 : 0);
