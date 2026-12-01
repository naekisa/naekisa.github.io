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


# ---------------------------------------------------------------- car TCO (app 8)
def py_tco(d):
    horizon = int(round(min(10, max(1, d["horizonYears"]))))
    miles = max(0, d["annualMiles"])

    def side(price, dep_pct, ownership, cost_per_mile, esc_pct):
        price = max(0, price)
        rate = min(50, max(0, dep_pct)) / 100
        ownership = max(0, ownership)
        factor = sum((1 + esc_pct / 100) ** (y - 1) for y in range(1, horizon + 1))
        resale = price * (1 - rate) ** horizon
        dep = price - resale
        energy_y1 = miles * cost_per_mile
        energy = energy_y1 * factor
        own = ownership * horizon
        return {
            "resaleValue": resale,
            "depreciationCost": dep,
            "energyYear1": energy_y1,
            "energyTotal": energy,
            "ownershipTotal": own,
            "total": dep + energy + own,
            "fixedTotal": dep + own,
        }

    ev = d["ev"]
    eff = max(0, ev["efficiency"])
    loss = min(100, max(0, ev["chargingLossPct"])) / 100
    ev_mile = (1 / eff / (1 - loss) * d["electricityRate"]) if eff > 0 and (1 - loss) > 0 else 0
    hy_mile = d["gasPrice"] / max(0, d["hybrid"]["mpg"]) if d["hybrid"]["mpg"] > 0 else 0
    ga_mile = d["gasPrice"] / max(0, d["gas"]["mpg"]) if d["gas"]["mpg"] > 0 else 0

    v_ev = side(ev["price"], ev["depreciationPct"], ev["ownership"], ev_mile, d["elecEscalationPct"])
    v_hy = side(d["hybrid"]["price"], d["hybrid"]["depreciationPct"], d["hybrid"]["ownership"], hy_mile, d["gasEscalationPct"])
    v_ga = side(d["gas"]["price"], d["gas"]["depreciationPct"], d["gas"]["ownership"], ga_mile, d["gasEscalationPct"])

    out = {}
    for name, v in (("ev", v_ev), ("hybrid", v_hy), ("gas", v_ga)):
        for field in ("resaleValue", "depreciationCost", "energyYear1", "energyTotal",
                      "ownershipTotal", "total", "fixedTotal"):
            out[f"{name}.{field}"] = v[field]
    return out


for _ in range(40):
    d = {
        "annualMiles": random.choice([5000, 10000, 12000, 15000, 25000]),
        "horizonYears": random.choice([3, 5, 7, 10]),
        "electricityRate": round(random.uniform(0.08, 0.45), 3),
        "gasPrice": round(random.uniform(2.2, 5.5), 2),
        "elecEscalationPct": round(random.uniform(0, 6), 2),
        "gasEscalationPct": round(random.uniform(0, 6), 2),
        "ev": {
            "price": random.choice([25000, 32000, 38000, 52000]),
            "efficiency": round(random.uniform(2.4, 4.5), 2),
            "chargingLossPct": random.choice([0, 5, 10, 15]),
            "ownership": random.choice([1000, 1300, 1700]),
            "depreciationPct": round(random.uniform(8, 22), 1),
        },
        "hybrid": {
            "price": random.choice([26000, 33000, 41000]),
            "mpg": round(random.uniform(38, 58), 1),
            "ownership": random.choice([1100, 1400, 1800]),
            "depreciationPct": round(random.uniform(8, 18), 1),
        },
        "gas": {
            "price": random.choice([20000, 28000, 36000]),
            "mpg": round(random.uniform(22, 38), 1),
            "ownership": random.choice([1300, 1550, 1900]),
            "depreciationPct": round(random.uniform(8, 18), 1),
        },
    }
    r = js("ev-vs-hybrid-tco-calculator/calc.js", "TcoCalc.compute(%s)" % json.dumps(d))
    p = py_tco(d)
    for path, expected in p.items():
        node = r
        for part in path.split("."):
            node = node[part]
        close(node, expected, 0.02, "tco " + path)


