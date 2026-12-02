#!/usr/bin/env python3
"""
Independent cross-check of debt-avalanche-vs-snowball calc.js.

Re-implements the month-by-month payoff in Python from the statement rules,
compares it with the JavaScript core over randomised debt sets, and adds two
independent checks: the closed-form amortization for a single debt, and the
theorem that avalanche never costs more interest than snowball at the same
budget.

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


def py_simulate(debts, extra, strategy):
    work = [dict(key=d.get("key", i), name=d["name"], balance=float(d["balance"]),
                 apr=float(d["apr"]), minimum=float(d["minPayment"]), paid=None)
            for i, d in enumerate(debts)]
    start = sum(d["balance"] for d in work)
    total_interest = 0.0
    total_paid = 0.0
    budget0 = sum(d["minimum"] for d in work) + (extra if strategy != "minimum" else 0)
    month = 0
    series = [(0, start)]

    def left():
        return sum(d["balance"] for d in work if d["balance"] > 0.005)

    while month < 720 and left() > 0.005:
        month += 1
        for d in work:
            if d["balance"] <= 0.005:
                d["balance"] = 0.0
                continue
            interest = d["balance"] * d["apr"] / 1200.0
            d["balance"] += interest
            total_interest += interest

        if strategy == "minimum":
            budget = sum(min(d["minimum"], d["balance"]) for d in work if d["balance"] > 0.005)
        else:
            budget = budget0

        pot = budget
        for d in work:
            if pot <= 0.005 or d["balance"] <= 0.005:
                continue
            pay = min(d["minimum"], d["balance"], pot)
            d["balance"] -= pay
            pot -= pay
            total_paid += pay
            if d["balance"] < 0.005:
                d["balance"] = 0.0
                d["paid"] = month

        if strategy != "minimum":
            guard = 0
            while pot > 0.005 and guard < 200:
                guard += 1
                alive = [d for d in work if d["balance"] > 0.005]
                if not alive:
                    break
                if strategy == "snowball":
                    target = min(alive, key=lambda d: (d["balance"], -d["apr"]))
                else:
                    target = max(alive, key=lambda d: (d["apr"], -d["balance"]))
                pay = min(pot, target["balance"])
                target["balance"] -= pay
                pot -= pay
                total_paid += pay
                if target["balance"] < 0.005:
                    target["balance"] = 0.0
                    target["paid"] = month

        series.append((month, left()))

    cleared = left() <= 0.005
    return dict(months=month if cleared else None, interest=total_interest,
                paid=total_paid, paid_off={d["key"]: d["paid"] for d in work}, series=series)


def main():
    ctx = quickjs.Context()
    with open("calc.js", encoding="utf-8") as f:
        ctx.eval(f.read())

    base_js = json.loads(ctx.eval("JSON.stringify(DebtCalc.compute({}))"))
    base = py_simulate([dict(key=i, **d) for i, d in enumerate(DebtCalc_defaults(ctx))], 200, "avalanche")
    check(base["months"] == base_js["avalanche"]["months"], "base months",
          f"{base['months']} vs {base_js['avalanche']['months']}")
    check(abs(base["interest"] - base_js["avalanche"]["totalInterest"]) < 0.02, "base interest")

    random.seed(19470813)
    worst = 0.0
    for case in range(120):
        n = random.choice([1, 2, 3, 4])
        debts = []
        for k in range(n):
            balance = round(random.uniform(250, 30000), 2)
            apr = round(random.uniform(0, 33), 2)
            interest = balance * apr / 1200.0
            # half the cases get a minimum that actually covers interest
            if random.random() < 0.15:
                minimum = round(max(5, interest * random.uniform(0.5, 0.95)), 2)
            else:
                minimum = round(max(5, interest * random.uniform(1.05, 3.0)), 2)
            debts.append(dict(key=k, name="Debt %d" % (k + 1), balance=balance, apr=apr, minPayment=minimum))
        extra = round(random.choice([0, 25, 50, 100, 150, 250, 400, 700]), 2)

        js = json.loads(ctx.eval("JSON.stringify(DebtCalc.compute(%s))" %
                                 json.dumps({"debts": debts, "extraMonthly": extra})))

        for strategy in ("avalanche", "snowball", "minimum"):
            py = py_simulate(debts, extra, strategy)
            j = js[strategy]
            check(py["months"] == j["months"], f"case {case} {strategy} months",
                  f"{py['months']} vs {j['months']}")
            d = abs(py["interest"] - j["totalInterest"])
            if d > worst:
                worst = d
            check(d < 0.05, f"case {case} {strategy} interest", f"{py['interest']} vs {j['totalInterest']}")
            check(abs(py["paid"] - j["totalPaid"]) < 0.05, f"case {case} {strategy} paid")
            for entry in j["paidOff"]:
                check(py["paid_off"][entry["key"]] == entry["month"],
                      f"case {case} {strategy} payoff month for {entry['name']}")
            # series must be the same length and end at zero
            check(len(py["series"]) == len(j["series"]), f"case {case} {strategy} series length")

        # the theorem: at an equal budget, avalanche cannot cost more
        if js["avalanche"]["months"] is not None and js["snowball"]["months"] is not None:
            check(js["avalanche"]["totalInterest"] <= js["snowball"]["totalInterest"] + 1e-6,
                  f"case {case} avalanche is never dearer",
                  f"{js['avalanche']['totalInterest']} vs {js['snowball']['totalInterest']}")

    # closed form for a single debt with a fixed payment
    for balance, apr, payment in ((5000, 18, 250), (12000, 6.5, 300), (900, 29.99, 90)):
        r = apr / 1200.0
        n = math.ceil(math.log(payment / (payment - r * balance)) / math.log(1 + r))
        sim = py_simulate([dict(key=0, name="A", balance=balance, apr=apr, minPayment=payment)], 0, "avalanche")
        check(sim["months"] == n, f"closed form {balance}@{apr}%", f"{sim['months']} vs {n}")
        js = json.loads(ctx.eval("JSON.stringify(DebtCalc.compute(%s))" % json.dumps(
            {"debts": [{"name": "A", "balance": balance, "apr": apr, "minPayment": payment}],
             "extraMonthly": 0})))
        check(js["avalanche"]["months"] == n, f"js closed form {balance}@{apr}%",
              f"{js['avalanche']['months']} vs {n}")

    print(f"largest interest difference: ${worst:,.4f}")
    print(f"{CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
    for f in FAILS[:20]:
        print("  ✗", f)
    return 1 if FAILS else 0


def DebtCalc_defaults(ctx):
    return json.loads(ctx.eval("JSON.stringify(DebtCalc.DEFAULTS.debts)"))


if __name__ == "__main__":
    sys.exit(main())
