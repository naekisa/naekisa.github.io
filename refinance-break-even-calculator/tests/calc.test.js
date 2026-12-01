/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Covers the payment and balance identities, closing costs paid two ways, the
 * simple and the true break-even, the net result, the break-even rate, the
 * holding table and hostile input.
 */

function runTests() {
  var C = RefiCalc;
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
      balance: 320000,
      currentRatePct: 6.75,
      remainingYears: 25,
      newRatePct: 6.0,
      newTermYears: 30,
      pointsPct: 1.0,
      otherClosingCosts: 3200,
      financeClosingCosts: false,
      holdYears: 5
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) { i[k] = overrides[k]; });
    }
    return i;
  }

  /* ---------------- payment and balance identities ---------------- */

  close(C.payment(320000, 0.0675 / 12, 300), 2210.9169, 1e-4, "6.75% over 25 years on $320,000 is $2,211 a month");
  close(C.payment(320000, 0.06 / 12, 360), 1918.5617, 1e-4, "6.00% over 30 years on $320,000 is $1,919 a month");
  close(C.payment(120000, 0, 240), 500, 1e-9, "at zero interest the payment is the balance over the months");
  close(C.payment(0, 0.06 / 12, 360), 0, 1e-12, "no balance means no payment");
  close(C.balanceAfter(320000, 0.0675 / 12, 300, 0), 320000, 1e-6, "no payments means the whole balance");
  close(C.balanceAfter(320000, 0.0675 / 12, 300, 300), 0, 1e-6, "at the end of the term the balance is zero");
  ok(C.balanceAfter(320000, 0.0675 / 12, 300, 60) < 320000, "the balance falls with payments");
  ok(C.balanceAfter(320000, 0.0675 / 12, 300, 60) > 280000, "but slowly in the first five years, got " +
     C.balanceAfter(320000, 0.0675 / 12, 300, 60));
  close(C.interestAfter(320000, 0.0675 / 12, 300, 0), 0, 1e-9, "no payments means no interest yet");
  close(C.interestAfter(320000, 0.0675 / 12, 300, 60), 103425.861, 1e-3, "interest paid in the first five years");
  close(C.interestAfter(320000, 0.0675 / 12, 300, 300), 2210.9169 * 300 - 320000, 1e-3,
        "over the whole term interest is payments minus principal");

  /* ---------------- defaults ---------------- */

  var r = C.compute(base());

  close(r.oldMonths, 300, 1e-12, "twenty-five years is 300 months");
  close(r.newMonths, 360, 1e-12, "thirty years is 360 months");
  close(r.closingCosts, 320000 * 0.01 + 3200, 1e-9, "closing costs are one point plus fixed fees");
  close(r.closingCosts, 6400, 1e-9, "$6,400 of closing costs");
  close(r.cashAtClosing, 6400, 1e-9, "paid in cash by default");
  close(r.newLoanAmount, 320000, 1e-9, "and the new loan is the same balance");

  close(r.oldPayment, 2210.9169, 1e-4, "current payment");
  close(r.newPayment, 1918.5617, 1e-4, "new payment");
  close(r.monthlySaving, r.oldPayment - r.newPayment, 1e-9, "monthly saving is the difference");
  close(r.monthlySaving, 292.3552, 1e-4, "about $292 a month");
  close(r.annualSaving, r.monthlySaving * 12, 1e-9, "annual saving");

  close(r.oldTotalInterest, 2210.9169 * 300 - 320000, 1e-2, "interest over the remaining 25 years");
  close(r.oldTotalInterest, 343275.06, 1e-1, "$343,275 of interest to come");
  close(r.newTotalInterest, 370682.21, 1e-1, "$370,682 over the new 30 years");
  close(r.lifetimeInterestChange, r.oldTotalInterest - r.newTotalInterest, 1e-9, "full-term interest change");
  ok(r.lifetimeInterestChange < 0, "the 30-year refinance pays more interest in total, got " + r.lifetimeInterestChange);

  close(r.naivePaybackMonths, 6400 / 292.3552, 1e-6, "simple payback is closing costs over the monthly saving");
  close(r.naivePaybackMonths, 21.8912, 1e-4, "about 21.9 months");
  ok(r.trueBreakEvenMonth === 35, "the true break-even is month 35, got " + r.trueBreakEvenMonth);
  ok(r.trueBreakEvenMonth > r.naivePaybackMonths, "the true break-even is later than the simple one");

  close(r.netAtHold, 4138.2184, 1e-3, "after five years the refinance is $4,138 ahead");
  close(r.interestSavedAtHold, 10538.2184, 1e-3, "interest saved by five years is $10,538");
  close(r.netAtHold, r.interestSavedAtHold - r.closingCosts, 1e-6,
        "with cash closing costs, net benefit is interest saved less the cash");
  close(r.paymentsSavedAtHold, r.monthlySaving * 60, 1e-9, "payments saved over sixty months");
  ok(r.netAtHold < r.paymentsSavedAtHold, "the net result is smaller than the payment savings, because the balance is counted");
  close(r.oldAtHold.total, r.oldAtHold.paid + r.oldAtHold.balance, 1e-6, "cost of keeping is paid plus owed");
  close(r.newAtHold.total, r.newAtHold.paid + r.newAtHold.balance, 1e-6, "cost of refinancing is paid plus owed");

  ok(r.breakEvenRatePct !== null, "a break-even rate exists on the defaults");
  close(r.breakEvenRatePct, 6.258, 1e-2, "the break-even rate is about 6.26%");

  /* at exactly the break-even rate the net result is zero */
  var atRate = C.compute(base({ newRatePct: r.breakEvenRatePct }));
  close(atRate.netAtHold, 0, 1e-4, "at the break-even rate the net result is zero");
  var above = C.compute(base({ newRatePct: r.breakEvenRatePct + 0.01 }));
  ok(above.netAtHold < 0, "a slightly higher rate loses money over the hold");
  var below = C.compute(base({ newRatePct: r.breakEvenRatePct - 0.01 }));
  ok(below.netAtHold > 0, "a slightly lower rate makes money over the hold");

  /* ---------------- term and rate effects ---------------- */

  var sameTerm = C.compute(base({ newTermYears: 25 }));
  ok(sameTerm.monthlySaving < r.monthlySaving, "keeping the 25-year term lowers the payment less");
  ok(sameTerm.lifetimeInterestChange > 0, "a same-term refinance at a lower rate saves interest in total");
  ok(sameTerm.netAtHold > r.netAtHold, "and is further ahead after five years");
  ok(sameTerm.trueBreakEvenMonth < r.trueBreakEvenMonth, "and breaks even sooner");

  var noCut = C.compute(base({ newRatePct: 6.75, newTermYears: 25 }));
  close(noCut.monthlySaving, 0, 1e-9, "no rate cut means no payment change on the same term");
  ok(noCut.naivePaybackMonths === null, "no saving means no simple payback, got " + noCut.naivePaybackMonths);
  ok(noCut.warnings.length >= 1, "and it warns that the rate is not lower");
  ok(noCut.netAtHold < 0, "a same-rate refinance with costs is a loss");

  /* ---------------- closing costs paid two ways ---------------- */

  var financed = C.compute(base({ financeClosingCosts: true }));
  close(financed.cashAtClosing, 0, 1e-12, "financing the costs means no cash at closing");
  close(financed.newLoanAmount, 320000 + 6400, 1e-9, "the costs join the balance");
  ok(financed.newPayment > r.newPayment, "and the payment is higher than when they are paid in cash");
  ok(financed.netAtHold < r.netAtHold, "financing costs more over five years than paying cash");
  ok(financed.netAtHold > -6400, "but not by the whole closing cost, because the cash stays in your pocket");

  var noCosts = C.compute(base({ pointsPct: 0, otherClosingCosts: 0 }));
  close(noCosts.closingCosts, 0, 1e-12, "no points and no fees means no closing costs");
  close(noCosts.trueBreakEvenMonth, 1, 1e-12, "with no costs the refinance is ahead from the first month");
  close(noCosts.netAtHold, noCosts.interestSavedAtHold, 1e-6, "and the net result is the interest saved");
  ok(noCosts.warnings.length >= 1, "zero closing costs warn that a real refinance is rarely free");

  /* ---------------- holding period ---------------- */

  close(r.holdMonths, 60, 1e-12, "five years is sixty months");
  var twoYears = C.compute(base({ holdYears: 2 }));
  ok(twoYears.netAtHold < 0, "after two years the refinance is still behind");
  ok(twoYears.trueBreakEvenMonth === r.trueBreakEvenMonth, "the break-even month does not depend on the holding period");

  var longHold = C.compute(base({ holdYears: 30 }));
  close(longHold.holdMonths, 360, 1e-12, "a thirty-year hold is the whole new term");
  ok(longHold.netAtHold < 0, "over the full term the refinance is behind on interest");

  close(r.holdsTable.length, 9, 1e-12, "nine holding periods in the table");
  var row5 = r.holdsTable.filter(function (h) { return h.years === 5; })[0];
  close(row5.net, r.netAtHold, 1e-6, "the table agrees with the main result at five years");
  ok(row5.best === "refinance", "the five-year row favours the refinance");
  var row25 = r.holdsTable.filter(function (h) { return h.years === 25; })[0];
  ok(row25.best === "keep", "the twenty-five-year row favours keeping the loan");
  ok(r.holdsTable[0].years === 2, "the table starts at two years");

  /* ---------------- series ---------------- */

  ok(r.series.length > 10, "the chart series has a reasonable number of points");
  close(r.series[0].month, 0, 1e-12, "the series starts at month zero");
  close(r.series[0].oldCost, 320000, 1e-6, "at month zero the old path costs the balance");
  close(r.series[0].newCost, 326400, 1e-6, "and the new path costs the balance plus the cash at closing");
  close(r.series[r.series.length - 1].month, 360, 1e-12, "the series ends at the longer term");
  ok(r.series[r.series.length - 1].newCost > r.series[r.series.length - 1].oldCost,
     "at the end of the term the refinance has cost more");

  /* ---------------- empty and hostile input ---------------- */

  var empty = C.compute({});
  ok(isFinite(empty.oldPayment) && isFinite(empty.newPayment), "an empty input falls back to the defaults");
  close(empty.netAtHold, r.netAtHold, 1e-6, "and reproduces the default net result");

  var zero = C.compute(base({ balance: 0 }));
  close(zero.oldPayment, 0, 1e-12, "no balance means no payment");
  close(zero.closingCosts, 3200, 1e-9, "fixed closing fees still apply to a zero balance");
  ok(zero.breakEvenRatePct === null, "with no balance there is no break-even rate");
  ok(zero.warnings.length >= 1, "and it warns about the balance");

  var negative = C.compute(base({ balance: -1000, pointsPct: -5, otherClosingCosts: -200 }));
  ok(isFinite(negative.oldPayment) && negative.oldPayment >= 0, "negative inputs cannot produce a negative payment");
  ok(negative.closingCosts >= 0, "or negative closing costs");

  var wild = C.compute(base({ currentRatePct: 90, newRatePct: -5, pointsPct: 50, holdYears: 99 }));
  ok(wild.currentRatePct <= 25, "the current rate is clamped");
  ok(wild.newRatePct >= 0, "the new rate is clamped at zero");
  ok(wild.pointsPct <= 10, "points are clamped");
  ok(wild.holdMonths <= 360, "the hold cannot exceed the longer term");
  ok(isFinite(wild.netAtHold), "and the net result stays finite");

  var noLife = C.compute(base({ remainingYears: 0, newTermYears: 0 }));
  ok(noLife.oldMonths >= 12 && noLife.newMonths >= 60, "terms are clamped to at least a year and five years");

  var bad = [];
  Object.keys(r).forEach(function (key) {
    var v = r[key];
    if (typeof v === "number" && !isFinite(v)) bad.push(key);
  });
  ok(bad.length === 0, "no infinite values in the result: " + bad.join(", "));

  return { passed: passed, failed: failed, failures: failures };
}

JSON.stringify(runTests());
