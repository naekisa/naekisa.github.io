/*
 * Unit tests for calc.js, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = TermCalc;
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

  /* ---------------- payment formula ---------------- */

  near("payment: 400k at 6.0% over 15 years", C.payment(400000, 6, 180), 3375.43, 0.01);
  near("payment: 400k at 6.6% over 30 years", C.payment(400000, 6.6, 360), 2554.64, 0.01);
  near("payment: zero rate divides evenly", C.payment(120000, 0, 240), 500, 0.001);
  near("payment: 100k at 7.5% over 30 years", C.payment(100000, 7.5, 360), 699.21, 0.02);
  ok("payment: zero principal is zero", C.payment(0, 6, 360) === 0);

  /* a level payment must amortise to exactly zero */
  var p = C.payment(250000, 5.25, 180);
  var bal = 250000;
  for (var m = 0; m < 180; m++) bal = bal * (1 + 0.0525 / 12) - p;
  near("payment: amortises to zero over the term", bal, 0, 0.01);

  /* ---------------- balance path ---------------- */

  var loan = C.amortise(400000, 6.0, 180);
  ok("amortise: series covers every month", loan.series.length === 181, loan.series.length);
  near("amortise: ends at zero", loan.series[180], 0, 0.01);
  near("amortise: total paid", loan.totalPaid, 3375.43 * 180, 0.5);
  near("amortise: total interest = paid − principal", loan.totalInterest, loan.totalPaid - 400000, 0.01);
  near("amortise: half-way balance", C.balanceAfter(400000, 6.0, 180, 90), 244149.04, 1);
  ok("balanceAfter: at the end is zero", C.balanceAfter(400000, 6.0, 180, 180) === 0);

  /* ---------------- annuity ---------------- */

  near("fvAnnuity: 100 a month for 12 at 0%", C.fvAnnuity(100, 0, 12), 1200, 0.001);
  near("fvAnnuity: 100 a month for 12 at 12%", C.fvAnnuity(100, 12, 12), 1268.25, 0.02);
  ok("fvAnnuity: nothing when the deposit is zero", C.fvAnnuity(0, 7, 360) === 0);

  /* ---------------- the example loan ---------------- */

  var r = C.compute({});
  near("example: 15-year payment", r.shortLoan.payment, 3375.43, 0.01);
  near("example: 30-year payment", r.longLoan.payment, 2554.64, 0.01);
  near("example: payment difference", r.diff, 820.79, 0.01);
  near("example: 15-year interest", r.shortLoan.totalInterest, 207576.92, 1);
  near("example: 30-year interest", r.longLoan.totalInterest, 519668.70, 1);
  near("example: interest saved", r.interestSaved, 312091.78, 1);
  near("example: total paid saved", r.totalPaidSaved, 312091.78, 1);
  ok("example: paying the 30-year at the 15-year payment clears it in 193 months",
    r.fasterPay.months === 193, r.fasterPay.months);
  near("example: that path costs 249182 of interest", r.fasterPay.totalInterest, 249181.69, 1);
  near("example: and saves 270487 against the 30-year", r.fasterSaving, 270487.01, 1);
  ok("example: 167 months earlier", r.fasterMonthsSaved === 167, r.fasterMonthsSaved);

  /* ---------------- the break-even return ---------------- */

  near("break-even: about 7.59%", r.breakEven.rate, 7.5932, 0.01);
  ok("break-even: found inside the search range", r.breakEven.state === "found", r.breakEven.state);

  /* at the break-even the two paths must be level */
  var atBE = C.paths(400000, 6.0, 6.6, r.breakEven.rate);
  near("break-even: paths are level there", atBE.gap, 0, 1);

  /* just below it the 15-year wins, just above it the 30-year does */
  ok("break-even: below the rate the 15-year wins", C.paths(400000, 6.0, 6.6, r.breakEven.rate - 0.5).gap < 0);
  ok("break-even: above the rate the 30-year wins", C.paths(400000, 6.0, 6.6, r.breakEven.rate + 0.5).gap > 0);

  /* with the same rate on both loans the break-even return is that rate */
  var sameRate = C.compute({ loan: 400000, rate15: 6.5, rate30: 6.5 });
  near("same rates: break-even equals the mortgage rate", sameRate.breakEven.rate, 6.5, 0.001);
  near("same rates: 15-year interest is lower", sameRate.interestSaved, 282980.65, 5);

  /* a 30-year priced far below the 15-year is already ahead at 0% */
  var inverted = C.compute({ loan: 400000, rate15: 9.0, rate30: 3.0 });
  ok("inverted rates: flagged as unusual", inverted.warnings.some(function (w) { return /unusual/.test(w); }));
  ok("inverted rates: break-even reported at zero",
    inverted.breakEven.state === "ahead-at-zero", inverted.breakEven.state);
  ok("inverted rates: the 30-year side already wins at 0%",
    inverted.scenarios[0].better === "long", inverted.scenarios[0].better);

  /* ---------------- scenarios ---------------- */

  ok("scenarios: eight returns", r.scenarios.length === 8, r.scenarios.length);
  ok("scenarios: 0% favours the 15-year", r.scenarios[0].better === "short", r.scenarios[0].better);
  ok("scenarios: 10% favours the 30-year", r.scenarios[7].better === "long", r.scenarios[7].better);
  near("scenarios: 0% 15-year side is the payment it no longer owes",
    r.scenarios[0].shortSide, 3375.43 * 180, 1);
  near("scenarios: 0% 30-year side is the difference it invested",
    r.scenarios[0].longSide, 820.79 * 360, 1);
  ok("scenarios: every gap is the difference of the two sides",
    r.scenarios.every(function (s) { return Math.abs(s.gap - (s.longSide - s.shortSide)) < 0.01; }));
  ok("scenarios: gaps rise with the return",
    r.scenarios.every(function (s, i) { return i === 0 || s.gap > r.scenarios[i - 1].gap; }));

  /* ---------------- the input the user picks ---------------- */

  var seven = C.compute({ loan: 400000, rate15: 6.0, rate30: 6.6, investReturn: 7 });
  near("7%: 15-year side", seven.shortSide, 1069883.19, 1);
  near("7%: 30-year side", seven.longSide, 1001342.48, 1);
  ok("7%: the 15-year is still ahead", seven.betterAtReturn === "short", seven.betterAtReturn);
  near("7%: by 68541", seven.gap, -68540.71, 1);

  var high = C.compute({ loan: 400000, rate15: 6.0, rate30: 6.6, investReturn: 9 });
  ok("9%: the 30-year plus investing is ahead", high.betterAtReturn === "long", high.betterAtReturn);

  /* ---------------- edge cases ---------------- */

  var strings = C.compute({ loan: "350000", rate15: "5.99", rate30: "6.49", investReturn: "6" });
  ok("strings: parsed into numbers", strings.loan === 350000 && strings.rate15 === 5.99 && strings.investReturn === 6);

  var zero = C.compute({ loan: 0 });
  ok("zero loan: warned", zero.warnings.some(function (w) { return /loan amount/.test(w); }));
  ok("zero loan: payments are zero", zero.shortLoan.payment === 0 && zero.longLoan.payment === 0);

  var decimal = C.compute({ loan: 400000, rate15: 0.06, rate30: 6.6 });
  ok("decimal rate: warned", decimal.warnings.some(function (w) { return /decimal/.test(w); }));

  var jumbo = C.compute({ loan: 900000 });
  ok("jumbo: warned", jumbo.warnings.some(function (w) { return /jumbo|832,750/.test(w); }));

  var big = C.compute({ loan: 10000000 });
  ok("large loan: still finite", isFinite(big.shortLoan.payment) && isFinite(big.longLoan.totalInterest));

  /* ---------------- chart series ---------------- */

  ok("series: 361 points for thirty years", r.series.length === 361, r.series.length);
  near("series: starts at the loan", r.series[0].b30, 400000, 0.01);
  ok("series: the 15-year line is zero after month 180", r.series[181].b15 === 0);
  ok("series: every point is finite", r.series.every(function (p) {
    return isFinite(p.b15) && isFinite(p.b30) && isFinite(p.bfaster);
  }));
  ok("series: the accelerated loan clears before the term", r.series[360].bfaster === 0);

  /* ---------------- presets ---------------- */

  ok("presets: four", Object.keys(C.PRESETS).length === 4);
  var starter = C.compute(C.PRESETS.starter);
  near("starter preset: 300k payment", starter.shortLoan.payment, 2515.39, 1);
  var highrate = C.compute(C.PRESETS.highrate);
  near("high-rate preset: break-even rises with the rate", highrate.breakEven.rate, 9.2387, 0.01);
  ok("high-rate preset: inside the search range", highrate.breakEven.state === "found", highrate.breakEven.state);

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
