#!/usr/bin/env python3
"""
Static and browser checks for the two calculators added on 2026-12-04.

  home-equity-loan-vs-heloc-calculator
  window-replacement-roi-calculator

Static: GA4 tag, metadata, canonical, one h1, JSON-LD, labels, local links,
sitemap, every id app.js looks for, no third-party scripts but gtag, and the
unit tests in each app's tests/calc.test.js under QuickJS.
Browser: headless Chromium at 1440 px and 390 px — status, console errors,
horizontal overflow, live recalculation, chart, tables, unit switching,
screenshots.

    python3 tests/check_2026_12_04.py [screenshot_dir]
"""

import json
import os
import re
import sys
import threading
import xml.etree.ElementTree as ET
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import quickjs
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/site-check-2026-12-04"
os.makedirs(SHOTS, exist_ok=True)

APPS = ["home-equity-loan-vs-heloc-calculator", "window-replacement-roi-calculator"]
PAGES = ["index.html", "about.html", "privacy.html", "contact.html"]
GA_ID = "G-G8QQCY7FJ4"
SYSROOT = "/workspace/.libs/sysroot/usr/lib/x86_64-linux-gnu"
LAUNCH_ENV = dict(os.environ)
if os.path.isdir(SYSROOT):
    LAUNCH_ENV["LD_LIBRARY_PATH"] = SYSROOT

checks = []


def check(ok, name, detail=""):
    checks.append((bool(ok), name, str(detail)))


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


# ---------------------------------------------------------------------------
# static
# ---------------------------------------------------------------------------

