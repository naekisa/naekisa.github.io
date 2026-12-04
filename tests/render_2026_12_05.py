#!/usr/bin/env python3
"""
Render check for one or more calculators.

Serves the repository root, then loads each app and the hub in headless Chromium
at 1440x900 and 390x844: status, console errors, horizontal overflow, a live
recalculation after changing an input, the chart, and screenshots.

    python3 tests/render_2026_12_05.py [screenshot_dir] [slug ...]
"""

import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/site-check-2026-12-05"
wanted = sys.argv[2:]

CASES = {
    "15-vs-30-year-mortgage-calculator": ("loan", "520000", "statPay15"),
    "deductible-break-even-calculator": ("ded2", "2500", "statBreakEven"),
}
APPS = [slug for slug in CASES if not wanted or slug in wanted]

SYSROOT = "/workspace/.libs/sysroot/usr/lib/x86_64-linux-gnu"
LAUNCH_ENV = dict(os.environ)
if os.path.isdir(SYSROOT):
    LAUNCH_ENV["LD_LIBRARY_PATH"] = SYSROOT

os.makedirs(SHOTS, exist_ok=True)
checks = []


def check(ok, name, detail=""):
    checks.append((bool(ok), name, str(detail)))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = partial(Quiet, directory=ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


httpd, port = serve()
base = f"http://127.0.0.1:{port}/"

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"], env=LAUNCH_ENV)

    for label, width, height, dsf, touch in (("desktop", 1440, 900, 1, False),
                                             ("mobile", 390, 844, 2, True)):
        for slug in APPS:
            ctx = browser.new_context(viewport={"width": width, "height": height},
                                      device_scale_factor=dsf, has_touch=touch)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

            resp = page.goto(base + slug + "/", wait_until="networkidle")
            check(resp.status == 200, f"{slug} {label}: HTTP 200", resp.status)
            check(page.locator("h1").count() == 1, f"{slug} {label}: one h1")
            check(page.locator("#costChart svg").count() == 1, f"{slug} {label}: chart rendered")
            check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                  f"{slug} {label}: no horizontal overflow",
                  page.evaluate("document.documentElement.scrollWidth - window.innerWidth"))

            input_id, value, stat_id = CASES[slug]
            before = page.locator("#" + stat_id).inner_text()
            el = page.locator("#" + input_id)
            tag = el.evaluate("el => el.tagName")
            if tag == "SELECT":
                page.select_option("#" + input_id, value)
            else:
                page.fill("#" + input_id, value)
                page.dispatch_event("#" + input_id, "input")
            page.wait_for_timeout(250)
            after = page.locator("#" + stat_id).inner_text()
            check(before != after, f"{slug} {label}: #{input_id} recalculates", f"{before} -> {after}")
            check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                  f"{slug} {label}: still no overflow after the change")
            page.click("#resetBtn")
            page.wait_for_timeout(200)
            check(page.locator("#" + stat_id).inner_text() == before, f"{slug} {label}: reset restores")

            page.select_option("#currency", "EUR")
            page.wait_for_timeout(200)
            check("€" in page.locator(".kpi__value").first.inner_text(),
                  f"{slug} {label}: currency follows the selector",
                  page.locator(".kpi__value").first.inner_text())
            page.select_option("#currency", "USD")
            page.wait_for_timeout(150)

            shot = os.path.join(SHOTS, f"{slug}-{label}.png")
            page.screenshot(path=shot, full_page=True)
            check(os.path.getsize(shot) > 20000, f"{slug} {label}: screenshot saved", shot)
            check(not errors, f"{slug} {label}: no console errors", "; ".join(errors[:3]))
            ctx.close()

    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    for slug in APPS:
        for path in ("index.html", "about.html", "privacy.html", "contact.html"):
            resp = page.goto(base + slug + "/" + path, wait_until="domcontentloaded")
            check(resp.status == 200, f"{slug}/{path}: HTTP 200", resp.status)
    ctx.close()
    browser.close()

httpd.shutdown()

for ok, name, detail in checks:
    print(("  ✓ " if ok else "  ✗ ") + name + (f" — {detail}" if detail else ""))
failed = [c for c in checks if not c[0]]
print(f"\n{len(checks) - len(failed)}/{len(checks)} render checks passed")
sys.exit(1 if failed else 0)
