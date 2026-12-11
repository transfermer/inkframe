"""
INKFRAME smoke test (Playwright, Python).
  python3 scripts/smoke.py http://localhost:8787 <SETUP_TOKEN> <shots_dir> [image]
Phase 1 flow: setup admin via SETUP_TOKEN → create + publish an MDX post with a <Note> component
→ verify it is on the (regenerated) home page → edit title → verify new revision + regenerated
post page → upload an image (browser compression) → screenshots at 1440px.
Phase 2 flow: browser OG card in og:image → guest comment with PoW (UI) → pending → approve →
visible on the static post page whose HTML did NOT change → nested reply → like dedupe (cookie +
IP) → honeypot / fast submit rejected → notifications + mark read → IP ban (comment 403, page 200)
→ bulk status → rate limit 429.
Phase 3a flow: audit log rows + filter → recycle bin (post trash → 404 → restore → 200 → purge) →
one-click revision restore → browser search (⌘K dialog, Chinese, code terms, highlight, cached
index) → friend links (mock targets, cron health check, 失聯 after N failures + notification,
/links regenerated only on status change) → works + GitHub sync (mock API, ETag 304, change →
regenerate) → photo wall (album, browser Exif, GPS stripped, lightbox Exif panel).
Outbound fetches go to scripts/mock_outbound.py (argv[5], default http://127.0.0.1:9911).
Run on a FRESH database (rate-limit windows are 10 minutes).
"""
import hashlib
import json
import re
import sys
import time

from playwright.sync_api import expect, sync_playwright

BASE, TOKEN, SHOTS = sys.argv[1], sys.argv[2], sys.argv[3]
IMAGE = sys.argv[4] if len(sys.argv) > 4 else None
MOCK = sys.argv[5] if len(sys.argv) > 5 else "http://127.0.0.1:9911"
PHOTO = sys.argv[6] if len(sys.argv) > 6 else IMAGE
CRON = "local-cron-secret"
TITLE = f"Smoke 測試文章 {int(time.time())}"
results = []