for slug in APPS:
    index = read(f"{slug}/index.html")
    soup = BeautifulSoup(index, "html.parser")

    check(GA_ID in index and "googletagmanager.com/gtag/js" in index, f"{slug}: GA4 tag in head")
    check("gtag('config', '%s')" % GA_ID in index, f"{slug}: GA4 config call")

    for page in PAGES:
        html = read(f"{slug}/{page}")
        s = BeautifulSoup(html, "html.parser")
        check(GA_ID in html, f"{slug}/{page}: GA4 tag")
        check(s.html.get("lang") == "en", f"{slug}/{page}: lang=en")
        check(len(s.find_all("h1")) == 1, f"{slug}/{page}: one h1",
              len(s.find_all("h1")))
        title = (s.title.string or "").strip() if s.title else ""
        check(15 <= len(title) <= 75, f"{slug}/{page}: title length ({len(title)})")
        desc_tag = s.find("meta", attrs={"name": "description"})
        desc = desc_tag["content"] if desc_tag else ""
        check(60 <= len(desc) <= 200, f"{slug}/{page}: description length ({len(desc)})")
        canon = s.find("link", rel="canonical")
        expected = f"https://naekisa.github.io/{slug}/" + ("" if page == "index.html" else page)
        check(canon is not None and canon["href"] == expected,
              f"{slug}/{page}: canonical", canon["href"] if canon else "missing")
        check(s.find("link", rel="stylesheet", href=re.compile(r"^styles\.css")) is not None,
              f"{slug}/{page}: local stylesheet")

        external = [t.get("src", "") for t in s.find_all("script", src=True)
                    if not t["src"].startswith("https://www.googletagmanager.com/gtag/js")
                    and not t["src"].startswith(("calc.js", "app.js"))]
        check(not external, f"{slug}/{page}: no third-party scripts", ", ".join(external))

        broken = []
        for a in s.find_all("a", href=True):
            href = a["href"]
            if href.startswith(("http://", "https://", "mailto:", "#")):
                continue
            target = os.path.join(ROOT, slug, href.split("#")[0])
            if not (os.path.isfile(target) or os.path.isfile(os.path.join(target, "index.html"))):
                broken.append(href)
        check(not broken, f"{slug}/{page}: local links resolve", ", ".join(broken))

        ids = [t.get("id") for t in s.find_all(id=True)]
        dups = sorted({i for i in ids if ids.count(i) > 1})
        check(not dups, f"{slug}/{page}: no duplicate ids", ", ".join(dups))

    check("Estimate / Educational purposes only" in index, f"{slug}: disclaimer on the calculator")
    check("Estimate / Educational purposes only" in read(f"{slug}/about.html"), f"{slug}: disclaimer on about")
    check("naekisa@gmail.com" in read(f"{slug}/contact.html"), f"{slug}: contact email")

    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', index, re.S)
    check(len(blocks) >= 1, f"{slug}: JSON-LD blocks present", len(blocks))
    types = []
    for block in blocks:
        try:
            data = json.loads(block)
            check(True, f"{slug}: JSON-LD parses")
        except Exception as exc:  # noqa: BLE001
            check(False, f"{slug}: JSON-LD parses", exc)
            data = {}
        types += [n["@type"] for n in data.get("@graph", [])]
    check(types.count("WebApplication") == 1 and types.count("FAQPage") == 1,
          f"{slug}: one WebApplication + FAQPage", types)

    unlabelled = []
    for field in soup.find_all(["input", "select", "textarea"]):
        if field.get("type") in ("hidden", "submit"):
            continue
        fid = field.get("id")
        has_label = bool(field.get("aria-label")) or bool(soup.find("label", attrs={"for": fid})) if fid else bool(field.get("aria-label"))
        if not has_label:
            unlabelled.append(fid or field.get("name"))
    check(not unlabelled, f"{slug}: every field labelled", ", ".join(str(u) for u in unlabelled))

    app = read(f"{slug}/app.js")
    wanted = set(re.findall(r'\$\("([A-Za-z0-9_]+)"\)', app))
    wanted |= set(re.findall(r'getElementById\("([A-Za-z0-9_]+)"\)', app))
    wanted |= {"currency", "resetBtn", "copyBtn", "formNote", "footerYear", "calcForm"}
    have = {tag.get("id") for tag in soup.find_all(id=True)}
    missing = sorted(wanted - have)
    check(not missing, f"{slug}: every id app.js needs exists", ", ".join(missing))

    tree = ET.parse(os.path.join(ROOT, slug, "sitemap.xml"))
    locs = [u.find("{http://www.sitemaps.org/schemas/sitemap/0.9}loc").text for u in tree.getroot()]
    check(len(locs) == 4, f"{slug}: sitemap has four pages", len(locs))
    for loc in locs:
        rel = loc.replace(f"https://naekisa.github.io/{slug}/", "") or "index.html"
        check(os.path.isfile(os.path.join(ROOT, slug, rel)), f"{slug}: sitemap target {rel}")
    check(index.count(GA_ID) >= 2, f"{slug}: GA id used for both script and config")

    # the unit tests in the app folder
    ctx = quickjs.Context()
    ctx.eval(read(f"{slug}/calc.js"))
    report = json.loads(ctx.eval(read(f"{slug}/tests/calc.test.js")))
    check(report["failed"] == 0, f"{slug}: unit tests ({report['passed']} passed)",
          "; ".join(report["failures"]))

    css = read(f"{slug}/styles.css")
    if slug.startswith("home-equity"):
        for cls in ("chart-line--hel", "chart-line--heloc", "opts--equity", "opts--horizon", "opts--shock"):
            check("." + cls in css, f"{slug}: CSS for .{cls}")
        for word in ("cost of credit", "draw period", "repayment"):
            check(word.lower() in index.lower(), f"{slug}: page explains {word}")
    else:
        for cls in ("chart-line--saved", "chart-line--full", "chart-line--premium",
                    "opts--energy", "opts--years", "opts--whatif"):
            check("." + cls in css, f"{slug}: CSS for .{cls}")
        for word in ("U-factor", "degree days", "solar heat gain"):
            check(word.lower() in index.lower(), f"{slug}: page explains {word}")

