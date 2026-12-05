#!/usr/bin/env python3
"""
Independent cross-check of the hot tub operating cost calculator.

Three independent constructions:

  * the weekly heat loss is rebuilt by simulating 168 hours one at a time, with
    the cover on for all but the open hours, instead of using the closed-form
    covered-hours × open-hours split;
  * fifty random tubs are put through both implementations, with volume, area,
    temperatures, cover, insulation, open hours, price, heater and COP moved;
  * the figures printed in the worked example are compared with the engine.

    python3 tests/parity.py
"""

import json
import os
import random
import sys

import quickjs

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

FAILS = []
CHECKS = [0]

U_OPEN = 3.0
SHELL = {"full": 1.10, "partial": 1.22, "none": 1.40}
COVER = {"foam": 0.35, "vinyl": 0.8, "none": 3.0}
BTU_KWH = 3412


def check(ok, name, detail=""):
    CHECKS[0] += 1
    if not ok:
        FAILS.append(name + (f" — {detail}" if detail else ""))


ctx = quickjs.Context()
ctx.eval(open("calc.js", encoding="utf-8").read())


def js(expr):
    return json.loads(ctx.eval("(function(){var C=TubCalc;return JSON.stringify(%s);})()" % expr))


def week_by_hour(area, delta_t, cover_key, shell_key, open_hours):
    """Heat lost in one week, hour by hour, with the lid off for the first N hours."""
    btu = 0.0
    for hour in range(168):
        u = U_OPEN if hour < open_hours else COVER[cover_key]
        btu += u * area * delta_t
    return btu * SHELL[shell_key]


def model(spec):
    area = spec["lengthFt"] * spec["widthFt"]
    delta_t = max(0.0, spec["setpointF"] - spec["ambientF"])
    cop = spec["hpCop"] if spec["heater"] == "heatpump" else 1.0

    weekly = week_by_hour(area, delta_t, spec["cover"], spec["shell"], spec["openHoursPerWeek"])
    heat_monthly_kwh = weekly / BTU_KWH * 52 / 12 / cop
    pump_monthly_kwh = spec["pumpWatts"] / 1000 * 24 * 365 / 12
    monthly_kwh = heat_monthly_kwh + pump_monthly_kwh

    heat_up_btu = spec["volumeGal"] * 8.33 * max(0.0, spec["setpointF"] - spec["fillTempF"])
    return {
        "area": area,
        "deltaT": delta_t,
        "weekly": weekly,
        "heatMonthlyKwh": heat_monthly_kwh,
        "pumpMonthlyKwh": pump_monthly_kwh,
        "monthlyKwh": monthly_kwh,
        "monthlyCost": monthly_kwh * spec["pricePerKwh"],
        "annualCost": monthly_kwh * 12 * spec["pricePerKwh"],
        "heatUpKwh": heat_up_btu / BTU_KWH / cop,
        "heatUpHours": heat_up_btu / (spec["heaterKw"] * BTU_KWH * cop),
        "heatUpCost": heat_up_btu / BTU_KWH / cop * spec["pricePerKwh"],
    }


BASE = dict(volumeGal=350, lengthFt=7, widthFt=7, setpointF=102, ambientF=40, fillTempF=55,
            cover="foam", shell="full", openHoursPerWeek=5, pricePerKwh=0.17,
            heater="resistance", heaterKw=5.5, hpCop=3.5, pumpWatts=60)

# ---------------------------------------------------------------------------
# 1. the default tub
# ---------------------------------------------------------------------------

res = js("C.compute({})")
mine = model(BASE)

check(abs(res["areaSqft"] - mine["area"]) < 1e-9, "default: area")
check(abs(res["deltaT"] - mine["deltaT"]) < 1e-9, "default: temperature gap")
check(abs(res["weeklyBtu"] - mine["weekly"]) < 1e-6, "default: weekly loss, hour by hour",
      f"{res['weeklyBtu']} vs {mine['weekly']}")