# ---------------------------------------------------------------- water heater (app 9)
def py_heater(d):
    fuel = "electric" if d["fuelType"] == "electric" else "gas"
    horizon = int(round(min(25, max(5, d["horizonYears"]))))
    df = min(90, max(32, d["incomingTempF"]))
    dt = max(0, min(160, max(90, d["targetTempF"])) - df)
    rate = max(0, d["elecRate"] if fuel == "electric" else d["gasRate"])
    esc = min(15, max(0, d["escalationPct"]))
    annual = max(0, d["gallonsPerDay"]) * 8.33 * dt * 365

    def factor(years):
        r = esc / 100
        return years if r == 0 else ((1 + r) ** years - 1) / r

    def side(spec):
        price = max(0, spec["price"])
        life = max(1, int(round(spec["lifespan"])))
        eff = max(0, spec["efficiency"])
        maint = max(0, spec["maintenance"])
        if eff <= 0:
            fuel_year = 0
        else:
            fuel_year = annual / ((3412.14 if fuel == "electric" else 100000) * eff)
        energy_y1 = fuel_year * rate
        units = 1 + (horizon - 1) // life
        return {
            "fuel_year": fuel_year,
            "energy_year1": energy_y1,
            "energy_total": energy_y1 * factor(horizon),
            "equipment_total": price * units,
            "maintenance_total": maint * horizon,
            "total": price * units + energy_y1 * factor(horizon) + maint * horizon,
            "price": price,
            "maint": maint,
            "life": life,
        }

    tank = side(d["tank"])
    tankless = side(d["tankless"])

    def over(years):
        f = factor(years)
        t_units = 1 + (years - 1) // tank["life"]
        l_units = 1 + (years - 1) // tankless["life"]
        return (tank["price"] * t_units + tank["energy_year1"] * f + tank["maint"] * years,
                tankless["price"] * l_units + tankless["energy_year1"] * f + tankless["maint"] * years)

    ten = over(10)
    fifteen = over(15)
    peak = max(0, d["gallonsPerDay"]) * 0.35 / 10
    return {
        "deltaT": dt,
        "tank.energyYear1": tank["energy_year1"],
        "tank.total": tank["total"],
        "tankless.energyYear1": tankless["energy_year1"],
        "tankless.total": tankless["total"],
        "difference": tankless["total"] - tank["total"],
        "tenYear.tank": ten[0],
        "tenYear.tankless": ten[1],
        "fifteenYear.tank": fifteen[0],
        "fifteenYear.tankless": fifteen[1],
        "annualEnergySaving": tank["energy_year1"] - tankless["energy_year1"],
        "peakGpm": peak,
        "requiredBtuh": peak * 500 * dt,
    }


for _ in range(40):
    d = {
        "horizonYears": random.choice([10, 15, 20, 25]),
        "household": random.choice([2, 3, 4, 5]),
        "gallonsPerDay": random.choice([40, 60, 80, 100, 120]),
        "incomingTempF": random.choice([40, 50, 58, 68]),
        "targetTempF": random.choice([110, 120, 130, 140]),
        "fuelType": random.choice(["gas", "electric"]),
        "gasRate": round(random.uniform(0.8, 2.4), 2),
        "elecRate": round(random.uniform(0.1, 0.35), 3),
        "escalationPct": round(random.uniform(0, 6), 2),
        "tank": {
            "price": random.choice([1200, 1600, 2200]),
            "lifespan": random.choice([8, 10, 12]),
            "efficiency": random.choice([0.6, 0.64, 0.7, 0.9, 0.95]),
            "maintenance": random.choice([0, 50, 100]),
        },
        "tankless": {
            "price": random.choice([2000, 2600, 3200, 4000]),
            "lifespan": random.choice([15, 20, 25]),
            "efficiency": random.choice([0.82, 0.9, 0.96, 0.99]),
            "maintenance": random.choice([0, 60, 120, 150]),
        },
    }
    r = js("tankless-vs-tank-water-heater-calculator/calc.js", "HeaterCalc.compute(%s)" % json.dumps(d))
    p = py_heater(d)
    for path, expected in p.items():
        node = r
        for part in path.split("."):
            node = node[part]
        close(node, expected, 0.02, "heater " + path)


