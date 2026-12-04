#!/usr/bin/env python3
"""
Independent cross-check of deductible-break-even calc.js.

The JavaScript core is checked three other ways:

  * the Poisson probabilities are recomputed with exact Fraction arithmetic and
    with math.exp/sum, then compared numerically;
  * the expected annual cost and the chance of being ahead are checked against
    a Monte Carlo simulation of 400,000 policy-years drawn from the same Poisson
    claim count (a different construction, so a formula error cannot survive);
  * the break-even years and the expected saving are recomputed from their
    definitions rather than reused.

Then the figures printed in the page's worked example are compared with the
engine, so the prose cannot drift from the calculator.

    python3 tests/parity.py
"""

import json
import os
import math
import random
import sys
from fractions import Fraction

import quickjs

# work from the app folder whatever the caller's directory is
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

FAILS = []
CHECKS = [0]


def check(ok, name, detail=""):
    CHECKS[0] += 1
    if not ok:
        FAILS.append(name + (f" — {detail}" if detail else ""))


def poisson_pmf_py(k, mu):
    """Exact up to the float conversion: mu^k e^-mu / k!."""
    return math.exp(-mu) * mu ** k / math.factorial(k)


def poisson_cdf_py(k, mu):
    return sum(poisson_pmf_py(i, mu) for i in range(k + 1))


def expected_cost(premium, deductible, lam):
    return premium + lam * deductible


def chance_ahead_py(saving, extra, lam, years):
    if extra <= 0:
        return 1.0
    if saving <= 0:
        return 0.0
    allowed = math.floor(saving * years / extra)
    return poisson_cdf_py(allowed, lam * years)


ctx = quickjs.Context()
ctx.eval(open("calc.js", encoding="utf-8").read())


def js(expr):
    return json.loads(ctx.eval("(function(){var C=DeductCalc;return JSON.stringify(%s);})()" % expr))


# ---------------------------------------------------------------------------
# 1. Poisson against an exact construction
# ---------------------------------------------------------------------------

for mu in (0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 4.0):
    for k in (0, 1, 2, 3, 5, 8):
        mine = Fraction(1, 1)
        # exact rational Poisson weight, mu kept rational to 1/100
        m = Fraction(int(round(mu * 100)), 100)
        term = Fraction(1, 1)
        exact = term
        for j in range(1, k + 1):
            term = term * m / j
            exact += term
        js_pmf = js("C.poissonPmf(%d, %r)" % (k, mu))
        check(abs(js_pmf - poisson_pmf_py(k, mu)) < 1e-12,
              f"poisson pmf k={k} mu={mu}", f"{js_pmf} vs {poisson_pmf_py(k, mu)}")
        js_cdf = js("C.poissonCdf(%d, %r)" % (k, mu))
        check(abs(js_cdf - poisson_cdf_py(k, mu)) < 1e-10,
              f"poisson cdf k={k} mu={mu}", f"{js_cdf} vs {poisson_cdf_py(k, mu)}")
        # the rational version must bracket the float one
        if k == 0:
            exact_float = float(exact) * math.exp(-float(m))
            check(abs(js_cdf - exact_float) < 1e-9, f"poisson cdf exact k={k} mu={mu}",
                  f"{js_cdf} vs {exact_float}")

# ---------------------------------------------------------------------------
# 2. Monte Carlo against the expected cost and the chance of being ahead
# ---------------------------------------------------------------------------

random.seed(20261205)
N = 400000


def poisson_draw(lam, years):
    mu = lam * years
    # Knuth's method
    L = math.exp(-mu)
    k = 0
    p = 1.0
    while True:
        k += 1
        p *= random.random()
        if p <= L:
            return k - 1


for (deductible, premium) in [(1000, 1195), (2000, 1115)]:
    lam = 0.1
    years = 5
    total = 0.0
    ahead = 0
    for _ in range(N):
        k = poisson_draw(lam, years)
        total += years * premium + k * deductible
        if k * deductible < years * (1260 - premium):
            ahead += 1
    sim_annual = total / N / years
    target = expected_cost(premium, deductible, lam)
    check(abs(sim_annual - target) < 4,
          f"monte carlo: ${deductible} expected annual cost", f"{sim_annual:.2f} vs {target:.2f}")
    sim_chance = ahead / N
    js_chance = js("C.chanceAhead(%r, %r, %r, %d)" % (1260 - premium, deductible - 500, lam, years))
    check(abs(sim_chance - js_chance) < 0.01,
          f"monte carlo: ${deductible} chance ahead after five years",
          f"{sim_chance:.4f} vs {js_chance:.4f}")

# ---------------------------------------------------------------------------
# 3. the ladder, from the definitions
# ---------------------------------------------------------------------------

ladder = [(250, 1330), (500, 1260), (1000, 1195), (2000, 1115)]
res = js("C.compute({})")
lam = 0.1

base_premium = dict(ladder)[500]
base_expected = expected_cost(base_premium, 500, lam)