check(abs(res["heatMonthlyKwh"] - mine["heatMonthlyKwh"]) < 1e-9, "default: heat kWh a month")
check(abs(res["monthlyKwh"] - mine["monthlyKwh"]) < 1e-9, "default: total kWh a month")
check(abs(res["monthlyCost"] - mine["monthlyCost"]) < 1e-9, "default: monthly cost")
check(abs(res["annualCost"] - mine["annualCost"]) < 1e-9, "default: yearly cost")
check(abs(res["heatUpKwh"] - mine["heatUpKwh"]) < 1e-9, "default: heat-up kWh")
check(abs(res["heatUpHours"] - mine["heatUpHours"]) < 1e-9, "default: heat-up hours")
check(abs(res["heatUpCost"] - mine["heatUpCost"]) < 1e-9, "default: heat-up cost")

# the cover saving must be the no-cover tub minus the covered one
no_cover = week_by_hour(49, 62, "none", "full", 0) / BTU_KWH * 52 * 0.17
check(abs(res["noCoverAnnualCost"] - no_cover) < 1e-6, "default: no-cover yearly heat",
      f"{res['noCoverAnnualCost']} vs {no_cover}")
check(abs(res["coverSaving"] - (no_cover - res["heatAnnualCost"])) < 1e-6, "default: the cover's value")

# ---------------------------------------------------------------------------
# 2. fifty random tubs through both implementations
# ---------------------------------------------------------------------------

random.seed(20261206)

for n in range(50):
    spec = dict(BASE)
    spec["volumeGal"] = random.choice([180, 250, 320, 350, 450, 600])
    spec["lengthFt"] = random.choice([5.5, 6, 6.5, 7, 7.5, 8])
    spec["widthFt"] = random.choice([5.5, 6, 6.5, 7, 7.5, 8])
    spec["setpointF"] = random.choice([98, 100, 102, 104])
    spec["ambientF"] = random.choice([20, 30, 40, 55, 70])
    spec["fillTempF"] = random.choice([45, 55, 65])
    spec["cover"] = random.choice(["foam", "vinyl", "none"])
    spec["shell"] = random.choice(["full", "partial", "none"])
    spec["openHoursPerWeek"] = random.choice([0, 3, 5, 10, 20])
    spec["pricePerKwh"] = round(random.uniform(0.09, 0.42), 3)
    spec["heater"] = random.choice(["resistance", "heatpump"])
    spec["hpCop"] = round(random.uniform(2, 5), 1)
    spec["pumpWatts"] = random.choice([0, 40, 60, 100, 250])

    out = js("C.compute(%s)" % json.dumps(spec))
    want = model(spec)
    tag = f"random {n} ({spec['volumeGal']} gal, {spec['ambientF']} °F, {spec['cover']}/{spec['shell']})"

    check(abs(out["weeklyBtu"] - want["weekly"]) < max(1e-6, want["weekly"] * 1e-12), f"{tag}: weekly loss",
          f"{out['weeklyBtu']} vs {want['weekly']}")
    check(abs(out["heatMonthlyKwh"] - want["heatMonthlyKwh"]) < 1e-9, f"{tag}: heat kWh a month",
          f"{out['heatMonthlyKwh']} vs {want['heatMonthlyKwh']}")
    check(abs(out["pumpMonthlyKwh"] - want["pumpMonthlyKwh"]) < 1e-9, f"{tag}: pump kWh a month")
    check(abs(out["monthlyCost"] - want["monthlyCost"]) < 1e-9, f"{tag}: monthly cost",
          f"{out['monthlyCost']} vs {want['monthlyCost']}")
    check(abs(out["annualCost"] - want["annualCost"]) < 1e-9, f"{tag}: yearly cost")
    check(abs(out["heatUpCost"] - want["heatUpCost"]) < 1e-9, f"{tag}: heat-up cost")
    check(abs(out["heatUpHours"] - want["heatUpHours"]) < 1e-9, f"{tag}: heat-up hours")
    check(abs(out["areaSqft"] - want["area"]) < 1e-9, f"{tag}: area")
    check(abs(out["openBtu"] / out["weeklyBtu"] - (3.0 * spec["openHoursPerWeek"]) /
               (COVER[spec["cover"]] * (168 - spec["openHoursPerWeek"]) + 3.0 * spec["openHoursPerWeek"])) < 1e-9,
          f"{tag}: open share of the loss")

    # the cover comparison row must agree with the same model
    row = next(r for r in out["coverRows"] if r["key"] == spec["cover"])
    check(abs(row["monthlyCost"] - want["heatMonthlyKwh"] * spec["pricePerKwh"]) < 1e-9,
          f"{tag}: cover row matches the model")