# hub
hub = BeautifulSoup(read("index.html"), "html.parser")
check(hub.select(".section__count")[0].get_text(strip=True) == "15 live", "hub: 15 live")
check(len(hub.select(".card__title a")) == 15, "hub: fifteen cards", len(hub.select(".card__title a")))
for slug in APPS:
    check(len(hub.select(f'a[href^="{slug}/"]')) >= 2, f"hub: card links to {slug}")
check(len(ET.parse(os.path.join(ROOT, "sitemap.xml")).getroot()) == 16, "hub sitemap: 16 urls")
for slug in APPS:
    check(slug in read("sitemap.xml"), f"hub sitemap: {slug}")
    check(f"https://naekisa.github.io/{slug}/sitemap.xml" in read("robots.txt"), f"robots: {slug}")

# ---------------------------------------------------------------------------
# browser
# ---------------------------------------------------------------------------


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

CASES = [
    # slug, input id, new value, stat id
    ("home-equity-loan-vs-heloc-calculator", "amount", "120000", "statHelPay"),
    ("home-equity-loan-vs-heloc-calculator", "rateChange", "2", "statLineInterest"),
    ("window-replacement-roi-calculator", "windowCount", "20", "statSaving"),
    ("window-replacement-roi-calculator", "oldU", "0.49", "statPayback"),
]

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
            check(page.locator("#warningBox").is_hidden(), f"{slug} {label}: no warning on the defaults",
                  page.locator("#warningBox").inner_text()[:120])
            check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                  f"{slug} {label}: no horizontal overflow",
                  page.evaluate("document.documentElement.scrollWidth - window.innerWidth"))

            if slug.startswith("home-equity"):
                check(page.locator("#compareBody tr").count() == 2, f"{slug} {label}: two products")
                check(page.locator("#horizonBody tr").count() == 7, f"{slug} {label}: seven horizons",
                      page.locator("#horizonBody tr").count())
                check(page.locator("#shockBody tr").count() == 4, f"{slug} {label}: four rate shocks")
                check(page.locator("#statHelPay").inner_text() == "$582",
                      f"{slug} {label}: loan payment shown", page.locator("#statHelPay").inner_text())
                check("fixed loan" in page.locator("#verdictLabel").inner_text().lower(),
                      f"{slug} {label}: verdict names the winner",
                      page.locator("#verdictLabel").inner_text())
                page.select_option("#horizonYears", "20")
                page.wait_for_timeout(200)
                check(page.locator("#horizonBody tr.is-current th").inner_text().startswith("20"),
                      f"{slug} {label}: horizon follows the selector")
                check("over 20 years" in page.locator("#statCheaperSub").inner_text(),
                      f"{slug} {label}: gap described for the new horizon",
                      page.locator("#statCheaperSub").inner_text())
                page.select_option("#horizonYears", "10")
                page.wait_for_timeout(150)
            else:
                check(page.locator("#energyBody tr").count() == 5, f"{slug} {label}: five energy rows",
                      page.locator("#energyBody tr").count())
                check(page.locator("#yearBody tr").count() == 7, f"{slug} {label}: seven horizons")
                check(page.locator("#whatIfBody tr").count() >= 6, f"{slug} {label}: what-if table filled",
                      page.locator("#whatIfBody tr").count())
                check(page.locator("#statSaving").inner_text() == "$451",
                      f"{slug} {label}: saving shown", page.locator("#statSaving").inner_text())
                # metric switch keeps the answer and converts the fields
                page.click('.seg[data-units="metric"]')
                page.wait_for_timeout(250)
                check(page.locator("#areaUnit").inner_text() == "m²", f"{slug} {label}: metric area unit")
                check(page.locator("#statSaving").inner_text() == "$451",
                      f"{slug} {label}: metric switch keeps the answer",
                      page.locator("#statSaving").inner_text())
                check(page.locator("#hdd").input_value() == "2778", f"{slug} {label}: degree days converted",
                      page.locator("#hdd").input_value())
                page.click('.seg[data-units="us"]')
                page.wait_for_timeout(200)
                check(page.locator("#solarFactor").input_value() == "65000",
                      f"{slug} {label}: switching back restores the figures",
                      page.locator("#solarFactor").input_value())
                # fuel switch rewrites the efficiency field
                page.select_option("#heatFuel", "heatpump")
                page.wait_for_timeout(200)
                check(page.locator("#heatEffUnit").inner_text() == "HSPF2",
                      f"{slug} {label}: heat pump efficiency unit")
                check(page.locator("#fieldGasPrice").is_hidden(), f"{slug} {label}: gas price hidden")
                page.select_option("#heatFuel", "gas")
                page.wait_for_timeout(200)
                check(page.locator("#fieldGasPrice").is_visible(), f"{slug} {label}: gas price back")

            for case in [c for c in CASES if c[0] == slug]:
                _, input_id, value, stat_id = case
                before = page.locator("#" + stat_id).inner_text()
                el = page.locator("#" + input_id)
                if el.evaluate("el => el.tagName") == "SELECT":
                    page.select_option("#" + input_id, value)
                else:
                    page.fill("#" + input_id, value)
                    page.dispatch_event("#" + input_id, "input")
                page.wait_for_timeout(250)
                after = page.locator("#" + stat_id).inner_text()
                check(before != after, f"{slug} {label}: #{input_id} recalculates",
                      f"{stat_id}: {before} -> {after}")
                check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                      f"{slug} {label}: still no overflow after {input_id}")
                page.click("#resetBtn")
                page.wait_for_timeout(200)

            page.select_option("#currency", "EUR")
            page.wait_for_timeout(200)
            money_stat = "#statHelPay" if slug.startswith("home-equity") else "#statSaving"
            check("€" in page.locator(money_stat).inner_text(),
                  f"{slug} {label}: currency follows the selector",
                  page.locator(money_stat).inner_text())
            page.select_option("#currency", "USD")
            page.wait_for_timeout(150)

            shot = os.path.join(SHOTS, f"{slug}-{label}.png")
            page.screenshot(path=shot, full_page=True)
            check(os.path.getsize(shot) > 20000, f"{slug} {label}: screenshot saved", shot)
            check(not errors, f"{slug} {label}: no console errors", "; ".join(errors[:3]))
            ctx.close()

        ctx = browser.new_context(viewport={"width": width, "height": height},
                                  device_scale_factor=dsf, has_touch=touch)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        resp = page.goto(base, wait_until="networkidle")
        check(resp.status == 200, f"hub {label}: HTTP 200", resp.status)
        check(page.locator(".card__title a").count() == 15, f"hub {label}: fifteen cards",
              page.locator(".card__title a").count())
        for slug in APPS:
            check(page.locator(f'a[href^="{slug}/"]').count() >= 2, f"hub {label}: link to {slug}")
        check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
              f"hub {label}: no horizontal overflow",
              page.evaluate("document.documentElement.scrollWidth - window.innerWidth"))
        shot = os.path.join(SHOTS, f"hub-{label}.png")
        page.screenshot(path=shot, full_page=True)
        check(not errors, f"hub {label}: no console errors", "; ".join(errors[:3]))
        ctx.close()

    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    for slug in APPS:
        for path in PAGES:
            resp = page.goto(base + slug + "/" + path, wait_until="domcontentloaded")
            check(resp.status == 200, f"{slug}/{path}: HTTP 200", resp.status)
    ctx.close()
    browser.close()

httpd.shutdown()

for ok, name, detail in checks:
    print(("  ✓ " if ok else "  ✗ ") + name + (f" — {detail}" if detail and not ok else ""))
failed = [c for c in checks if not c[0]]
print(f"\n{len(checks) - len(failed)}/{len(checks)} checks passed")
sys.exit(1 if failed else 0)
