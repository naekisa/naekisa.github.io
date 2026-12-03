#!/usr/bin/env python3
"""
Test and validation suite for the EV Charge Math static site.

Runs:
  1. calc.js unit tests under QuickJS            (tests/calc.test.js)
  2. app.js UI integration tests on a DOM stub    (tests/ui.test.js)
  3. Independent Python re-implementation of the model over randomised
     scenarios, compared against calc.js
  4. Static checks over the HTML/CSS/XML (ids, links, labels, meta, JSON-LD,
     sitemap, external dependencies, class coverage)

Usage:  python3 tests/run_tests.py
Exit code 0 when everything passes.
"""

import json
import math
import os
import random
import re
import sys
import xml.etree.ElementTree as ET

import quickjs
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
    return ok


# --------------------------------------------------------------------------
# 1 + 2: JavaScript tests under QuickJS
# --------------------------------------------------------------------------

def run_js_tests():
    ctx = quickjs.Context()
    ctx.eval(read("calc.js"))
    report = json.loads(ctx.eval(read("tests/calc.test.js")))
    check(report["failed"] == 0, f"calc.js unit tests ({report['passed']} assertions)",
          "; ".join(report["failures"][:6]))
    return report


def index_payload(soup):
    elements = []
    seen = set()
    for el in soup.find_all(attrs={"id": True}):
        el_id = el.get("id")
        if not el_id or el_id in seen:
            continue
        seen.add(el_id)
        spec = {"id": el_id, "tag": el.name}
        if el.name == "select":
            opt = el.find("option", selected=True) or el.find("option")
            if opt is not None:
                spec["value"] = opt.get("value", opt.get_text(strip=True))
        elif el.name == "input":
            spec["value"] = el.get("value", "")
            spec["checked"] = el.has_attr("checked")
        if el.has_attr("hidden"):
            spec["hidden"] = True
        if el.get("class"):
            spec["classes"] = el.get("class")
        elements.append(spec)

    segments = []
    for seg in soup.select(".seg[data-units]"):
        segments.append({
            "units": seg.get("data-units"),
            "active": "is-active" in (seg.get("class") or []),
        })

    prefixes = [el["id"] for el in soup.select(".prefix.currency") if el.get("id")]
    return {"elements": elements, "segments": segments, "prefixes": prefixes}


def run_ui_tests():
    soup = BeautifulSoup(read("index.html"), "html.parser")
    payload = index_payload(soup)

    ctx = quickjs.Context()
    ctx.eval(read("tests/dom-stub.js"))
    ctx.eval("__initDom(" + json.dumps(payload) + ")")
    ctx.eval(read("calc.js"))
    ctx.eval(read("app.js"))
    report = json.loads(ctx.eval(read("tests/ui.test.js")))
    check(report["failed"] == 0, f"app.js UI integration tests ({report['passed']} assertions)",
          "; ".join(report["failures"][:8]))
    return report


# --------------------------------------------------------------------------
# 3: independent Python model
# --------------------------------------------------------------------------

KM_PER_MILE = 1.609344
L_PER_GAL = 3.785411784
MPG_L100 = 235.214583
CO2_PER_GAL = 8.887


def num(x, fallback=0.0):
    try:
        v = float(x)
        return v if math.isfinite(v) else fallback
    except (TypeError, ValueError):
        return fallback


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def ev_kwh_per_mile(value, unit):
    v = num(value)
    if unit == "mi_per_kwh":
        return 1 / v if v > 0 else 0.0
    if unit == "kwh_per_100mi":
        return v / 100
    return (v / 100) * KM_PER_MILE


