#!/usr/bin/env python3
"""
Headless rendering check with Playwright/Chromium.

Loads the site over a local HTTP server, checks for JS errors and horizontal
overflow at desktop (1440) and mobile (390) widths, exercises the calculator,
and saves screenshots. Run from the project root:

    python3 tests/render_check.py [base_url]
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "..", "screenshots")
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"

os.makedirs(SHOTS, exist_ok=True)
results = {"errors": [], "checks": [], "screenshots": []}


def check(ok, name, detail=""):
    results["checks"].append({"ok": bool(ok), "name": name, "detail": str(detail)})
    if not ok:
        results["errors"].append(f"{name}: {detail}")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    page = ctx.new_page()

    console_errors = []
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda exc: console_errors.append("pageerror: " + str(exc)))
    page.on("requestfailed", lambda req: console_errors.append("requestfailed: " + req.url))

    resp = page.goto(BASE, wait_until="networkidle")
    check(resp is not None and resp.status == 200, "HTTP 200", resp.status if resp else "no response")
    check(page.title().startswith("EV Charging Cost Calculator"), "title", page.title())

    # default render
    check(page.locator("#verdictValue").inner_text() == "$78.86",
          "default verdict", page.locator("#verdictValue").inner_text())
    check(page.locator("#statEvMonth").inner_text() == "$58.29",
          "default EV monthly", page.locator("#statEvMonth").inner_text())
    check(page.locator("#savingsChart svg").count() == 1, "chart svg rendered")
    check(page.locator("#warningBox").is_hidden(), "no warnings on default")

    # layout
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    check(overflow <= 0, "desktop: no horizontal overflow", overflow)

    cols = page.evaluate("getComputedStyle(document.querySelector('.calc-grid')).gridTemplateColumns")
    check(len(cols.split()) == 2, "desktop: two-column calculator layout", cols)

    box_in = page.locator(".panel--inputs").bounding_box()
    box_res = page.locator(".panel--results").bounding_box()
    check(box_in["width"] > 420 and box_res["width"] > 420, "panel widths", f"{box_in['width']:.0f}/{box_res['width']:.0f}")
    check(abs(box_in["y"] - box_res["y"]) < 5, "panels aligned on desktop")

    page.screenshot(path=os.path.join(SHOTS, "desktop-full.png"), full_page=True)
    page.screenshot(path=os.path.join(SHOTS, "desktop-top.png"))
    results["screenshots"] += ["screenshots/desktop-full.png", "screenshots/desktop-top.png"]

    # interaction: doubling distance updates results
    page.fill("#distance", "2400")
    page.wait_for_timeout(150)
    check(page.locator("#statEvMonth").inner_text() == "$116.57",
          "live update on input", page.locator("#statEvMonth").inner_text())

    # unit switch
    page.click('.seg[data-units="metric"]')
    page.wait_for_timeout(150)
    check(page.locator("#distanceUnit").inner_text() == "km", "metric unit label")
    check(page.locator("#evEfficiencyUnit").input_value() == "kwh_per_100km", "metric efficiency unit")
    # back to US
    page.click('.seg[data-units="us"]')
    page.wait_for_timeout(120)

    # advanced panel: TOU + public charging
    page.click(".more > summary")
    page.check("#touEnabled")
    page.fill("#publicShare", "20")
    page.wait_for_timeout(150)
    rate = page.locator("#detailRate").inner_text()
    check("public" in rate, "public charging detail", rate)
    check(page.locator("#touFields").is_visible(), "TOU fields visible")

    # negative state
    page.uncheck("#touEnabled")
    page.fill("#publicShare", "0")
    page.fill("#elecRate", "1.5")
    page.wait_for_timeout(150)
    check("is-negative" in (page.locator("#verdict").get_attribute("class") or ""), "negative verdict state")
    check(page.locator("#verdictLabel").text_content().strip() == "Gasoline is cheaper by", "negative label", page.locator("#verdictLabel").text_content())

    # reset
    page.click("#resetBtn")
    page.wait_for_timeout(150)
    check(page.locator("#distance").input_value() == "1200", "reset distance")
    check(page.locator("#verdictValue").inner_text() == "$78.86", "reset verdict")

    # copy button works (clipboard permission granted)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"])
    page.click("#copyBtn")
    page.wait_for_timeout(150)
    check("copied" in page.locator("#formNote").inner_text(), "copy confirmation",
          page.locator("#formNote").inner_text())

    # other pages
    for path, needle in (("about.html", "How the numbers are built"),
                         ("privacy.html", "Privacy policy"),
                         ("contact.html", "Contact")):
        r = page.goto(BASE + path, wait_until="networkidle")
        check(r.status == 200, f"{path}: 200", r.status)
        check(needle in page.content(), f"{path}: content present")

    check(not console_errors, "no console/page/network errors (desktop)", "; ".join(console_errors[:4]))

    # ---------------- mobile 390 ----------------
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                               is_mobile=True, has_touch=True)
    m = ctx2.new_page()
    merrors = []
    m.on("pageerror", lambda exc: merrors.append(str(exc)))
    m.on("console", lambda msg: merrors.append(msg.text) if msg.type == "error" else None)

    r = m.goto(BASE, wait_until="networkidle")
    check(r.status == 200, "mobile: HTTP 200", r.status)
    m.wait_for_timeout(300)

    overflow = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    check(overflow <= 0, "mobile 390: no horizontal overflow", overflow)

    cols = m.evaluate("getComputedStyle(document.querySelector('.calc-grid')).gridTemplateColumns")
    check(len(cols.split()) == 1, "mobile: single-column layout", cols)

    header_h = m.evaluate("document.querySelector('.site-header').getBoundingClientRect().height")
    check(header_h <= 70, "mobile: compact single-row header", round(header_h))
    nav_fits = m.evaluate("(() => { const n = document.querySelector('.site-nav'); return n.scrollWidth <= n.clientWidth + 1; })()")
    check(nav_fits, "mobile: navigation fits without clipping")

    m.goto(BASE + "#calculator", wait_until="networkidle")
    m.wait_for_timeout(400)
    gap = m.evaluate("""() => {
      const h = document.querySelector('.site-header').getBoundingClientRect().height;
      const t = document.querySelector('#calc-title').getBoundingClientRect().top;
      return Math.round(t - h);
    }""")
    check(gap >= -2, "mobile: anchored section clears the sticky header", gap)

    m.goto(BASE, wait_until="networkidle")
    m.wait_for_timeout(200)
    check(m.locator("#verdictValue").inner_text() == "$78.86", "mobile: results rendered")
    check(m.locator("#statEvMonth").is_visible(), "mobile: KPI visible")

    # tap targets
    small = m.evaluate("""() => {
      const out = [];
      document.querySelectorAll('input, select, button, a.btn').forEach(el => {
        // A checkbox is tapped through its wrapping label, so measure that.
        const target = (el.type === 'checkbox' && el.closest('label')) ? el.closest('label') : el;
        const r = target.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.height < 32) out.push(el.id || el.tagName + '.' + el.className);
      });
      return out;
    }""")
    check(not small, "mobile: tap targets at least 32px tall", ", ".join(small[:5]))

    m.screenshot(path=os.path.join(SHOTS, "mobile-390-full.png"), full_page=True)
    m.screenshot(path=os.path.join(SHOTS, "mobile-390-top.png"))
    results["screenshots"] += ["screenshots/mobile-390-full.png", "screenshots/mobile-390-top.png"]

    m.evaluate("document.getElementById('calculator').scrollIntoView()")
    m.wait_for_timeout(200)
    m.screenshot(path=os.path.join(SHOTS, "mobile-390-calculator.png"))
    results["screenshots"].append("screenshots/mobile-390-calculator.png")

    check(not merrors, "no console/page errors (mobile)", "; ".join(merrors[:4]))

    browser.close()

print(json.dumps(results, indent=2, ensure_ascii=False))
failed = [c for c in results["checks"] if not c["ok"]]
print(f"\n{len(results['checks']) - len(failed)}/{len(results['checks'])} render checks passed")
sys.exit(1 if failed else 0)
