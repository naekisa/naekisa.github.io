#!/usr/bin/env python3
"""
Static and browser checks for the two calculators added on 2026-12-03.

  rent-vs-buy-calculator
  debt-avalanche-vs-snowball-calculator

Static: GA4 tag, metadata, canonical, one h1, JSON-LD, labels, local links,
sitemap, every id app.js looks for, no third-party scripts but gtag.
Browser: headless Chromium at 1440 px and 390 px — status, console errors,
horizontal overflow, live recalculation, chart, tables, screenshots.

    python3 tests/check_2026_12_03.py [screenshot_dir]
"""

import json
import os
import re
import sys
import threading
import xml.etree.ElementTree as ET
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/site-check-2026-12-03"
os.makedirs(SHOTS, exist_ok=True)

APPS = ["rent-vs-buy-calculator", "debt-avalanche-vs-snowball-calculator"]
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
        check(len(s.find_all("h1")) == 1, f"{slug}/{page}: one h1")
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

    for page in PAGES:
        ids = [t.get("id") for t in BeautifulSoup(read(f"{slug}/{page}"), "html.parser").find_all(id=True)]
        dups = sorted({i for i in ids if ids.count(i) > 1})
        check(not dups, f"{slug}/{page}: no duplicate ids", ", ".join(dups))

    check("Estimate / Educational purposes only" in index, f"{slug}: disclaimer on the calculator")
    check("Estimate / Educational purposes only" in read(f"{slug}/about.html"), f"{slug}: disclaimer on about")
    check("naekisa@gmail.com" in read(f"{slug}/contact.html"), f"{slug}: contact email")

    # JSON-LD parses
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

    # every input is labelled
    unlabelled = []
    for field in soup.find_all(["input", "select", "textarea"]):
        if field.get("type") in ("hidden", "submit"):
            continue
        fid = field.get("id")
        has_label = bool(field.get("aria-label")) or bool(soup.find("label", attrs={"for": fid})) if fid else bool(field.get("aria-label"))
        if not has_label:
            unlabelled.append(fid or field.get("name"))
    check(not unlabelled, f"{slug}: every field labelled", ", ".join(str(u) for u in unlabelled))

    # every id app.js looks up exists in the page
    app = read(f"{slug}/app.js")
    wanted = set(re.findall(r'\$\("([A-Za-z0-9_]+)"\)', app))
    wanted |= set(re.findall(r'getElementById\("([A-Za-z0-9_]+)"\)', app))
    wanted |= {"currency", "resetBtn", "copyBtn", "formNote", "footerYear", "calcForm"}
    have = {tag.get("id") for tag in soup.find_all(id=True)}
    missing = sorted(wanted - have)
    check(not missing, f"{slug}: every id app.js needs exists", ", ".join(missing))

    # sitemap
    tree = ET.parse(os.path.join(ROOT, slug, "sitemap.xml"))
    locs = [u.find("{http://www.sitemaps.org/schemas/sitemap/0.9}loc").text for u in tree.getroot()]
    check(len(locs) == 4, f"{slug}: sitemap has four pages", len(locs))
    for loc in locs:
        rel = loc.replace(f"https://naekisa.github.io/{slug}/", "") or "index.html"
        check(os.path.isfile(os.path.join(ROOT, slug, rel)), f"{slug}: sitemap target {rel}")
    check(index.count("G-G8QQCY7FJ4") >= 2, f"{slug}: GA id used for both script and config")

    # the app-specific hooks the page relies on
    css = read(f"{slug}/styles.css")
    if slug == "rent-vs-buy-calculator":
        for cls in ("chart-line--buy", "chart-line--rent", "opts--compare", "opts--holding"):
            check("." + cls in css, f"{slug}: CSS for .{cls}")
        for word in ("Monthly mortgage payment", "selling", "portfolio"):
            check(word.lower() in index.lower(), f"{slug}: page explains {word}")
    else:
        for cls in ("chart-line--avalanche", "chart-line--snowball", "chart-line--minimum",
                    "opts--methods", "opts--order", "opts--extra", ".debt"):
            check(cls in css, f"{slug}: CSS for {cls}")
        check(index.count('class="debt"') == 4, f"{slug}: four debt rows",
              index.count('class="debt"'))

# hub
# the hub grows every time a calculator is added, so its counts are read from
# the page rather than fixed to the number of tools that existed on 2026-12-03
hub = BeautifulSoup(read("index.html"), "html.parser")
CARDS = len(hub.select(".card__title a"))
check(hub.select(".section__count")[0].get_text(strip=True) == f"{CARDS} live",
      f"hub: {CARDS} live", hub.select(".section__count")[0].get_text(strip=True))
check(CARDS >= 13, "hub: at least thirteen cards", CARDS)
for slug in APPS:
    check(len(hub.select(f'a[href^="{slug}/"]')) >= 2, f"hub: card links to {slug}")