def ref_compute(s):
    d = s["distance"]
    miles = num(d["value"]) * (1 / KM_PER_MILE if d["unit"] == "km" else 1)
    miles = max(0.0, miles)

    kwh_per_mile = max(0.0, ev_kwh_per_mile(s["evEfficiency"]["value"], s["evEfficiency"]["unit"]))

    ge = s["gasEfficiency"]
    if ge["unit"] == "l_per_100km":
        mpg = MPG_L100 / num(ge["value"]) if num(ge["value"]) > 0 else 0.0
    else:
        mpg = max(0.0, num(ge["value"]))

    gp = s["gasPrice"]
    gas_per_gal = max(0.0, num(gp["value"]) * (L_PER_GAL if gp["unit"] == "per_liter" else 1))

    e = s["electricity"]
    if e.get("touEnabled"):
        share = clamp(num(e.get("offPeakShare"), 100), 0, 100) / 100
        home_rate = max(0.0, num(e.get("offPeakRate"))) * share + max(0.0, num(e.get("peakRate"))) * (1 - share)
    else:
        home_rate = max(0.0, num(e.get("flatRate")))

    pub_share = clamp(num(e.get("publicShare")), 0, 100) / 100
    pub_rate = max(0.0, num(e.get("publicRate")))

    monthly_kwh = miles * kwh_per_mile
    ev_monthly = monthly_kwh * (1 - pub_share) * home_rate + monthly_kwh * pub_share * pub_rate

    gallons = miles / mpg if mpg > 0 else 0.0
    gas_monthly = gallons * gas_per_gal
    savings = gas_monthly - ev_monthly

    b = s["battery"]
    size = max(0.0, num(b.get("sizeKwh")))
    start = clamp(num(b.get("startSoc")), 0, 100)
    end = clamp(num(b.get("endSoc")), 0, 100)
    c = s["charging"]
    power = max(0.0, num(c.get("powerKw")))
    eff = clamp(num(c.get("efficiency"), 0.9), 0.5, 1.0)
    delta = max(0.0, end - start)
    energy = size * delta / 100
    wall = energy / eff if eff > 0 else energy
    hours = wall / power if power > 0 else None

    grid = max(0.0, num(s["co2"].get("gridKgPerKwh")))
    co2_ev = monthly_kwh * grid
    co2_gas = gallons * CO2_PER_GAL

    premium = max(0.0, num(s.get("vehiclePremium")))
    payback = premium / savings if premium > 0 and savings > 0 else None

    return {
        "monthlyKwh": monthly_kwh,
        "evMonthlyCost": ev_monthly,
        "gasMonthlyCost": gas_monthly,
        "monthlySavings": savings,
        "annualSavings": savings * 12,
        "fiveYearSavings": savings * 60,
        "evCostPerMile": ev_monthly / miles if miles > 0 else None,
        "gasCostPerMile": gas_monthly / miles if miles > 0 else None,
        "co2EvMonthly": co2_ev,
        "co2GasMonthly": co2_gas,
        "co2SavedAnnual": (co2_gas - co2_ev) * 12,
        "chargeHours": hours,
        "wallEnergyKwh": wall,
        "milesPerHour": (power * eff / kwh_per_mile) if power > 0 and kwh_per_mile > 0 else None,
        "paybackMonths": payback,
    }


