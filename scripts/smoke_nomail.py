"""
INKFRAME: subscriptions OFF check (RESEND_API_KEY / RESEND_FROM absent).
  python3 scripts/smoke_nomail.py <base> <SETUP_TOKEN>
/subscribe shows no form, POST /api/subscribe → 404, admin shows the configuration warning.
"""
import json
import re
import sys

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
    ok("no secrets: /subscribe hides the form", pg.locator("[data-testid=subscribe]").count() == 0 and pg.locator("text=目前未開放 Email 訂閱").count() == 1)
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
    ok("no secrets: admin shows the RESEND_API_KEY / RESEND_FROM warning", pg.locator("text=尚未設定寄信服務").count() == 1)
    b.close()

failed = [x for x in results if not x[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
