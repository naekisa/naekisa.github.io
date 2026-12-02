#!/usr/bin/env python3
"""
Independent cross-check of rent-vs-buy calc.js.

Re-implements the model in Python (amortization by recursion, appreciation
monthly, portfolio by recursion) and compares it with the JavaScript core over
randomised scenarios, then checks a few invariants.

    python3 tests/parity.py
"""

import json
import math
import random
import sys

import quickjs

FAILS = []
CHECKS = [0]


def check(ok, name, detail=""):
    CHECKS[0] += 1
    if not ok:
        FAILS.append(name + (f" — {detail}" if detail else ""))


def close(a, b, tol=0.02):
    return abs(a - b) <= tol


def py_project(c, years):
    months = int(round(years * 12))
    down = c["price"] * c["downPct"] / 100.0
    closing = c["price"] * c["closingPct"] / 100.0
    cash = down + closing
    loan0 = max(0.0, c["price"] - down)
    r = c["ratePct"] / 100.0 / 12.0
    n = int(c["termYears"]) * 12
    if loan0 <= 0 or n <= 0:
        payment = 0.0
    elif r == 0:
        payment = loan0 / n
    else:
        payment = loan0 * r / (1 - (1 + r) ** (-n))
    g = (1 + c["appreciationPct"] / 100.0) ** (1.0 / 12.0)
    im = c["investPct"] / 100.0 / 12.0

    value = c["price"]
    balance = loan0
    portfolio = cash
    owner_total = renter_total = 0.0
    first_owner = first_renter = None
    series = [dict(month=0, buy=value * (1 - c["sellPct"] / 100.0) - balance, rent=portfolio)]

    for m in range(1, months + 1):
        pay_now = 0.0
        if balance > 0:
            interest = balance * r
            pay_now = min(payment, balance + interest)
            balance = balance + interest - pay_now
            if balance < 1e-7:
                balance = 0.0
        value *= g
        tax = value * c["taxPct"] / 100.0 / 12.0
        upkeep = value * c["maintPct"] / 100.0 / 12.0
        owner = pay_now + tax + c["insurancePerYear"] / 12.0 + c["hoaPerMonth"] + upkeep
        rent_year = (m - 1) // 12
        rent_now = c["rentPerMonth"] * (1 + c["rentGrowthPct"] / 100.0) ** rent_year
        renter = rent_now + c["rentersInsurancePerMonth"]
        if m == 1:
            first_owner, first_renter = owner, renter
        portfolio = portfolio * (1 + im) + (owner - renter)
        owner_total += owner
        renter_total += renter
        series.append(dict(month=m, buy=value * (1 - c["sellPct"] / 100.0) - balance,
                           rent=portfolio, balance=balance, value=value))

    sale_net = value * (1 - c["sellPct"] / 100.0) - balance
    return dict(payment=payment, cash=cash, sale=sale_net, portfolio=portfolio,
                owner_total=owner_total, renter_total=renter_total,
                first_owner=first_owner, first_renter=first_renter,
                value=value, balance=balance, series=series)


def py_compute(i):
    d = {
        "price": 420000, "downPct": 10, "ratePct": 6.5, "termYears": 30, "closingPct": 2.5,
        "taxPct": 1.1, "insurancePerYear": 1800, "hoaPerMonth": 0, "maintPct": 1.0,
        "appreciationPct": 3.0, "sellPct": 6.0, "rentPerMonth": 2100,
        "rentersInsurancePerMonth": 15, "rentGrowthPct": 3.0, "investPct": 5.0,
        "horizonYears": 10,
    }
    d.update({k: v for k, v in i.items() if k in d})
    main = py_project(d, d["horizonYears"])
    return dict(main=main, cfg=d)


