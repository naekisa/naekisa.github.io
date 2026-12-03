#!/usr/bin/env python3
"""
Browser checks for the 2026-12-04 internal-linking pass.

Serves the repository, opens the hub and all fifteen calculators at
1440x900 and 390x844, and checks for HTTP 200, no console errors, no
horizontal overflow, the category grouping on the hub, and three related
calculator links on every app page. Screenshots are written to the given
directory.

    python3 tests/check_2026_12_04_links.py [screenshot_dir]
"""

import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/seo-webapp-fix-2026-12-04"
os.makedirs(SHOTS, exist_ok=True)

APPS = [
    "ev-charge-calculator",
    "car-buy-vs-lease-calculator",
    "solar-battery-payback-calculator",
    "heat-pump-vs-gas-furnace-calculator",
    "commute-cost-calculator",
    "home-backup-power-calculator",
    "rental-break-even-calculator",
    "ev-vs-hybrid-tco-calculator",
    "tankless-vs-tank-water-heater-calculator",
    "metal-vs-shingle-roof-calculator",
    "refinance-break-even-calculator",
    "rent-vs-buy-calculator",
    "debt-avalanche-vs-snowball-calculator",
    "home-equity-loan-vs-heloc-calculator",
    "window-replacement-roi-calculator",
]

SYSROOT = "/workspace/.libs/sysroot/usr/lib/x86_64-linux-gnu"
LAUNCH_ENV = dict(os.environ)
if os.path.isdir(SYSROOT):
    LAUNCH_ENV["LD_LIBRARY_PATH"] = SYSROOT

checks = []


def check(ok, name, detail=""):
    checks.append((bool(ok), name, str(detail)))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=ROOT))
port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{port}"

VIEWPORTS = [("pc", 1440, 900), ("mobile", 390, 844)]

with sync_playwright() as p:
    browser = p.chromium.launch(env=LAUNCH_ENV, args=["--no-sandbox"])

    for label, width, height in VIEWPORTS:
        context = browser.new_context(viewport={"width": width, "height": height})
        page = context.new_page()

        errors = []
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)

        page.goto(BASE + "/", wait_until="load")
        check(page.url.endswith("/"), f"hub {label}: loaded")
        check(len(page.query_selector_all("#tools .category")) == 4,
              f"hub {label}: four categories")
        check(len(page.query_selector_all("#tools .card")) == 15,
              f"hub {label}: fifteen cards")
        overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(overflow <= 1, f"hub {label}: no horizontal overflow", overflow)
        page.screenshot(path=os.path.join(SHOTS, f"hub-{label}.png"), full_page=(label == "pc"))
        if label == "pc":
            page.click(".cat-nav a[href='#cat-money']")
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(SHOTS, "hub-category-money.png"))
        check(not [e for e in errors if "favicon" not in e.lower()],
              f"hub {label}: no console errors", errors[:3])
        context.close()

        for slug in APPS:
            context = browser.new_context(viewport={"width": width, "height": height})
            page = context.new_page()
            errors = []
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
            response = page.goto(BASE + f"/{slug}/", wait_until="load")
            check(response is not None and response.status == 200, f"{slug} {label}: HTTP 200")
            items = page.query_selector_all("#related .related-item")
            check(len(items) == 3, f"{slug} {label}: three related cards", len(items))
            links = page.eval_on_selector_all(
                "#related a[href^='../']",
                "els => els.map(e => e.getAttribute('href'))")
            check(len([h for h in links if h != "../"]) == 3,
                  f"{slug} {label}: sibling links present", links)
            overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(overflow <= 1, f"{slug} {label}: no horizontal overflow", overflow)
            page.screenshot(path=os.path.join(SHOTS, f"{slug}-{label}.png"), full_page=(label == "pc"))
            check(not [e for e in errors if "favicon" not in e.lower()],
                  f"{slug} {label}: no console errors", errors[:3])
            context.close()

    browser.close()

server.shutdown()

for ok, name, detail in checks:
    if not ok:
        print(f"  ✗ {name}" + (f" — {detail}" if detail else ""))
print(f"\n{sum(1 for ok, _, _ in checks if ok)}/{len(checks)} browser checks passed")
sys.exit(0 if all(ok for ok, _, _ in checks) else 1)
