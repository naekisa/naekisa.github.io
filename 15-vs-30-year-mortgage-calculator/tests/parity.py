#!/usr/bin/env python3
"""
Independent cross-check of 15-vs-30-year-mortgage calc.js.

Everything here is written a second way on purpose:

  * the level payment is solved by bisection on a month-by-month amortisation
    loop instead of the closed form, and the two must agree;
  * total interest comes from adding the monthly charge in a loop;
  * the terminal value of the invested payments is compounded month by month
    in a plain loop, not with the annuity formula;
  * the break-even return is found by a separate bisection over that loop.

Then the same randomised loans are pushed through the JavaScript core and
compared. Finally two properties are checked independently: the 15-year loan
always pays less interest at the same rate, and with an equal rate on both
loans the break-even return is that rate.

    python3 tests/parity.py
"""

import json
import os
import random
import sys

import quickjs

# work from the app folder whatever the caller's directory is
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

FAILS = []
CHECKS = [0]


def check(ok, name, detail=""):
    CHECKS[0] += 1
    if not ok:
        FAILS.append(name + (f" — {detail}" if detail else ""))


def py_balance(principal, rate_pct, months, pay):
    """Balance after the loan term, paying `pay` a month."""
    i = rate_pct / 100.0 / 12.0
    bal = principal
    paid_interest = 0.0
    for _ in range(months):
        interest = bal * i
        paid_interest += interest
        bal = bal + interest - pay
    return bal, paid_interest


def py_payment(principal, rate_pct, months):
    """Solve the level payment by bisection on the loop above."""
    lo, hi = 0.0, principal / months * 3 + 1.0
    for _ in range(200):
        mid = (lo + hi) / 2
        bal, _ = py_balance(principal, rate_pct, months, mid)
        if bal > 0:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def py_amortise(principal, rate_pct, months):
    pay = py_payment(principal, rate_pct, months)
    bal, interest = py_balance(principal, rate_pct, months, pay)
    return {"payment": pay, "total_interest": interest, "total_paid": pay * months}


def py_fv(deposit, annual_pct, months):
    """Compound a monthly deposit in a loop: deposit at the end of each month."""
    m = annual_pct / 100.0 / 12.0
    v = 0.0
    for _ in range(months):
        v = v * (1 + m) + deposit
    return v


def py_paths(loan, r15, r30, ret):
    p15 = py_payment(loan, r15, 180)
    p30 = py_payment(loan, r30, 360)
    diff = p15 - p30
    return {
        "p15": p15,
        "p30": p30,
        "diff": diff,
        "short": py_fv(p15, ret, 180),
        "long": py_fv(diff, ret, 360),
        "gap": py_fv(diff, ret, 360) - py_fv(p15, ret, 180),
    }


def py_breakeven(loan, r15, r30):
    if py_paths(loan, r15, r30, 0)["gap"] >= 0:
        return 0.0
    if py_paths(loan, r15, r30, 30)["gap"] < 0:
        return None
    lo, hi = 0.0, 30.0
    for _ in range(100):
        mid = (lo + hi) / 2
        if py_paths(loan, r15, r30, mid)["gap"] < 0:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


ctx = quickjs.Context()
ctx.eval(open("calc.js", encoding="utf-8").read())


def js(expr):
    return json.loads(ctx.eval("(function(){var C=TermCalc;return JSON.stringify(%s);})()" % expr))


# ---------------------------------------------------------------------------
# 1. the formula against the loop, on the example loan and a random sample
# ---------------------------------------------------------------------------

check(abs(js("C.payment(400000,6,180)") - py_payment(400000, 6.0, 180)) < 0.01,
      "payment: closed form matches a bisected loop", js("C.payment(400000,6,180)"))

random.seed(20261205)
samples = [(400000, 6.0, 180), (400000, 6.6, 360), (300000, 5.9, 180), (650000, 6.75, 360)]
samples += [(round(random.uniform(50000, 1200000), -3), round(random.uniform(2.5, 9.5), 2),
             random.choice([180, 360])) for _ in range(60)]

for principal, rate, months in samples:
    mine = py_amortise(principal, rate, months)
    theirs = js("C.amortise(%r,%r,%d)" % (principal, rate, months))
    check(abs(mine["payment"] - theirs["payment"]) < 0.02,
          f"{principal:,.0f} @ {rate}% / {months}mo: payment", f"{mine['payment']} vs {theirs['payment']}")
    check(abs(mine["total_interest"] - theirs["totalInterest"]) < 0.5,
          f"{principal:,.0f} @ {rate}% / {months}mo: interest",
          f"{mine['total_interest']} vs {theirs['totalInterest']}")
    # the balance must be gone at the end of the term
    end_bal, _ = py_balance(principal, rate, months, theirs["payment"])
    check(abs(end_bal) < 1.0, f"{principal:,.0f} @ {rate}% / {months}mo: amortises to zero", end_bal)

# ---------------------------------------------------------------------------
# 2. the invested difference, compounded in a loop
# ---------------------------------------------------------------------------