# ---------------------------------------------------------------------------
# 3. the figures printed on the page
# ---------------------------------------------------------------------------

page = open("index.html", encoding="utf-8").read()

r = js("C.compute({})")
hp = js("C.compute({heater:'heatpump'})")
none = js("C.compute({cover:'none'})")
open21 = js("C.compute({openHoursPerWeek:21})")
cold30 = js("C.compute({ambientF:30})")
warm80 = js("C.compute({ambientF:80})")
vinyl = js("C.compute({cover:'vinyl'})")

printed = [
    ("$59 a month", r["monthlyCost"], 59, 0),
    ("$713 a year", r["annualCost"], 713, 0),
    ("$1.95 a day", r["dailyCost"], 1.95, 2),
    ("306 kWh a month", r["heatMonthlyKwh"], 306, 0),
    ("$52", r["heatMonthlyCost"], 52, 0),
    ("44 kWh", r["pumpMonthlyKwh"], 44, 0),
    ("241,000 Btu", r["weeklyBtu"], 241000, -3),
    ("71 kWh", r["weeklyBtu"] / 3412, 71, 0),
    ("$3,740 a year", r["coverSaving"], 3740, 0),
    ("86%", r["coverSavingPct"] * 100, 86, 0),
    ("2,139 kWh a month", none["heatMonthlyKwh"], 2139, 0),
    ("$4,364 a year", none["heatAnnualCost"], 4364, 0),
    ("$624", r["heatAnnualCost"], 624, 0),
    ("$178", hp["heatAnnualCost"], 178, 0),
    ("$446", r["heatPumpSaving"], 446, 0),
    ("1,048 kWh a year", hp["heatAnnualKwh"], 1048, 0),
    ("3,670", r["heatAnnualKwh"], 3670, 0),
    ("about $268", hp["annualCost"], 268, 0),
    ("$105 a month", vinyl["heatMonthlyCost"], 105, 0),
    ("40 kWh", r["heatUpKwh"], 40, 0),
    ("$6.83", r["heatUpCost"], 6.83, 2),
    ("7.3 hours", r["heatUpHours"], 7.3, 1),
    ("137,000 Btu", r["heatUpBtu"], 137000, -3),
    ("$60 a month at 30", cold30["heatMonthlyCost"], 60, 0),
    ("$18 at 80", warm80["heatMonthlyCost"], 18, 0),
    ("$90 a month", open21["monthlyCost"], 90, 0),
]


def to_digits(value, digits):
    if digits < 0:
        step = 10 ** (-digits)
        return round(value / step) * step
    return round(value, digits)

check("$8,598" not in page, "page no longer prints the old no-cover figure")

for text, value, expected, digits in printed:
    check(text in page, f"page prints {text}")
    got = to_digits(value, digits)
    check(got == expected, f"engine gives {text} ({got})", f"{text} → {got} vs {expected}")

print(f"  {CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
for f in FAILS:
    print("  ✗ " + f)
sys.exit(1 if FAILS else 0)
