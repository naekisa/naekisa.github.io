#!/usr/bin/env python3
"""
Independent cross-check of the window replacement core.

Re-implements the degree-day model in Python from the formulas printed on the
page — conduction, solar gain, fuel conversion, SEER conversion, escalation
and payback — then compares it with calc.js under QuickJS over randomised
scenarios.

    python3 tests/parity.py
"""

import json
import math
import random
import sys

import quickjs

FAILS = []
CHECKS = [0]

BTU_THERM = 100000.0
BTU_GALLON = 91500.0
BTU_KWH = 3412.0


def check(ok, name, detail=""):
    CHECKS[0] += 1
    if not ok:
        FAILS.append(name + (f" — {detail}" if detail else ""))


def fuel(c):
    if c["heatFuel"] == "propane":
        return BTU_GALLON, c["propanePrice"], max(50, min(100, c["afue"])) / 100.0
    if c["heatFuel"] == "heatpump":
        return BTU_KWH, c["electricityPrice"], max(5.0, min(14.0, c["hspf2"])) / 3.412
    if c["heatFuel"] == "electric":
        return BTU_KWH, c["electricityPrice"], 1.0
    return BTU_THERM, c["gasPrice"], max(50, min(100, c["afue"])) / 100.0


def model(c, u, shgc):
    area = c["windowCount"] * c["areaPerWindow"]
    per_unit, price, eff = fuel(c)
    heat_btu = u * area * c["hdd"] * 24
    heat_units = heat_btu / eff / per_unit
    heat_cost = heat_units * price
    conduct = u * area * c["cdd"] * 24
    solar = shgc * area * c["solarFactor"]
    cool_kwh = (conduct + solar) / c["seer"] / 1000.0
    cool_cost = cool_kwh * c["electricityPrice"]
    return dict(area=area, heat_units=heat_units, heat_cost=heat_cost,
                cool_kwh=cool_kwh, cool_cost=cool_cost,
                total=heat_cost + cool_cost)


def cumulative(annual, years, esc):
    g = esc / 100.0
    if annual <= 0:
        return 0.0
    if abs(g) < 1e-12:
        return annual * years
    return annual * ((1 + g) ** years - 1) / g


def payback(cost, annual, esc, cap=480):
    if cost <= 0:
        return 0.0
    if annual <= 0:
        return None
    g = esc / 100.0
    rm = 0.0 if g == 0 else (1 + g) ** (1 / 12.0) - 1
    per_month = annual / 12.0
    months = cost / per_month if rm == 0 else math.log(1 + cost * rm / per_month) / math.log(1 + rm)
    if not math.isfinite(months) or months < 0:
        return None
    if months > cap:
        return None
    return months


DEFAULT = {
    "windowCount": 12, "areaPerWindow": 18, "oldU": 1.10, "oldShgc": 0.76,
    "newU": 0.28, "newShgc": 0.25, "hdd": 5000, "cdd": 1300,
    "solarFactor": 65000, "heatFuel": "gas", "afue": 92, "hspf2": 8.5,
    "gasPrice": 1.30, "propanePrice": 2.60, "electricityPrice": 0.17,
    "seer": 14.3, "escalationPct": 2.5, "costPerWindow": 1150,
    "basicCostPerWindow": 850, "incentivePct": 0, "incentiveCap": 0,
    "horizonYears": 25,
}


def cfg_of(inp):
    d = dict(DEFAULT)
    d.update({k: v for k, v in inp.items() if k in d})
    return d