# ---------------------------------------------------------------- roof (app 10)
def py_roof(d):
    factor = {"simple": 1.05, "standard": 1.15, "complex": 1.35}.get(d["complexity"], 1.15)
    squares = max(0, d["areaSqFt"]) * factor / 100
    horizon = int(round(min(60, max(5, d["horizonYears"]))))
    infl = min(20, max(0, d["costInflationPct"]))
    esc = min(20, max(0, d["energyEscalationPct"]))
    tear = max(0, d["tearOffPerSquare"])

    def esc_sum(pct, years):
        r = pct / 100
        return years if r == 0 else ((1 + r) ** years - 1) / r

    def side(spec, energy_year):
        life = max(1, int(round(spec["lifeYears"])))
        years = list(range(0, horizon, life)) or [0]
        installs = sum((max(0, spec["costPerSquare"]) + tear) * squares * (1 + infl / 100) ** y for y in years)
        upkeep = max(0, spec["maintenancePerYear"]) * esc_sum(infl, horizon) if squares > 0 else 0
        energy = energy_year * esc_sum(esc, horizon) if squares > 0 else 0
        return installs + upkeep - energy

    energy_year = max(0, d["annualEnergyBill"]) * min(100, max(0, d["metalEnergySavingPct"])) / 100
    sh = side(d["shingle"], 0)
    me = side(d["metal"], energy_year)

    def cumulative(spec, energy_year, year):
        life = max(1, int(round(spec["lifeYears"])))
        installs = sum((max(0, spec["costPerSquare"]) + tear) * squares * (1 + infl / 100) ** y
                       for y in range(0, year + 1, life))
        upkeep = max(0, spec["maintenancePerYear"]) * esc_sum(infl, year) if squares > 0 else 0
        energy = energy_year * esc_sum(esc, year) if squares > 0 else 0
        return installs + upkeep - energy

    be = None
    if squares > 0:
        for y in range(1, 61):
            if cumulative(d["metal"], energy_year, y) <= cumulative(d["shingle"], 0, y):
                be = y
                break
    return {"shingle.total": sh, "metal.total": me, "margin": abs(me - sh), "breakEvenYear": be}


for _ in range(40):
    d = {
        "areaSqFt": random.choice([0, 900, 1600, 2000, 2800, 3600]),
        "complexity": random.choice(["simple", "standard", "complex"]),
        "tearOffPerSquare": random.choice([0, 90, 120, 160]),
        "costInflationPct": round(random.uniform(0, 7), 2),
        "annualEnergyBill": random.choice([0, 1500, 2400, 3600]),
        "metalEnergySavingPct": random.choice([0, 5, 8, 12, 18]),
        "energyEscalationPct": round(random.uniform(0, 5), 2),
        "horizonYears": random.choice([5, 10, 15, 20, 25, 30, 40, 50, 60]),
        "shingle": {
            "costPerSquare": random.choice([380, 480, 550, 680, 820]),
            "lifeYears": random.choice([15, 18, 20, 22, 25, 30]),
            "maintenancePerYear": random.choice([0, 180, 260, 380]),
        },
        "metal": {
            "costPerSquare": random.choice([780, 1000, 1250, 1550, 2100]),
            "lifeYears": random.choice([30, 40, 45, 50, 60]),
            "maintenancePerYear": random.choice([0, 70, 90, 140]),
        },
    }
    r = js("metal-vs-shingle-roof-calculator/calc.js", "RoofCalc.compute(%s)" % json.dumps(d))
    p = py_roof(d)
    for path, expected in p.items():
        node = r
        for part in path.split("."):
            node = node[part]
        if expected is None or node is None:
            CHECKS[0] += 1
            if node is not expected:
                FAILS.append(f"roof {path}: js={node} py={expected}")
        else:
            close(node, expected, 0.02, "roof " + path)


