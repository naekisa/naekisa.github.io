#!/usr/bin/env python3
"""
Independent cross-check of the concrete vs. asphalt driveway calculator.

The JavaScript core is checked three other ways:

  * every total is rebuilt in Python from its definition — area, volume, the
    number of jobs that fall inside the window, and the sum of all of them —
    without reusing any of the JavaScript code;
  * sixty random driveways are pushed through both implementations, with the
    window, the lives, the cycles and the prices all moved;
  * the figures printed in the page's worked example are compared with the
    engine, so the prose cannot drift away from the calculator.

    python3 tests/parity.py
"""

import json
import math
import os
import random
import sys

import quickjs

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

FAILS = []
CHECKS = [0]


def check(ok, name, detail=""):
    CHECKS[0] += 1
    if not ok:
        FAILS.append(name + (f" — {detail}" if detail else ""))


ctx = quickjs.Context()
ctx.eval(open("calc.js", encoding="utf-8").read())


def js(expr):
    return json.loads(ctx.eval("(function(){var C=DriveCalc;return JSON.stringify(%s);})()" % expr))


def jobs(start, step, window):
    """Years at which a job every `step` years falls inside a window of `window`."""
    return [y for y in range(start, window + 1, step)]


def model(spec):
    """A driveway priced again from scratch, in Python."""
    area = spec["lengthFt"] * spec["widthFt"]
    window = spec["horizon"]

    if spec["concreteBasis"] == "cubic":
        cubic_yards = area * spec["concreteThickness"] / 12 / 27
        conc_initial = cubic_yards * spec["concreteYdRate"] + area * spec["concreteLaborRate"]
    else:
        conc_initial = area * spec["concreteSqftRate"]
    asph_initial = area * spec["asphaltSqftRate"]

    conc_joints = jobs(spec["jointEvery"], spec["jointEvery"], window)
    conc_rebuilds = jobs(spec["concreteLife"], spec["concreteLife"], window)[:-1] if window >= spec["concreteLife"] else []
    conc_rebuilds = [y for y in jobs(0, spec["concreteLife"], window) if y > 0]

    asph_seals = jobs(spec["sealEvery"], spec["sealEvery"], window)
    asph_rebuilds = [y for y in jobs(0, spec["asphaltLife"], window) if y > 0]

    conc_upkeep = len(conc_joints) * area * spec["jointRate"]
    conc_rebuild_cost = len(conc_rebuilds) * conc_initial * spec["concreteReplacementPct"] / 100
    asph_upkeep = len(asph_seals) * area * spec["sealRate"]
    asph_rebuild_cost = len(asph_rebuilds) * asph_initial * spec["asphaltReplacementPct"] / 100

    conc_total = conc_initial + conc_upkeep + conc_rebuild_cost
    asph_total = asph_initial + asph_upkeep + asph_rebuild_cost

    return {
        "area": area,
        "concreteInitial": conc_initial,
        "asphaltInitial": asph_initial,
        "concreteUpkeep": conc_upkeep,
        "asphaltUpkeep": asph_upkeep,
        "concreteRebuilds": conc_rebuild_cost,
        "asphaltRebuilds": asph_rebuild_cost,
        "concreteTotal": conc_total,
        "asphaltTotal": asph_total,
        "concreteJobs": len(conc_joints),
        "asphaltJobs": len(asph_seals),
        "concreteRebuildCount": len(conc_rebuilds),
        "asphaltRebuildCount": len(asph_rebuilds),
        "difference": conc_total - asph_total,
    }


BASE = dict(lengthFt=24, widthFt=24, horizon=30, concreteThickness=4, asphaltThickness=2,
            concreteBasis="sqft", concreteSqftRate=9, concreteYdRate=185, concreteLaborRate=5.5,
            asphaltSqftRate=4, concreteLife=35, asphaltLife=18, concreteReplacementPct=85,
            asphaltReplacementPct=70, sealEvery=3, sealRate=0.25, jointEvery=6, jointRate=0.3)

# ---------------------------------------------------------------------------
# 1. the default driveway, rebuilt by hand
# ---------------------------------------------------------------------------

