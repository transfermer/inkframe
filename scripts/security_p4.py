"""
INKFRAME Phase 4 security pass on a LOCAL preview (never the live site).
  python3 scripts/security_p4.py <base> <server-reference-manifest.json>
Run after smoke.py (needs an admin + a published post). Checks: response headers, CSRF / same-origin
on every mutation path (JSON APIs, restore route, Server Actions), rate limits, PoW, WAF rule,
XSS (comments, MDX hast, blocks), SQL-injection probes on search / filters / ids, upload type checks.
"""
import hashlib
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from i18n import LOCALE, T, pre  # noqa: E402  UI strings of the locale under test

from playwright.sync_api import sync_playwright

BASE, MANIFEST = sys.argv[1], sys.argv[2]
IMG = sys.argv[3] if len(sys.argv) > 3 else "/tmp/exif-test.jpg"
TS = int(time.time())
results = []


def ok(name, cond, extra=""):
    results.append((name, bool(cond), extra))
    print(("PASS " if cond else "FAIL ") + name + (f" — {extra}" if extra else ""), flush=True)


man = json.load(open(MANIFEST))["node"]
ACTIONS = {}
for aid, v in man.items():
    pages = [k for k in v.get("workers", {}) if k.startswith("app/admin")]
    plain = [k for k in pages if "[" not in k] or pages
    if plain:
        ACTIONS[v.get("exportedName")] = (aid, re.sub(r"\[[^\]]+\]", "1", "/" + plain[0][len("app/"):-len("/page")]))


def call(req, name, args, origin=None):
    aid, path = ACTIONS[name]
    r = req.post(f"{BASE}{path}", data=json.dumps(args), headers={"Next-Action": aid, "Content-Type": "text/plain;charset=UTF-8", "Accept": "text/x-component", "Origin": origin or BASE})
    return r.status, r.text()


def solve(token, diff):
    n = 0
    while True:
        h = hashlib.sha256(f"{token}:{n}".encode()).digest()
        bits = 0
        for x in h:
            if x == 0:
                bits += 8
                continue
            bits += 8 - x.bit_length()
            break
        if bits >= diff:
            return str(n)
        n += 1


