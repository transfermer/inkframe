"""
INKFRAME Phase 4 smoke test (Playwright, Python). Run AFTER scripts/smoke.py on the same fresh instance.
  python3 scripts/smoke_p4.py <base> <mock_base> <server-reference-manifest.json> <shots_dir>
Flows:
  analytics  — beacon from real (non-headless UA) browsers, bot / cross-origin / signed-in hits dropped,
               reload dedupe, uniques by daily hash, referrers / devices / browsers / countries, range picker,
               per-post views in the editor, weekly report notification, settings, per-isolate rate limit
  diagnostics — version, D1/KV/storage checks, cron timings per job, secrets checklist, error log, purge
  backup     — push to the mocked GitHub (Git Data API; README kept, manifest + per-table NDJSON), failure →
               retries → in-site notification, manual download (NDJSON, excludes sessions / secrets),
               round trip: download → purge a post → dry-run diff → restore (pre-restore download) → back,
               "empty" mode refused on a non-empty site, dry-run of the GitHub backup files
  rbac       — every staff role + guest: admin-only pages, export / restore routes and Server Actions
               (called directly with their action ids) are denied server-side; allowed ones succeed
Screenshots (1440 wide): analytics.png, diagnostics.png, backup.png, roles.png in <shots_dir>.
"""
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from i18n import LOCALE, T, pre  # noqa: E402  UI strings of the locale under test
import urllib.request

from playwright.sync_api import sync_playwright

BASE, MOCK, MANIFEST, SHOTS = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
CRON = {"x-cron-secret": "local-cron-secret"}
UA_DESK = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
UA_FF = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"
TS = int(time.time())
# unique per run, so "unique visitor" counts start fresh even on a reused database
UA_DESK = UA_DESK.replace("Chrome/131.0.0.0", f"Chrome/131.0.{TS % 100000}.0")
UA_IPHONE = UA_IPHONE.replace("Version/18.0", f"Version/18.{TS % 1000}")
UA_FF = UA_FF.replace("Firefox/133.0", f"Firefox/133.{TS % 1000}")
results = []


def ok(name, cond, extra=""):
    results.append((name, bool(cond), extra))
    print(("PASS " if cond else "FAIL ") + name + (f" — {extra}" if extra else ""), flush=True)


_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def mock(path, body=None):
    req = urllib.request.Request(MOCK + path, data=json.dumps(body).encode() if body is not None else None, method="POST" if body is not None else "GET", headers={"content-type": "application/json"})
    with _opener.open(req, timeout=10) as r:
        return json.loads(r.read())


# action ids from the build's server reference manifest: name → (id, page path that registers it)
man = json.load(open(MANIFEST))["node"]
ACTIONS = {}
for aid, v in man.items():
    pages = [k for k in v.get("workers", {}) if k.startswith("app/admin")]
    plain = [k for k in pages if "[" not in k] or pages
    if not plain:
        continue
    path = "/" + plain[0][len("app/"):-len("/page")]
    path = re.sub(r"\[[^\]]+\]", "1", path)
    ACTIONS[v.get("exportedName")] = (aid, path)


def call_action(req, name, args):
    aid, path = ACTIONS[name]
    r = req.post(f"{BASE}{path}", data=json.dumps(args), headers={"Next-Action": aid, "Content-Type": "text/plain;charset=UTF-8", "Accept": "text/x-component", "Origin": BASE})
    return r.status, r.text()


def denied(status_text):
    st, txt = status_text
    return st == 200 and '"ok":false' in txt and any(x in txt for x in (T("server/auth/session.permissionDenied"), T("app/me/page.guestAccount"), T("server/auth/session.pleaseSignFirst"), "沒有" if LOCALE == "zh-Hant" else "permission"))


def allowed(status_text):
    st, txt = status_text
    return st == 200 and '"ok":true' in txt


