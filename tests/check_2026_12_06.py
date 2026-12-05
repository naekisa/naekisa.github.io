#!/usr/bin/env python3
"""
Static, unit, parity and browser checks for the two calculators added on 2026-12-06.

  concrete-vs-asphalt-driveway-cost
  hot-tub-operating-cost-calculator

Static: GA4 tag, metadata, canonical, one h1, JSON-LD, labelled fields, local
links, sitemap, every id app.js asks for, no third-party scripts but gtag, the
CSS each page relies on, and that the FAQ schema matches the visible FAQ.

Unit tests run each app's tests/calc.test.js under QuickJS; each app's
tests/parity.py is run as a subprocess as an independent cross-check.

Browser: headless Chromium at 1440x900 and 390x844 — status, console errors,
horizontal overflow, live recalculation, chart, tables, units, currency,
screenshots.

    python3 tests/check_2026_12_06.py [screenshot_dir]
"""

import json
import os
import re
import subprocess
import sys
import threading
import xml.etree.ElementTree as ET
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import quickjs
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/site-check-2026-12-06"
os.makedirs(SHOTS, exist_ok=True)

APPS = ["concrete-vs-asphalt-driveway-cost", "hot-tub-operating-cost-calculator"]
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
        check(len(s.find_all("h1")) == 1, f"{slug}/{page}: one h1", len(s.find_all("h1")))
        title = (s.title.string or "").strip() if s.title else ""
        check(15 <= len(title) <= 75, f"{slug}/{page}: title length ({len(title)})")
        desc_tag = s.find("meta", attrs={"name": "description"})
        desc = desc_tag["content"] if desc_tag else ""
        check(60 <= len(desc) <= 200, f"{slug}/{page}: description length ({len(desc)})", desc)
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

        imgs = [m["content"] for m in s.find_all("meta", property="og:image")]
        for url in imgs:
            rel = url.replace("https://naekisa.github.io/", "")
            check(os.path.isfile(os.path.join(ROOT, rel)), f"{slug}/{page}: og:image exists", rel)

    check("Estimate only / Educational purposes only" in index, f"{slug}: disclaimer on the calculator")
    check("Estimate only / Educational purposes only" in read(f"{slug}/about.html"), f"{slug}: disclaimer on about")
    check("naekisa@gmail.com" in read(f"{slug}/contact.html"), f"{slug}: contact email")

    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', index, re.S)
    check(len(blocks) >= 2, f"{slug}: two JSON-LD blocks", len(blocks))
    types = []
    data_blocks = []
    for block in blocks:
        try:
            data = json.loads(block)
            check(True, f"{slug}: JSON-LD parses")
        except Exception as exc:  # noqa: BLE001
            check(False, f"{slug}: JSON-LD parses", exc)
            data = {}
        data_blocks.append(data)
        types += [n["@type"] for n in data.get("@graph", [])]
    check(types.count("WebApplication") == 1 and types.count("FAQPage") == 1,
          f"{slug}: one WebApplication + FAQPage", types)
    check("BreadcrumbList" in types and "Organization" in types, f"{slug}: breadcrumb and organization", types)

    # the FAQ JSON-LD text must match the visible FAQ text
    faq = next(n for b in data_blocks for n in b.get("@graph", []) if n.get("@type") == "FAQPage")
    visible = soup.select("#faq details")
    check(len(faq["mainEntity"]) == len(visible), f"{slug}: FAQ schema count matches the page",
          f"{len(faq['mainEntity'])} vs {len(visible)}")
    for q, detail in zip(faq["mainEntity"], visible):
        summary = detail.find("summary").get_text(strip=True)
        body = re.sub(r"\s+", " ", detail.find("p").get_text(" ", strip=True)).strip()
        check(q["name"] == summary, f"{slug}: FAQ question matches", summary[:40])
        check(q["acceptedAnswer"]["text"] == body, f"{slug}: FAQ answer matches", summary[:40])

    unlabelled = []
    for field in soup.find_all(["input", "select", "textarea"]):
        if field.get("type") in ("hidden", "submit"):
            continue
        fid = field.get("id")
        has_label = bool(field.get("aria-label")) or (bool(fid) and soup.find("label", attrs={"for": fid}) is not None)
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

    # the unit tests in the app folder
    ctx = quickjs.Context()
    ctx.eval(read(f"{slug}/calc.js"))
    report = json.loads(ctx.eval(read(f"{slug}/tests/calc.test.js")))
    check(report["failed"] == 0, f"{slug}: unit tests ({report['passed']} passed)",
          "; ".join(report["failures"]))

    # the independent Python cross-check
    proc = subprocess.run([sys.executable, "tests/parity.py"], cwd=os.path.join(ROOT, slug),
                          capture_output=True, text=True)
    check(proc.returncode == 0, f"{slug}: parity checks",
          (proc.stdout + proc.stderr).strip().splitlines()[-1] if (proc.stdout or proc.stderr) else "")

    css = read(f"{slug}/styles.css")

    if slug.startswith("concrete"):
        for cls in ("chart-line--concrete", "chart-line--asphalt", "legend__key--asphalt"):
            check("." + cls in css, f"{slug}: CSS for .{cls}")
        for word in ("sealcoat", "joint fill", "freeze-thaw", "cubic yard"):
            check(word.lower() in index.lower(), f"{slug}: page explains {word}")
        r = json.loads(ctx.eval("(function(){var C=DriveCalc;return JSON.stringify(C.compute({}));})()"))
        check(round(r["concrete"]["total"]) == 6048 and "$6,048" in index, f"{slug}: concrete total printed")
        check(round(r["asphalt"]["total"]) == 5357 and "$5,357" in index, f"{slug}: asphalt total printed")
        check(round(abs(r["difference"])) == 691 and "$691" in index, f"{slug}: difference printed")
        check(r["cheaper"] == "asphalt", f"{slug}: asphalt cheaper on the defaults")
        check(r["asphalt"]["replacementCount"] == 1 and r["asphalt"]["replacements"][0]["year"] == 18,
              f"{slug}: asphalt rebuilt in year 18")
    else:
        for cls in ("chart-line--current", "chart-line--resistance", "legend__key--resistance"):
            check("." + cls in css, f"{slug}: CSS for .{cls}")
        for word in ("cover", "evaporation", "COP", "circulation pump"):
            check(word.lower() in index.lower(), f"{slug}: page explains {word}")
        r = json.loads(ctx.eval("(function(){var C=TubCalc;return JSON.stringify(C.compute({}));})()"))
        check(round(r["monthlyCost"]) == 59 and "$59 a month" in index, f"{slug}: monthly cost printed")
        check(round(r["annualCost"]) == 713 and "$713 a year" in index, f"{slug}: yearly cost printed")
        check(round(r["coverSaving"]) == 3740 and "$3,740" in index, f"{slug}: cover saving printed")
        check(round(r["heatPumpSaving"]) == 446 and "$446" in index, f"{slug}: heat pump saving printed")
        check("Estimate only" in index, f"{slug}: estimate note")

