#!/usr/bin/env python3
"""
Independent re-implementation check for the three calculators added on
2026-11-30. Each Python model is written from the formulas printed on the page,
then compared with calc.js running under QuickJS over randomised inputs.

    python3 tests/calc_parity.py
"""
import json
import math
import os
import random
import sys

import quickjs

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILS = []
CHECKS = [0]


def js(name, payload):
    ctx = quickjs.Context()
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        ctx.eval(f.read())
    return json.loads(ctx.eval("JSON.stringify(%s)" % payload))


def close(a, b, tol=0.01, label=""):
    CHECKS[0] += 1
    if a is None or b is None:
        if a != b:
            FAILS.append(f"{label}: {a} != {b}")
        return
    if not math.isclose(a, b, rel_tol=1e-9, abs_tol=tol):
        FAILS.append(f"{label}: js={a} py={b}")


# ---------------------------------------------------------------- commute
def py_commute(d):
    unit = d["distanceUnit"]
    one_way = max(0, d["oneWayDistance"])
    days = int(min(7, max(1, round(d["daysPerWeek"]))))
    weeks = int(min(52, max(1, round(d["weeksPerYear"]))))
    remote = min(days, max(0, round(d["remoteDaysPerWeek"])))
    miles_for_fuel = one_way if unit == "mi" else one_way * 0.621371192237334
    wear_per_unit = max(0, d["wearPerDistance"])

    def sched(r):
        cdays = (days - r) * weeks
        dist = one_way * 2 * cdays
        fuel = (dist * miles_for_fuel / one_way if one_way else 0) / d["mpg"] * d["fuelPricePerGal"]
        wear = dist * wear_per_unit
        parking = d["parkingPerDay"] * cdays
        tolls = d["tollsPerDay"] * cdays
        home = r * weeks * d["homeOfficePerDay"]
        hours = d["minutesEachWay"] * 2 * cdays / 60
        return {
            "totalCash": fuel + wear + parking + tolls + home,
            "hours": hours,
            "cashCost": fuel + wear + parking + tolls,
        }

    cur = sched(remote)
    every = sched(0)
    return {
        "currentCash": cur["totalCash"],
        "everyDayCash": every["totalCash"],
        "savingsCash": every["totalCash"] - cur["totalCash"],
        "hours": cur["hours"],
        "savingsHours": every["hours"] - cur["hours"],
    }


for _ in range(40):
    d = {
        "distanceUnit": random.choice(["mi", "km"]),
        "oneWayDistance": round(random.uniform(1, 60), 2),
        "daysPerWeek": random.choice([3, 4, 5, 6]),
        "weeksPerYear": random.choice([44, 46, 48, 50, 52]),
        "remoteDaysPerWeek": random.randint(0, 4),
        "minutesEachWay": random.randint(5, 90),
        "mpg": round(random.uniform(12, 60), 1),
        "fuelPricePerGal": round(random.uniform(2, 6), 2),
        "wearPerDistance": round(random.uniform(0, 0.35), 3),
        "parkingPerDay": round(random.uniform(0, 30), 2),
        "tollsPerDay": round(random.uniform(0, 12), 2),
        "homeOfficePerDay": round(random.uniform(0, 8), 2),
        "timeValuePerHour": random.choice([0, 20, 35]),
    }
    if d["remoteDaysPerWeek"] >= d["daysPerWeek"]:
        d["remoteDaysPerWeek"] = d["daysPerWeek"] - 1
    r = js("commute-cost-calculator/calc.js", "CommuteCalc.compute(%s)" % json.dumps(d))
    p = py_commute(d)
    close(r["current"]["totalCash"], p["currentCash"], 0.02, "commute current cash")
    close(r["everyDay"]["totalCash"], p["everyDayCash"], 0.02, "commute every-day cash")
    close(r["savingsCash"], p["savingsCash"], 0.02, "commute savings")
    close(r["current"]["hours"], p["hours"], 1e-6, "commute hours")

# ---------------------------------------------------------------- backup power
def py_power(d):
    run_w = max(0, d["runningWatts"]) + max(0, d["extraWatts"])
    hours = max(0, d["hoursPerOutage"])
    outages = max(0, d["outagesPerYear"])
    dod = d["dodPct"] / 100
    eff = d["efficiencyPct"] / 100
    energy = run_w / 1000 * hours
    installed = energy / (dod * eff) if energy > 0 else 0
    capital = installed * d["batteryCostPerKWh"]
    cycles_year = (energy * outages) / installed if installed else 0
    life = min(15, d["batteryCycles"] / cycles_year) if cycles_year else 15
    recharge = energy / eff * d["electricityPrice"] * outages
    battery_annual = capital / life + recharge

    gen_capital = d["genPrice"] + d["genInstall"]
    hours_year = hours * outages
    gen_life = min(15, d["genLifeHours"] / hours_year) if hours_year else 15
    gen_annual = gen_capital / gen_life + hours_year * d["galPerHour"] * d["fuelPrice"] + d["maintPerYear"]
    return {
        "installed": installed,
        "batteryAnnual": battery_annual,
        "genAnnual": gen_annual,
        "cheaper": "battery" if battery_annual <= gen_annual else "generator",
    }


