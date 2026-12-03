#!/usr/bin/env python3
"""
Independent cross-check of the home equity loan vs. HELOC core.

Re-implements both schedules in Python from the formulas printed on the page
(amortization by recursion, interest-only draw, monthly fee accrual) and
compares them with calc.js under QuickJS over randomised scenarios.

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


def pmt(principal, monthly_rate, months):
    if principal <= 0 or months <= 0:
        return 0.0
    if monthly_rate == 0:
        return principal / months
    return principal * monthly_rate / (1 - (1 + monthly_rate) ** (-months))


def py_hel(c, months):
    r = c["helRatePct"] / 100.0 / 12.0
    n = int(round(c["helTermYears"] * 12))
    payment = pmt(c["amount"], r, n)
    fees = c["amount"] * c["helClosingPct"] / 100.0 + c["helFlatFee"]
    balance = c["amount"]
    paid = 0.0
    interest = 0.0
    costs = [fees]
    for _ in range(months):
        if balance > 0:
            i = balance * r
            pay = min(payment, balance + i)
            balance = balance + i - pay
            if balance < 1e-7:
                balance = 0.0
            paid += pay
            interest += i
        costs.append(paid + balance + fees - c["amount"])
    return dict(payment=payment, fees=fees, interest=interest, paid=paid,
                balance=balance, costs=costs)


def py_heloc(c, months):
    draw = int(round(c["drawYears"] * 12))
    repay = int(round(c["repayYears"] * 12))
    rate = max(0.0, c["helocRatePct"] + c["rateChangePts"]) / 100.0
    r = rate / 12.0
    balance = c["amount"]
    repay_payment = pmt(balance, r, repay)
    draw_payment = balance * r if draw > 0 else repay_payment

    fees = c["helocClosingFee"]
    paid = 0.0
    interest = 0.0
    costs = [fees]
    for m in range(1, months + 1):
        in_draw = draw > 0 and m <= draw
        pay = 0.0
        if balance > 0:
            i = balance * r
            if in_draw:
                pay = i
            else:
                pay = min(repay_payment, balance + i)
            balance = balance + i - pay
            if balance < 1e-7:
                balance = 0.0
            interest += i
        paid += pay
        fees += c["helocAnnualFee"] / 12.0
        costs.append(paid + balance + fees - c["amount"])
    return dict(draw_payment=draw_payment, repay_payment=repay_payment,
                interest=interest, paid=paid, balance=balance, costs=costs)


DEFAULT = {
    "homeValue": 500000, "mortgageBalance": 280000, "maxCltvPct": 85,
    "amount": 60000, "helRatePct": 8.25, "helTermYears": 15, "helClosingPct": 2.0,
    "helFlatFee": 0, "helocRatePct": 8.0, "drawYears": 10, "repayYears": 20,
    "helocClosingFee": 0, "helocAnnualFee": 50, "rateChangePts": 0, "horizonYears": 10,
}


def cfg_of(inp):
    d = dict(DEFAULT)
    d.update({k: v for k, v in inp.items() if k in d})
    return d


def main():
    ctx = quickjs.Context()
    with open("calc.js", encoding="utf-8") as f:
        ctx.eval(f.read())

    base_cfg = cfg_of({})
    months = 360
    hel = py_hel(base_cfg, months)
    heloc = py_heloc(base_cfg, months)
    js = json.loads(ctx.eval("JSON.stringify(EquityLineCalc.compute({}))"))

    check(abs(js["hel"]["payment"] - hel["payment"]) < 0.01, "base loan payment",
          f'{js["hel"]["payment"]} vs {hel["payment"]}')
    check(abs(js["heloc"]["drawPayment"] - heloc["draw_payment"]) < 0.01, "base draw payment")
    check(abs(js["heloc"]["repayPayment"] - heloc["repay_payment"]) < 0.01, "base repayment payment")
    check(abs(js["hel"]["totalInterest"] - hel["interest"]) < 0.05, "base loan interest")
    check(abs(js["heloc"]["totalInterest"] - heloc["interest"]) < 0.05, "base line interest")

    random.seed(20261204)
    worst = 0.0
    worst_case = None
    for case in range(120):
        inp = dict(
            homeValue=round(random.uniform(150000, 2000000), -3),
            mortgageBalance=round(random.uniform(0, 900000), -3),
            maxCltvPct=random.choice([75, 80, 85, 90, 95]),
            amount=round(random.uniform(5000, 250000), -3),
            helRatePct=round(random.uniform(4, 13), 2),
            helTermYears=random.choice([5, 7, 10, 12, 15, 20, 25, 30]),
            helClosingPct=round(random.uniform(0, 5), 2),
            helFlatFee=random.choice([0, 250, 500, 900]),
            helocRatePct=round(random.uniform(4, 13), 2),
            drawYears=random.choice([0, 5, 7, 10]),
            repayYears=random.choice([5, 10, 15, 20, 25]),
            helocClosingFee=random.choice([0, 0, 150, 400]),
            helocAnnualFee=random.choice([0, 50, 75, 100]),
            rateChangePts=random.choice([-1, 0, 0, 0, 1, 2, 3]),
            horizonYears=random.choice([3, 5, 7, 10, 15, 20, 25]),
        )
        c = cfg_of(inp)
        h = py_hel(c, months)
        l = py_heloc(c, months)
        jsr = json.loads(ctx.eval("JSON.stringify(EquityLineCalc.compute(%s))" % json.dumps(inp)))

        for label, a, b in (
            ("loan payment", jsr["hel"]["payment"], h["payment"]),
            ("line draw payment", jsr["heloc"]["drawPayment"], l["draw_payment"]),
            ("line repayment payment", jsr["heloc"]["repayPayment"], l["repay_payment"]),
            ("loan interest", jsr["hel"]["totalInterest"], h["interest"]),
            ("line interest", jsr["heloc"]["totalInterest"], l["interest"]),
            ("loan cost at horizon", jsr["netHel"], h["costs"][c["horizonYears"] * 12]),
            ("line cost at horizon", jsr["netHeloc"], l["costs"][c["horizonYears"] * 12]),
        ):
            diff = abs(a - b)
            if diff > worst:
                worst, worst_case = diff, (case, label, inp)
            check(diff <= max(0.05, abs(b) * 1e-9), f"case {case} {label}", f"{a} vs {b}")

        # the turning point must be the first month the line costs more
        cross = None
        for m in range(1, months + 1):
            if l["costs"][m] > h["costs"][m]:
                cross = m
                break
        check(jsr["breakEvenMonth"] == cross, f"case {case} turning point",
              f'{jsr["breakEvenMonth"]} vs {cross}')

        # the horizon table is the same model at other horizons
        for row in jsr["horizonTable"]:
            m = row["years"] * 12
            check(abs(row["hel"] - h["costs"][m]) <= max(0.5, abs(h["costs"][m]) * 1e-9),
                  f"case {case} table loan {row['years']}y", f'{row["hel"]} vs {h["costs"][m]}')
            check(abs(row["heloc"] - l["costs"][m]) <= max(0.5, abs(l["costs"][m]) * 1e-9),
                  f"case {case} table line {row['years']}y", f'{row["heloc"]} vs {l["costs"][m]}')

    # invariants
    r = json.loads(ctx.eval("JSON.stringify(EquityLineCalc.compute({}))"))
    check(abs(r["difference"] - (r["netHeloc"] - r["netHel"])) < 1e-6, "difference is the gap")
    check(r["breakEvenMonth"] is None or r["breakEvenMonth"] > 0, "turning point sane")
    check(r["hel"]["totalInterest"] > 0 and r["heloc"]["totalInterest"] > 0, "both products cost interest")
    check(r["equityAvailable"] >= 0, "no negative borrowing room")

    a = json.loads(ctx.eval("JSON.stringify(EquityLineCalc.compute({helRatePct: 8.25}))"))
    b = json.loads(ctx.eval("JSON.stringify(EquityLineCalc.compute({helRatePct: 9.25}))"))
    check(b["hel"]["totalInterest"] > a["hel"]["totalInterest"], "a higher rate costs more")

    c = json.loads(ctx.eval("JSON.stringify(EquityLineCalc.compute({helocRatePct: 8}))"))
    d = json.loads(ctx.eval("JSON.stringify(EquityLineCalc.compute({helocRatePct: 9}))"))
    check(d["heloc"]["totalInterest"] > c["heloc"]["totalInterest"], "a higher line rate costs more")
    check(d["netHeloc"] >= c["netHeloc"], "a higher line rate cannot make the line cheaper")

    print(f"largest absolute difference: ${worst:,.4f}")
    if worst_case:
        print("worst case:", worst_case[0], worst_case[1])
    print(f"{CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
    for f in FAILS[:20]:
        print("  ✗", f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