def random_scenarios(count=250):
    rng = random.Random(20261129)
    out = []
    for _ in range(count):
        kind = rng.choice(["us", "metric", "mixed"])
        if kind == "us":
            dist = {"value": rng.uniform(100, 3000), "unit": "mi"}
            ev = {"value": rng.uniform(2.0, 5.0), "unit": "mi_per_kwh"}
            gas = {"value": rng.uniform(12, 60), "unit": "mpg"}
            price = {"value": rng.uniform(1.5, 6.5), "unit": "per_gallon"}
        elif kind == "metric":
            dist = {"value": rng.uniform(200, 5000), "unit": "km"}
            ev = {"value": rng.uniform(10, 30), "unit": "kwh_per_100km"}
            gas = {"value": rng.uniform(3.5, 18), "unit": "l_per_100km"}
            price = {"value": rng.uniform(0.5, 2.5), "unit": "per_liter"}
        else:
            dist = {"value": rng.uniform(100, 5000), "unit": rng.choice(["mi", "km"])}
            ev = {"value": rng.uniform(1.5, 6.0),
                  "unit": rng.choice(["mi_per_kwh", "kwh_per_100km", "kwh_per_100mi"])}
            gas = {"value": rng.uniform(3.5, 60),
                   "unit": rng.choice(["mpg", "l_per_100km"])}
            price = {"value": rng.uniform(0.4, 6.5),
                     "unit": rng.choice(["per_gallon", "per_liter"])}

        out.append({
            "distance": dist,
            "evEfficiency": ev,
            "gasEfficiency": gas,
            "gasPrice": price,
            "electricity": {
                "flatRate": rng.uniform(0.05, 0.6),
                "touEnabled": rng.random() < 0.4,
                "offPeakRate": rng.uniform(0.03, 0.3),
                "peakRate": rng.uniform(0.15, 0.7),
                "offPeakShare": rng.choice([0, 25, 50, 75, 90, 100]),
                "publicShare": rng.choice([0, 0, 10, 20, 35, 60]),
                "publicRate": rng.uniform(0.2, 0.9),
            },
            "battery": {
                "sizeKwh": rng.uniform(20, 130),
                "startSoc": rng.choice([5, 10, 20, 30, 40]),
                "endSoc": rng.choice([60, 70, 80, 90, 100]),
            },
            "charging": {
                "powerKw": rng.choice([1.2, 1.4, 7.2, 7.7, 11.5, 50, 150, 250]),
                "efficiency": rng.uniform(0.85, 0.95),
            },
            "co2": {"gridKgPerKwh": rng.uniform(0.02, 0.8)},
            "vehiclePremium": rng.choice([0, 0, 0, 3000, 8000]),
        })
    return out


def compare_model():
    scenarios = random_scenarios()
    ctx = quickjs.Context()
    ctx.eval(read("calc.js"))
    ctx.eval("var __s = " + json.dumps(scenarios) + ";")
    js_results = json.loads(ctx.eval("JSON.stringify(__s.map(function(s){return EVCalc.compute(s);}))"))

    bad = []
    fields = ["monthlyKwh", "evMonthlyCost", "gasMonthlyCost", "monthlySavings", "annualSavings",
              "fiveYearSavings", "evCostPerMile", "gasCostPerMile", "co2EvMonthly",
              "co2GasMonthly", "co2SavedAnnual", "chargeHours", "wallEnergyKwh",
              "milesPerHour", "paybackMonths"]

    for idx, (sc, js) in enumerate(zip(scenarios, js_results)):
        expected = ref_compute(sc)
        for field in fields:
            a, b = js.get(field), expected[field]
            if a is None or b is None:
                if a is not b and not (a is None and b is None):
                    bad.append(f"scenario {idx} {field}: js={a} py={b}")
                continue
            if not math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9):
                bad.append(f"scenario {idx} {field}: js={a} py={b}")
                break
        # invariants
        if js["monthlySavings"] < -1e-9 and js["evMonthlyCost"] < 0:
            bad.append(f"scenario {idx}: negative cost")
        if abs(js["fiveYearSavings"] - js["monthlySavings"] * 60) > 1e-6:
            bad.append(f"scenario {idx}: five-year total mismatch")
        if len(js["cumulative"]) != 61:
            bad.append(f"scenario {idx}: cumulative length")

    check(not bad, f"model matches independent Python implementation ({len(scenarios)} random scenarios)",
          "; ".join(bad[:5]))


# --------------------------------------------------------------------------
# 4: static checks
# --------------------------------------------------------------------------

REQUIRED_FILES = ["index.html", "styles.css", "calc.js", "app.js", "about.html",
                  "privacy.html", "contact.html", "sitemap.xml"]