for _ in range(40):
    d = {
        "runningWatts": random.randint(100, 4000),
        "extraWatts": random.choice([0, 100, 500]),
        "surgePct": random.choice([0, 50, 100, 200]),
        "hoursPerOutage": random.choice([2, 4, 8, 12, 24, 48]),
        "outagesPerYear": random.randint(1, 20),
        "dodPct": random.choice([80, 90, 95, 100]),
        "efficiencyPct": random.choice([85, 90, 95]),
        "batteryCostPerKWh": random.choice([600, 900, 1200]),
        "batteryCycles": random.choice([4000, 6000, 8000]),
        "electricityPrice": round(random.uniform(0.1, 0.4), 3),
        "genPrice": random.choice([700, 1100, 2500]),
        "genInstall": random.choice([0, 900, 2000]),
        "galPerHour": round(random.uniform(0.3, 1.4), 2),
        "fuelPrice": round(random.uniform(2.5, 5), 2),
        "maintPerYear": random.choice([0, 80, 200]),
        "genLifeHours": random.choice([500, 1000, 2000]),
        "genRatedKW": random.choice([5, 7.5, 12]),
    }
    r = js("home-backup-power-calculator/calc.js", "BackupCalc.compute(%s)" % json.dumps(d))
    p = py_power(d)
    close(r["battery"]["installedKWh"], p["installed"], 1e-6, "power installed kWh")
    close(r["battery"]["annualCost"], p["batteryAnnual"], 0.02, "power battery annual")
    close(r["generator"]["annualCost"], p["genAnnual"], 0.02, "power generator annual")
    CHECKS[0] += 1
    if r["cheaper"] != p["cheaper"]:
        FAILS.append(f"power cheaper: js={r['cheaper']} py={p['cheaper']}")

# ---------------------------------------------------------------- rental
def py_rental(d):
    owner = d["mortgage"] + d["propertyTax"] + d["insurance"] + d["hoa"]
    ops = d["utilities"] + d["software"] + d["supplies"]
    fixed = owner + ops
    fee = (d["platformFeePct"] + d["processingPct"]) / 100
    net_rate = d["nightlyRate"] * (1 - fee) - d["perNightVariable"]
    cleaning = (d["cleaningFee"] * (1 - fee) - d["cleaningCost"]) / d["avgStayNights"]
    contribution = net_rate + cleaning
    nights = d["availableNights"] * d["occupancyPct"] / 100
    net = nights * contribution - fixed
    be_nights = fixed / contribution if contribution > 0 else None
    return {
        "fixed": fixed,
        "contribution": contribution,
        "net": net,
        "breakEvenNights": be_nights,
        "strYear": net * 12,
        "ltrYear": d["ltrRent"] * 12 * (1 - d["ltrVacancyPct"] / 100) - owner * 12,
    }


for _ in range(40):
    d = {
        "mortgage": random.randint(500, 3000),
        "propertyTax": random.randint(0, 600),
        "insurance": random.randint(0, 400),
        "hoa": random.choice([0, 100, 250]),
        "utilities": random.randint(0, 500),
        "software": random.randint(0, 200),
        "supplies": random.randint(0, 300),
        "nightlyRate": random.randint(60, 500),
        "avgStayNights": random.choice([1, 2, 3, 5, 7]),
        "cleaningFee": random.choice([0, 60, 90, 150]),
        "cleaningCost": random.choice([0, 60, 90, 150]),
        "platformFeePct": random.choice([0, 3, 15]),
        "processingPct": random.choice([0, 3]),
        "perNightVariable": random.randint(0, 40),
        "availableNights": random.choice([20, 25, 28, 30]),
        "occupancyPct": random.randint(0, 100),
        "ltrRent": random.randint(800, 4000),
        "ltrVacancyPct": random.choice([0, 5, 8]),
    }
    r = js("rental-break-even-calculator/calc.js", "RentalCalc.compute(%s)" % json.dumps(d))
    p = py_rental(d)
    close(r["fixedMonthly"], p["fixed"], 1e-6, "rental fixed")
    close(r["contributionPerNight"], p["contribution"], 1e-6, "rental contribution")
    close(r["chosen"]["net"], p["net"], 0.02, "rental net")
    close(r["strNetYear"], p["strYear"], 0.05, "rental str year")
    close(r["ltr"]["netYear"], p["ltrYear"], 0.05, "rental ltr year")
    if p["breakEvenNights"] is None:
        CHECKS[0] += 1
        if r["breakEvenNights"] is not None:
            FAILS.append("rental break-even should be null")
    else:
        close(r["breakEvenNights"], p["breakEvenNights"], 0.02, "rental break-even nights")

print(f"{CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
for f in FAILS[:10]:
    print("  ✗", f)
sys.exit(1 if FAILS else 0)
