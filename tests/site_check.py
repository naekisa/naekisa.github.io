#!/usr/bin/env python3
"""
Static checks for the naekisa.github.io hub page and its link to the app.

    python3 tests/site_check.py
"""

import json
import os
import re
import sys
import xml.etree.ElementTree as ET

from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILURES = []
CHECKS = []


def read(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return f.read()


def check(ok, name, detail=""):
    CHECKS.append(name)
    if not ok:
        FAILURES.append(f"{name}" + (f" — {detail}" if detail else ""))


soup = BeautifulSoup(read("index.html"), "html.parser")

check(soup.html.get("lang") == "en", "hub: lang=en")
title = soup.title.string.strip()
check(15 <= len(title) <= 75, f"hub: title length ({len(title)})")
desc = soup.find("meta", attrs={"name": "description"})["content"]
check(60 <= len(desc) <= 200, f"hub: meta description length ({len(desc)})")
check(soup.find("link", rel="canonical")["href"] == "https://naekisa.github.io/", "hub: canonical")
check(len(soup.find_all("h1")) == 1, "hub: exactly one h1")
check(soup.find("link", rel="stylesheet", href=re.compile(r"^styles\.css")) is not None, "hub: stylesheet link")

# every tool card must point at its app folder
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
    "15-vs-30-year-mortgage-calculator",
    "deductible-break-even-calculator",
    "hot-tub-operating-cost-calculator",
    "concrete-vs-asphalt-driveway-cost",
]
card_links = [a["href"] for a in soup.select(".card__title a, .card__cta")]
for slug in APPS:
    check(any(href.startswith(slug + "/") for href in card_links),
          f"hub: tool card links to {slug}/", str(card_links))
    check(os.path.exists(os.path.join(ROOT, slug, "index.html")),
          f"hub: {slug}/ contains index.html")
    check(os.path.exists(os.path.join(ROOT, slug, "sitemap.xml")),
          f"hub: {slug}/ has a sitemap")
    check(os.path.exists(os.path.join(ROOT, slug, "styles.css")),
          f"hub: {slug}/ has its stylesheet")
check("19 live" in soup.get_text(" "), "hub: live counter says nineteen")

# the nineteen cards are grouped into named categories
categories = soup.select("#tools .category")
check(len(categories) == 4, f"hub: four tool categories ({len(categories)})")
cat_slugs = []
for cat in categories:
    heading = cat.select_one(".category__title")
    check(heading is not None and heading.get_text(strip=True), f"hub: category has a title ({cat.get('id')})")
    cards = cat.select(".cards .card")
    check(len(cards) >= 3, f"hub: category {cat.get('id')} holds at least three cards ({len(cards)})")
    for link in cat.select(".card__title a"):
        cat_slugs.append(link["href"].split("/")[0])
check(sorted(cat_slugs) == sorted(APPS), "hub: every tool sits in exactly one category", str(sorted(cat_slugs)))
check(len(soup.select("#tools .card")) == 19, "hub: nineteen cards inside the categories")
cat_ids = [c.get("id") for c in categories]
nav_targets = [a["href"].lstrip("#") for a in soup.select(".cat-nav a")]
check(nav_targets == cat_ids, "hub: category nav points at every category in order", str(nav_targets))

# every calculator links to two or three siblings from a visible related section
app_links = {}
for slug in APPS:
    app = BeautifulSoup(read(os.path.join(slug, "index.html")), "html.parser")
    related = app.select("#related .related-item")
    check(len(related) == 3, f"{slug}: three related calculators ({len(related)})")
    targets = []
    for item in related:
        href = item.find("a", href=True)["href"] if item.find("a", href=True) else ""
        check(href.startswith("../") and href.endswith("/"), f"{slug}: related link is a sibling folder", href)
        target = href[3:].rstrip("/")
        targets.append(target)
        check(target in APPS, f"{slug}: related target is a published calculator", target)
        check(target != slug, f"{slug}: does not link to itself")
        check(item.select_one(".related-item__title") is not None and
              item.select_one(".related-item__desc") is not None,
              f"{slug}: related card has a title and a description")
    check(len(set(targets)) == 3, f"{slug}: related links are distinct", str(targets))
    check(app.select_one("#related a[href='../']") is not None, f"{slug}: links back to the hub")
    app_links[slug] = set(targets)