def static_checks():
    for name in REQUIRED_FILES:
        check(os.path.exists(os.path.join(ROOT, name)), f"file exists: {name}")

    pages = ["index.html", "about.html", "privacy.html", "contact.html"]
    soups = {}
    for page in pages:
        soup = BeautifulSoup(read(page), "html.parser")
        soups[page] = soup

        check(soup.html is not None and soup.html.get("lang") == "en", f"{page}: html lang=en")
        check(soup.find("meta", attrs={"name": "viewport"}) is not None, f"{page}: viewport meta")
        title = (soup.title.string or "").strip() if soup.title else ""
        check(10 <= len(title) <= 75, f"{page}: title length ({len(title)})")
        desc = soup.find("meta", attrs={"name": "description"})
        check(desc is not None and 60 <= len(desc.get("content", "")) <= 200,
              f"{page}: meta description length")
        check(soup.find("link", rel="canonical") is not None, f"{page}: canonical link")
        check(soup.find("link", rel="stylesheet", href=re.compile(r"^styles\.css")) is not None,
              f"{page}: links styles.css")

        h1s = soup.find_all("h1")
        check(len(h1s) == 1, f"{page}: exactly one h1 ({len(h1s)})")

        ids = [el["id"] for el in soup.find_all(attrs={"id": True})]
        dupes = {i for i in ids if ids.count(i) > 1}
        check(not dupes, f"{page}: no duplicate ids", str(dupes))

        # no external script/style/CDN (canonical and social URLs are expected)
        ALLOWED_EXTERNAL = ("https://www.googletagmanager.com/gtag/js",)
        ext = []
        for el in soup.find_all("script", src=True):
            if el["src"].startswith(("http://", "https://", "//")) and not el["src"].startswith(ALLOWED_EXTERNAL):
                ext.append(el["src"])
        for el in soup.find_all("img", src=True):
            if el["src"].startswith(("http://", "https://", "//")):
                ext.append(el["src"])
        for el in soup.find_all("link", href=True):
            rel = " ".join(el.get("rel") or [])
            if ("stylesheet" in rel or "preload" in rel or "icon" in rel) and el["href"].startswith(("http://", "https://", "//")):
                ext.append(el["href"])
        check(not ext, f"{page}: no external assets", str(ext[:3]))

        # header and footer navigation present
        check(soup.find("header") is not None and soup.find("footer") is not None,
              f"{page}: header and footer")

    soup = soups["index.html"]

    # label association for every form control
    unlabeled = []
    for el in soup.find_all(["input", "select", "textarea"]):
        el_id = el.get("id")
        if not el_id:
            unlabeled.append("control without id")
            continue
        has_label = soup.find("label", attrs={"for": el_id}) is not None
        has_aria = el.has_attr("aria-label")
        in_label = el.find_parent("label") is not None
        if not (has_label or has_aria or in_label):
            unlabeled.append(el_id)
    check(not unlabeled, "every form control has a label", ", ".join(unlabeled))

    # element ids used by app.js exist in index.html
    index_ids = {el.get("id") for el in soup.find_all(attrs={"id": True})}
    app_js = read("app.js")
    used = set(re.findall(r'\$\("([^"]+)"\)', app_js)) | set(re.findall(r'getElementById\("([^"]+)"\)', app_js))
    missing = sorted(u for u in used if u not in index_ids)
    check(not missing, "all ids referenced by app.js exist", ", ".join(missing))

    # inline scripts reference existing ids on their own page
    for page in ["about.html", "privacy.html", "contact.html"]:
        page_ids = {el.get("id") for el in soups[page].find_all(attrs={"id": True})}
        refs = set(re.findall(r'getElementById\("([^"]+)"\)', read(page)))
        check(refs <= page_ids, f"{page}: inline script ids exist", str(sorted(refs - page_ids)))

    # internal links and anchors resolve
    broken = []
    for page in pages:
        for a in soups[page].find_all("a", href=True):
            href = a["href"]
            if href.startswith(("http://", "https://", "mailto:", "tel:", "#")):
                if href.startswith("#") and href[1:] not in {el.get("id") for el in soups[page].find_all(attrs={"id": True})}:
                    broken.append(f"{page} → {href}")
                continue
            file_part, _, anchor = href.partition("#")
            if file_part.startswith("../"):
                # links to the hub or to a sibling calculator
                outside = os.path.normpath(os.path.join(ROOT, file_part))
                if not (os.path.isfile(os.path.join(outside, "index.html"))
                        or os.path.isfile(outside)):
                    broken.append(f"{page} → {href} (missing target)")
                continue
            file_part = file_part.lstrip("./")
            target = file_part or page
            if target not in pages:
                broken.append(f"{page} → {href} (unknown file)")
                continue
            if anchor and anchor not in {el.get("id") for el in soups[target].find_all(attrs={"id": True})}:
                broken.append(f"{page} → {href} (missing anchor)")
    check(not broken, "internal links and anchors resolve", "; ".join(broken[:6]))

    # JSON-LD parses, FAQ has 5 questions and they are visible in the page text
    ld = soup.find("script", type="application/ld+json")
    graph = None
    try:
        graph = json.loads(ld.string)
        check(True, "index.html: JSON-LD parses")
    except Exception as exc:  # noqa: BLE001
        check(False, "index.html: JSON-LD parses", str(exc))

    if graph:
        nodes = graph.get("@graph", [])
        faq = next((n for n in nodes if n.get("@type") == "FAQPage"), None)
        app = next((n for n in nodes if n.get("@type") == "WebApplication"), None)
        check(app is not None, "JSON-LD: WebApplication present")
        check(faq is not None, "JSON-LD: FAQPage present")
        if faq:
            qs = faq.get("mainEntity", [])
            check(len(qs) == 5, f"JSON-LD: five FAQ questions ({len(qs)})")
            page_text = soup.get_text(" ", strip=True)
            for q in qs:
                check(q["name"].rstrip("?") in page_text, "FAQ question visible on page", q["name"][:50])

    # content depth for advertising review
    words = len(re.findall(r"\b[\w'’-]+\b", soup.get_text(" ")))
    check(words >= 900, f"index.html: content depth ({words} words)")

    # sitemap and robots
    try:
        tree = ET.parse(os.path.join(ROOT, "sitemap.xml"))
        ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        locs = [loc.text for loc in tree.getroot().findall("sm:url/sm:loc", ns)]
        check(len(locs) == 4, f"sitemap.xml: four URLs ({len(locs)})")
        check(all(loc.startswith("https://") for loc in locs), "sitemap.xml: absolute https URLs")
    except Exception as exc:  # noqa: BLE001
        check(False, "sitemap.xml parses", str(exc))

    host_robots = open(os.path.join(ROOT, "..", "robots.txt"), encoding="utf-8").read()
    check("Allow: /" in host_robots and "ev-charge-calculator/sitemap.xml" in host_robots,
          "host robots.txt covers the app sitemap")

    # JS syntax
    try:
        import esprima
        for name in ["calc.js", "app.js"]:
            esprima.parseScript(read(name))
        check(True, "calc.js and app.js parse as ES5+")
    except Exception as exc:  # noqa: BLE001
        check(False, "JS syntax", str(exc))

    # no debug leftovers
    check("console.log" not in read("calc.js") and "console.log" not in read("app.js"),
          "no console.log left in shipped scripts")

    # CSS: balanced braces and every class used in HTML is styled
    css = read("styles.css")
    check(css.count("{") == css.count("}"), "styles.css: braces balanced")
    css_classes = set(re.findall(r"\.([A-Za-z][A-Za-z0-9_-]*)", css))
    html_classes = set()
    for page in pages:
        for el in soups[page].find_all(class_=True):
            html_classes.update(el.get("class"))
    unstyled = sorted(html_classes - css_classes)
    check(not unstyled, "every class used in HTML has CSS", ", ".join(unstyled))

    # placeholders that must be replaced before publishing (reported, not failed)
    placeholders = []
    for name in ["index.html", "about.html", "privacy.html", "contact.html", "sitemap.xml"]:
        body = read(name)
        if "example.com" in body:
            placeholders.append(name)
    check(True, "placeholder scan", ",".join(placeholders))

    return placeholders


def main():
    run_js_tests()
    run_ui_tests()
    compare_model()
    placeholders = static_checks()

    print()
    for name in CHECKS:
        print(f"  ✓ {name}")
    if FAILURES:
        print("\nFAILURES:")
        for f in FAILURES:
            print(f"  ✗ {f}")
    print(f"\n{len(CHECKS) - len(FAILURES) if len(FAILURES) <= len(CHECKS) else 0}/{len(CHECKS)} checks passed")
    if placeholders:
        print("Placeholders still to replace: " + ", ".join(p for p in placeholders if p))
    if FAILURES:
        sys.exit(1)


if __name__ == "__main__":
    main()