for ret in (0, 3, 4.5, 7, 10):
    mine = py_paths(400000, 6.0, 6.6, ret)
    theirs = js("C.paths(400000,6.0,6.6,%r)" % ret)
    check(abs(mine["short"] - theirs["shortSide"]) < 1,
          f"{ret}%: 15-year side", f"{mine['short']} vs {theirs['shortSide']}")
    check(abs(mine["long"] - theirs["longSide"]) < 1,
          f"{ret}%: 30-year side", f"{mine['long']} vs {theirs['longSide']}")
    check(abs(mine["gap"] - theirs["gap"]) < 2, f"{ret}%: gap", f"{mine['gap']} vs {theirs['gap']}")

check(abs(py_fv(100, 0, 12) - 1200) < 1e-9, "loop: 0% returns the deposits")
check(abs(py_fv(100, 12, 12) - js("C.fvAnnuity(100,12,12)")) < 0.01,
      "loop: annuity formula matches the month-by-month compounding")

# ---------------------------------------------------------------------------
# 3. the break-even return, solved separately
# ---------------------------------------------------------------------------

for loan, r15, r30 in [(400000, 6.0, 6.6), (300000, 5.9, 6.5), (650000, 6.1, 6.75),
                       (400000, 7.5, 8.1), (250000, 6.25, 6.5), (400000, 6.5, 6.5)]:
    mine = py_breakeven(loan, r15, r30)
    theirs = js("C.compute({loan:%r,rate15:%r,rate30:%r}).breakEven" % (loan, r15, r30))
    if mine is None:
        check(theirs["state"] != "found", f"{loan} {r15}/{r30}: no break-even found by either")
    else:
        check(abs(mine - theirs["rate"]) < 0.005,
              f"{loan:,.0f} {r15}%/{r30}%: break-even return",
              f"{mine:.4f} vs {theirs['rate']}")
        # at that return the two sides must be level, checked in the loop
        at = py_paths(loan, r15, r30, mine)
        check(abs(at["gap"]) < 500, f"{loan:,.0f} {r15}%/{r30}%: level at the break-even", at["gap"])

# ---------------------------------------------------------------------------
# 4. properties that must hold whatever the numbers
# ---------------------------------------------------------------------------

for principal, rate, months in samples[:20]:
    long_term = js("C.amortise(%r,%r,360).totalInterest" % (principal, rate))
    short_term = js("C.amortise(%r,%r,180).totalInterest" % (principal, rate))
    check(long_term > short_term, f"{principal:,.0f} @ {rate}%: the 30-year always pays more interest")

for principal, rate in [(400000, 5.5), (275000, 7.1), (900000, 6.0)]:
    be = js("C.compute({loan:%r,rate15:%r,rate30:%r}).breakEven.rate" % (principal, rate, rate))
    check(abs(be - rate) < 1e-6,
          f"{principal:,.0f}: equal rates put the break-even at the mortgage rate", be)

# the accelerated 30-year loan must clear in fewer months than the term
for principal, rate in [(400000, 6.6), (300000, 7.9)]:
    res = js("C.compute({loan:%r,rate15:%r,rate30:%r})" % (principal, 6.0, rate))
    check(0 < res["fasterPay"]["months"] < 360,
          f"{principal:,.0f}: paying the 15-year amount clears the 30-year early", res["fasterPay"]["months"])
    check(res["fasterPay"]["totalInterest"] < res["longLoan"]["totalInterest"],
          f"{principal:,.0f}: and saves interest against the 30-year")

# ---------------------------------------------------------------------------
# 5. the worked example on the page must equal the engine
# ---------------------------------------------------------------------------

ex = js("C.compute({})")
expect = {
    "payment15": 3375.43,
    "payment30": 2554.64,
    "diff": 820.79,
    "interest15": 207576.92,
    "interest30": 519668.70,
    "saved": 312091.78,
    "fasterMonths": 193,
    "fasterInterest": 249181.69,
    "breakEven": 7.59,
}
check(round(ex["shortLoan"]["payment"], 2) == expect["payment15"], "page: 15-year payment", ex["shortLoan"]["payment"])
check(round(ex["longLoan"]["payment"], 2) == expect["payment30"], "page: 30-year payment", ex["longLoan"]["payment"])
check(round(ex["diff"], 2) == expect["diff"], "page: difference", ex["diff"])
check(round(ex["shortLoan"]["totalInterest"], 2) == expect["interest15"], "page: 15-year interest", ex["shortLoan"]["totalInterest"])
check(round(ex["longLoan"]["totalInterest"], 2) == expect["interest30"], "page: 30-year interest", ex["longLoan"]["totalInterest"])
check(round(ex["interestSaved"], 2) == expect["saved"], "page: interest saved", ex["interestSaved"])
check(ex["fasterPay"]["months"] == expect["fasterMonths"], "page: accelerated payoff month", ex["fasterPay"]["months"])
check(round(ex["fasterPay"]["totalInterest"], 2) == expect["fasterInterest"], "page: accelerated interest", ex["fasterPay"]["totalInterest"])
check(round(ex["breakEven"]["rate"], 2) == expect["breakEven"], "page: break-even", ex["breakEven"]["rate"])

for ok, name, detail in []:
    pass

print(f"  {CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
for f in FAILS:
    print("  ✗ " + f)
sys.exit(1 if FAILS else 0)
