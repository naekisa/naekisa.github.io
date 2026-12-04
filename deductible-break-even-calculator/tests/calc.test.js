/*
 * Unit tests for calc.js, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = DeductCalc;
  var passed = 0;
  var failures = [];

  function ok(name, condition, detail) {
    if (condition) { passed += 1; }
    else { failures.push(name + (detail === undefined ? "" : " — " + detail)); }
  }

  function near(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, d <= (tol === undefined ? 0.01 : tol), "got " + actual + ", expected " + expected);
  }

  /* ---------------- Poisson ---------------- */

  near("poisson: P(0) at mean 1", C.poissonPmf(0, 1), Math.exp(-1), 1e-12);
  near("poisson: P(1) at mean 1", C.poissonPmf(1, 1), Math.exp(-1), 1e-12);
  near("poisson: CDF(0) at mean 0.5", C.poissonCdf(0, 0.5), Math.exp(-0.5), 1e-12);
  near("poisson: CDF sums to one at a high k", C.poissonCdf(30, 2), 1, 1e-9);
  near("poisson: CDF at a zero mean", C.poissonCdf(0, 0), 1, 1e-12);
  ok("poisson: no probability of zero claims at a positive mean below one", C.poissonPmf(5, 1) < 0.01);

  /* ---------------- the example ladder ---------------- */

  var r = C.compute({});
  ok("example: four tiers", r.tiers.length === 4, r.tiers.length);
  ok("example: baseline is the $500 rung", r.base.deductible === 500, r.base.deductible);
  near("example: claim rate 0.1 a year", r.lambda, 0.1, 1e-12);

  var t1000 = r.comparisons[2];
  var t2000 = r.comparisons[3];
  var t250 = r.comparisons[0];

  near("$1,000: extra deductible", t1000.extra, 500, 0.01);
  near("$1,000: premium saved a year", t1000.saving, 65, 0.01);
  near("$1,000: claim-free break-even in years", t1000.breakEven, 7.6923, 0.001);
  near("$1,000: expected annual cost", t1000.expectedAnnual, 1295, 0.01);
  near("$1,000: expected saving a year", t1000.expectedSaving, 15, 0.01);
  near("$1,000: chance of being ahead after five years", t1000.chanceAhead, Math.exp(-0.5), 1e-9);
  near("$1,000: five-year expected cost", t1000.horizonCost, 6475, 0.01);

  near("$2,000: premium saved a year", t2000.saving, 145, 0.01);
  near("$2,000: claim-free break-even in years", t2000.breakEven, 10.3448, 0.001);
  near("$2,000: expected annual cost", t2000.expectedAnnual, 1315, 0.01);
  ok("$2,000: costs more in expectation than the $500 rung", t2000.expectedSaving < 0, t2000.expectedSaving);

  near("$250: premium costs more a year", t250.saving, -70, 0.01);
  ok("$250: never breaks even on premium", t250.breakEven === 0, t250.breakEven);
  ok("$250: expected cost is the worst of the four", t250.expectedAnnual > t2000.expectedAnnual);

  ok("example: the $1,000 rung is cheapest in expectation", r.bestIndex === 2, r.bestIndex);
  near("example: its expected annual cost", r.bestExpected, 1295, 0.01);
  ok("example: the raise compared is $500 → $1,000", r.raise && r.raise.index === 2, r.raise && r.raise.deductible);

  /* ---------------- the numbers must agree with each other ---------------- */

  near("identity: expected cost = premium + rate × deductible",
    t1000.expectedAnnual, t1000.premium + 0.1 * t1000.deductible, 0.01);
  near("identity: expected saving = premium saved − claim rate × extra deductible",
    t1000.expectedSaving, t1000.saving - 0.1 * t1000.extra, 0.01);
  near("identity: break-even = extra deductible ÷ premium saved",
    t1000.breakEven, t1000.extra / t1000.saving, 1e-9);
  ok("identity: a raise that saves nothing has no break-even", t250.breakEven === 0);

  /* ---------------- claim frequency ---------------- */

  ok("frequency: seven rows", r.frequencyRows.length === 7, r.frequencyRows.length);
  ok("frequency: starts at no claims", r.frequencyRows[0].claimsPer10 === 0);
  ok("frequency: at no claims the highest deductible wins",
    r.frequencyRows[0].cheapest === 3, r.frequencyRows[0].cheapest);
  ok("frequency: at one claim every ten years the $1,000 rung wins",
    r.frequencyRows[3].cheapest === 2, r.frequencyRows[3].cheapest);
  ok("frequency: at two claims the $500 rung wins",
    r.frequencyRows[4].cheapest === 1, r.frequencyRows[4].cheapest);
  ok("frequency: at three claims the $250 rung wins",
    r.frequencyRows[5].cheapest === 0, r.frequencyRows[5].cheapest);
  near("frequency: at no claims the cost is just the premium",
    r.frequencyRows[0].costs[1].cost, 1260, 0.01);
  ok("frequency: every row names one cheapest rung",
    r.frequencyRows.every(function (row) {
      return row.costs[row.cheapest].cost <= Math.min.apply(null, row.costs.map(function (c) { return c.cost; })) + 1e-9;
    }));

  /* ---------------- chance of being ahead ---------------- */

  ok("chance: at a zero claim rate everything is ahead", C.chanceAhead(65, 500, 0, 5) === 1);
  ok("chance: saving nothing is never ahead", C.chanceAhead(0, 500, 0.1, 5) === 0);
  near("chance: more years means more room for a claim",
    C.chanceAhead(65, 500, 0.1, 20), C.poissonCdf(2, 2), 1e-9);
  ok("chance: falls as the claim rate rises",
    C.chanceAhead(65, 500, 0.05, 5) > C.chanceAhead(65, 500, 0.2, 5));

  /* ---------------- the horizon ---------------- */

  var long = C.compute({ horizon: 10 });
  ok("horizon: ten years costs twice five", long.comparisons[2].horizonCost === 2 * r.comparisons[2].horizonCost - 0, long.comparisons[2].horizonCost);
  ok("horizon: chance ahead rises with the horizon",
    long.comparisons[2].chanceAhead > r.comparisons[2].chanceAhead);

  /* ---------------- other ladders ---------------- */

  var cheap = C.compute({ tiers: C.PRESETS.cheapcar.tiers, baseline: 1 });
  ok("cheap car preset: still four rungs", cheap.tiers.length === 4);
  ok("cheap car preset: a $500 → $1,000 raise saves $50",
    cheap.comparisons[2].saving === 50, cheap.comparisons[2].saving);
  near("cheap car preset: break-even is ten years",
    cheap.comparisons[2].breakEven, 10, 1e-9);

  var high = C.compute({ tiers: C.PRESETS.highpremium.tiers, baseline: 0 });
  ok("high premium preset: baseline is $500", high.base.deductible === 500);
  ok("high premium preset: the $3,000 rung is cheapest at one claim a decade",
    high.bestIndex === 3, high.bestIndex);

  /* ---------------- edge cases ---------------- */

  var strings = C.compute({
    baseline: "1",
    claimsPer10: "2",
    horizon: "3",
    tiers: [{ deductible: "500", premium: "1200" }, { deductible: "1000", premium: "1100" }]
  });
  ok("strings: parsed", strings.claimsPer10 === 2 && strings.tiers[1].deductible === 1000);
  ok("strings: horizon parsed", strings.horizon === 3, strings.horizon);
  ok("strings: baseline parsed", strings.baseline === 1, strings.baseline);

  var one = C.compute({ tiers: [{ deductible: 500, premium: 1200 }] });
  ok("single tier: warned", one.warnings.some(function (w) { return /at least two/.test(w); }));

  var rising = C.compute({
    tiers: [{ deductible: 500, premium: 1200 }, { deductible: 1000, premium: 1250 }]
  });
  ok("rising premium: warned", rising.warnings.some(function (w) { return /no insurer/.test(w); }));

  var zeroClaims = C.compute({ claimsPer10: 0 });
  ok("zero claims: warned", zeroClaims.warnings.some(function (w) { return /claim rate of zero/.test(w); }));

  var heavy = C.compute({ claimsPer10: 5 });
  ok("heavy claims: warned", heavy.warnings.some(function (w) { return /unusual record/.test(w); }));

  var baselineBest = C.compute({ claimsPer10: 2 });
  ok("baseline cheapest: said so",
    baselineBest.warnings.some(function (w) { return /already the cheapest in expectation/.test(w); }),
    baselineBest.warnings.join(" | "));
  ok("baseline cheapest: index is the baseline", baselineBest.bestIndex === baselineBest.baseline);
  ok("baseline cheapest: a raise is still offered for comparison",
    baselineBest.raise !== null && !baselineBest.raise.isBaseline);

  var empty = C.compute({ tiers: [] });
  ok("no tiers: falls back to the defaults", empty.tiers.length === 4);

  var big = C.compute({ tiers: [{ deductible: 500, premium: 1200 }, { deductible: 10000, premium: 900 }] });
  ok("huge deductible: still finite", isFinite(big.comparisons[1].expectedAnnual) && isFinite(big.comparisons[1].breakEven));

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