def main():
    ctx = quickjs.Context()
    with open("calc.js", encoding="utf-8") as f:
        ctx.eval(f.read())

    base = py_compute({})
    js = json.loads(ctx.eval("JSON.stringify(RentBuyCalc.compute({}))"))
    check(close(js["payment"], base["main"]["payment"]), "base payment")
    check(close(js["cashToClose"], base["main"]["cash"]), "base cash")
    check(close(js["saleNet"], base["main"]["sale"]), "base sale")
    check(close(js["portfolio"], base["main"]["portfolio"]), "base portfolio")

    random.seed(20261203)
    worst = 0.0
    worst_case = None
    for case in range(160):
        inp = dict(
            price=round(random.uniform(90000, 1500000), -3),
            downPct=round(random.uniform(0, 60), 1),
            ratePct=round(random.uniform(2, 9.5), 2),
            termYears=random.choice([10, 15, 20, 25, 30, 40]),
            closingPct=round(random.uniform(0, 6), 2),
            taxPct=round(random.uniform(0, 3), 2),
            insurancePerYear=round(random.uniform(0, 6000), 0),
            hoaPerMonth=round(random.uniform(0, 500), 0),
            maintPct=round(random.uniform(0, 2.5), 2),
            appreciationPct=round(random.uniform(-2, 8), 2),
            sellPct=round(random.uniform(0, 9), 2),
            rentPerMonth=round(random.uniform(600, 7000), -1),
            rentersInsurancePerMonth=round(random.uniform(0, 60), 0),
            rentGrowthPct=round(random.uniform(-1, 8), 2),
            investPct=round(random.uniform(0, 10), 2),
            horizonYears=random.choice([1, 2, 3, 5, 7, 10, 15, 20, 30]),
        )
        py = py_compute(inp)
        jsr = json.loads(ctx.eval("JSON.stringify(RentBuyCalc.compute(%s))" % json.dumps(inp)))
        main_py = py["main"]

        for key, a, b in (
            ("payment", jsr["payment"], main_py["payment"]),
            ("cash", jsr["cashToClose"], main_py["cash"]),
            ("sale", jsr["saleNet"], main_py["sale"]),
            ("portfolio", jsr["portfolio"], main_py["portfolio"]),
            ("ownerOut", jsr["ownerOutTotal"], main_py["owner_total"]),
            ("renterOut", jsr["renterOutTotal"], main_py["renter_total"]),
        ):
            diff = abs(a - b)
            if diff > worst:
                worst, worst_case = diff, (case, key, inp)
            check(diff <= max(0.05, abs(b) * 1e-9), f"case {case} {key}", f"{a} vs {b}")

        check((jsr["better"] == "buy") == (main_py["sale"] > main_py["portfolio"]) or
              abs(main_py["sale"] - main_py["portfolio"]) < 1, f"case {case} verdict")

        # the holding table is the same model at other horizons
        for row in jsr["horizonsTable"]:
            p = py_project(py["cfg"], row["years"])
            check(abs(p["sale"] - row["buy"]) <= max(0.5, abs(p["sale"]) * 1e-9),
                  f"case {case} table buy {row['years']}y", f"{p['sale']} vs {row['buy']}")
            check(abs(p["portfolio"] - row["rent"]) <= max(0.5, abs(p["portfolio"]) * 1e-9),
                  f"case {case} table rent {row['years']}y", f"{p['portfolio']} vs {row['rent']}")

    # invariants on the default run
    r = json.loads(ctx.eval("JSON.stringify(RentBuyCalc.compute({}))"))
    check(r["ownerOutTotal"] > 0 and r["renterOutTotal"] > 0, "both paths spend money")
    check(abs(r["difference"] - (r["buyerWealth"] - r["renterWealth"])) < 1e-6, "difference is the gap")
    check(r["breakEvenMonth"] is None or r["breakEvenMonth"] > 0, "break-even month sane")
    check(r["saleNet"] < r["homeValue"], "selling costs come off the sale")
    check(r["balance"] >= 0, "no negative balance")

    # a bigger appreciation rate cannot make buying worse
    a = json.loads(ctx.eval("JSON.stringify(RentBuyCalc.compute({appreciationPct: 3}))"))
    b = json.loads(ctx.eval("JSON.stringify(RentBuyCalc.compute({appreciationPct: 4}))"))
    check(b["buyerWealth"] > a["buyerWealth"], "appreciation raises buyer wealth")
    # a bigger investment return cannot make renting worse
    c = json.loads(ctx.eval("JSON.stringify(RentBuyCalc.compute({investPct: 5}))"))
    d = json.loads(ctx.eval("JSON.stringify(RentBuyCalc.compute({investPct: 6}))"))
    check(d["renterWealth"] > c["renterWealth"], "return raises renter wealth")

    print(f"largest absolute difference: ${worst:,.4f}")
    if worst_case:
        print("worst case:", worst_case[0], worst_case[1])
    print(f"{CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
    for f in FAILS[:20]:
        print("  ✗", f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
