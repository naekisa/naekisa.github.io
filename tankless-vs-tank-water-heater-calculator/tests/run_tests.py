#!/usr/bin/env python3
"""
Test and validation suite for the tankless vs tank water heater calculator.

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

PAGES = ["index.html", "about.html", "privacy.html", "contact.html"]
REQUIRED_FILES = ["index.html", "styles.css", "calc.js", "app.js", "about.html",
                  "privacy.html", "contact.html", "sitemap.xml", "tests/dom-stub.js"]

LB_PER_GALLON = 8.33
BTU_PER_KWH = 3412.14
BTU_PER_THERM = 100000
BTUH_PER_GPM_DEGF = 500
PEAK_SHARE = 0.35
PEAK_MINUTES = 10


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

    segments = [
        {"units": seg.get("data-units"), "active": "is-active" in (seg.get("class") or [])}
        for seg in soup.select(".seg[data-units]")
    ]
    prefixes = [el.get("id") if el.get("id") else {"text": el.get_text(strip=True)}
                for el in soup.select(".prefix.currency")]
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

def num(x, fallback=0.0):
    try:
        v = float(x)
        return v if math.isfinite(v) else fallback
    except (TypeError, ValueError):
        return fallback


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def esc_sum(pct, years):
    r = clamp(num(pct), 0, 20) / 100
    return years if r == 0 else ((1 + r) ** years - 1) / r


def units_over(years, lifespan):
    life = max(1, int(round(num(lifespan, 10))))
    return 1 + (years - 1) // life


def ref_side(spec, annual_btu, fuel, rate, horizon, esc):
    price = max(0.0, num(spec.get("price")))
    life = max(1, int(round(num(spec.get("lifespan"), 10))))
    eff = max(0.0, num(spec.get("efficiency")))
    maint = max(0.0, num(spec.get("maintenance")))
    if eff <= 0:
        fuel_per_year = 0.0
    elif fuel == "electric":
        fuel_per_year = annual_btu / (BTU_PER_KWH * eff)
    else:
        fuel_per_year = annual_btu / (BTU_PER_THERM * eff)
    energy_y1 = fuel_per_year * rate
    factor = esc_sum(esc, horizon)
    units = units_over(horizon, life)
    equipment = price * units
    energy_total = energy_y1 * factor
    maint_total = maint * horizon
    return {
        "fuel_per_year": fuel_per_year,
        "energy_year1": energy_y1,
        "energy_total": energy_total,
        "equipment_total": equipment,
        "replacement_total": price * (units - 1),
        "maintenance_total": maint_total,
        "total": equipment + energy_total + maint_total,
    }


def ref_compute(s):
    fuel = "electric" if s.get("fuelType") == "electric" else "gas"
    horizon = int(round(clamp(num(s.get("horizonYears", 15)), 5, 25)))
    gallons = max(0.0, num(s.get("gallonsPerDay", 60)))
    incoming = clamp(num(s.get("incomingTempF", 58)), 32, 90)
    target = clamp(num(s.get("targetTempF", 120)), 90, 160)
    delta = max(0.0, target - incoming)
    esc = clamp(num(s.get("escalationPct", 2.5)), 0, 15)
    rate = max(0.0, num(s.get("elecRate", 0.17) if fuel == "electric" else num(s.get("gasRate", 1.2))))

    per_gallon = LB_PER_GALLON * delta
    annual_btu = gallons * per_gallon * 365

    tank = ref_side(s.get("tank", {}), annual_btu, fuel, rate, horizon, esc)
    tankless = ref_side(s.get("tankless", {}), annual_btu, fuel, rate, horizon, esc)

    def over(years):
        f = esc_sum(esc, years)
        t_units = units_over(years, s.get("tank", {}).get("lifespan", 10))
        l_units = units_over(years, s.get("tankless", {}).get("lifespan", 20))
        t_price = max(0.0, num(s.get("tank", {}).get("price")))
        l_price = max(0.0, num(s.get("tankless", {}).get("price")))
        t_maint = max(0.0, num(s.get("tank", {}).get("maintenance")))
        l_maint = max(0.0, num(s.get("tankless", {}).get("maintenance")))
        t_total = t_price * t_units + tank["energy_year1"] * f + t_maint * years
        l_total = l_price * l_units + tankless["energy_year1"] * f + l_maint * years
        return t_total, l_total

    ten = over(10)
    fifteen = over(15)

    # payback of the tankless premium
    premium = max(0.0, num(s.get("tankless", {}).get("price"))) - max(0.0, num(s.get("tank", {}).get("price")))
    energy_saving = tank["energy_year1"] - tankless["energy_year1"]
    upkeep_saving = max(0.0, num(s.get("tank", {}).get("maintenance"))) - max(0.0, num(s.get("tankless", {}).get("maintenance")))
    annual_saving = energy_saving + upkeep_saving
    if premium <= 0:
        payback = 0
    elif annual_saving <= 0:
        payback = None
    else:
        payback = None
        saved = 0.0
        for y in range(1, 41):
            this_year = energy_saving * (1 + esc / 100) ** (y - 1) + upkeep_saving
            before = premium - saved
            saved += this_year
            if saved >= premium and this_year > 0:
                payback = y - 1 + before / this_year
                break

    peak_gpm = gallons * PEAK_SHARE / PEAK_MINUTES
    required_btuh = peak_gpm * BTUH_PER_GPM_DEGF * delta

    equip_upkeep_diff = (tankless["equipment_total"] + tankless["maintenance_total"]) - \
        (tank["equipment_total"] + tank["maintenance_total"])

    return {
        "horizonYears": horizon,
        "deltaT": delta,
        "annualBtu": annual_btu,
        "annualMmbTU": annual_btu / 1000000,
        "tank.fuelPerYear": tank["fuel_per_year"],
        "tank.energyYear1": tank["energy_year1"],
        "tank.energyTotal": tank["energy_total"],
        "tank.equipmentTotal": tank["equipment_total"],
        "tank.replacementTotal": tank["replacement_total"],
        "tank.maintenanceTotal": tank["maintenance_total"],
        "tank.total": tank["total"],
        "tankless.fuelPerYear": tankless["fuel_per_year"],
        "tankless.energyYear1": tankless["energy_year1"],
        "tankless.energyTotal": tankless["energy_total"],
        "tankless.equipmentTotal": tankless["equipment_total"],
        "tankless.replacementTotal": tankless["replacement_total"],
        "tankless.maintenanceTotal": tankless["maintenance_total"],
        "tankless.total": tankless["total"],
        "difference": tankless["total"] - tank["total"],
        "tenYear.tank": ten[0],
        "tenYear.tankless": ten[1],
        "fifteenYear.tank": fifteen[0],
        "fifteenYear.tankless": fifteen[1],
        "paybackYears": payback,
        "annualEnergySaving": energy_saving,
        "annualSaving": annual_saving,
        "requiredSaving": equip_upkeep_diff / esc_sum(esc, horizon) if esc_sum(esc, horizon) else 0.0,
        "peakGpm": peak_gpm,
        "requiredBtuh": required_btuh,
        "requiredKw": required_btuh / BTU_PER_KWH,
    }


def random_scenarios(count=250):
    rng = random.Random(20261201)
    out = []
    for _ in range(count):
        out.append({
            "horizonYears": rng.choice([5, 10, 15, 20, 25]),
            "household": rng.choice([1, 2, 3, 4, 5, 6]),
            "gallonsPerDay": rng.choice([0, 20, 40, 60, 80, 100, 140, 200]),
            "incomingTempF": rng.uniform(34, 80),
            "targetTempF": rng.uniform(95, 150),
            "fuelType": rng.choice(["gas", "electric"]),
            "gasRate": rng.uniform(0.6, 3.0),
            "elecRate": rng.uniform(0.08, 0.45),
            "escalationPct": rng.uniform(0, 10),
            "tank": {
                "price": rng.choice([800, 1200, 1600, 2400, 3500]),
                "lifespan": rng.choice([6, 8, 10, 12, 15]),
                "efficiency": rng.choice([0.55, 0.6, 0.64, 0.7, 0.9, 0.95]),
                "maintenance": rng.choice([0, 50, 100]),
            },
            "tankless": {
                "price": rng.choice([1200, 2000, 2600, 3200, 4800]),
                "lifespan": rng.choice([12, 15, 20, 25]),
                "efficiency": rng.choice([0.8, 0.87, 0.9, 0.96, 0.99]),
                "maintenance": rng.choice([0, 60, 120, 150, 250]),
            },
        })
    return out


def compare_model():
    scenarios = random_scenarios()
    ctx = quickjs.Context()
    ctx.eval(read("calc.js"))
    ctx.eval("var __s = " + json.dumps(scenarios) + ";")
    js_results = json.loads(ctx.eval("JSON.stringify(__s.map(function(s){return HeaterCalc.compute(s);}))"))

    bad = []
    for idx, (sc, js) in enumerate(zip(scenarios, js_results)):
        exp = ref_compute(sc)
        for path, expected in exp.items():
            node = js
            for part in path.split("."):
                try:
                    node = node[part]
                except (KeyError, TypeError):
                    node = None
                    break
            if expected is None or node is None:
                if node is not expected:
                    bad.append(f"scenario {idx} {path}: js={node} py={expected}")
                    break
                continue
            if not math.isclose(node, expected, rel_tol=1e-9, abs_tol=1e-6):
                bad.append(f"scenario {idx} {path}: js={node} py={expected}")
                break
        if len(js["series"]) != js["horizonYears"] + 1:
            bad.append(f"scenario {idx}: series length")

    check(not bad, f"model matches independent Python implementation ({len(scenarios)} random scenarios)",
          "; ".join(bad[:5]))


# --------------------------------------------------------------------------
# 4: static checks
# --------------------------------------------------------------------------

def static_checks():
    for name in REQUIRED_FILES:
        check(os.path.exists(os.path.join(ROOT, name)), f"file exists: {name}")

    soups = {}
    for page in PAGES:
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
        check(len(soup.find_all("h1")) == 1, f"{page}: exactly one h1")
        check(soup.find("header") is not None and soup.find("footer") is not None,
              f"{page}: header and footer")
        check("G-G8QQCY7FJ4" in read(page), f"{page}: GA4 measurement id present")

        ids = [el["id"] for el in soup.find_all(attrs={"id": True})]
        dupes = {i for i in ids if ids.count(i) > 1}
        check(not dupes, f"{page}: no duplicate ids", str(dupes))

        # The Google Analytics tag is the one deliberate external script on the site.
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

    soup = soups["index.html"]

    unlabeled = []
    for el in soup.find_all(["input", "select", "textarea"]):
        el_id = el.get("id")
        if not el_id:
            unlabeled.append("control without id")
            continue
        if not (soup.find("label", attrs={"for": el_id}) is not None
                or el.has_attr("aria-label") or el.find_parent("label") is not None):
            unlabeled.append(el_id)
    check(not unlabeled, "every form control has a label", ", ".join(unlabeled))

    index_ids = {el.get("id") for el in soup.find_all(attrs={"id": True})}
    app_js = read("app.js")
    used = set(re.findall(r'\$\("([^"]+)"\)', app_js)) | set(re.findall(r'getElementById\("([^"]+)"\)', app_js))
    missing = sorted(u for u in used if u not in index_ids)
    check(not missing, "all ids referenced by app.js exist", ", ".join(missing))

    broken = []
    for page in PAGES:
        for a in soups[page].find_all("a", href=True):
            href = a["href"]
            if href.startswith(("http://", "https://", "mailto:", "tel:")):
                continue
            if href.startswith("#"):
                if href[1:] and href[1:] not in {el.get("id") for el in soups[page].find_all(attrs={"id": True})}:
                    broken.append(f"{page} → {href} (missing anchor)")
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
            if file_part in ("", page):
                target = page
            elif file_part in PAGES:
                target = file_part
            else:
                broken.append(f"{page} → {href} (unknown file)")
                continue
            if anchor and anchor not in {el.get("id") for el in soups[target].find_all(attrs={"id": True})}:
                broken.append(f"{page} → {href} (missing anchor)")
    check(not broken, "internal links and anchors resolve", "; ".join(broken[:6]))

    graph = None
    try:
        graph = json.loads(soup.find("script", type="application/ld+json").string)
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
                check(q["name"].rstrip("?") in page_text, "FAQ question visible on page", q["name"][:60])
        if app:
            check(app.get("url", "").startswith("https://naekisa.github.io/"), "JSON-LD: absolute app URL")

    words = len(re.findall(r"\b[\w'’-]+\b", soup.get_text(" ")))
    check(words >= 900, f"index.html: content depth ({words} words)")

    try:
        tree = ET.parse(os.path.join(ROOT, "sitemap.xml"))
        ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        locs = [loc.text for loc in tree.getroot().findall("sm:url/sm:loc", ns)]
        check(len(locs) == 4, f"sitemap.xml: four URLs ({len(locs)})")
        check(all(loc.startswith("https://") for loc in locs), "sitemap.xml: absolute https URLs")
    except Exception as exc:  # noqa: BLE001
        check(False, "sitemap.xml parses", str(exc))

    host_robots = open(os.path.join(ROOT, "..", "robots.txt"), encoding="utf-8").read()
    slug = os.path.basename(ROOT)
    check("Allow: /" in host_robots and f"{slug}/sitemap.xml" in host_robots,
          "host robots.txt covers the app sitemap")

    try:
        import esprima
        for name in ["calc.js", "app.js"]:
            esprima.parseScript(read(name))
        check(True, "calc.js and app.js parse as ES5+")
    except Exception as exc:  # noqa: BLE001
        check(False, "JS syntax", str(exc))

    check("console.log" not in read("calc.js") and "console.log" not in read("app.js"),
          "no console.log left in shipped scripts")

    css = read("styles.css")
    check(css.count("{") == css.count("}"), "styles.css: braces balanced")
    css_classes = set(re.findall(r"\.([A-Za-z][A-Za-z0-9_-]*)", css))
    html_classes = set()
    for page in PAGES:
        for el in soups[page].find_all(class_=True):
            html_classes.update(el.get("class"))
    unstyled = sorted(html_classes - css_classes)
    check(not unstyled, "every class used in HTML has CSS", ", ".join(unstyled))

    placeholders = []
    for name in ["index.html", "about.html", "privacy.html", "contact.html", "sitemap.xml"]:
        if "example.com" in read(name):
            placeholders.append(name)
    check(not placeholders, "no example.com placeholders", ",".join(placeholders))
    check("naekisa@gmail.com" in read("contact.html"), "contact page carries the real address")
    check("Estimate / Educational purposes only" in read("index.html"),
          "index.html: required disclaimer wording")


def main():
    run_js_tests()
    run_ui_tests()
    compare_model()
    static_checks()

    print()
    for name in CHECKS:
        print(f"  ✓ {name}")
    if FAILURES:
        print("\nFAILURES:")
        for f in FAILURES:
            print(f"  ✗ {f}")
    print(f"\n{max(0, len(CHECKS) - len(FAILURES))}/{len(CHECKS)} checks passed")
    if FAILURES:
        sys.exit(1)


if __name__ == "__main__":
    main()
