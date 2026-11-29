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

# the app card must point at the app folder
card_links = [a["href"] for a in soup.select(".card__title a, .card__cta")]
check(any(href.startswith("ev-charge-calculator/") for href in card_links),
      "hub: tool card links to ev-charge-calculator/", str(card_links))
check(os.path.exists(os.path.join(ROOT, "ev-charge-calculator", "index.html")),
      "hub: app folder contains index.html")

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
ext = [el["src"] for el in soup.find_all("script", src=True) if el["src"].startswith(("http", "//"))]
ext += [el["href"] for el in soup.find_all("link", href=True)
        if "stylesheet" in (el.get("rel") or []) and el["href"].startswith(("http", "//"))]
check(not ext, "hub: no external assets", str(ext))

# JSON-LD
ld = json.loads(soup.find("script", type="application/ld+json").string)
nodes = ld.get("@graph", [])
check(any(n.get("@type") == "WebSite" for n in nodes), "hub: WebSite JSON-LD")
items = next((n for n in nodes if n.get("@type") == "ItemList"), None)
check(items is not None and len(items.get("itemListElement", [])) >= 1, "hub: ItemList JSON-LD")
if items:
    app_url = items["itemListElement"][0]["item"]["url"]
    check(app_url == "https://naekisa.github.io/ev-charge-calculator/", "hub: ItemList URL", app_url)

# sitemap and robots
tree = ET.parse(os.path.join(ROOT, "sitemap.xml"))
ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
locs = [loc.text for loc in tree.getroot().findall("sm:url/sm:loc", ns)]
check("https://naekisa.github.io/" in locs, "root sitemap: hub URL")
check("https://naekisa.github.io/ev-charge-calculator/" in locs, "root sitemap: app URL")
check(len(locs) == 5, f"root sitemap: five URLs ({len(locs)})")

robots = read("robots.txt")
check("Sitemap: https://naekisa.github.io/sitemap.xml" in robots, "robots: root sitemap listed")
check("Sitemap: https://naekisa.github.io/ev-charge-calculator/sitemap.xml" in robots, "robots: app sitemap listed")

# the app's own canonical URLs must stay under its folder
for page in ("index.html", "about.html", "privacy.html", "contact.html"):
    app = BeautifulSoup(read(os.path.join("ev-charge-calculator", page)), "html.parser")
    canonical = app.find("link", rel="canonical")["href"]
    check(canonical.startswith("https://naekisa.github.io/ev-charge-calculator/"),
          f"app {page}: canonical under app folder", canonical)
    og = app.find("meta", property="og:url")
    check(og is not None and og["content"].startswith("https://naekisa.github.io/ev-charge-calculator/"),
          f"app {page}: og:url under app folder", og["content"] if og else None)

for name in CHECKS:
    print(f"  ✓ {name}")
if FAILURES:
    print("\nFAILURES:")
    for f in FAILURES:
        print(f"  ✗ {f}")
print(f"\n{len(CHECKS) - len(FAILURES)}/{len(CHECKS)} site checks passed")
sys.exit(1 if FAILURES else 0)