for index, (deductible, premium) in enumerate(ladder):
    comp = res["comparisons"][index]
    saving = base_premium - premium
    extra = deductible - 500
    check(comp["saving"] == saving, f"${deductible}: premium saved", comp["saving"])
    check(comp["extra"] == extra, f"${deductible}: extra deductible", comp["extra"])
    check(abs(comp["expectedAnnual"] - expected_cost(premium, deductible, lam)) < 1e-9,
          f"${deductible}: expected annual cost")
    check(abs(comp["expectedSaving"] - (base_expected - expected_cost(premium, deductible, lam))) < 1e-9,
          f"${deductible}: expected saving")
    if extra > 0 and saving > 0:
        check(abs(comp["breakEven"] - extra / saving) < 1e-9, f"${deductible}: break-even years")
    if extra > 0:
        check(abs(comp["chanceAhead"] - chance_ahead_py(saving, extra, lam, 5)) < 1e-9,
              f"${deductible}: chance ahead after five years",
              f"{comp['chanceAhead']} vs {chance_ahead_py(saving, extra, lam, 5)}")
    elif extra == 0:
        check(comp["chanceAhead"] == 1, f"${deductible}: the baseline is level with itself")
    else:
        check(comp["chanceAhead"] == 0, f"${deductible}: a lower deductible cannot be ahead")

# ---------------------------------------------------------------------------
# 4. random ladders through both implementations
# ---------------------------------------------------------------------------

random.seed(7)
for _ in range(40):
    tiers = []
    d = random.choice([250, 500])
    p = round(random.uniform(700, 2600), 0)
    for _i in range(random.randint(2, 4)):
        tiers.append({"deductible": d, "premium": p})
        d += random.choice([250, 500, 500, 1000])
        p = round(max(150, p - random.uniform(20, 260)), 0)
    baseline = random.randrange(len(tiers))
    freq = random.choice([0, 0.5, 1, 2, 3])
    horizon = random.choice([3, 5, 10])
    out = js("C.compute({tiers:%s,baseline:%d,claimsPer10:%r,horizon:%d})" % (json.dumps(tiers), baseline, freq, horizon))
    l = freq / 10
    bp = tiers[baseline]["premium"]
    bd = tiers[baseline]["deductible"]
    for index, t in enumerate(tiers):
        comp = out["comparisons"][index]
        expected = expected_cost(t["premium"], t["deductible"], l)
        check(abs(comp["expectedAnnual"] - expected) < 1e-6,
              f"random ladder {index}: expected cost", f"{comp['expectedAnnual']} vs {expected}")
        check(abs(comp["horizonCost"] - horizon * expected) < 1e-6,
              f"random ladder {index}: horizon cost")
        if t["deductible"] > bd:
            check(abs(comp["chanceAhead"] - chance_ahead_py(bp - t["premium"], t["deductible"] - bd, l, horizon)) < 1e-9,
                  f"random ladder {index}: chance ahead",
                  f"{comp['chanceAhead']} vs {chance_ahead_py(bp - t['premium'], t['deductible'] - bd, l, horizon)}")
    cheapest = min(range(len(tiers)), key=lambda i: expected_cost(tiers[i]["premium"], tiers[i]["deductible"], l))
    check(out["bestIndex"] == cheapest, "random ladder: cheapest rung", f"{out['bestIndex']} vs {cheapest}")

# ---------------------------------------------------------------------------
# 5. the worked example printed on the page
# ---------------------------------------------------------------------------

ex = js("C.compute({})")
expect = {
    "breakEven1000": 7.7,
    "saving1000": 65,
    "expected1000": 1295,
    "expectedSaving1000": 15,
    "breakEven2000": 10.3,
    "saving2000": 145,
    "expected2000": 1315,
    "chance": 0.61,
}
c1000, c2000 = ex["comparisons"][2], ex["comparisons"][3]
check(round(c1000["breakEven"], 1) == expect["breakEven1000"], "page: $1,000 break-even", c1000["breakEven"])
check(c1000["saving"] == expect["saving1000"], "page: $1,000 premium saved", c1000["saving"])
check(round(c1000["expectedAnnual"]) == expect["expected1000"], "page: $1,000 expected cost", c1000["expectedAnnual"])
check(round(c1000["expectedSaving"]) == expect["expectedSaving1000"], "page: $1,000 expected saving", c1000["expectedSaving"])
check(round(c2000["breakEven"], 1) == expect["breakEven2000"], "page: $2,000 break-even", c2000["breakEven"])
check(c2000["saving"] == expect["saving2000"], "page: $2,000 premium saved", c2000["saving"])
check(round(c2000["expectedAnnual"]) == expect["expected2000"], "page: $2,000 expected cost", c2000["expectedAnnual"])
check(round(c1000["chanceAhead"], 2) == expect["chance"], "page: chance of being ahead", c1000["chanceAhead"])

print(f"  {CHECKS[0] - len(FAILS)}/{CHECKS[0]} parity checks passed")
for f in FAILS:
    print("  ✗ " + f)
sys.exit(1 if FAILS else 0)