res = js("C.compute({})")
mine = model(BASE)

check(mine["area"] == 576, "default: area", mine["area"])
check(abs(res["concrete"]["initial"] - 576 * 9) < 1e-9, "default: concrete install", res["concrete"]["initial"])
check(abs(res["asphalt"]["initial"] - 576 * 4) < 1e-9, "default: asphalt install", res["asphalt"]["initial"])
check(abs(res["concrete"]["volumeCuYd"] - 192 / 27) < 1e-9, "default: concrete volume", res["concrete"]["volumeCuYd"])
check(res["concrete"]["maintenanceCount"] == 5, "default: five joint fills", res["concrete"]["maintenanceCount"])
check(res["asphalt"]["maintenanceCount"] == 10, "default: ten sealcoats", res["asphalt"]["maintenanceCount"])
check(res["asphalt"]["replacementCount"] == 1, "default: one overlay", res["asphalt"]["replacementCount"])
check(abs(res["asphalt"]["replacements"][0]["cost"] - 2304 * 0.7) < 1e-9, "default: overlay at 70%")

check(abs(res["concrete"]["total"] - mine["concreteTotal"]) < 1e-6, "default: concrete total",
      f"{res['concrete']['total']} vs {mine['concreteTotal']}")
check(abs(res["asphalt"]["total"] - mine["asphaltTotal"]) < 1e-6, "default: asphalt total",
      f"{res['asphalt']['total']} vs {mine['asphaltTotal']}")
check(abs(res["difference"] - mine["difference"]) < 1e-6, "default: difference")
check(res["cheaper"] == ("asphalt" if mine["asphaltTotal"] < mine["concreteTotal"] else "concrete"),
      "default: which is cheaper")

# the table must be the same cumulative sum
for row in res["table"]:
    y = row["year"]
    conc = 576 * 9 + len([v for v in jobs(6, 6, y)]) * 576 * 0.3
    asph = 576 * 4 + len([v for v in jobs(3, 3, y)]) * 576 * 0.25
    if y >= 18:
        asph += 2304 * 0.7
    check(abs(row["concrete"] - conc) < 1e-6, f"table {y}: concrete cumulative", f"{row['concrete']} vs {conc}")
    check(abs(row["asphalt"] - asph) < 1e-6, f"table {y}: asphalt cumulative", f"{row['asphalt']} vs {asph}")

# ---------------------------------------------------------------------------
# 2. sixty random driveways through both implementations
# ---------------------------------------------------------------------------

random.seed(20261206)

