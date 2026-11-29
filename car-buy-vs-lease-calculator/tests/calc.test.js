/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Covers loan amortisation, balances, growth, depreciation, the three options,
 * the monthly series and the edge cases that must not produce NaN.
 */

function runTests() {
  var C = CarCalc;
  var passed = 0;
  var failed = 0;
  var failures = [];

  function ok(cond, msg) {
    if (cond) { passed += 1; } else { failed += 1; failures.push(msg); }
  }

  function close(actual, expected, tol, msg) {
    tol = tol === undefined ? 1e-9 : tol;
    var scale = Math.max(1, Math.abs(expected));
    if (typeof actual === "number" && isFinite(actual) && Math.abs(actual - expected) <= tol * scale) {
      passed += 1;
    } else {
      failed += 1;
      failures.push(msg + " — expected " + expected + ", got " + actual);
    }
  }

  function base(overrides) {
    var i = {
      price: 40000,
      salesTaxPct: 6.5,
      fees: 1200,
      horizonMonths: 36,
      milesPerYear: 12000,
      distanceUnit: "mi",
      investReturnPct: 4,
      depreciationPct: 12,
      loan: { downPayment: 5000, aprPct: 6.9, termMonths: 60 },
      lease: {
        dueAtSigning: 3500, monthly: 399, termMonths: 36, milesPerYear: 12000,
        excessPenalty: 0.25, dispositionFee: 395, buyout: false, residualPct: 55
      }
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (k === "loan" || k === "lease") {
          Object.keys(overrides[k]).forEach(function (kk) { i[k][kk] = overrides[k][kk]; });
        } else {
          i[k] = overrides[k];
        }
      });
    }
    return i;
  }

  /* ---------------- amortisation ---------------- */

  close(C.amortizedPayment(30000, 0, 60), 500, 1e-12, "0% APR: 30,000 over 60 months is 500 a month");
  close(C.amortizedPayment(20000, 6, 60), 386.6561, 1e-4, "20,000 at 6% for 60 months");
  close(C.amortizedPayment(20000, 6, 0), 0, 1e-12, "zero months means no payment");
  close(C.amortizedPayment(0, 9, 36), 0, 1e-12, "no principal means no payment");

  /* the payment must clear the loan exactly */
  (function () {
    var p = 38800, apr = 6.9, n = 60;
    var a = C.amortizedPayment(p, apr, n);
    close(C.balanceAfter(p, apr, n, n), 0, 1e-9, "balance after the last payment is zero");
    close(C.balanceAfter(p, apr, n, 0), p, 1e-12, "balance before any payment is the principal");
    close(C.balanceAfter(p, apr, n, 30), 21000, 4000, "halfway balance is in a plausible band");
  })();

  close(C.balanceAfter(12000, 0, 24, 12), 6000, 1e-9, "0% APR balance is linear");
  close(C.balanceAfter(12000, 5, 24, 40), 0, 1e-12, "paying beyond the term leaves nothing owed");
  ok(C.balanceAfter(12000, 5, 24, 12) > 6000, "interest makes the halfway balance higher than linear");

  /* ---------------- growth and depreciation ---------------- */

  close(C.growthFactor(0, 36), 1, 1e-12, "no return means no growth");
  close(C.growthFactor(12, 12), 1.12, 1e-12, "12% over a year is 1.12");
  close(C.growthFactor(6, 24), 1.1236, 1e-12, "6% compounded over two years");
  close(C.growthFactor(10, 0), 1, 1e-12, "no months means no growth");

  close(C.marketValue(40000, 12, 36), 27258.88, 1e-2, "40,000 losing 12% a year for three years");
  close(C.marketValue(40000, 0, 60), 40000, 1e-9, "zero depreciation keeps the value");
  close(C.marketValue(40000, 100, 12), 16000, 1e-9, "depreciation is clamped to 60% a year");

  /* ---------------- distance normalisation ---------------- */

  close(C.toMilesPerYear(12000, "mi"), 12000, 1e-12, "miles pass through");
  close(C.toMilesPerYear(19312.128, "km"), 12000, 1e-6, "19,312.128 km is 12,000 miles");
  close(C.toMilesPerYear(-500, "mi"), 0, 1e-12, "negative distance becomes zero");

  /* ---------------- the three options ---------------- */

  var r = C.compute(base());

  close(r.taxAmount, 2600, 1e-9, "tax is 6.5% of 40,000");
  close(r.valueAtHorizon, 27258.88, 1e-2, "car value after 36 months");
  close(r.cash.upfront, 43800, 1e-9, "cash upfront is price + tax + fees");
  close(r.cash.totalPaid, 43800, 1e-9, "cash pays once");
  close(r.cash.opportunityCost, 43800 * (Math.pow(1.04, 3) - 1), 1e-9, "cash opportunity cost");
  close(r.cash.netCost, 43800 + r.cash.opportunityCost - r.valueAtHorizon, 1e-9, "cash net cost identity");

  close(r.loan.amountFinanced, 38800, 1e-9, "loan finances price + tax + fees - down");
  close(r.loan.monthlyPayment, 766.4556, 1e-3, "60-month loan payment");
  close(r.loan.paymentsMade, 36, 1e-12, "only 36 payments fall inside the horizon");
  close(r.loan.totalPaid, 5000 + r.loan.monthlyPayment * 36, 1e-9, "loan total paid identity");
  ok(r.loan.balanceAtHorizon > 16000 && r.loan.balanceAtHorizon < 18000,
     "a 60-month loan is about 17,100 short at month 36, got " + r.loan.balanceAtHorizon);
  close(r.loan.netCost,
    r.loan.totalPaid + r.loan.balanceAtHorizon + r.loan.opportunityCost - r.valueAtHorizon,
    1e-9, "loan net cost identity");

  close(r.lease.upfrontTotal, 3500, 1e-9, "one lease means one amount due at signing");
  close(r.lease.paymentsTotal, 399 * 36, 1e-9, "lease payments over the horizon");
  close(r.lease.excessMiles, 0, 1e-9, "12,000 driven against 12,000 allowed");
  close(r.lease.dispositionFee, 395, 1e-9, "turn-in fee is charged when returning");
  close(r.lease.totalPaid, 3500 + 399 * 36 + 395, 1e-9, "lease total paid identity");
  close(r.lease.terminalValue, 0, 1e-12, "a returned lease leaves no car");
  close(r.lease.netCost, r.lease.totalPaid + r.lease.opportunityCost, 1e-9, "lease net cost identity");

  /* ranking */
  ok(r.ranked.length === 3, "three options are ranked");
  ok(r.ranked[0].net <= r.ranked[1].net && r.ranked[1].net <= r.ranked[2].net, "ranking is sorted by net cost");
  ok(r.cheapestKey === r.ranked[0].key, "cheapest matches the first ranked option");
  close(r.spread, r.ranked[2].net - r.ranked[0].net, 1e-9, "spread is dearest minus cheapest");
  ok(r.cheapestPerMile > 0 && r.cheapestPerMile < 3, "cost per mile is plausible, got " + r.cheapestPerMile);

  /* ---------------- the series ---------------- */

  ok(r.series.length === 37, "series has a point for every month, got " + r.series.length);
  close(r.series[0].cash, 2600 + 1200, 1e-9, "at month 0 cash costs tax and fees");
  close(r.series[0].loan, 2600 + 1200, 1e-9, "at month 0 a loan costs tax and fees");
  close(r.series[0].lease, 3500, 1e-9, "at month 0 a lease costs the amount due at signing");
  close(r.series[36].cash, r.cash.netCost, 1e-9, "series ends at the cash net cost");
  close(r.series[36].loan, r.loan.netCost, 1e-9, "series ends at the loan net cost");
  close(r.series[36].lease, r.lease.netCost, 1e-9, "series ends at the lease net cost");
  ok(r.series[12].cash < r.series[36].cash, "net cost to date rises as the car loses value");

  /* ---------------- a 36-month loan pays off inside the horizon ---------------- */

  var short36 = C.compute(base({ loan: { termMonths: 36 } }));
  close(short36.loan.balanceAtHorizon, 0, 1e-9, "a 36-month loan is cleared at month 36");
  ok(short36.loan.netCost < r.loan.netCost, "the same car financed for 36 months costs less than for 60");
  ok(short36.loan.monthlyPayment > r.loan.monthlyPayment, "the shorter loan costs more each month");

  /* ---------------- zero interest ---------------- */

  var zero = C.compute(base({ loan: { aprPct: 0 } }));
  close(zero.loan.monthlyPayment, 38800 / 60, 1e-9, "0% APR payment is principal divided by months");
  ok(zero.loan.paymentsMade === 36, "0% APR loan still only makes 36 payments");

  /* ---------------- a cash buyer with no opportunity cost ---------------- */

  var noOpp = C.compute(base({ investReturnPct: 0 }));
  close(noOpp.cash.opportunityCost, 0, 1e-12, "0% return means no opportunity cost");
  close(noOpp.cash.netCost, 43800 - noOpp.valueAtHorizon, 1e-9, "cash net cost without opportunity cost");
  ok(noOpp.cash.netCost < noOpp.lease.netCost, "without opportunity cost, cash beats this lease");

  /* ---------------- excess mileage ---------------- */

  var miles = C.compute(base({ milesPerYear: 15000 }));
  close(miles.lease.allowedMiles, 36000, 1e-9, "36,000 miles allowed over three years");
  close(miles.lease.drivenMiles, 45000, 1e-9, "45,000 miles driven");
  close(miles.lease.excessMiles, 9000, 1e-9, "9,000 excess miles");
  close(miles.lease.excessCost, 2250, 1e-9, "9,000 miles at 25 cents");
  ok(miles.lease.netCost > r.lease.netCost, "driving over the allowance makes the lease dearer");

  /* ---------------- buying out the lease ---------------- */

  var bought = C.compute(base({ lease: { buyout: true } }));
  close(bought.lease.buyoutCost, 22000, 1e-9, "55% residual of 40,000");
  close(bought.lease.dispositionFee, 0, 1e-9, "no turn-in fee when buying out");
  close(bought.lease.terminalValue, bought.valueAtHorizon, 1e-9, "buyer keeps the car");
  close(bought.lease.totalPaid,
    bought.lease.upfrontTotal + bought.lease.paymentsTotal + 22000, 1e-9, "buyout total paid identity");

  /* ---------------- horizons longer than the lease ---------------- */

  var long = C.compute(base({ horizonMonths: 60, lease: { termMonths: 36 } }));
  ok(long.lease.cycles === 2, "60 months spans two 36-month leases, got " + long.lease.cycles);
  close(long.lease.upfrontTotal, 7000, 1e-9, "two amounts due at signing");
  close(long.series.length, 61, 1e-12, "sixty months gives 61 points");

  /* ---------------- metric distance ---------------- */

  var metric = C.compute(base({ milesPerYear: 19312.128, distanceUnit: "km", lease: { milesPerYear: 19312.128 } }));
  close(metric.miles, 12000 * 3, 1e-6, "km per year is converted to miles");
  close(metric.lease.allowedMiles, 36000, 1e-6, "the lease allowance is converted the same way");

  /* ---------------- empty and hostile input ---------------- */

  var empty = C.compute({
    price: NaN, salesTaxPct: undefined, fees: null, horizonMonths: "",
    milesPerYear: "", investReturnPct: undefined, depreciationPct: NaN,
    loan: {}, lease: {}
  });
  ok(isFinite(empty.cash.netCost), "empty input: cash net cost is finite");
  ok(isFinite(empty.loan.netCost), "empty input: loan net cost is finite");
  ok(isFinite(empty.lease.netCost), "empty input: lease net cost is finite");
  ok(isFinite(empty.cash.perMonth), "empty input: per-month figures stay finite");
  ok(empty.warnings.length >= 2, "empty input produces warnings");
  ok(empty.series.length > 1, "empty input still produces a series");

  var noInput = C.compute();
  ok(isFinite(noInput.cash.netCost) && isFinite(noInput.lease.netCost), "compute() with no argument stays finite");

  /* absurd horizon is clamped */
  ok(C.compute(base({ horizonMonths: 9999 })).horizonMonths === 120, "horizon is clamped to 120 months");
  ok(C.compute(base({ horizonMonths: 1 })).horizonMonths === 6, "horizon floor is 6 months");

  return { passed: passed, failed: failed, failures: failures };
}

JSON.stringify(runTests());
