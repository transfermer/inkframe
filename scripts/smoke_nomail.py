"""
INKFRAME: subscriptions OFF check (RESEND_API_KEY / RESEND_FROM absent).
  python3 scripts/smoke_nomail.py <base> <SETUP_TOKEN>
/subscribe shows no form, POST /api/subscribe → 404, admin shows the configuration warning;
Phase 4: automatic backup skipped without BACKUP_GITHUB_TOKEN, diagnostics checklist.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from i18n import LOCALE, T, pre  # noqa: E402  UI strings of the locale under test

from playwright.sync_api import sync_playwright

BASE, TOKEN = sys.argv[1], sys.argv[2]
results = []


def ok(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f" — {extra}" if extra else ""), flush=True)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="zh-TW")
    pg = ctx.new_page()
    pg.goto(f"{BASE}/subscribe")
    ok("no secrets: /subscribe hides the form", pg.locator("[data-testid=subscribe]").count() == 0 and pg.locator(f"text={T('app/(site)/subscribe/[v]/page.emailSubscriptionsNotOpen')}").count() == 1)
    r = ctx.request.post(f"{BASE}/api/subscribe", data=json.dumps({"email": "a@example.com"}), headers={"content-type": "application/json", "origin": BASE})
    ok("no secrets: POST /api/subscribe → 404", r.status == 404, str(r.status))
    pg.goto(f"{BASE}/setup")
    if "/setup" in pg.url:
        pg.fill("#token", TOKEN)
        pg.fill("#name", "苕哥")
        pg.click("button[type=submit]")
        pg.wait_for_url(re.compile(r"/admin/account"), timeout=20000)
    else:
        pg.goto(f"{BASE}/auth/dev")
    pg.goto(f"{BASE}/admin/subscribers")
    ok("no secrets: admin shows the RESEND_API_KEY / RESEND_FROM warning", pg.locator(f"text={T('app/admin/subscribers/page.mailServiceNotConfigured')}").count() == 1)
    # Phase 4: without BACKUP_GITHUB_TOKEN the automatic backup is off (manual download still works)
    j = ctx.request.post(f"{BASE}/api/cron/publish?only=backup&force=1", headers={"x-cron-secret": "local-cron-secret"}).json()
    pg.goto(f"{BASE}/admin/backup")
    meta = ctx.request.get(f"{BASE}/admin/backup/export?op=meta")
    ok("no secrets: automatic backup skipped (no token), status shown, manual export works", j["jobs"]["backup"].get("skipped") == "no-token" and pg.locator(f"text={T('components/admin/backup-manager.backupGithubTokenNot')}").count() >= 1 and meta.status == 200 and meta.json().get("format") == "inkframe-backup", json.dumps(j["jobs"]["backup"]))
    pg.goto(f"{BASE}/admin/diagnostics")
    ok("no secrets: diagnostics lists BACKUP_GITHUB_TOKEN / RESEND_* as not set", pg.locator("tr[data-secret=BACKUP_GITHUB_TOKEN][data-set=false]").count() == 1 and pg.locator("tr[data-secret=RESEND_API_KEY][data-set=false]").count() == 1)
    b.close()

failed = [x for x in results if not x[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