for n in range(60):
    spec = dict(BASE)
    spec["lengthFt"] = random.choice([10, 12, 16, 20, 24, 30, 40, 60])
    spec["widthFt"] = random.choice([10, 12, 18, 20, 24, 30, 40])
    spec["horizon"] = random.choice([10, 15, 20, 25, 30, 40])
    spec["concreteThickness"] = random.choice([4, 5, 6])
    spec["concreteBasis"] = random.choice(["sqft", "cubic"])
    spec["concreteSqftRate"] = round(random.uniform(5, 14), 2)
    spec["concreteYdRate"] = round(random.uniform(130, 230), 0)
    spec["concreteLaborRate"] = round(random.uniform(3, 8), 2)
    spec["asphaltSqftRate"] = round(random.uniform(2.5, 6.5), 2)
    spec["concreteLife"] = random.choice([30, 35, 40])
    spec["asphaltLife"] = random.choice([15, 18, 20])
    spec["sealEvery"] = random.choice([2, 3, 4])
    spec["jointEvery"] = random.choice([4, 5, 6])
    spec["sealRate"] = round(random.uniform(0.1, 0.4), 2)
    spec["jointRate"] = round(random.uniform(0.15, 0.5), 2)
    spec["concreteReplacementPct"] = random.choice([70, 85, 100])
    spec["asphaltReplacementPct"] = random.choice([60, 70, 85])

    out = js("C.compute(%s)" % json.dumps(spec))
    want = model(spec)
    tag = f"random {n} ({spec['lengthFt']}×{spec['widthFt']}, {spec['horizon']} yr)"

    check(abs(out["areaSqft"] - want["area"]) < 1e-9, f"{tag}: area")
    check(abs(out["concrete"]["initial"] - want["concreteInitial"]) < 1e-6, f"{tag}: concrete install",
          f"{out['concrete']['initial']} vs {want['concreteInitial']}")
    check(abs(out["asphalt"]["initial"] - want["asphaltInitial"]) < 1e-6, f"{tag}: asphalt install")
    check(out["concrete"]["maintenanceCount"] == want["concreteJobs"], f"{tag}: joint fills",
          f"{out['concrete']['maintenanceCount']} vs {want['concreteJobs']}")
    check(out["asphalt"]["maintenanceCount"] == want["asphaltJobs"], f"{tag}: sealcoats")
    check(out["concrete"]["replacementCount"] == want["concreteRebuildCount"], f"{tag}: concrete rebuilds")
    check(out["asphalt"]["replacementCount"] == want["asphaltRebuildCount"], f"{tag}: asphalt rebuilds")
    check(abs(out["concrete"]["total"] - want["concreteTotal"]) < 1e-5, f"{tag}: concrete total",
          f"{out['concrete']['total']} vs {want['concreteTotal']}")
    check(abs(out["asphalt"]["total"] - want["asphaltTotal"]) < 1e-5, f"{tag}: asphalt total",
          f"{out['asphalt']['total']} vs {want['asphaltTotal']}")
    check(abs(out["difference"] - want["difference"]) < 1e-5, f"{tag}: difference")
    check(out["concrete"]["annual"] == out["concrete"]["total"] / spec["horizon"], f"{tag}: yearly figure")
    check(len(out["table"]) == len([y for y in (5, 10, 15, 20, 25, 30) if y <= spec["horizon"]]),
          f"{tag}: table rows")

# ---------------------------------------------------------------------------
# 3. the printed worked example
# ---------------------------------------------------------------------------

page = open("index.html", encoding="utf-8").read()

printed = {
    "$5,184": 5184,
    "$2,304": 2304,
    "$864": 864,
    "$1,440": 1440,
    "$1,613": 1613,
    "$6,048": 6048,
    "$5,357": 5357,
    "$691": 691,
    "$4,484": 4484,
    "$10,454": 10454,
    "$6,394": 6394,
    "$6,077": 6077,
    "$317": 317,
    "$2,621": 2621,
}

engine = {
    "$5,184": res["concrete"]["initial"],
    "$2,304": res["asphalt"]["initial"],
    "$864": res["concrete"]["maintenance"],
    "$1,440": res["asphalt"]["maintenance"],
    "$1,613": res["asphalt"]["replacementTotal"],
    "$6,048": res["concrete"]["total"],
    "$5,357": res["asphalt"]["total"],
    "$691": abs(res["difference"]),
    "$4,484": js("C.compute({concreteBasis:'cubic'})")["concrete"]["initial"],
    "$10,454": js("C.compute({concreteLife:30})")["concrete"]["total"],
    "$6,394": js("C.compute({sealEvery:2,jointEvery:4})")["concrete"]["total"],
    "$6,077": js("C.compute({sealEvery:2,jointEvery:4})")["asphalt"]["total"],
    "$317": abs(js("C.compute({sealEvery:2,jointEvery:4})")["difference"]),
    "$2,621": js("C.compute({})")["table"][1]["concrete"] - js("C.compute({})")["table"][1]["asphalt"],
}

for text, value in engine.items():
    check(text in page, f"page prints {text}")
    check(round(value) == printed[text], f"engine produces {text} ({round(value)})", f"{text} vs {round(value)}")

check("$202" in page and round(res["concrete"]["annual"]) == 202, "page prints $202 a year")
check("$179" in page and round(res["asphalt"]["annual"]) == 179, "page prints $179 a year")
check("$23" in page and round(res["annualDifference"]) == 23, "page prints $23 a year")

print(f"  {CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
for f in FAILS:
    print("  ✗ " + f)
sys.exit(1 if FAILS else 0)
