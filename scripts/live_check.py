"""
Read-only checks against a deployed INKFRAME (no login, no posting; only cross-origin POSTs that
must be rejected before any write).
  python3 scripts/live_check.py https://inkframe.transf.workers.dev
"""
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = sys.argv[1].rstrip("/")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 inkframe-live-check"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


opener = urllib.request.build_opener(NoRedirect)


def req(path, method="GET", headers=None, data=None):
    r = urllib.request.Request(BASE + path, method=method, data=data, headers={"user-agent": UA, **(headers or {})})
    t0 = time.time()
    try:
        with opener.open(r, timeout=20) as res:
            return res.status, dict(res.headers), res.read(), time.time() - t0
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read(), time.time() - t0


rows = []
feed = json.loads(req("/feed.json")[2])
post = feed["items"][0]["url"].replace(feed["items"][0]["url"].split("/posts/")[0], "") if feed.get("items") else None
public = ["/", post, "/rss.xml", "/atom.xml", "/feed.json", "/sitemap.xml", "/robots.txt", "/links", "/works", "/photos", "/search", "/subscribe", "/login"]
hdr_issues = []
for p in [x for x in public if x]:
    p_enc = urllib.parse.quote(p, safe="/?=&") if any(ord(c) > 127 for c in p) else p
    s1, h1, _, t1 = req(p_enc)
    s2, h2, _, t2 = req(p_enc)
    hl = {k.lower(): v for k, v in h2.items()}
    cache = hl.get("x-opennext-cache") or hl.get("x-nextjs-cache") or "-"
    csp = hl.get("content-security-policy", "")
    miss = [n for n, okk in {
        "csp": "frame-ancestors 'none'" in csp, "hsts": "max-age" in hl.get("strict-transport-security", ""),
        "nosniff": hl.get("x-content-type-options") == "nosniff", "referrer": bool(hl.get("referrer-policy")), "xfo": hl.get("x-frame-options") == "DENY",
    }.items() if not okk]
    if miss:
        hdr_issues.append(f"{p}: {miss}")
    rows.append((p, s1, s2, cache, f"{t2 * 1000:.0f} ms"))
admin = []
for p in ["/admin", "/admin/posts", "/admin/analytics", "/admin/backup", "/admin/diagnostics", "/admin/users"]:
    s, h, _, _ = req(p)
    hl = {k.lower(): v for k, v in h.items()}
    admin.append((p, s, hl.get("location", "")))
xo = []
evil = {"origin": "https://evil.example", "content-type": "application/json"}
for p in ["/api/pow", "/api/comment", "/api/comment/like", "/api/subscribe", "/api/hit"]:
    s, _, _, _ = req(p, "POST", evil, b"{}")
    xo.append((p, s))

print("PUBLIC PAGES (status 1st / 2nd, cache on 2nd, time 2nd)")
for r in rows:
    print("  ", *r)
print("SECURITY HEADERS:", "all present" if not hdr_issues else hdr_issues)
print("ADMIN (no login):")
for r in admin:
    print("  ", *r)
print("CROSS-ORIGIN POSTS:")
for r in xo:
    print("  ", *r)
bad = [r for r in rows if r[1] != 200 or r[2] != 200] + [a for a in admin if a[1] not in (302, 307) or "/login" not in a[2]] + [x for x in xo if x[1] not in (403, 404, 405)]
print("\nRESULT:", "OK" if not bad and not hdr_issues else f"issues: {bad}")