check(len(ET.parse(os.path.join(ROOT, "sitemap.xml")).getroot()) == CARDS + 1,
      "hub sitemap: one url per tool plus the hub")
check("rent-vs-buy-calculator" in read("sitemap.xml"), "hub sitemap: rent vs buy")
check("debt-avalanche-vs-snowball-calculator" in read("sitemap.xml"), "hub sitemap: debt payoff")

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
    # slug, input id, new value, stat id, expected stat text fragment
    ("rent-vs-buy-calculator", "price", "600000", "statBuy", None),
    ("rent-vs-buy-calculator", "horizonYears", "20", "statGap", None),
    ("debt-avalanche-vs-snowball-calculator", "extra", "400", "statAvaMonths", None),
    ("debt-avalanche-vs-snowball-calculator", "debt0Apr", "18", "statSaved", None),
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
            if slug.startswith("rent"):
                check("mortgage insurance" in page.locator("#warningBox").inner_text().lower(),
                      f"{slug} {label}: only the mortgage-insurance note on 10% down",
                      page.locator("#warningBox").inner_text()[:120])
            else:
                check(page.locator("#warningBox").is_hidden(), f"{slug} {label}: no warning on defaults")
            check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                  f"{slug} {label}: no horizontal overflow",
                  page.evaluate("document.documentElement.scrollWidth - window.innerWidth"))

            if slug == "rent-vs-buy-calculator":
                check(page.locator("#holdingBody tr").count() == 9, f"{slug} {label}: nine holding rows",
                      page.locator("#holdingBody tr").count())
                check(page.locator("#compareBody tr").count() == 2, f"{slug} {label}: two comparison rows")
                check("renting" in page.locator("#verdictLabel").inner_text().lower() or
                      "buying" in page.locator("#verdictLabel").inner_text().lower() or
                      "level" in page.locator("#verdictLabel").inner_text().lower(),
                      f"{slug} {label}: verdict written")
                default_buy = page.locator("#statBuy").inner_text()
                check(default_buy.startswith("$") and default_buy != "—",
                      f"{slug} {label}: buyer wealth shown", default_buy)
            else:
                check(page.locator("#methodBody tr").count() == 3, f"{slug} {label}: three methods")
                check(page.locator("#orderBody tr").count() == 4, f"{slug} {label}: four debts in the order")
                check(page.locator("#extraBody tr").count() == 7, f"{slug} {label}: seven extra levels")
                check(page.locator("#statAvaMonths").inner_text() == "4 years",
                      f"{slug} {label}: avalanche is four years", page.locator("#statAvaMonths").inner_text())

            for case in [c for c in CASES if c[0] == slug]:
                _, input_id, value, stat_id, _ = case
                before = page.locator("#" + stat_id).inner_text()
                if page.locator("#" + input_id).evaluate("el => el.tagName") == "SELECT":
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

            if slug == "debt-avalanche-vs-snowball-calculator":
                page.select_option("#preset", "cards")
                page.wait_for_timeout(300)
                check(page.locator("#statAvaMonths").inner_text() != "4 years",
                      f"{slug} {label}: preset loads new debts",
                      page.locator("#statAvaMonths").inner_text())
                check(page.locator("#debt0Name").input_value() == "Credit card A",
                      f"{slug} {label}: preset fills the names")
                page.click("#resetBtn")
                page.wait_for_timeout(250)
                check(page.locator("#debt0Name").input_value() == "Credit card",
                      f"{slug} {label}: reset restores the example")

            # currency switch keeps the page intact
            money_stat = "#statBuy" if slug.startswith("rent") else "#statSaved"
            page.select_option("#currency", "EUR")
            page.wait_for_timeout(200)
            check("€" in page.locator(money_stat).inner_text(),
                  f"{slug} {label}: currency symbol follows the selector",
                  page.locator(money_stat).inner_text())
            page.select_option("#currency", "USD")
            page.wait_for_timeout(150)

            shot = os.path.join(SHOTS, f"{slug}-{label}.png")
            page.screenshot(path=shot, full_page=True)
            check(os.path.getsize(shot) > 20000, f"{slug} {label}: screenshot saved", shot)
            check(not errors, f"{slug} {label}: no console errors", "; ".join(errors[:3]))
            ctx.close()

        # hub at both sizes
        ctx = browser.new_context(viewport={"width": width, "height": height},
                                  device_scale_factor=dsf, has_touch=touch)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        resp = page.goto(base, wait_until="networkidle")
        check(resp.status == 200, f"hub {label}: HTTP 200", resp.status)
        check(page.locator(".card__title a").count() == CARDS, f"hub {label}: {CARDS} cards",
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

    # every page of the site still answers 200
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    for path in ["", "rent-vs-buy-calculator/", "debt-avalanche-vs-snowball-calculator/"]:
        resp = page.goto(base + path, wait_until="domcontentloaded")
        check(resp.status == 200, f"site: {path or 'hub'} 200", resp.status)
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