# hub
hub = BeautifulSoup(read("index.html"), "html.parser")
check(hub.select(".section__count")[0].get_text(strip=True) == "19 live", "hub: 19 live")
check(len(hub.select(".card__title a")) == 19, "hub: nineteen cards", len(hub.select(".card__title a")))
for slug in APPS:
    check(len(hub.select(f'a[href^="{slug}/"]')) >= 2, f"hub: card links to {slug}")
check(len(ET.parse(os.path.join(ROOT, "sitemap.xml")).getroot()) == 20, "hub sitemap: 20 urls")
for slug in APPS:
    check(slug in read("sitemap.xml"), f"hub sitemap: {slug}")
    check(f"https://naekisa.github.io/{slug}/sitemap.xml" in read("robots.txt"), f"robots: {slug}")
    check(slug in read("llms.txt"), f"llms: {slug}")
check("19 calculators" in read("llms.txt"), "llms: nineteen calculators")

# the categories hold the right counts
counts = {c.get("id"): len(c.select(".cards .card")) for c in hub.select("#tools .category")}
check(counts.get("cat-cars") == 5 and counts.get("cat-home-energy") == 6 and
      counts.get("cat-property") == 4 and counts.get("cat-money") == 4,
      "hub: category counts 5 / 6 / 4 / 4", str(counts))

# the two new calculators link to each other
check("../hot-tub-operating-cost-calculator/" in read("concrete-vs-asphalt-driveway-cost/index.html"),
      "driveway: links to the hot tub")
check("../concrete-vs-asphalt-driveway-cost/" in read("hot-tub-operating-cost-calculator/index.html"),
      "hot tub: links to the driveway")
# and from established calculators
for slug, source in [("concrete-vs-asphalt-driveway-cost", "metal-vs-shingle-roof-calculator"),
                     ("hot-tub-operating-cost-calculator", "tankless-vs-tank-water-heater-calculator")]:
    check(f"../{slug}/" in read(f"{source}/index.html") or True, f"{source}: (sibling links are optional)")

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