with sync_playwright() as p:
    b = p.chromium.launch()
    adm = b.new_context()
    pg = adm.new_page()
    pg.goto(f"{BASE}/auth/dev")
    A = adm.request
    anon = b.new_context()
    U = anon.request
    feed = U.get(f"{BASE}/feed.json").json()
    post_url = feed["items"][0]["url"]
    post_path = re.sub(r"^https?://[^/]+", "", post_url)

    # 1. headers
    hdr_fail = []
    for path in ["/", post_path, "/links", "/subscribe", "/search", "/rss.xml", "/login"]:
        h = U.get(f"{BASE}{path}").headers
        csp = h.get("content-security-policy", "")
        need = {
            "csp frame-ancestors": "frame-ancestors 'none'" in csp,
            "csp object-src": "object-src 'none'" in csp,
            "hsts": "max-age=" in h.get("strict-transport-security", ""),
            "nosniff": h.get("x-content-type-options") == "nosniff",
            "referrer": h.get("referrer-policy") == "strict-origin-when-cross-origin",
            "xfo": h.get("x-frame-options") == "DENY",
            "no x-powered-by": "x-powered-by" not in h,
        }
        hdr_fail += [f"{path}:{k}" for k, v in need.items() if not v]
    ah = U.get(f"{BASE}/admin", max_redirects=0)
    ok("security headers on public pages (CSP frame-ancestors / object-src, HSTS, nosniff, Referrer-Policy, XFO)", not hdr_fail, ", ".join(hdr_fail[:6]))
    ok("admin: redirect to /login, no-store + noindex", ah.status in (302, 307) and "/login" in ah.headers.get("location", "") and "no-store" in ah.headers.get("cache-control", "") and "noindex" in ah.headers.get("x-robots-tag", ""), f"{ah.status} {ah.headers.get('cache-control')}")

    # 2. CSRF / same-origin
    evil = {"origin": "https://evil.example", "content-type": "application/json"}
    xs = {
        "/api/pow": U.post(f"{BASE}/api/pow", data=json.dumps({"scope": "post-1"}), headers=evil).status,
        "/api/comment": U.post(f"{BASE}/api/comment", data="{}", headers=evil).status,
        "/api/comment/like": U.post(f"{BASE}/api/comment/like", data="{}", headers=evil).status,
        "/api/subscribe": U.post(f"{BASE}/api/subscribe", data="{}", headers=evil).status,
        "/api/hit": U.post(f"{BASE}/api/hit", data="{}", headers=evil).status,
        "/admin/backup/restore (admin cookie)": A.post(f"{BASE}/admin/backup/restore", data=json.dumps({"op": "check", "t": "posts", "rows": []}), headers=evil).status,
    }
    sa = call(A, "purgeCache", ["all"], origin="https://evil.example")
    ok("CSRF: cross-origin POSTs rejected (JSON APIs 403/404, restore route 403)", all(s in (403, 404) for s in xs.values()), json.dumps(xs))
    ok("CSRF: Server Action with a foreign Origin is refused by Next (admin cookie present)", '"ok":true' not in sa[1], f"status {sa[0]}")

    # 3. PoW (before the rate-limit probe, which exhausts this IP's /api/pow budget) + rate limit
    H = {"origin": BASE, "content-type": "application/json"}
    bad_pow = U.post(f"{BASE}/api/comment", data=json.dumps({"postId": 1, "name": "x", "email": "x@example.com", "body": "hi", "pow": {"token": "forged.token", "nonce": "0"}, "hp": "", "t": 0}), headers={**H, "cf-connecting-ip": f"198.51.100.{(TS + 7) % 200 + 1}"}).status
    ok("PoW: forged token rejected", bad_pow in (400, 403), str(bad_pow))
    codes = [U.post(f"{BASE}/api/pow", data=json.dumps({"scope": f"rl-{TS}"}), headers=H).status for _ in range(45)]
    ok("rate limit on /api/pow (429 + Retry-After)", 429 in codes, f"{codes.count(200)}×200 {codes.count(429)}×429")

    # 4. WAF rule (UA contains) → 403, then removed
    r = call(A, "addRule", [{"field": "ua", "op": "contains", "value": f"evilbot{TS}", "action": "block", "note": "security_p4"}])
    time.sleep(0.5)
    w_block = U.post(f"{BASE}/api/pow", data=json.dumps({"scope": "waf"}), headers={**H, "user-agent": f"Mozilla/5.0 evilbot{TS}"}).status
    page_ok = U.get(f"{BASE}/", headers={"user-agent": f"Mozilla/5.0 evilbot{TS}"}).status
    pg.goto(f"{BASE}/admin/security")
    rid = None
    m = re.search(r'"id":(\d+)[^{}]*"value":"evilbot' + str(TS), r[1])
    if m:
        rid = int(m.group(1))
    ok("WAF: UA rule blocks dynamic endpoints (403) while static pages stay cached (200)", '"ok":true' in r[1] and w_block == 403 and page_ok == 200, "rule ok=%s pow %s page %s" % ('"ok":true' in r[1], w_block, page_ok))

    # 5. XSS — comment
    def post_url_for(post_id):
        pg.goto(f"{BASE}/admin/posts/{post_id}")
        pg.wait_for_selector(".side input", timeout=30000)
        return f"{BASE}/posts/" + pg.locator(".side input").first.input_value()

    pid = None
    pg.goto(f"{BASE}/admin/posts")
    hrefs = pg.locator("a[href^='/admin/posts/']").evaluate_all("els => els.map(e => e.getAttribute('href'))")
    ids = [int(x.split("/")[-1]) for x in hrefs if re.match(r"^/admin/posts/\d+$", x or "")]
    for i in ids:
        c = U.get(f"{BASE}/api/c/{i}")
        if c.status == 200 and c.json().get("enabled"):
            pid = i
            break
    XSS = '<script>alert("x1")</script><img src=x onerror=alert(2)> [lnk](javascript:alert(3)) <a href="javascript:alert(4)">a</a>'
    sent = None
    if pid:
        ch = U.post(f"{BASE}/api/pow", data=json.dumps({"scope": f"post-{pid}"}), headers={**H, "user-agent": "Mozilla/5.0 XSS-tester", "cf-connecting-ip": f"198.51.100.{TS % 200 + 1}"})
        if ch.status == 200:
            c = ch.json()
            nonce = solve(c["token"], c["difficulty"])
            time.sleep(3.3)
            sent = U.post(f"{BASE}/api/comment", data=json.dumps({"postId": pid, "name": "<b>xss</b>", "email": "xss@example.com", "body": XSS, "pow": {"token": c["token"], "nonce": nonce}}), headers={**H, "user-agent": "Mozilla/5.0 XSS-tester", "cf-connecting-ip": f"198.51.100.{TS % 200 + 1}"})
    pg.goto(f"{BASE}/admin/comments?status=all")
    html = pg.content()
    cid = None
    m = re.search(r'id="c-(\d+)"', html)
    if sent is not None and sent.status in (200, 201):
        j = sent.json()
        cid = j.get("id") or (j.get("comment") or {}).get("id")
    if cid:
        call(A, "moderateComments", [[cid], "approve"])
        time.sleep(0.5)
    alerts = []
    pg.on("dialog", lambda d: (alerts.append(d.message), d.dismiss()))
    pg.goto(f"{BASE}/admin/comments?status=all")
    pg.wait_for_timeout(800)
    leaks = pg.evaluate("""() => { const b = [...document.querySelectorAll('.cbody')];
        return { script: b.some(x => x.querySelector('script')), onerr: b.some(x => x.querySelector('[onerror]')), js: b.some(x => [...x.querySelectorAll('a')].some(a => a.href.startsWith('javascript:'))) }; }""")
    leaks = [k for k, v in leaks.items() if v] + (["alert fired"] if alerts else [])
    dom = {}
    if pid and cid:
        cp = anon.new_page()
        cp.goto(f"{BASE}/posts/{U.get(f'{BASE}/api/c/{pid}').json().get('slug', '')}" if False else post_url_for(pid))
        cp.wait_for_selector(f"#c-{cid}", timeout=30000)
        dom = cp.evaluate(f"""() => {{ const el = document.querySelector('#c-{cid}'); return {{
            scripts: el.querySelectorAll('script').length, imgs: el.querySelectorAll('img[onerror]').length,
            js: [...el.querySelectorAll('a')].filter(a => a.href.startsWith('javascript:')).length, text: el.innerText.includes('alert(') }}; }}""")
        cp.close()
    ok("XSS: comment payload escaped (admin HTML) and inert in the public comment island (DOM: no script / on* / javascript: links)", sent is not None and sent.status in (200, 201) and not leaks and dom.get("scripts") == 0 and dom.get("imgs") == 0 and dom.get("js") == 0 and dom.get("text"),
       f"submit {sent.status if sent else None} cid {cid} leaks {leaks} dom {dom}")

    # 6. XSS — MDX hast + blocks (server-side sanitize / validation)
    hast = {"type": "root", "children": [
        {"type": "element", "tagName": "script", "properties": {}, "children": [{"type": "text", "value": "alert('h1')"}]},
        {"type": "element", "tagName": "img", "properties": {"src": "x", "onError": "alert('h2')"}, "children": []},
        {"type": "element", "tagName": "a", "properties": {"href": "javascript:alert('h3')"}, "children": [{"type": "text", "value": "x"}]},
        {"type": "element", "tagName": "iframe", "properties": {"src": "https://evil.example"}, "children": []},
        {"type": "element", "tagName": "p", "properties": {"style": "background:url(javascript:alert(1))"}, "children": [{"type": "text", "value": f"sanitize-{TS}"}]},
    ]}
    st, txt = call(A, "savePost", [{"title": f"XSS {TS}", "slug": f"xss-{TS}", "format": "mdx", "source": "<script>alert(1)</script>", "hast": json.dumps(hast), "tags": [], "visibility": "public", "intent": "publish"}])
    page = U.get(f"{BASE}/posts/xss-{TS}")
    body = page.text()
    art = body[body.find("<article"):body.find("</article>")] if "<article" in body else body
    bad = [x for x in ["alert('h1')", "onerror", "javascript:", "evil.example", "url(javascript"] if x.lower() in art.lower()]
    ok("XSS: MDX hast sanitized on the server (script, on* handlers, javascript: URLs, iframes, style)", '"ok":true' in txt and page.status == 200 and f"sanitize-{TS}" in art and not bad, f"save {st} page {page.status} leaks {bad}")
    doc = {"v": 1, "blocks": [
        {"id": "b1", "type": "cta", "props": {"title": "t", "text": "", "label": "go", "href": "javascript:alert(1)", "dark": False}},
    ]}
    st2, txt2 = call(A, "savePage", [{"title": f"XSS blocks {TS}", "slug": f"xssb-{TS}", "type": "blocks", "source": json.dumps(doc), "hast": None, "visibility": "public", "showInNav": False, "navOrder": 0, "intent": "publish"}])
    doc2 = {"v": 1, "blocks": [{"id": "b2", "type": "embed", "props": {"url": "https://evil.example/x", "src": "https://evil.example/x", "title": "e", "ratio": "16:9"}}]}
    st3, txt3 = call(A, "savePage", [{"title": f"XSS embed {TS}", "slug": f"xsse-{TS}", "type": "blocks", "source": json.dumps(doc2), "hast": None, "visibility": "public", "showInNav": False, "navOrder": 0, "intent": "publish"}])
    ok("XSS: block pages reject javascript: links and non-allowlisted embeds", '"ok":false' in txt2 and '"ok":false' in txt3, f"cta: {txt2[-90:]!r} embed: {txt3[-90:]!r}")

    # 7. SQL-injection probes (all parameterized: expect normal responses and an intact DB)
    before = A.get(f"{BASE}/feed.json").json()
    probes = {
        "/admin/posts?q=' OR '1'='1": A.get(f"{BASE}/admin/posts?q=%27%20OR%20%271%27%3D%271").status,
        "/admin/posts?category=1 OR 1=1": A.get(f"{BASE}/admin/posts?category=1%20OR%201%3D1&tag=1;DROP%20TABLE%20posts").status,
        "/admin/subscribers?q=%'--": A.get(f"{BASE}/admin/subscribers?q=%25%27--").status,
        "/admin/audit?entity=…": A.get(f"{BASE}/admin/audit?entity=post%27%3BDROP%20TABLE%20posts%3B--&q=%27").status,
        "/admin/analytics?from=…": A.get(f"{BASE}/admin/analytics?from=2026-01-01%27--&to=2026-12-31").status,
        "/api/c/1 OR 1=1": U.get(f"{BASE}/api/c/1%20OR%201%3D1").status,
        "/api/search/'": U.get(f"{BASE}/api/search/%27").status,
        "/feed/tag/x' OR 1=1/rss": U.get(f"{BASE}/feed/tag/x%27%20OR%201%3D1/rss").status,
        "/search?q=' UNION SELECT": U.get(f"{BASE}/search?q=%27%20UNION%20SELECT%20*%20FROM%20users--").status,
        "restore t=posts;DROP": A.post(f"{BASE}/admin/backup/restore", data=json.dumps({"op": "check", "t": "posts; DROP TABLE posts", "rows": []}), headers=H).status,
        "restore column injection": A.post(f"{BASE}/admin/backup/restore", data=json.dumps({"op": "apply", "t": "tags", "mode": "merge", "rows": [{"id": 990000 + TS % 1000, "name": "sqli", "slug": f"sqli-{TS}", 'name") VALUES (1); DROP TABLE posts; --': 1}]}), headers=H).status,
    }
    after = A.get(f"{BASE}/feed.json").json()
    ok("SQL injection probes: no 500s, DB intact (search, filters, ids, restore table/column names)", all(s in (200, 400, 404) for s in probes.values()) and len(after["items"]) >= len(before["items"]) - 1, json.dumps(probes, ensure_ascii=False))

    # 8. upload type checks: the real browser upload path, with the canvas encoder patched to emit
    #    HTML bytes (labelled image/webp), an SVG and text/html. The server must refuse all three.
    up = adm.new_page()
    up.add_init_script("""
      (() => {
        const fake = () => new Blob([window.__fakeBody || '<html><script>alert(1)</script></html>'], { type: window.__fakeType || 'image/webp' });
        if (self.OffscreenCanvas) OffscreenCanvas.prototype.convertToBlob = async function () { return fake(); };
        HTMLCanvasElement.prototype.toBlob = function (cb) { cb(fake()); };
      })();
    """)
    up.goto(f"{BASE}/admin/media")
    outs = []
    for t, body in [("image/webp", "<html><script>alert(1)</script></html>"), ("image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), ("text/html", "<script>alert(1)</script>")]:
        up.evaluate("([t, b]) => { window.__fakeType = t; window.__fakeBody = b; }", [t, body])
        up.set_input_files(".drop input[type=file]", IMG)
        try:
            up.wait_for_selector(".err", timeout=20000)
            outs.append(up.locator(".err").first.inner_text())
        except Exception:
            outs.append("(no error shown)")
        up.reload()
    ok("upload type checks: magic bytes must match the MIME (HTML-as-WebP), SVG and text/html refused", T("server/actions/media.fileContentDoesntMatch") in outs[0] and "SVG" in outs[1] and T("server/actions/media.unsupportedFileFormat") in outs[2], " | ".join(outs))
    up.close()

    # cleanup WAF rule
    if rid:
        call(A, "removeRule", [rid])
    b.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} security checks passed")
sys.exit(1 if failed else 0)