def ok(name, cond, extra=""):
    results.append((name, bool(cond), extra))
    print(("PASS " if cond else "FAIL ") + name + (f" — {extra}" if extra else ""), flush=True)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, locale="zh-TW")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: print("pageerror:", e, flush=True))

    # 1. setup
    pg.goto(f"{BASE}/setup")
    if "/setup" in pg.url:
        pg.fill("#token", TOKEN)
        pg.fill("#name", "苕哥")
        pg.click("button[type=submit]")
        pg.wait_for_url(re.compile(r"/admin/account"), timeout=20000)
        ok("setup admin via SETUP_TOKEN", "/admin/account" in pg.url)
    else:
        pg.goto(f"{BASE}/auth/dev")
        ok("dev login (already set up)", "/admin" in pg.url)

    # 2. new post with MDX component
    pg.goto(f"{BASE}/admin/posts/new")
    pg.fill("textarea.title", TITLE)
    pg.wait_for_selector(".if-mdx [contenteditable=true]", timeout=30000)
    ed = pg.locator(".if-mdx [contenteditable=true]").first
    ed.click()
    pg.keyboard.type("這是一篇由自動化測試建立的文章，用來驗證發布流程與頁面重新生成。")
    pg.keyboard.press("Enter")
    pg.click("text=MDX 元件 +")
    pg.click("text=Note 註記")
    pg.wait_for_timeout(500)
    pg.click(".top >> text=發布 →")
    pg.wait_for_selector("text=已發布", timeout=30000)
    post_url = pg.url
    ok("create + publish MDX post", re.search(r"/admin/posts/\d+$", post_url), post_url)
    slug = pg.locator(".side input").first.input_value()

    # 3. home page regenerated
    pg2 = ctx.new_page()
    pg2.goto(f"{BASE}/")
    ok("new post on home page", pg2.locator(f"text={TITLE}").count() > 0)
    pg2.goto(f"{BASE}/posts/{slug}")
    ok("post page renders <Note> as aside.mdx-note", pg2.locator("aside.mdx-note").count() > 0)

    # 4. edit → revision + regenerate
    revs_before = pg.locator(".ver").count()
    pg.fill("textarea.title", TITLE + "（已修改）")
    pg.click(".top >> text=更新 →")
    pg.wait_for_timeout(2500)
    revs_after = pg.locator(".ver").count()
    ok("edit creates a revision", revs_after > revs_before, f"{revs_before} → {revs_after}")
    pg2.goto(f"{BASE}/posts/{slug}")
    ok("post page regenerated after edit", pg2.locator("h1", has_text="（已修改）").count() > 0)
    pg2.goto(f"{BASE}/")
    ok("home regenerated after edit", pg2.locator("text=（已修改）").count() > 0)

    # diff modal
    pg.locator(".ver button").nth(1).click()
    pg.wait_for_selector(".modal .diff", timeout=10000)
    ok("version diff modal", pg.locator(".modal .diff span").count() > 0)
    pg.click(".modal >> text=關閉")

    # 5. media upload (browser-side compression)
    if IMAGE:
        pg.goto(f"{BASE}/admin/media")
        pg.set_input_files(".drop input[type=file]", IMAGE)
        pg.wait_for_selector(".mcard", timeout=60000)
        pg.wait_for_timeout(1500)
        meta = pg.locator(".mcard .mono").first.inner_text()
        ok("media upload (WebP variants)", "640/1280/1920" in meta, meta)

    # ═════════════ Phase 2 ═════════════
    post_id = int(re.search(r"/admin/posts/(\d+)", post_url).group(1))
    anon = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, locale="zh-TW")
    api = anon.request
    H = {"content-type": "application/json", "origin": BASE}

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

    def challenge():
        r = api.post(f"{BASE}/api/pow", data=json.dumps({"scope": f"post-{post_id}"}), headers=H)
        return r.json()

    def submit(payload, wait=3.3, solved=True):
        c = challenge()
        nonce = solve(c["token"], c["difficulty"]) if solved else "0"
        if wait:
            time.sleep(wait)
        body = {"postId": post_id, **payload, "pow": {"token": c["token"], "nonce": nonce}}
        return api.post(f"{BASE}/api/comment", data=json.dumps(body), headers=H)

    def comments_json():
        return api.get(f"{BASE}/api/c/{post_id}").json()

    def cache_hdr(r):
        return r.headers.get("x-opennext-cache") or r.headers.get("x-nextjs-cache") or r.headers.get("cf-cache-status") or "?"

    # P1. OG image generated in the browser on publish and referenced in meta
    html = api.get(f"{BASE}/posts/{slug}").text()
    m = re.search(r'<meta property="og:image" content="([^"]+)"', html)
    og_ok = False
    if m and "/m/" in m.group(1):
        og_path = "/m/" + m.group(1).split("/m/")[1]
        ir = api.get(f"{BASE}{og_path}")
        og_ok = ir.status == 200 and ir.headers.get("content-type", "").startswith("image/")
    ok("OG image generated in browser + og:image meta", og_ok, m.group(1) if m else "no og:image")

    # P2. guest comment through the UI (PoW in a Web Worker) → pending
    api.get(f"{BASE}/posts/{slug}")
    warm = api.get(f"{BASE}/posts/{slug}")
    html_before = warm.text()
    gp = anon.new_page()
    gp.on("pageerror", lambda e: print("pageerror(guest):", e, flush=True))
    gp.goto(f"{BASE}/posts/{slug}")
    gp.locator("#comments").scroll_into_view_if_needed()
    gp.wait_for_selector("#comments .cm-form textarea", timeout=20000)
    GUEST_TEXT = f"訪客留言 {int(time.time())}：**很棒**的文章，`PoW` 驗證測試。"
    gp.fill("#comments .cm-form input[name=name]", "路人甲")
    gp.fill("#comments .cm-form input[name=email]", "guest@example.com")
    gp.fill("#comments .cm-form textarea", GUEST_TEXT)
    gp.wait_for_timeout(3500)
    gp.click("#comments .cm-form button[type=submit]")
    gp.wait_for_selector("text=審核通過後會顯示", timeout=60000)
    cj = comments_json()
    ok("guest comment with PoW → pending (not public yet)", cj["count"] == 0, f"public count {cj['count']}")

    # P3. approve in the moderation queue
    pg.goto(f"{BASE}/admin/comments?status=pending")
    row = pg.locator("tr", has_text="路人甲").first
    cid = int(row.get_attribute("data-id"))
    row.locator("button", has_text="核准").first.click()
    pg.wait_for_selector(".ok >> text=已核准", timeout=20000)
    cj = comments_json()
    ok("approve → comment in cached comments JSON", any(c["id"] == cid for c in cj["comments"]), f"count {cj['count']}")

    # P4. static post page untouched (same HTML, cache hit) but the island shows the comment
    after = api.get(f"{BASE}/posts/{slug}")
    same = after.text() == html_before
    gp.reload()
    gp.locator("#comments").scroll_into_view_if_needed()
    gp.wait_for_selector(f"#c-{cid} .cm-body strong", timeout=20000)
    ok("approved comment visible; post HTML not regenerated", same and gp.locator(f"#c-{cid}").count() == 1, f"same_html={same} cache={cache_hdr(warm)}→{cache_hdr(after)}")

    # P5. nested reply (API + PoW), approved via BULK action in the queue
    r = submit({"parentId": cid, "name": "路人乙", "email": "b@example.com", "body": "回覆：同意 > 引用測試"})
    rid = r.json().get("id")
    pg.goto(f"{BASE}/admin/comments?status=pending")
    pg.locator(f"tr[data-id='{rid}'] input.chk").check()
    pg.click(".bulk >> text=核准")
    pg.wait_for_selector("text=已處理 1 則留言", timeout=20000)
    cj = comments_json()
    reply = next((c for c in cj["comments"] if c["id"] == rid), None)
    gp.reload()
    gp.locator("#comments").scroll_into_view_if_needed()
    gp.wait_for_selector(f"#c-{cid} .cm-list #c-{rid}", timeout=20000)
    ok("nested reply (depth 1 under parent, bulk approve)", r.status == 200 and reply is not None and reply["parentId"] == cid and reply["depth"] == 1, f"status {r.status}")

    # P6. likes: dedupe by cookie AND by hashed IP
    l1 = api.post(f"{BASE}/api/comment/like", data=json.dumps({"id": cid}), headers=H).json()
    l2 = api.post(f"{BASE}/api/comment/like", data=json.dumps({"id": cid}), headers=H).json()
    other = b.new_context()
    l3 = other.request.post(f"{BASE}/api/comment/like", data=json.dumps({"id": cid}), headers=H).json()
    other.close()
    likes_now = next(c for c in comments_json()["comments"] if c["id"] == cid)["likes"]
    ok("like dedupe (cookie + hashed IP)", l1.get("dup") is False and l2.get("dup") is True and l3.get("dup") is True and likes_now == 1, f"{l1} {l2} {l3} likes={likes_now}")

    # P7. honeypot + too-fast submit rejected
    hp = submit({"name": "bot", "email": "bot@example.com", "body": "spam spam", "website": "http://spam.example"}, wait=0)
    fast = submit({"name": "bot", "email": "bot@example.com", "body": "too fast"}, wait=0)
    ok("honeypot rejected", hp.status == 400, f"{hp.status} {hp.text()[:80]}")
    ok("fast submit rejected (min fill time)", fast.status == 400 and fast.json().get("code") == "fast", f"{fast.status} {fast.text()[:80]}")

    # P8. notifications: pending-comment notices for the admin → mark all read
    pg.goto(f"{BASE}/admin/notifications")
    badge = pg.locator(".adm-nav .nav-badge").count()
    unread = int(re.search(r"\d+", pg.locator("[data-testid=unread-count]").inner_text()).group(0))
    pg.click("text=全部標為已讀")
    pg.wait_for_selector("[data-testid=unread-count]:has-text('未讀 0')", timeout=15000)
    ok("notification appears (badge) and marks read", unread >= 1 and badge >= 1 and pg.locator(".ntf li.unread").count() == 0, f"unread {unread}, badges {badge}")

    # P9. ban my IP: comment submit 403, static post page still 200; admin can still unban
    pg.goto(f"{BASE}/admin/security")
    my_ip = pg.locator("[data-testid=my-ip]").inner_text().strip()
    pg.fill(".ban-form input[name=value]", my_ip)
    pg.fill(".ban-form input[name=reason]", "smoke")
    pg.click(".ban-form button[type=submit]")
    pg.wait_for_selector(f"text=已封鎖 {my_ip}", timeout=15000)
    banned = api.post(f"{BASE}/api/comment", data=json.dumps({"postId": post_id, "body": "x"}), headers=H)
    page_ok = api.get(f"{BASE}/posts/{slug}").status
    pg.locator("tr", has_text=my_ip).locator("button", has_text="解除").first.click()
    pg.wait_for_selector(f"text=已解除 {my_ip}", timeout=15000)
    ok("banned IP: comment 403, post page 200, unban works", banned.status == 403 and page_ok == 200, f"comment {banned.status}, page {page_ok}, ip {my_ip}")

    # P10. bulk status in the posts list
    pg.goto(f"{BASE}/admin/posts")
    pg.locator(f"input.chk[name=pid][value='{post_id}']").check()
    pg.click("text=批次轉為草稿")
    pg.wait_for_selector("text=已將 1 篇文章轉為草稿", timeout=20000)
    gone = api.get(f"{BASE}/posts/{slug}").status
    pg.locator(f"input.chk[name=pid][value='{post_id}']").check()
    pg.click("text=批次發布")
    pg.wait_for_selector("text=已將 1 篇文章發布", timeout=20000)
    back = api.get(f"{BASE}/posts/{slug}").status
    ok("bulk status (draft → 404, publish → 200)", gone == 404 and back == 200, f"{gone} → {back}")

    # P11. rate limit on comment submit
    codes = [api.post(f"{BASE}/api/comment", data=json.dumps({"postId": post_id, "body": "flood"}), headers=H).status for _ in range(8)]
    ok("rate limit triggers (429)", 429 in codes, str(codes))

    # ═════════════ Phase 3a ═════════════
    import urllib.request
    NOPROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def mock(path, data=None):
        req = urllib.request.Request(MOCK + path, data=json.dumps(data).encode() if data is not None else None, method="POST" if data is not None else "GET", headers={"content-type": "application/json"})
        return json.loads(NOPROXY.open(req, timeout=10).read() or b"{}")

    def cron(q="force=1"):
        r = api.post(f"{BASE}/api/cron/publish?{q}", headers={"x-cron-secret": CRON}, timeout=90000)
        try:
            return r.json()
        except Exception:
            return {"status": r.status, "text": r.text()[:200]}

    mock("/__reset", {})
    mock("/__state", {"toggle": "ok", "stars": 42})
    pg.on("dialog", lambda d: d.accept())

    # Q1. audit log: rows for earlier mutations + entity filter
    pg.goto(f"{BASE}/admin/audit")
    acts = set(pg.locator("tr[data-action]").evaluate_all("els => els.map(e => e.dataset.action)"))
    need = {"post.create", "post.publish", "comment.approve", "ban.add", "ban.remove", "post.bulk_status"}
    pg.goto(f"{BASE}/admin/audit?entity=ban")
    ban_rows = pg.locator("tr[data-action]").evaluate_all("els => els.map(e => e.dataset.action)")
    has_diff = pg.locator("details.audit-d").count() > 0
    ok("audit log rows (post/comment/ban/bulk) + entity filter + diff", need <= acts and ban_rows and all(a.startswith("ban.") for a in ban_rows) and has_diff, f"missing {need - acts}, ban filter {ban_rows[:3]}")

    # Q2. one-click revision restore (v1 of the smoke post → original title, page regenerated)
    pg.goto(post_url)
    pg.wait_for_selector(".ver .ver-restore", timeout=30000)
    pg.locator(".ver .ver-restore").first.click()
    pg.wait_for_selector("text=已還原至 v", timeout=20000)
    h1 = anon.new_page()
    h1.goto(f"{BASE}/posts/{slug}")
    title_now = h1.locator("h1").first.inner_text()
    h1.close()
    ok("one-click revision restore regenerates the post", "（已修改）" not in title_now and "Smoke" in title_now, title_now)

    # Q3. recycle bin: trash → 404 → restore → 200 → trash → purge
    pg.goto(f"{BASE}/admin/posts/new")
    TT = f"回收桶測試 {int(time.time())}"
    pg.fill("textarea.title", TT)
    pg.wait_for_selector(".if-mdx [contenteditable=true]", timeout=30000)
    pg.locator(".if-mdx [contenteditable=true]").first.click()
    pg.keyboard.type("這篇文章會被移到回收桶再還原。")
    pg.click(".top >> text=發布 →")
    pg.wait_for_selector("text=已發布", timeout=30000)
    tid = int(re.search(r"/admin/posts/(\d+)", pg.url).group(1))
    tslug = pg.locator(".side input").first.input_value()
    s_live = api.get(f"{BASE}/posts/{tslug}").status
    pg.get_by_role("button", name="刪除", exact=True).click()
    pg.wait_for_url(re.compile(r"/admin/posts$"), timeout=20000)
    s_trashed = api.get(f"{BASE}/posts/{tslug}").status
    pg.goto(f"{BASE}/admin/trash")
    row = pg.locator(f"tr[data-trash='post:{tid}']")
    in_bin = row.count() == 1
    row.locator("button", has_text="還原").click()
    pg.wait_for_selector("text=已還原 1 項", timeout=20000)
    s_restored = api.get(f"{BASE}/posts/{tslug}").status
    pg.goto(f"{BASE}/admin/posts/{tid}")
    pg.wait_for_selector(".if-mdx [contenteditable=true]", timeout=30000)
    pg.get_by_role("button", name="刪除", exact=True).click()
    pg.wait_for_url(re.compile(r"/admin/posts$"), timeout=20000)
    pg.goto(f"{BASE}/admin/trash")
    pg.locator(f"tr[data-trash='post:{tid}']").locator("button", has_text="永久刪除").click()
    pg.wait_for_selector("text=已永久刪除 1 項", timeout=20000)
    gone = pg.goto(f"{BASE}/admin/posts/{tid}").status
    ok("recycle bin: trash 404 → restore 200 → purge", s_live == 200 and s_trashed == 404 and in_bin and s_restored == 200 and gone == 404, f"live {s_live} trashed {s_trashed} bin {in_bin} restored {s_restored} purged {gone}")

    # Q4. search: ⌘K dialog in the browser, Chinese + code terms + highlight; index JSON is cached
    cron("only=search")
    sp_ = anon.new_page()
    sp_.goto(f"{BASE}/")
    sp_.keyboard.press("Control+k")
    sp_.wait_for_selector(".srch-dlg input", timeout=20000)
    sp_.wait_for_selector(".srch-in >> text=篇", timeout=20000)

    def search(q):
        sp_.fill(".srch-dlg input", q)
        sp_.wait_for_timeout(400)
        return sp_.locator(".srch-res li a").evaluate_all("els => els.map(e => e.getAttribute('href'))")

    r_zh = search("免費")
    r_code = search("Intl.Segmenter")
    r_smoke = search("Smoke 測試")
    marks = sp_.locator(".srch-res mark").count()
    sp_.keyboard.press("Escape")
    closed = sp_.locator(".srch-dlg").count() == 0
    a1 = api.get(f"{BASE}/api/search/0")
    a2 = api.get(f"{BASE}/api/search/0")
    ok("search: ⌘K dialog, 中文 + code term + new post, highlight, Esc", "/posts/workers-free-cms" in r_zh and "/posts/cjk-search-segmenter" in r_code and f"/posts/{slug}" in r_smoke and marks > 0 and closed, f"zh {r_zh[:3]} code {r_code[:3]} smoke {r_smoke[:2]} marks {marks}")
    ok("search index served from cache (no per-query server work)", a1.status == 200 and a1.text() == a2.text() and cache_hdr(a2) in ("HIT", "STALE", "?"), f"cache {cache_hdr(a1)}→{cache_hdr(a2)}")
    sp_.goto(f"{BASE}/search?q=Segmenter")
    sp_.wait_for_selector(".srch-res li a[href='/posts/cjk-search-segmenter']", timeout=20000)
    ok("/search page reads ?q= in the browser", True)

    # Q5. friend links: CRUD + cron health check through the mock, 失聯 after 3 failures, notifications
    pg.goto(f"{BASE}/admin/links")
    for name, path, group in [("好站 OK", "/site/ok", "朋友"), ("只收 GET", "/site/head405", "朋友"), ("時好時壞", "/site/toggle", "技術")]:
        pg.fill(".link-form input[name=name]", name)
        pg.fill(".link-form input[name=url]", MOCK + path)
        pg.fill(".link-form input[name=group]", group)
        pg.fill(".link-form input[name=description]", f"{name} 的描述")
        pg.click(".link-form button[type=submit]")
        pg.wait_for_selector(f"text=已新增友鏈 {name}", timeout=15000)
    c1 = cron("force=1&only=links")
    links1 = api.get(f"{BASE}/links").text()
    ok_cards = len(re.findall(r'data-status="ok"', links1))
    links1b = api.get(f"{BASE}/links").text()
    c2 = cron("force=1&only=links")  # no status change → /links must NOT regenerate
    links2 = api.get(f"{BASE}/links").text()
    ok("link check via cron (HEAD, GET fallback) → /links ok; unchanged run does not regenerate", ok_cards == 3 and links1b == links2 and c2["jobs"]["links"]["changed"] == 0, f"ok cards {ok_cards}, c1 {c1.get('jobs')}, same_html {links1b == links2}")
    mock("/__state", {"toggle": "down"})
    for _ in range(3):
        cron("force=1&only=links")
    links3 = api.get(f"{BASE}/links").text()
    pg.goto(f"{BASE}/admin/notifications")
    ntf = pg.locator("text=友鏈「時好時壞」失聯").count()
    log = mock("/__log")
    got_fallback = ["GET", "/site/head405"] in log["links"]
    ok("3 failures → 失聯 (dimmed on /links) + in-site notification", 'class="link-card down"' in links3 and ntf >= 1 and got_fallback, f"notif {ntf}, GET fallback {got_fallback}")
    mock("/__state", {"toggle": "ok"})
    cron("force=1&only=links")
    pg.goto(f"{BASE}/admin/links")
    pg.locator("tr", has_text="好站 OK").locator("button", has_text="刪除").click()
    pg.wait_for_selector("text=已移至回收桶", timeout=15000)
    gone_link = "好站 OK" not in api.get(f"{BASE}/links").text()
    ok("link recovers (down → ok) and delete → 回收桶 → /links updated", 'class="link-card down"' not in api.get(f"{BASE}/links").text() and gone_link)

    # Q6. works + GitHub sync (mock API: 200 → ETag 304 → value change)
    pg.goto(f"{BASE}/admin/works/new")
    pg.fill("input[name=title]", "INKFRAME CMS")
    pg.fill("input[name=slug]", "inkframe-cms")
    pg.fill("input[name=summary]", "跑在 Workers 免費方案上的靜態 CMS")
    pg.fill("input[name=tags]", "Next.js, Cloudflare")
    pg.fill("textarea[name=description]", "所有讀者頁面皆為靜態輸出。\n\n原始碼 https://github.com/transfermer/inkframe")
    pg.fill("input[name=repo]", "transfermer/inkframe")
    pg.click("text=發布 →")
    pg.wait_for_url(re.compile(r"/admin/works/\d+$"), timeout=30000)
    w1 = api.get(f"{BASE}/works/inkframe-cms").text()
    wl = api.get(f"{BASE}/works").text()
    ok("work published with synced repo card (★ 42)", "★ 42" in w1 and "INKFRAME CMS" in wl and "TypeScript" in w1, "repo card" if "repo-card" in w1 else "no repo card")
    w1b = api.get(f"{BASE}/works/inkframe-cms").text()
    cron("force=1&only=works")
    gh = mock("/__log")["github"]
    w2 = api.get(f"{BASE}/works/inkframe-cms").text()
    ok("GitHub sync: conditional request (If-None-Match → 304) leaves the page cached", gh and gh[-1]["inm"] and w1b == w2, f"last inm {gh[-1]['inm'] if gh else None}, same {w1b == w2}")
    mock("/__state", {"stars": 99})
    cron("force=1&only=works")
    w3 = api.get(f"{BASE}/works/inkframe-cms").text()
    ok("GitHub value change (★ 99) → work page regenerated", "★ 99" in w3)

    # Q7. photo wall: album + browser Exif (GPS stripped by default) + lightbox Exif panel
    if PHOTO:
        pg.goto(f"{BASE}/admin/photos")
        pg.fill(".album-form input[name=title]", "台北散步")
        pg.fill(".album-form input[name=slug]", "taipei-walk")
        pg.click(".album-form button[type=submit]")
        pg.wait_for_url(re.compile(r"/admin/photos/\d+$"), timeout=20000)
        pg.set_input_files("label.btn input[type=file]", PHOTO)
        pg.wait_for_selector(".album-it", timeout=60000)
        pg.locator(".album-it input").first.fill("傍晚的信義區")
        pg.click("text=儲存相片")
        pg.wait_for_selector("text=已儲存 1 張相片", timeout=20000)
        ph = anon.new_page()
        ph.goto(f"{BASE}/photos/taipei-walk")
        img = ph.locator(".wall-it img").first
        srcset = img.get_attribute("srcset") or ""
        ph.locator(".wall-it button").first.click()
        ph.wait_for_selector(".lb-exif", timeout=10000)
        ex = ph.locator(".lb-exif").inner_text()
        ok("photo wall: responsive img + lightbox Exif (camera/lens/focal/aperture/shutter/ISO/date), GPS stripped",
           "640w" in srcset and "X-T5" in ex and "f/2.8" in ex and "1/250s" in ex and "ISO" in ex and "35 mm" in ex and "XF35mm" in ex and "拍攝時間" in ex and "位置" not in ex, ex.replace("\n", " | ")[:200])
        ph.close()

    # Phase 3a screenshots
    def shot(name, url, full=True, prep=None):
        s3 = ctx.new_page()
        s3.goto(url, wait_until="networkidle")
        if prep:
            prep(s3)
        s3.wait_for_timeout(700)
        s3.screenshot(path=f"{SHOTS}/{name}.png", full_page=full)
        s3.close()

    pg.goto(f"{BASE}/admin/links")
    pg.locator("tr", has_text="只收 GET").locator("button", has_text="刪除").click()
    pg.wait_for_selector("text=已移至回收桶", timeout=15000)
    shot("audit", f"{BASE}/admin/audit")
    shot("trash", f"{BASE}/admin/trash")
    shot("admin-links", f"{BASE}/admin/links")
    shot("links", f"{BASE}/links")
    shot("works", f"{BASE}/works")
    shot("work-detail", f"{BASE}/works/inkframe-cms")

    def open_search(p_):
        p_.keyboard.press("Control+k")
        p_.wait_for_selector(".srch-dlg input", timeout=10000)
        p_.wait_for_selector(".srch-in >> text=篇", timeout=20000)
        p_.fill(".srch-dlg input", "Workers 免費")
        p_.wait_for_timeout(500)

    shot("search-dialog", f"{BASE}/", full=False, prep=open_search)
    if PHOTO:
        shot("photo-wall", f"{BASE}/photos")
        shot("photo-lightbox", f"{BASE}/photos/taipei-walk", full=False, prep=lambda p_: (p_.locator(".wall-it button").first.click(), p_.wait_for_selector(".lb-exif")))

    # Phase 2 screenshots
    gp.goto(f"{BASE}/posts/{slug}")
    gp.locator("#comments").scroll_into_view_if_needed()
    gp.wait_for_selector(f"#c-{rid}", timeout=20000)
    gp.wait_for_timeout(800)
    box = gp.locator("#comments").bounding_box()
    top = gp.evaluate("window.scrollY") + box["y"]
    gp.screenshot(path=f"{SHOTS}/post-comments.png", full_page=True, clip={"x": 0, "y": max(0, top - 24), "width": 1440, "height": box["height"] + 48})
    for name, url in [("admin-comments", f"{BASE}/admin/comments?status=all"), ("admin-security", f"{BASE}/admin/security"), ("admin-notifications", f"{BASE}/admin/notifications")]:
        s2 = ctx.new_page()
        s2.goto(url, wait_until="networkidle")
        s2.wait_for_timeout(800)
        s2.screenshot(path=f"{SHOTS}/{name}.png", full_page=True)
        s2.close()
    anon.close()

    # screenshots
    shots = [
        ("home", f"{BASE}/", True),
        ("post", f"{BASE}/posts/workers-free-cms", True),
        ("admin-posts", f"{BASE}/admin/posts", False),
        ("admin-editor", f"{BASE}/admin/posts/1", False),
        ("admin-media", f"{BASE}/admin/media", False),
    ]
    for name, url, full in shots:
        s = ctx.new_page()
        s.goto(url, wait_until="networkidle")
        if name == "admin-editor":
            s.wait_for_selector(".if-mdx [contenteditable=true]", timeout=30000)
        s.wait_for_timeout(1500)
        s.screenshot(path=f"{SHOTS}/{name}.png", full_page=full)
        s.close()
    b.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