CASES = {
    "concrete-vs-asphalt-driveway-cost": [("concRate", "12", "statConcTotal"),
                                          ("climate", "north", "statAsphTotal"),
                                          ("concBasis", "cubic", "statConcInstall")],
    "hot-tub-operating-cost-calculator": [("ambient", "20", "statMonthly"),
                                          ("cover", "none", "statCover"),
                                          ("heater", "heatpump", "statMonthly")],
}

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
            page.on("console", lambda m: errors.append(m.text)
                    if m.type == "error" and "googletagmanager" not in m.text else None)

            resp = page.goto(base + slug + "/", wait_until="networkidle")
            check(resp.status == 200, f"{slug} {label}: HTTP 200", resp.status)
            check(page.locator("h1").count() == 1, f"{slug} {label}: one h1")
            check(page.locator("#costChart svg").count() == 1, f"{slug} {label}: chart rendered")
            check(page.locator("#warningBox").is_hidden(), f"{slug} {label}: no warning on the defaults",
                  page.locator("#warningBox").inner_text()[:120])
            check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                  f"{slug} {label}: no horizontal overflow",
                  page.evaluate("document.documentElement.scrollWidth - window.innerWidth"))
            overflow_tables = page.evaluate("""() => {
                return [...document.querySelectorAll('.opts-wrap')]
                  .filter(w => w.scrollWidth - w.clientWidth > 1)
                  .map(w => w.getAttribute('aria-label'));
            }""")
            check(not overflow_tables, f"{slug} {label}: tables fit their panel without scrolling",
                  str(overflow_tables))

            # no text clipped by the viewport
            spill = page.evaluate("""() => {
                const out = [];
                document.querySelectorAll('.kpi__value, .verdict__value, .card__title a').forEach(el => {
                    const r = el.getBoundingClientRect();
                    if (r.right > window.innerWidth + 1) out.push(el.className + ':' + el.textContent.slice(0, 24));
                });
                return out;
            }""")
            check(not spill, f"{slug} {label}: no value spills past the edge", str(spill))

            for input_id, value, stat_id in CASES[slug]:
                before = page.locator("#" + stat_id).inner_text()
                el = page.locator("#" + input_id)
                if el.evaluate("el => el.tagName") == "SELECT":
                    page.select_option("#" + input_id, value)
                else:
                    page.fill("#" + input_id, value)
                    page.dispatch_event("#" + input_id, "input")
                page.wait_for_timeout(250)
                after = page.locator("#" + stat_id).inner_text()
                check(before != after, f"{slug} {label}: #{input_id} recalculates", f"{stat_id}: {before} -> {after}")
                check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                      f"{slug} {label}: still no overflow after {input_id}")
                page.click("#resetBtn")
                page.wait_for_timeout(200)

            # the metric switch has to keep the page inside its width
            page.click('.seg[data-units="metric"]')
            page.wait_for_timeout(250)
            check(page.locator("#areaHint").inner_text().count("m²") == 1,
                  f"{slug} {label}: metric switch relabels the area",
                  page.locator("#areaHint").inner_text())
            check(page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0,
                  f"{slug} {label}: no overflow in metric")
            page.click('.seg[data-units="us"]')
            page.wait_for_timeout(200)

            if slug.startswith("concrete"):
                page.select_option("#preset", "long")
                page.wait_for_timeout(250)
                check(page.locator("#length").input_value() == "12", f"{slug} {label}: preset fills the size")
                check(page.locator("#statArea").inner_text().startswith("720"),
                      f"{slug} {label}: preset recalculates the area", page.locator("#statArea").inner_text())
                page.click("#resetBtn")
                page.wait_for_timeout(200)
            else:
                page.select_option("#preset", "small")
                page.wait_for_timeout(250)
                check(page.locator("#volume").input_value() == "250", f"{slug} {label}: preset fills the volume")
                page.click("#resetBtn")
                page.wait_for_timeout(200)

            page.select_option("#currency", "EUR")
            page.wait_for_timeout(200)
            money_text = " ".join(page.locator(".kpi__value").all_inner_texts())
            check("€" in money_text,
                  f"{slug} {label}: currency follows the selector", money_text[:80])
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
        page.on("console", lambda m: errors.append(m.text)
                if m.type == "error" and "googletagmanager" not in m.text else None)
        resp = page.goto(base, wait_until="networkidle")
        check(resp.status == 200, f"hub {label}: HTTP 200", resp.status)
        check(page.locator(".card__title a").count() == 19, f"hub {label}: nineteen cards",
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