# ---------------------------------------------------------------- refinance (app 11)
def py_refi(d):
    def pay(loan, rate, months):
        L = max(0, loan)
        n = max(1, int(round(months)))
        r = max(0, rate)
        if L <= 0:
            return 0
        if r <= 0:
            return L / n
        g = (1 + r) ** n
        return L * r * g / (g - 1)

    def bal(loan, rate, months, m):
        L = max(0, loan)
        n = max(1, int(round(months)))
        r = max(0, rate)
        k = max(0, min(n, int(round(m))))
        if k >= n or L <= 0:
            return 0
        if r <= 0:
            return L * (1 - k / n)
        P = pay(L, r, n)
        g = (1 + r) ** k
        return max(0, L * g - P * (g - 1) / r)

    def interest(loan, rate, months, m):
        k = max(0, min(int(round(months)), int(round(m))))
        P = pay(loan, rate, months)
        return max(0, P * k - (max(0, loan) - bal(loan, rate, months, k)))

    balance = max(0, d["balance"])
    old_rate = min(25, max(0, d["currentRatePct"]))
    new_rate = min(25, max(0, d["newRatePct"]))
    old_m = int(round(min(40, max(1, d["remainingYears"])) * 12))
    new_m = int(round(min(40, max(5, d["newTermYears"])) * 12))
    points = min(10, max(0, d["pointsPct"]))
    other = max(0, d["otherClosingCosts"])
    finance = bool(d["financeClosingCosts"])

    closing = balance * points / 100 + other
    new_loan = balance + (closing if finance else 0)
    cash = 0 if finance else closing
    old_pay = pay(balance, old_rate / 100 / 12, old_m)
    new_pay = pay(new_loan, new_rate / 100 / 12, new_m)
    max_m = max(old_m, new_m)
    hold_m = min(max_m, int(round(min(40, max(1, d["holdYears"])) * 12)))

    def cost_old(m):
        return pay(balance, old_rate / 100 / 12, old_m) * min(old_m, int(round(m))) + \
            bal(balance, old_rate / 100 / 12, old_m, m)

    def cost_new(m):
        r = new_rate / 100 / 12
        return pay(new_loan, r, new_m) * min(new_m, int(round(m))) + cash + bal(new_loan, r, new_m, m)

    be = None
    for m in range(1, max_m + 1):
        if cost_old(m) - cost_new(m) >= -1e-6:
            be = m
            break

    return {
        "oldPayment": old_pay,
        "newPayment": new_pay,
        "monthlySaving": old_pay - new_pay,
        "closingCosts": closing,
        "netAtHold": cost_old(hold_m) - cost_new(hold_m),
        "interestSavedAtHold": interest(balance, old_rate / 100 / 12, old_m, hold_m) -
            interest(new_loan, new_rate / 100 / 12, new_m, hold_m),
        "trueBreakEvenMonth": be,
    }


for _ in range(40):
    d = {
        "balance": random.choice([0, 150000, 240000, 320000, 500000, 700000]),
        "currentRatePct": round(random.uniform(2.5, 9.0), 2),
        "remainingYears": random.choice([5, 10, 15, 20, 25, 30]),
        "newRatePct": round(random.uniform(1.5, 9.0), 2),
        "newTermYears": random.choice([10, 15, 20, 25, 30]),
        "pointsPct": random.choice([0, 0.5, 1, 1.5, 2.5]),
        "otherClosingCosts": random.choice([0, 1500, 3200, 4500, 8000]),
        "financeClosingCosts": random.choice([True, False]),
        "holdYears": random.choice([2, 3, 5, 7, 10, 15, 20]),
    }
    r = js("refinance-break-even-calculator/calc.js", "RefiCalc.compute(%s)" % json.dumps(d))
    p = py_refi(d)
    for path, expected in p.items():
        node = r[path]
        if expected is None or node is None:
            CHECKS[0] += 1
            if node is not expected:
                FAILS.append(f"refi {path}: js={node} py={expected}")
        else:
            close(node, expected, 0.02, "refi " + path)


print(f"{CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
for f in FAILS[:10]:
    print("  ✗", f)
sys.exit(1 if FAILS else 0)