with sync_playwright() as p:
    b = p.chromium.launch()
    adm = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, locale="zh-TW", accept_downloads=True)
    pg = adm.new_page()
    pg.on("dialog", lambda d: d.accept())
    pg.on("pageerror", lambda e: print("pageerror:", e, flush=True))
    pg.goto(f"{BASE}/auth/dev")
    areq = adm.request

    # a published post (from smoke.py) — newest item of the JSON feed
    feed = areq.get(f"{BASE}/feed.json").json()
    # feed URLs use SITE_URL (on the workerd preview that is the live domain): keep only the path
    post_path = re.sub(r"^https?://[^/]+", "", feed["items"][0]["url"])
    post_url = BASE + post_path
    from urllib.parse import unquote
    post_path_dec = unquote(post_path)

    def totals():
        pg.goto(f"{BASE}/admin/analytics?range=7")
        v = int(pg.locator("[data-testid=an-views] .v").inner_text())
        u = int(pg.locator("[data-testid=an-uniques] .v").inner_text())
        return v, u

    # ═════════════ Analytics ═════════════
    v0, u0 = totals()
    desk = b.new_context(user_agent=UA_DESK, viewport={"width": 1440, "height": 900})
    dp = desk.new_page()
    dp.goto(f"{BASE}/")
    dp.wait_for_timeout(700)
    dp.goto(f"{BASE}/")  # reload within 5 s → deduped
    dp.wait_for_timeout(700)
    dp.goto(post_url)
    dp.wait_for_timeout(700)
    phone = b.new_context(user_agent=UA_IPHONE, viewport={"width": 390, "height": 844}, is_mobile=True)
    php = phone.new_page()
    php.goto(post_url, referer="https://news.ycombinator.com/item?id=42")
    php.wait_for_timeout(900)
    anon = b.new_context()
    api = anon.request
    r_ff = api.post(f"{BASE}/api/hit", data=json.dumps({"p": "/", "r": "https://www.google.com/search?q=inkframe"}), headers={"origin": BASE, "user-agent": UA_FF, "cf-ipcountry": "TW"})
    r_bot = api.post(f"{BASE}/api/hit", data=json.dumps({"p": "/", "r": ""}), headers={"origin": BASE, "user-agent": "curl/8.5.0"})
    hl = b.new_context()  # default Playwright UA = HeadlessChrome → bot
    hp = hl.new_page()
    hp.goto(f"{BASE}/")
    hp.wait_for_timeout(500)
    r_x = api.post(f"{BASE}/api/hit", data=json.dumps({"p": "/", "r": ""}), headers={"origin": "https://evil.example", "user-agent": UA_FF})
    r_adm = api.post(f"{BASE}/api/hit", data=json.dumps({"p": "/admin/posts", "r": ""}), headers={"origin": BASE, "user-agent": UA_FF})
    pg.goto(post_url)  # signed-in admin: beacon skipped (excludeSignedIn)
    pg.wait_for_timeout(1500)
    v1, u1 = totals()
    ok("beacon counts real browsers; reload dedupe; bot / headless / cross-origin / admin-path / signed-in dropped", v1 - v0 == 4 and u1 - u0 == 3 and r_ff.status == 204 and r_bot.status == 204 and r_x.status == 403 and r_adm.status == 204,
       f"views +{v1 - v0} (want 4) uniques +{u1 - u0} (want 3) ff {r_ff.status} bot {r_bot.status} xorigin {r_x.status}")
    dp.goto(post_url, wait_until="load")  # same visitor, same path again after > 5 s: view +1, unique +0
    dp.wait_for_timeout(5600)
    dp.goto(post_url)
    dp.wait_for_timeout(1200)
    v2, u2 = totals()
    ok("repeat view by the same visitor: views +, uniques unchanged (daily salted hash)", v2 - v1 >= 1 and u2 == u1, f"views +{v2 - v1} uniques +{u2 - u1}")

    def keys(tid):
        return pg.locator(f"[data-testid={tid}] tr[data-key]").evaluate_all("els => els.map(e => e.dataset.key)")

    pg.goto(f"{BASE}/admin/analytics?range=30")
    paths, refs, devs, brs, ctry = keys("an-paths"), keys("an-refs"), keys("an-devices"), keys("an-browsers"), keys("an-countries")
    ok("report: top pages, referrers, devices, browsers, countries", post_path_dec in paths and "/" in paths and "news.ycombinator.com" in refs and "google.com" in refs and {"desktop", "mobile"} <= set(devs) and {"Chrome", "Safari", "Firefox"} <= set(brs) and ("TW" in ctry or "XX" in ctry),
       f"paths {paths[:4]} refs {refs} devs {devs} browsers {brs} countries {ctry}")
    ok("chart renders one bar per day (SVG, no chart lib)", pg.locator("[data-testid=an-chart] svg rect").count() == 30)
    pg.locator("[data-testid=an-presets] a", has_text=T("app/admin/analytics/page.days", 7)).click()
    pg.wait_for_url(re.compile(r"range=7"))
    pg.fill("input[name=from]", time.strftime("%Y-%m-%d", time.gmtime(time.time() - 3 * 86400)))
    pg.click(".an-range button[type=submit]")
    pg.wait_for_url(re.compile(r"from=\d{4}-\d{2}-\d{2}&to="))
    ok("range picker: presets + custom from/to", pg.locator("[data-testid=an-chart] svg rect").count() in (4, 5), pg.url)
    pg.goto(f"{BASE}/admin/analytics?range=30")
    pg.wait_for_timeout(500)
    pg.evaluate("window.scrollTo(0, 0)"); pg.wait_for_timeout(200)
    pg.screenshot(path=f"{SHOTS}/analytics.png", full_page=True)

    # per-post views in the editor
    pid = None
    pg.goto(f"{BASE}/admin/posts")
    for href in pg.locator("a[href^='/admin/posts/']").evaluate_all("els => els.map(e => e.getAttribute('href'))"):
        m = re.match(r"^/admin/posts/(\d+)$", href or "")
        if m:
            pg2 = adm.new_page()
            pg2.goto(f"{BASE}{href}")
            pg2.wait_for_selector(".side", timeout=30000)
            if pg2.locator(".side input").first.input_value() and post_path_dec.endswith("/" + pg2.locator(".side input").first.input_value()):
                pid = int(m.group(1))
                pv = pg2.locator("[data-testid=post-views]").inner_text() if pg2.locator("[data-testid=post-views]").count() else ""
                pg2.close()
                break
            pg2.close()
    nums = [int(x) for x in pv.split("\n") if x.strip().isdigit()] if pid else []
    ok("per-post views in the editor (30 days / uniques / total)", pid is not None and len(nums) == 3 and nums[0] >= 3, f"post {pid}: {pv!r}")

    # weekly report + settings
    rep = areq.post(f"{BASE}/api/cron/publish?only=report&force=1", headers=CRON).json()
    pg.goto(f"{BASE}/admin/notifications")
    ok("weekly report → in-site notification", (rep["jobs"].get("report") or {}).get("sent", 0) >= 1 and pg.locator(f"text={pre('server/analytics.weeklyAnalyticsReportFrom')}").count() >= 1, json.dumps(rep["jobs"].get("report")))
    pg.goto(f"{BASE}/admin/analytics")
    pg.fill("[data-testid=analytics-settings] input[name=retentionDays]", "200")
    pg.click("[data-testid=analytics-settings] button[type=submit]")
    pg.wait_for_selector(f"text={T('components/admin/analytics-settings.analyticsSettingsSaved')}", timeout=15000)
    pg.reload()
    ok("analytics settings (retention) saved", pg.locator("[data-testid=analytics-settings] input[name=retentionDays]").input_value() == "200")

    # ═════════════ Diagnostics ═════════════
    tick = areq.post(f"{BASE}/api/cron/publish", headers=CRON).json()
    pg.goto(f"{BASE}/admin/diagnostics")
    jobs = pg.locator("[data-testid=dg-runs] tbody tr").first.locator("[data-job]").evaluate_all("els => els.map(e => e.dataset.job)")
    ok("cron records per-job timings (publish, links, works, search, mail, backup, report)", {"publish", "links", "works", "search", "mail", "backup", "report"} <= set(jobs) and "timings" in tick, f"{jobs}")
    checks = pg.locator("[data-testid=dg-checks] tr[data-ok]").evaluate_all("els => els.map(e => [e.querySelector('th').innerText, e.dataset.ok])")
    ver = pg.locator("[data-testid=dg-version]").text_content()
    ok("version / runtime / schema + D1 / KV / storage reachability", checks and checks[0][1] == "true" and "v0.1.0" in ver and "0005_phase4_analytics_ops" in ver and all(c[1] != "false" for c in checks), f"{checks} {ver[:160]!r}")
    sec = dict(pg.locator("[data-testid=dg-secrets] tr[data-secret]").evaluate_all("els => els.map(e => [e.dataset.secret, e.dataset.set])"))
    ok("secrets checklist shows presence only", sec.get("CRON_SECRET") == "true" and sec.get("BACKUP_GITHUB_TOKEN") == "true" and sec.get("GITHUB_CLIENT_SECRET") == "false" and "local-cron-secret" not in pg.content(), json.dumps(sec))
    usage = pg.locator("[data-testid=dg-usage]").inner_text()
    ok("free-tier usage estimates (D1 writes, KV, mail, links, GitHub, backup)", "/ 100,000" in usage and "/ 1,000" in usage and T("app/admin/diagnostics/page.linkChecks") in pg.content(), usage[:120].replace("\n", " "))
    bad = areq.post(f"{BASE}/admin/backup/restore", data=json.dumps({"op": "apply", "t": "posts", "mode": "merge", "rows": [{"id": 990001}]}), headers={"origin": BASE, "content-type": "application/json"})
    time.sleep(1.0)
    pg.goto(f"{BASE}/admin/diagnostics")
    ok("server error → small error log (diagnostics)", bad.status == 500 and pg.locator("[data-testid=dg-errors]", has_text="backup/restore").count() == 1, f"status {bad.status}")
    pg.locator("[data-testid=purge-buttons] button", has_text=T("components/admin/diag-actions.purgeFullSiteCache")).click()
    pg.wait_for_selector(f"text={pre('components/admin/diag-actions.clearedRegeneratedNextView')}{T('server/actions/ops.allPages')}", timeout=15000)
    ok("cache purge button", True)
    pg.evaluate("window.scrollTo(0, 0)"); pg.wait_for_timeout(200)
    pg.screenshot(path=f"{SHOTS}/diagnostics.png", full_page=True)

    # ═════════════ Backup ═════════════
    pg.goto(f"{BASE}/admin/backup")
    pg.locator("[data-testid=bk-github] button", has_text=T("components/admin/backup-manager.backUpGithubNow")).click()
    pg.wait_for_selector("[data-testid=bk-msg]", timeout=60000)
    msg = pg.locator("[data-testid=bk-msg]").inner_text()
    gh = mock("/__backup?repo=transfermer/inkframe-backup")
    files = gh["files"]
    parts = [v for k, v in files.items() if k.startswith("inkframe/part-") and k.endswith(".ndjson")]
    allnd = "".join(parts)
    posts_nd = "\n".join(x for x in allnd.split("\n") if x.startswith('{"t":"posts"'))
    man_ok = "inkframe/manifest.json" in files and json.loads(files["inkframe/manifest.json"])["format"] == "inkframe-backup"
    ok("automatic backup → private GitHub repo (Git Data API): README kept, manifest + per-table NDJSON", pre("components/admin/backup-manager.pushedGithubCommitFiles") in msg and man_ok and "README.md" in files and post_path_dec.split("/")[-1] in posts_nd and '"t":"sessions"' not in allnd and not any(k.startswith("inkframe/") and "part-" not in k and k != "inkframe/manifest.json" for k in files),
       f"{msg} · {len(files)} files ({len(parts)} parts) · commits {gh['commits']}")
    pg.reload()
    ok("backup status shown on the backup page", pg.locator("[data-testid=bk-last][data-ok=true]").count() == 1)

    # one failed tick, then recovery from the saved state: nothing may be lost
    mock("/__state", {"gh_fail": True})
    first = areq.post(f"{BASE}/api/cron/publish?only=backup&force=1", headers=CRON).json()["jobs"]["backup"]
    mock("/__state", {"gh_fail": False})
    second = areq.post(f"{BASE}/api/cron/publish?only=backup&force=1", headers=CRON).json()["jobs"]["backup"]
    g1 = mock("/__backup?repo=transfermer/inkframe-backup")
    m1 = json.loads(g1["files"]["inkframe/manifest.json"])
    lines1 = [x for k, v in g1["files"].items() if k.startswith("inkframe/part-") for x in v.split("\n") if x.strip()]
    ok("backup retry after a failed upload resumes without losing tables (manifest counts == lines pushed)", first.get("retry") == 1 and second.get("ok") and m1["tables"].get("posts", 0) > 0 and sum(m1["tables"].values()) == len(lines1),
       f"first {first} second {second} rows {sum(m1['tables'].values())} lines {len(lines1)}")

    # three failures → in-site notification
    mock("/__state", {"gh_fail": True})
    outs = [areq.post(f"{BASE}/api/cron/publish?only=backup&force=1", headers=CRON).json()["jobs"]["backup"] for _ in range(3)]
    mock("/__state", {"gh_fail": False})
    pg.goto(f"{BASE}/admin/notifications")
    fail_note = pg.locator(f"text={T('server/backup.automaticBackupFailed')}").count() >= 1
    pg.goto(f"{BASE}/admin/backup")
    ok("backup failure: retried, then in-site notification + status", outs[0].get("retry") == 1 and outs[2].get("failed") and fail_note and pg.locator("[data-testid=bk-last][data-ok=false]").count() == 1, json.dumps(outs)[:200])
    pg.locator("[data-testid=bk-github] button", has_text=T("components/admin/backup-manager.backUpGithubNow")).click()
    pg.wait_for_selector(f"text={pre('components/admin/backup-manager.pushedGithubCommitFiles')}", timeout=60000)
    gh2 = mock("/__backup?repo=transfermer/inkframe-backup")
    ok("next push recovers (new commit on top of history)", gh2["commits"] > g1["commits"], f"commits {g1['commits']} → {gh2['commits']}")

    # throwaway post for the round trip
    pg.goto(f"{BASE}/admin/posts/new")
    RT = f"備份還原測試 {TS}"
    pg.fill("textarea.title", RT)
    pg.wait_for_selector(".if-mdx [contenteditable=true]", timeout=30000)
    pg.locator(".if-mdx [contenteditable=true]").first.click()
    pg.keyboard.type("這篇文章會被永久刪除，再從備份還原。")
    pg.click(f".top >> text={T('common.admin.actions.publish')}")
    pg.wait_for_selector(f"text={T('common.admin.status.published')}", timeout=30000)
    rid = int(re.search(r"/admin/posts/(\d+)", pg.url).group(1))
    rslug = pg.locator(".side input").first.input_value()

    # manual download (with media blobs)
    pg.goto(f"{BASE}/admin/backup")
    with pg.expect_download(timeout=120000) as dl:
        pg.locator("[data-testid=bk-download] button", has_text=T("app/admin/backup/export/route.downloadBackup")).click()
    path = f"/tmp/p4-backup-{TS}.ndjson"
    dl.value.save_as(path)
    lines = [json.loads(x) for x in open(path, encoding="utf-8") if x.strip()]
    meta = lines[0]
    rows = lines[1:]
    tables = {r["t"] for r in rows}
    want = sum(t["count"] for t in meta["tables"])
    has_post = any(r["t"] == "posts" and r["r"].get("id") == rid for r in rows)
    secret_leak = any(r["t"] == "settings" and str(r["r"].get("key", "")).startswith("_") for r in rows) or tables & {"sessions", "passkeys", "auth_challenges", "rate_limits", "pow_used"}
    blobs_ok = all(isinstance(r["r"].get("data"), dict) and "$b64" in r["r"]["data"] for r in rows if r["t"] == "media_blobs")
    ok("manual download: full NDJSON export (chunked in the browser), no sessions / secrets", meta.get("format") == "inkframe-backup" and len(rows) == want and has_post and not secret_leak and blobs_ok,
       f"{len(rows)}/{want} rows, {len(tables)} tables, media_blobs {sum(1 for r in rows if r['t'] == 'media_blobs')}")

    # delete permanently: trash → purge → 404
    pg.goto(f"{BASE}/admin/posts/{rid}")
    pg.wait_for_selector(".if-mdx [contenteditable=true]", timeout=30000)
    pg.get_by_role("button", name=T("common.admin.actions.delete"), exact=True).click()
    pg.wait_for_url(re.compile(r"/admin/posts$"), timeout=20000)
    pg.goto(f"{BASE}/admin/trash")
    pg.locator(f"tr[data-trash='post:{rid}']").locator("button", has_text=T("components/admin/trash-manager.deletePermanently")).click()
    pg.wait_for_selector(f"text={T('components/admin/trash-manager.permanentlyDeletedItems', 1)}", timeout=20000)
    gone = api.get(f"{BASE}/posts/{rslug}").status

    # restore: dry run → diff → confirm → pre-restore download → apply
    pg.goto(f"{BASE}/admin/backup")
    pg.set_input_files("[data-testid=bk-file]", path)
    pg.locator("[data-testid=bk-restore] button", has_text=T("components/admin/backup-manager.dryRunDiff")).click()
    pg.wait_for_selector("[data-testid=bk-diff]", timeout=60000)
    add_posts = int(pg.locator("[data-testid=bk-diff] tr[data-table=posts]").get_attribute("data-add"))
    add_revs = int(pg.locator("[data-testid=bk-diff] tr[data-table=post_revisions]").get_attribute("data-add"))
    summary = pg.locator("[data-testid=bk-summary]").inner_text()
    ok("restore dry run: diff summary (only the purged post + its revisions are new)", add_posts == 1 and add_revs >= 1, f"posts +{add_posts} revisions +{add_revs} · {summary}")
    pg.locator("label", has_text=T("components/admin/backup-manager.restoreEmptySite")).locator("input").check()
    blocked = pg.locator(".warn", has_text=T("components/admin/backup-manager.restoreEmptySite")).count() == 1 and pg.locator("[data-testid=bk-restore] button", has_text=T("components/admin/backup-manager.startRestore")).is_disabled()
    pg.locator("label", has_text=T("components/admin/backup-manager.mergeSkipExistingIds")).locator("input").check()
    pg.evaluate("window.scrollTo(0, 0)"); pg.wait_for_timeout(200)
    pg.screenshot(path=f"{SHOTS}/backup.png", full_page=True)
    pg.fill("[data-testid=bk-confirm]", T("components/admin/backup-manager.restore"))
    with pg.expect_download(timeout=120000) as pre:
        pg.locator("[data-testid=bk-restore] button", has_text=T("components/admin/backup-manager.startRestore")).click()
    pre_name = pre.value.suggested_filename
    pg.wait_for_selector(f"text={T('app/admin/backup/restore/route.restoreComplete')}", timeout=120000)
    # the backup was taken while the post was live, so the merge brings it back live (not in the bin)
    live = api.get(f"{BASE}/posts/{rslug}")
    pg.goto(f"{BASE}/admin/posts/{rid}")
    editor_ok = pg.locator("textarea.title").count() == 1 and pg.locator("textarea.title").input_value() == RT
    pg.goto(f"{BASE}/admin/audit")
    audited = pg.locator("text=backup.restore").count() >= 1 or pg.locator(f"text={T('app/admin/backup/restore/route.restoreComplete')}").count() >= 1
    ok("round trip: purge (404) → restore merge → same id back live (200, editor) ; pre-restore download ; audit", gone == 404 and live.status == 200 and RT in live.text() and editor_ok and pre_name.startswith("inkframe-pre-restore-") and audited,
       f"purged {gone} live {live.status} editor {editor_ok} pre {pre_name} audit {audited}")
    ok("'restore into empty site' refused when content exists", blocked)

    # GitHub backup files → same restore UI (multi-file), dry run
    gdir = f"/tmp/p4gh-{TS}"
    os.makedirs(gdir, exist_ok=True)
    gfiles = []
    for name, content in mock("/__backup?repo=transfermer/inkframe-backup")["files"].items():
        if name.startswith("inkframe/"):
            fp = os.path.join(gdir, name.split("/")[-1])
            open(fp, "w", encoding="utf-8").write(content)
            gfiles.append(fp)
    pg.goto(f"{BASE}/admin/backup")
    pg.set_input_files("[data-testid=bk-file]", gfiles)
    pg.locator("[data-testid=bk-restore] button", has_text=T("components/admin/backup-manager.dryRunDiff")).click()
    pg.wait_for_selector("[data-testid=bk-diff]", timeout=60000)
    gp_add = int(pg.locator("[data-testid=bk-diff] tr[data-table=posts]").get_attribute("data-add"))
    ok("GitHub backup folder (manifest + NDJSON parts) restores through the same UI (dry run: nothing missing)", len(gfiles) >= 2 and gp_add == 0, f"{len(gfiles)} files, posts +{gp_add}")

    # ═════════════ RBAC ═════════════
    rev_id = None
    # an admin-owned revision id (from the export) for the contributor / author read test
    for r in rows:
        if r["t"] == "post_revisions" and r["r"].get("entity_type") == "post" and r["r"].get("author_id") and not str(r["r"]["author_id"]).startswith("u_test_"):
            rev_id = r["r"]["id"]
            admin_post = r["r"]["entity_id"]
            break
    ADMIN_ONLY = ["/admin/diagnostics", "/admin/backup", "/admin/users", "/admin/settings", "/admin/security", "/admin/audit", "/admin/subscribers"]
    for role in ["editor", "author", "contributor", "guest"]:
        c = b.new_context(viewport={"width": 1440, "height": 900}, locale="zh-TW")
        rp = c.new_page()
        rp.goto(f"{BASE}/auth/dev?as={role}&next=/admin")
        req = c.request
        if role == "guest":
            denied_pages = all("/me" in rp.goto(f"{BASE}{u}").url or rp.url.endswith("/me") for u in ["/admin/analytics", *ADMIN_ONLY])
        else:
            denied_pages = True
            for u in ADMIN_ONLY:
                rp.goto(f"{BASE}{u}")
                if rp.locator(".err", has_text=T("components/admin/nav.permissionDenied")).count() != 1:
                    denied_pages = False
                    print("  page not denied:", role, u, flush=True)
            rp.goto(f"{BASE}/admin/analytics")
            an_ok = (rp.locator("h1", has_text=T("common.admin.nav.analytics")).count() == 1) if role == "editor" else (rp.locator(".err", has_text=T("components/admin/nav.permissionDenied")).count() == 1)
            denied_pages = denied_pages and an_ok
        routes = [
            req.get(f"{BASE}/admin/backup/export?op=meta").status,
            req.get(f"{BASE}/admin/backup/export?t=posts&after=0").status,
            req.post(f"{BASE}/admin/backup/restore", data=json.dumps({"op": "check", "t": "posts", "rows": []}), headers={"origin": BASE, "content-type": "application/json"}).status,
            req.get(f"{BASE}/admin/subscribers/export").status,
        ]
        acts = {
            "setUserRole": call_action(req, "setUserRole", [f"u_test_{role}", "admin"]),
            "saveSettingsAction": call_action(req, "saveSettingsAction", ["backup", {"enabled": True, "repo": "evil/x", "branch": "main", "dir": "", "intervalHours": 1, "includeMedia": True}]),
            "runBackupNow": call_action(req, "runBackupNow", []),
            "clearErrorLog": call_action(req, "clearErrorLog", []),
            "addBan": call_action(req, "addBan", [{"value": "203.0.113.9", "reason": "rbac test"}]),
            "inviteUser": call_action(req, "inviteUser", [{"githubLogin": f"rbac-{role}", "role": "admin"}]),
        }
        exp_denied = list(acts)
        if role != "editor":
            acts["purgeCache"] = call_action(req, "purgeCache", ["all"])
            exp_denied.append("purgeCache")
            if rev_id:
                acts["getRevisionSource"] = call_action(req, "getRevisionSource", [rev_id])
                acts["deletePost"] = call_action(req, "deletePost", [admin_post])
                exp_denied += ["getRevisionSource", "deletePost"]
        not_denied = [k for k in exp_denied if not denied(acts[k])]
        ok(f"RBAC {role}: admin-only pages, export/restore routes and Server Actions denied server-side", denied_pages and all(s in (403, 307, 302) or s == 403 for s in routes) and not not_denied,
           f"routes {routes} not denied {not_denied} {[acts[k][1][-120:] for k in not_denied][:1]}")
        if role == "editor":
            allow = {"purgeCache": call_action(req, "purgeCache", ["feeds"]), "getRevisionSource": call_action(req, "getRevisionSource", [rev_id]) if rev_id else (200, '"ok":true')}
            ok("RBAC editor: allowed actions still work (purge cache, read any revision, analytics page)", all(allowed(v) for v in allow.values()), str({k: v[1][-80:] for k, v in allow.items()}))
        c.close()
    # role management UI (admin) + the matrix
    pg.goto(f"{BASE}/admin/users")
    rows_m = pg.locator("[data-testid=role-matrix] tr[data-perm]").count()
    bk_admin = pg.locator("tr[data-perm='backup.manage'] td[data-role=admin]").inner_text()
    bk_editor = pg.locator("tr[data-perm='backup.manage'] td[data-role=editor]").inner_text()
    sel = pg.locator("tr", has_text=T("app/auth/dev/route.test", "contributor")).locator("select")
    sel.select_option("author")
    pg.wait_for_timeout(1500)
    pg.reload()
    now_role = pg.locator("tr", has_text=T("app/auth/dev/route.test", "contributor")).locator("select").input_value()
    pg.locator("tr", has_text=T("app/auth/dev/route.test", "contributor")).locator("select").select_option("contributor")
    pg.wait_for_timeout(1200)
    ok("role management UI: permission matrix + role change (admin)", rows_m >= 24 and bk_admin == "✓" and bk_editor == "—" and now_role == "author", f"{rows_m} perms, role → {now_role}")
    pg.evaluate("window.scrollTo(0, 0)"); pg.wait_for_timeout(200)
    pg.screenshot(path=f"{SHOTS}/roles.png", full_page=True)

    # ═════════════ analytics rate limit (last: it throttles this IP for a minute) ═════════════
    va, _ = totals()
    for i in range(70):
        api.post(f"{BASE}/api/hit", data=json.dumps({"p": f"/rl/{TS}/{i}", "r": ""}), headers={"origin": BASE, "user-agent": UA_FF})
    time.sleep(1.5)
    vb, _ = totals()
    ok("analytics rate limit per IP (in memory, no storage writes)", 1 <= vb - va <= 60, f"70 sent → {vb - va} counted")
    b.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} Phase 4 checks passed")
sys.exit(1 if failed else 0)
