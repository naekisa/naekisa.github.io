#!/usr/bin/env python3
"""
Render check for the two calculators added on 2026-12-02.

Serves the repository root, then loads each app and the hub in headless
Chromium at 1440 px and 390 px: status, console errors, horizontal overflow,
a live recalculation after changing an input, chart, and screenshots.

    python3 tests/render_new_apps.py [screenshot_dir]
"""

import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "screenshots")
os.makedirs(SHOTS, exist_ok=True)

APPS = [
    ("metal-vs-shingle-roof-calculator", "areaSqFt", "3400", "statShingleTotal"),
    ("refinance-break-even-calculator", "balance", "400000", "statPayment"),
]

SYSROOT = "/workspace/.libs/sysroot/usr/lib/x86_64-linux-gnu"
LAUNCH_ENV = dict(os.environ)
if os.path.isdir(SYSROOT):
    LAUNCH_ENV["LD_LIBRARY_PATH"] = SYSROOT

checks = []


def check(ok, name, detail=""):
    checks.append((bool(ok), name, str(detail)))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D401 - silence the request log
        pass


def serve():
    handler = partial(Quiet, directory=ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def excess_width(page):
    return page.evaluate("document.documentElement.scrollWidth - window.innerWidth")


httpd, port = serve()
base = f"http://127.0.0.1:{port}/"

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"], env=LAUNCH_ENV)

    for slug, input_id, new_value, stat_id in APPS:
        for label, width, height, dsf, touch in (("desktop", 1440, 900, 1, False),
                                                 ("mobile", 390, 844, 2, True)):
            ctx = browser.new_context(viewport={"width": width, "height": height},
                                      device_scale_factor=dsf, has_touch=touch)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

            response = page.goto(base + slug + "/", wait_until="networkidle")
            check(response.status == 200, f"{slug} {label}: HTTP 200", response.status)
            check(page.locator("h1").count() == 1, f"{slug} {label}: one h1")
            check(page.locator("#" + stat_id).is_visible(), f"{slug} {label}: results visible")

            before = page.locator("#" + stat_id).inner_text()
            page.fill("#" + input_id, new_value)
            page.dispatch_event("#" + input_id, "input")
            page.wait_for_timeout(200)
            after = page.locator("#" + stat_id).inner_text()
            check(before != after, f"{slug} {label}: result recalculates on input", f"{before} -> {after}")

            overflow = excess_width(page)
            check(overflow <= 0, f"{slug} {label}: no horizontal overflow", overflow)

            check(page.locator("#costChart svg").count() == 1, f"{slug} {label}: chart rendered")
            check(page.locator("#holdingBody tr").count() >= 5, f"{slug} {label}: holding table filled",
                  page.locator("#holdingBody tr").count())
            check(page.locator("#warningBox").is_hidden(), f"{slug} {label}: no warning on a normal input")

            shot = os.path.join(SHOTS, f"{slug}-{label}.png")
            page.screenshot(path=shot, full_page=True)
            check(os.path.getsize(shot) > 20000, f"{slug} {label}: screenshot saved", shot)

            check(not errors, f"{slug} {label}: no console errors", "; ".join(errors[:3]))
            ctx.close()

    # the hub, and its new cards
    for label, width, height, dsf, touch in (("desktop", 1440, 900, 1, False),
                                             ("mobile", 390, 844, 2, True)):
        ctx = browser.new_context(viewport={"width": width, "height": height},
                                  device_scale_factor=dsf, has_touch=touch)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        response = page.goto(base, wait_until="networkidle")
        check(response.status == 200, f"hub {label}: HTTP 200", response.status)
        cards = page.locator(".card__title a").count()
        check(cards == 11, f"hub {label}: eleven tool cards", cards)
        check(page.locator('a[href="metal-vs-shingle-roof-calculator/"]').count() >= 2,
              f"hub {label}: roof card present")
        check(page.locator('a[href="refinance-break-even-calculator/"]').count() >= 2,
              f"hub {label}: refinance card present")
        check(excess_width(page) <= 0, f"hub {label}: no horizontal overflow", excess_width(page))
        shot = os.path.join(SHOTS, f"hub-{label}.png")
        page.screenshot(path=shot, full_page=True)
        check(not errors, f"hub {label}: no console errors", "; ".join(errors[:3]))
        ctx.close()

    # every page of both apps answers 200
    for slug, _, _, _ in APPS:
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        for path in ("", "about.html", "privacy.html", "contact.html"):
            response = page.goto(base + slug + "/" + path, wait_until="domcontentloaded")
            check(response.status == 200, f"{slug}/{path or 'index.html'}: HTTP 200", response.status)
        ctx.close()

    browser.close()

httpd.shutdown()

for ok, name, detail in checks:
    print(("  ✓ " if ok else "  ✗ ") + name + (f" — {detail}" if detail and not ok else ""))
failed = [c for c in checks if not c[0]]
print(f"\n{len(checks) - len(failed)}/{len(checks)} render checks passed")
sys.exit(1 if failed else 0)
