#!/usr/bin/env python3
"""
Test and validation suite for a Naekisa Tools calculator.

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
                  "privacy.html", "contact.html", "sitemap.xml"]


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


def ref_payment(principal, apr, months):
    p = max(0.0, num(principal))
    n = int(round(num(months)))
    if n <= 0:
        return 0.0
    i = max(0.0, num(apr)) / 1200.0
    if i == 0:
        return p / n
    f = (1 + i) ** n
    return p * i * f / (f - 1)


def ref_balance(principal, apr, months, paid):
    p = max(0.0, num(principal))
    n = int(round(num(months)))
    k = min(max(0, int(round(num(paid)))), n)
    if k >= n:
        return 0.0
    i = max(0.0, num(apr)) / 1200.0
    a = ref_payment(p, apr, n)
    if i == 0:
        return max(0.0, p - a * k)
    f = (1 + i) ** k
    return max(0.0, p * f - a * ((f - 1) / i))


def ref_growth(apr, months):
    return (1 + num(apr) / 100.0) ** (max(0, months) / 12.0)


def ref_value(price, dep, months):
    return max(0.0, num(price)) * (1 - clamp(num(dep), 0, 60) / 100.0) ** (max(0, months) / 12.0)


def ref_compute(s):
    price = max(0.0, num(s["price"]))
    tax = price * clamp(num(s["salesTaxPct"]), 0, 25) / 100.0
    fees = max(0.0, num(s["fees"]))
    horizon = int(round(clamp(num(s["horizonMonths"], 36), 6, 120)))
    unit = "km" if s.get("distanceUnit") == "km" else "mi"
    miles_per_year = max(0.0, num(s["milesPerYear"])) * (1 / 1.609344 if unit == "km" else 1)
    r = clamp(num(s["investReturnPct"]), 0, 25)
    dep = clamp(num(s["depreciationPct"]), 0, 60)
    value_end = ref_value(price, dep, horizon)

    cash_up = price + tax + fees
    cash_opp = cash_up * (ref_growth(r, horizon) - 1)
    cash_net = cash_up + cash_opp - value_end

    L = s["loan"]
    down = max(0.0, num(L["downPayment"]))
    apr = clamp(num(L["aprPct"]), 0, 35)
    term = int(round(clamp(num(L["termMonths"], 60), 6, 120)))
    financed = max(0.0, price + tax + fees - down)
    pay = ref_payment(financed, apr, term)
    made = min(term, horizon)
    total_paid = down + pay * made
    bal = ref_balance(financed, apr, term, made)
    loan_opp = down * (ref_growth(r, horizon) - 1)
    for j in range(1, made + 1):
        loan_opp += pay * (ref_growth(r, horizon - j) - 1)
    loan_net = total_paid + bal + loan_opp - value_end

    le = s["lease"]
    due = max(0.0, num(le["dueAtSigning"]))
    monthly = max(0.0, num(le["monthly"]))
    lterm = int(round(clamp(num(le["termMonths"], 36), 6, 60)))
    allowed_y = max(0.0, num(le["milesPerYear"])) * (1 / 1.609344 if unit == "km" else 1)
    penalty = max(0.0, num(le["excessPenalty"]))
    disp = max(0.0, num(le["dispositionFee"]))
    buyout = bool(le.get("buyout"))
    residual = price * clamp(num(le.get("residualPct", 55)), 0, 100) / 100
    cycles = math.ceil(horizon / lterm)
    paid_lease = due * cycles + monthly * horizon
    excess = max(0.0, (miles_per_year - allowed_y) * horizon / 12)
    excess_cost = excess * penalty
    end_fee = 0.0 if buyout else disp
    buy_cost = residual if buyout else 0.0
    terminal = value_end if buyout else 0.0
    lease_opp = 0.0
    for c in range(cycles):
        lease_opp += due * (ref_growth(r, horizon - c * lterm) - 1)
    for m in range(1, horizon + 1):
        lease_opp += monthly * (ref_growth(r, horizon - m) - 1)
    lease_net = paid_lease + excess_cost + end_fee + buy_cost + lease_opp - terminal

    return {
        "valueAtHorizon": value_end,
        "cash.netCost": cash_net,
        "cash.opportunityCost": cash_opp,
        "loan.monthlyPayment": pay,
        "loan.amountFinanced": financed,
        "loan.balanceAtHorizon": bal,
        "loan.netCost": loan_net,
        "lease.netCost": lease_net,
        "lease.excessMiles": excess,
        "lease.opportunityCost": lease_opp,
        "cheapestNet": min(cash_net, loan_net, lease_net),
    }


def random_scenarios(count=250):
    rng = random.Random(20261130)
    out = []
    for _ in range(count):
        unit = rng.choice(["mi", "km"])
        horizon = rng.choice([24, 36, 48, 60, 72])
        out.append({
            "price": rng.choice([18000, 25000, 32000, 40000, 55000, 75000]),
            "salesTaxPct": rng.uniform(0, 10),
            "fees": rng.choice([0, 500, 1200, 3000]),
            "horizonMonths": horizon,
            "milesPerYear": rng.uniform(5000, 25000) * (1.609344 if unit == "km" else 1),
            "distanceUnit": unit,
            "investReturnPct": rng.uniform(0, 9),
            "depreciationPct": rng.uniform(5, 25),
            "loan": {
                "downPayment": rng.choice([0, 2000, 5000, 10000]),
                "aprPct": rng.uniform(0, 12),
                "termMonths": rng.choice([24, 36, 48, 60, 72, 84]),
            },
            "lease": {
                "dueAtSigning": rng.choice([0, 1500, 3000, 5000]),
                "monthly": rng.uniform(150, 900),
                "termMonths": rng.choice([24, 36, 39, 48]),
                "milesPerYear": rng.uniform(8000, 20000) * (1.609344 if unit == "km" else 1),
                "excessPenalty": rng.uniform(0, 0.4),
                "dispositionFee": rng.choice([0, 295, 395, 495]),
                "buyout": rng.random() < 0.3,
                "residualPct": rng.uniform(35, 70),
            },
        })
    return out


def compare_model():
    scenarios = random_scenarios()
    ctx = quickjs.Context()
    ctx.eval(read("calc.js"))
    ctx.eval("var __s = " + json.dumps(scenarios) + ";")
    js_results = json.loads(ctx.eval("JSON.stringify(__s.map(function(s){return CarCalc.compute(s);}))"))

    bad = []
    for idx, (sc, js) in enumerate(zip(scenarios, js_results)):
        exp = ref_compute(sc)
        for path, expected in exp.items():
            node = js
            for part in path.split("."):
                node = node[part]
            if not math.isclose(node, expected, rel_tol=1e-9, abs_tol=1e-6):
                bad.append(f"scenario {idx} {path}: js={node} py={expected}")
                break
        if abs(js["spread"] - (max(js["cash"]["netCost"], js["loan"]["netCost"], js["lease"]["netCost"]) -
                               min(js["cash"]["netCost"], js["loan"]["netCost"], js["lease"]["netCost"]))) > 1e-6:
            bad.append(f"scenario {idx}: spread mismatch")
        if len(js["series"]) != js["horizonMonths"] + 1:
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

        ids = [el["id"] for el in soup.find_all(attrs={"id": True})]
        dupes = {i for i in ids if ids.count(i) > 1}
        check(not dupes, f"{page}: no duplicate ids", str(dupes))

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
