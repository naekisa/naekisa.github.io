/*
 * Unit tests for the home equity loan vs. HELOC core, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = EquityLineCalc;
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

  /* ---------------- payment maths ---------------- */

  near("pmt: 60k at 8.25% for 15 years", C.pmt(60000, 0.0825 / 12, 180), 582.08, 0.02);
  near("pmt: zero rate divides evenly", C.pmt(60000, 0, 180), 333.33, 0.01);
  ok("pmt: no principal gives nothing", C.pmt(0, 0.006875, 180) === 0);
  ok("pmt: no months gives nothing", C.pmt(1000, 0.006875, 0) === 0);

  var pay = C.pmt(60000, 0.0825 / 12, 180);
  near("balanceAfter: 120 payments", C.balanceAfter(60000, 0.0825 / 12, 120, pay), 28538.78, 0.5);
  near("balanceAfter: full term is zero", C.balanceAfter(60000, 0.0825 / 12, 180, pay), 0, 0.5);

  /* ---------------- the default scenario ---------------- */

  var r = C.compute({});
  near("defaults: borrowing room", r.equityAvailable, 145000, 0.5);
  near("defaults: loan-to-value now", r.ltvNow, 56, 0.01);
  near("defaults: combined LTV after", r.cltvAfter, 68, 0.01);
  near("defaults: fixed loan payment", r.hel.payment, 582.08, 0.02);
  near("defaults: fixed loan interest", r.hel.totalInterest, 44775.16, 1);
  near("defaults: fixed loan fees", r.hel.fees, 1200, 0.01);
  near("defaults: line draw payment", r.heloc.drawPayment, 400, 0.01);
  near("defaults: line repayment payment", r.heloc.repayPayment, 501.86, 0.02);
  near("defaults: line total interest", r.heloc.totalInterest, 108447.37, 2);
  near("defaults: loan cost at ten years", r.netHel, 39588.89, 1);
  near("defaults: line cost at ten years", r.netHeloc, 48500, 0.5);
  near("defaults: loan balance at ten years", r.hel.balanceAtHorizon, 28538.78, 0.5);
  ok("defaults: the fixed loan is cheaper", r.cheaper === "hel", r.cheaper);
  near("defaults: the gap", r.margin, 8911.11, 1);
  ok("defaults: the line turns dearer in month 51", r.breakEvenMonth === 51, r.breakEvenMonth);
  ok("defaults: the turning point is inside the horizon", r.breakEvenWithinHorizon === true);

  near("defaults: line paid like the loan clears", r.samePayment.months, 175, 0.5);
  near("defaults: line paid like the loan interest", r.samePayment.interest, 41808.04, 2);
  ok("defaults: that beats the fixed loan's interest",
    r.samePayment.interest < r.hel.totalInterest, r.samePayment.interest);

  var table = r.horizonTable;
  ok("horizons: seven rows", table.length === 7, table.length);
  ok("horizons: the last is 25 years", table[6].years === 25);
  ok("horizons: the line wins at three years", table[0].cheaper === "heloc", table[0].cheaper);
  ok("horizons: the loan wins at five years", table[1].cheaper === "hel", table[1].cheaper);
  near("horizons: line ahead by 705 at three years", table[0].difference, -704.86, 1);
  ok("horizons: the loan's cost stops at its term",
    Math.abs(table[6].hel - table[4].hel) < 0.01, table[6].hel - table[4].hel);

  var shock = r.rateShockTable;
  ok("shocks: four rows", shock.length === 4, shock.length);
  near("shocks: +2 points repayment payment", shock[2].repayPayment, 579.01, 0.02);
  near("shocks: +2 points total interest", shock[2].totalInterest, 138963.12, 3);
  near("shocks: +2 points cost at ten years", shock[2].costAtHorizon, 60500, 0.5);
  ok("shocks: a higher rate shortens the line's cheap months",
    shock[3].breakEvenMonth < shock[0].breakEvenMonth, shock[3].breakEvenMonth);
  ok("shocks: no change matches the main run", Math.abs(shock[0].totalInterest - r.heloc.totalInterest) < 0.01);

  /* ---------------- behaviour ---------------- */

  var drawless = C.compute({ drawYears: 0 });
  ok("no draw period: the line amortizes from month one",
    Math.abs(drawless.heloc.drawPayment - drawless.heloc.repayPayment) < 0.01,
    drawless.heloc.drawPayment + " vs " + drawless.heloc.repayPayment);
  ok("no draw period: warning raised", drawless.warnings.join(" ").indexOf("no draw period") >= 0);
  ok("no draw period: the line costs far less interest",
    drawless.heloc.totalInterest < r.heloc.totalInterest, drawless.heloc.totalInterest);

  var dearer = C.compute({ helRatePct: 10 });
  ok("a higher fixed rate costs more interest", dearer.hel.totalInterest > r.hel.totalInterest);
  ok("a higher fixed rate charges more a month", dearer.hel.payment > r.hel.payment);

  var longer = C.compute({ helTermYears: 30 });
  ok("a longer term lowers the payment", longer.hel.payment < r.hel.payment);
  ok("a longer term raises the interest", longer.hel.totalInterest > r.hel.totalInterest);

  var big = C.compute({ amount: 200000 });
  ok("more than the room available: warning", big.warnings.join(" ").indexOf("borrowing room") >= 0);
  ok("more than the room available: still computes", big.netHel > 0);

  var expensive = C.compute({ helClosingPct: 0, helFlatFee: 0 });
  ok("no closing costs: warning", expensive.warnings.join(" ").indexOf("closing costs") >= 0);

  var shocky = C.compute({ rateChangePts: 2 });
  ok("a rate change entered: warning", shocky.warnings.join(" ").indexOf("whole line schedule") >= 0);

  var broke = C.compute({ amount: 0 });
  ok("nothing borrowed: warning", broke.warnings.join(" ").indexOf("amount you want to borrow") >= 0);
  ok("nothing borrowed: no crash", broke.netHel === broke.netHel);

  var underwater = C.compute({ homeValue: 250000, mortgageBalance: 250000 });
  ok("no equity: warning", underwater.warnings.join(" ").indexOf("no equity") >= 0);
  near("no equity: no borrowing room", underwater.equityAvailable, 0, 0.01);

  /* ---------------- clamping and bad input ---------------- */

  var wild = C.compute({ amount: -5000, helRatePct: 99, helTermYears: 90, drawYears: 40, repayYears: 0 });
  ok("clamp: a negative amount becomes zero", wild.amount === 0, wild.amount);
  ok("clamp: the rate stops at 30", wild.inputs.helRatePct === 30, wild.inputs.helRatePct);
  ok("clamp: the term stops at 30", wild.inputs.helTermYears === 30, wild.inputs.helTermYears);
  ok("clamp: the draw stops at 10", wild.inputs.drawYears === 10, wild.inputs.drawYears);
  ok("clamp: the repayment starts at 1", wild.inputs.repayYears === 1, wild.inputs.repayYears);

  var text = C.compute({ amount: "60000", helRatePct: "abc" });
  ok("strings: numbers parsed, junk falls back", text.inputs.helRatePct === C.DEFAULTS.helRatePct, text.inputs.helRatePct);
  near("strings: the amount is parsed", text.amount, 60000, 0.01);

  /* ---------------- the cost of credit identity ---------------- */

  var hu = C.projectHel(C.DEFAULTS, 180);
  near("fully repaid: cost equals interest plus fees",
    hu.series[180].cost, hu.totalInterest + hu.fees, 0.5);
  near("fully repaid: the balance is zero", hu.series[180].balance, 0, 0.5);

  var line = C.projectHeloc(C.DEFAULTS, 360);
  near("line repaid at 360 months: cost is interest plus fees",
    line.series[360].cost,
    line.totalInterest + C.DEFAULTS.helocClosingFee + C.DEFAULTS.helocAnnualFee * 30, 1);

  var zero = C.compute({ amount: 0 });
  near("nothing borrowed: no cost at all", zero.netHel, 0, 0.01);

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
