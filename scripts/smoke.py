"""
INKFRAME smoke test (Playwright, Python).
  python3 scripts/smoke.py http://localhost:8787 <SETUP_TOKEN> <shots_dir> [image]
Flow: setup admin via SETUP_TOKEN → create + publish an MDX post with a <Note> component
→ verify it is on the (regenerated) home page → edit title → verify new revision + regenerated
post page → upload an image (browser compression) → screenshots at 1440px.
"""
import re
import sys
import time

from playwright.sync_api import expect, sync_playwright

BASE, TOKEN, SHOTS = sys.argv[1], sys.argv[2], sys.argv[3]
IMAGE = sys.argv[4] if len(sys.argv) > 4 else None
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
