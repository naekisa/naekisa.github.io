#!/usr/bin/env python3
"""
Hub page render check (desktop 1440 and mobile 390) with screenshots.

    python3 tests/hub_render.py [base_url]
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screenshots")
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
os.makedirs(SHOTS, exist_ok=True)

checks = []


def check(ok, name, detail=""):
    checks.append((bool(ok), name, str(detail)))


# Chromium needs a few system libraries that some sandboxes keep in a sysroot.
SYSROOT = "/workspace/.libs/sysroot/usr/lib/x86_64-linux-gnu"
LAUNCH_ENV = dict(os.environ)
if os.path.isdir(SYSROOT):
    LAUNCH_ENV["LD_LIBRARY_PATH"] = SYSROOT

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"], env=LAUNCH_ENV)

    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    r = page.goto(BASE, wait_until="networkidle")
    check(r.status == 200, "hub: HTTP 200", r.status)
    check("Naekisa Tools" in page.title(), "hub: title", page.title())
    check(page.locator(".card__title a").first.is_visible(), "hub: tool card visible")
    cards = page.locator(".card__title a").count()
    check(cards == 13, "hub: thirteen tool cards", cards)
    check("13 live" in page.content(), "hub: live counter")
    check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
          "hub desktop: no horizontal overflow")
    cols = page.evaluate("getComputedStyle(document.querySelector('.cards')).gridTemplateColumns")
    check(len(cols.split()) == 2, "hub desktop: two cards side by side", cols)

    page.screenshot(path=os.path.join(SHOTS, "hub-desktop.png"), full_page=True)

    # the card actually navigates to the app
    page.click(".card__cta")
    page.wait_for_load_state("networkidle")
    check("/ev-charge-calculator/" in page.url, "hub: card navigates to the app", page.url)
    check(page.locator("#verdictValue").inner_text() == "$78.86", "app: calculator renders after click")

    # back to the hub, then mobile
    page.goto(BASE, wait_until="networkidle")

    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                               has_touch=True)
    m = ctx2.new_page()
    merr = []
    m.on("pageerror", lambda e: merr.append(str(e)))
    m.on("console", lambda mm: merr.append(mm.text) if mm.type == "error" else None)
    r = m.goto(BASE, wait_until="networkidle")
    check(r.status == 200, "hub mobile: HTTP 200", r.status)
    check(m.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
          "hub mobile 390: no horizontal overflow")
    cols = m.evaluate("getComputedStyle(document.querySelector('.cards')).gridTemplateColumns")
    check(len(cols.split()) == 1, "hub mobile: single column", cols)
    m.screenshot(path=os.path.join(SHOTS, "hub-mobile-390.png"), full_page=True)

    check(not errors and not merr, "hub: no JS errors", "; ".join((errors + merr)[:3]))
    browser.close()

for ok, name, detail in checks:
    print(("  ✓ " if ok else "  ✗ ") + name + (f" — {detail}" if detail and not ok else ""))
failed = [c for c in checks if not c[0]]
print(f"\n{len(checks) - len(failed)}/{len(checks)} hub render checks passed")
sys.exit(1 if failed else 0)