inbound = {slug: sum(slug in targets for targets in app_links.values()) for slug in APPS}
check(all(count >= 1 for count in inbound.values()),
      "hub: every calculator is linked from at least one sibling", str(inbound))
check(not set(APPS) - set(app_links), "hub: related sections cover all calculators")

# every local link resolves to a file or directory
broken = []
for a in soup.find_all("a", href=True):
    href = a["href"]
    if href.startswith(("http://", "https://", "mailto:", "#")):
        continue
    target = os.path.join(ROOT, href.split("#")[0])
    if not (os.path.isfile(target) or os.path.isfile(os.path.join(target, "index.html")) or os.path.isdir(target)):
        broken.append(href)
check(not broken, "hub: local links resolve", ", ".join(broken))

# no external scripts, styles or images
# The Google Analytics tag is the one deliberate external script on the site.
ALLOWED_EXTERNAL = ("https://www.googletagmanager.com/gtag/js",)
ext = [el["src"] for el in soup.find_all("script", src=True)
       if el["src"].startswith(("http", "//")) and not el["src"].startswith(ALLOWED_EXTERNAL)]
ext += [el["href"] for el in soup.find_all("link", href=True)
        if "stylesheet" in (el.get("rel") or []) and el["href"].startswith(("http", "//"))]
check(not ext, "hub: no external assets", str(ext))

# JSON-LD
ld = json.loads(soup.find("script", type="application/ld+json").string)
nodes = ld.get("@graph", [])
check(any(n.get("@type") == "WebSite" for n in nodes), "hub: WebSite JSON-LD")
items = next((n for n in nodes if n.get("@type") == "ItemList"), None)
check(items is not None and len(items.get("itemListElement", [])) == 19, "hub: ItemList JSON-LD with nineteen tools")
if items:
    urls = [e["item"]["url"] for e in items["itemListElement"]]
    for slug in APPS:
        check(f"https://naekisa.github.io/{slug}/" in urls, f"hub: ItemList lists {slug}", str(urls))

# sitemap and robots
tree = ET.parse(os.path.join(ROOT, "sitemap.xml"))
ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
locs = [loc.text for loc in tree.getroot().findall("sm:url/sm:loc", ns)]
check("https://naekisa.github.io/" in locs, "root sitemap: hub URL")
check("https://naekisa.github.io/ev-charge-calculator/" in locs, "root sitemap: app URL")
check(len(locs) == 20, f"root sitemap: twenty URLs ({len(locs)})")
for slug in APPS:
    check(f"https://naekisa.github.io/{slug}/" in locs, f"root sitemap: {slug}", str(locs))

robots = read("robots.txt")
check("Sitemap: https://naekisa.github.io/sitemap.xml" in robots, "robots: root sitemap listed")
for slug in APPS:
    check(f"Sitemap: https://naekisa.github.io/{slug}/sitemap.xml" in robots,
          f"robots: {slug} sitemap listed")

# every app's canonical URLs must stay under its own folder
for slug in APPS:
    base = f"https://naekisa.github.io/{slug}/"
    for page in ("index.html", "about.html", "privacy.html", "contact.html"):
        app = BeautifulSoup(read(os.path.join(slug, page)), "html.parser")
        canonical = app.find("link", rel="canonical")
        check(canonical is not None and canonical["href"].startswith(base),
              f"{slug}/{page}: canonical under app folder",
              canonical["href"] if canonical else None)
        og = app.find("meta", property="og:url")
        check(og is not None and og["content"].startswith(base),
              f"{slug}/{page}: og:url under app folder", og["content"] if og else None)
        check(app.find("script", type="application/ld+json") is not None or page != "index.html",
              f"{slug}/{page}: JSON-LD on the calculator page")

for name in CHECKS:
    print(f"  ✓ {name}")
if FAILURES:
    print("\nFAILURES:")
    for f in FAILURES:
        print(f"  ✗ {f}")
print(f"\n{len(CHECKS) - len(FAILURES)}/{len(CHECKS)} site checks passed")
sys.exit(1 if FAILURES else 0)