def main():
    ctx = quickjs.Context()
    with open("calc.js", encoding="utf-8") as f:
        ctx.eval(f.read())

    c = cfg_of({})
    before = model(c, c["oldU"], c["oldShgc"])
    after = model(c, c["newU"], c["newShgc"])
    annual = (before["heat_cost"] - after["heat_cost"]) + (before["cool_cost"] - after["cool_cost"])
    js = json.loads(ctx.eval("JSON.stringify(WindowRoiCalc.compute({}))"))
    check(abs(js["annualSavings"] - annual) < 0.01, "base saving", f'{js["annualSavings"]} vs {annual}')
    check(abs(js["before"]["heatCost"] - before["heat_cost"]) < 0.01, "base heating bill")
    check(abs(js["after"]["coolKwh"] - after["cool_kwh"]) < 0.01, "base cooling kWh")

    random.seed(20261204)
    worst = 0.0
    worst_case = None
    for case in range(140):
        inp = dict(
            windowCount=random.choice([1, 4, 8, 12, 18, 25, 40]),
            areaPerWindow=round(random.uniform(4, 60), 1),
            oldU=round(random.uniform(0.15, 1.6), 2),
            oldShgc=round(random.uniform(0.1, 0.85), 2),
            newU=round(random.uniform(0.10, 0.60), 2),
            newShgc=round(random.uniform(0.10, 0.60), 2),
            hdd=random.choice([0, 1400, 2500, 4800, 5700, 7900, 11000]),
            cdd=random.choice([0, 300, 800, 1300, 2200, 4700]),
            solarFactor=random.choice([30000, 45000, 65000, 80000, 95000]),
            heatFuel=random.choice(["gas", "gas", "propane", "heatpump", "electric"]),
            afue=random.choice([80, 85, 90, 92, 96, 98]),
            hspf2=round(random.uniform(7, 10), 1),
            gasPrice=round(random.uniform(0.6, 2.6), 2),
            propanePrice=round(random.uniform(1.5, 4.5), 2),
            electricityPrice=round(random.uniform(0.08, 0.40), 3),
            seer=random.choice([10, 12, 14.3, 16, 18, 22]),
            escalationPct=round(random.uniform(0, 5), 1),
            costPerWindow=random.choice([400, 650, 850, 1150, 1500, 2200]),
            basicCostPerWindow=random.choice([300, 500, 700, 850, 1000]),
            incentivePct=random.choice([0, 10, 30, 50]),
            incentiveCap=random.choice([0, 300, 600, 1200]),
            horizonYears=random.choice([10, 15, 20, 25, 30]),
        )
        cc = cfg_of(inp)
        b = model(cc, cc["oldU"], cc["oldShgc"])
        a = model(cc, cc["newU"], cc["newShgc"])
        sav = (b["heat_cost"] - a["heat_cost"]) + (b["cool_cost"] - a["cool_cost"])
        gross = cc["windowCount"] * cc["costPerWindow"]
        credit = min(cc["incentiveCap"], gross * cc["incentivePct"] / 100.0)
        net = max(0.0, gross - credit)
        premium = max(0.0, cc["windowCount"] * (cc["costPerWindow"] - cc["basicCostPerWindow"]))
        pb_full = payback(net, sav, cc["escalationPct"])
        pb_prem = payback(premium, sav, cc["escalationPct"])
        saved_h = cumulative(sav, cc["horizonYears"], cc["escalationPct"])

        jsr = json.loads(ctx.eval("JSON.stringify(WindowRoiCalc.compute(%s))" % json.dumps(inp)))

        for label, got, want in (
            ("annual saving", jsr["annualSavings"], sav),
            ("heating bill now", jsr["before"]["heatCost"], b["heat_cost"]),
            ("heating bill after", jsr["after"]["heatCost"], a["heat_cost"]),
            ("cooling kWh now", jsr["before"]["coolKwh"], b["cool_kwh"]),
            ("cooling kWh after", jsr["after"]["coolKwh"], a["cool_kwh"]),
            ("net price", jsr["netCost"], net),
            ("credit", jsr["credit"], credit),
            ("premium", jsr["premiumCost"], premium),
            ("saved at horizon", jsr["savedAtHorizon"], saved_h),
        ):
            diff = abs(got - want)
            if diff > worst:
                worst, worst_case = diff, (case, label, inp)
            check(diff <= max(0.02, abs(want) * 1e-9), f"case {case} {label}", f"{got} vs {want}")

        for label, got, want in (
            ("full payback", jsr["paybackFullMonths"], pb_full),
            ("premium payback", jsr["paybackPremiumMonths"], pb_prem),
        ):
            if want is None or got is None:
                check((want is None) == (got is None), f"case {case} {label}", f"{got} vs {want}")
            else:
                check(abs(got - want) <= 0.01, f"case {case} {label}", f"{got} vs {want}")

    # invariants
    r = json.loads(ctx.eval("JSON.stringify(WindowRoiCalc.compute({}))"))
    check(r["annualSavings"] > 0, "the example saves something")
    check(abs(r["annualSavings"] - (r["heatingSaved"] + r["coolingSaved"])) < 1e-9, "saving adds up")
    check(r["netCost"] <= r["grossCost"], "the credit reduces the price")
    check(r["netAtHorizonPremium"] > r["netAtHorizonFull"], "the premium view is the kinder one")
    check(r["co2LbPerYear"] > 0, "CO2 falls with the energy")

    a = json.loads(ctx.eval("JSON.stringify(WindowRoiCalc.compute({newU: 0.30}))"))
    b = json.loads(ctx.eval("JSON.stringify(WindowRoiCalc.compute({newU: 0.20}))"))
    check(b["annualSavings"] > a["annualSavings"], "a lower U-factor saves more energy")

    c1 = json.loads(ctx.eval("JSON.stringify(WindowRoiCalc.compute({oldU: 0.60}))"))
    check(c1["annualSavings"] < r["annualSavings"], "better old windows leave less to save")

    d = json.loads(ctx.eval("JSON.stringify(WindowRoiCalc.compute({escalationPct: 0}))"))
    check(d["paybackFullMonths"] > r["paybackFullMonths"], "escalation shortens the payback")

    print(f"largest absolute difference: {worst:,.4f}")
    if worst_case:
        print("worst case:", worst_case[0], worst_case[1])
    print(f"{CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
    for f in FAILS[:20]:
        print("  ✗", f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
