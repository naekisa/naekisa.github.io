/*
 * Unit tests for calc.js, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = RentBuyCalc;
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

  near("pmt: 378k at 6.5% for 30 years", C.pmt(378000, 0.065 / 12, 360), 2389.22, 0.02);
  near("pmt: zero rate divides evenly", C.pmt(378000, 0, 360), 1050, 0.0001);
  ok("pmt: no principal gives nothing", C.pmt(0, 0.005, 360) === 0);
  ok("pmt: no months gives nothing", C.pmt(1000, 0.005, 0) === 0);

  var pay = C.pmt(378000, 0.065 / 12, 360);
  near("balanceAfter: 120 payments", C.balanceAfter(378000, 0.065 / 12, 120, pay), 320453.76, 0.5);
  near("balanceAfter: full term is zero", C.balanceAfter(378000, 0.065 / 12, 360, pay), 0, 0.5);
  ok("balanceAfter: never goes negative", C.balanceAfter(1000, 0.01, 500, 100) === 0);

  /* ---------------- the default scenario ---------------- */

  var r = C.compute({});
  near("defaults: cash to close", r.cashToClose, 52500, 0.5);
  near("defaults: down payment", r.downPayment, 42000, 0.5);
  near("defaults: payment", r.payment, 2389.22, 0.02);
  near("defaults: month-one owning cost", r.monthlyOwner, 3276.03, 0.1);
  near("defaults: month-one renting cost", r.monthlyRent, 2115, 0.001);
  near("defaults: home value after 10 years", r.homeValue, 564444.88, 1);
  near("defaults: loan balance after 10 years", r.balance, 320453.76, 0.5);
  near("defaults: net sale", r.saleNet, 210124.43, 1);
  near("defaults: renter portfolio", r.portfolio, 240453.47, 1);
  near("defaults: difference", r.difference, -30329.04, 1);
  ok("defaults: renting is ahead", r.better === "rent", r.better);
  ok("defaults: break-even is 195 months", r.breakEvenMonth === 195, r.breakEvenMonth);
  ok("defaults: break-even is outside a 10-year stay", r.breakEvenWithinHorizon === false);
  near("defaults: interest paid", r.interestTotal, 229159.81, 1);

  var table = r.horizonsTable;
  ok("horizons: nine rows", table.length === 9, table.length);
  ok("horizons: last row is 30 years", table[8].years === 30);
  ok("horizons: buying wins at 30 years", table[8].better === "buy");
  ok("horizons: renting wins at 3 years", table[2].better === "rent");
  ok("horizons: the gap widens then narrows",
    table[0].difference < 0 && table[2].difference < table[0].difference &&
    table[6].difference > table[6 - 1].difference);

  ok("series: starts at month zero", r.series[0].month === 0);
  ok("series: ends at the horizon", r.series[r.series.length - 1].month === 120);
  ok("series: buyer wealth only rises with appreciation",
    r.series[120].buy > r.series[0].buy);

  /* ---------------- paths are symmetric ---------------- */

  var flat = C.compute({
    price: 100000, downPct: 100, closingPct: 0, taxPct: 0, maintenancePct: 0,
    maintenance: 0, maintPct: 0, insurancePerYear: 0, hoaPerMonth: 0,
    appreciationPct: 0, sellPct: 0, rentPerMonth: 0, rentersInsurancePerMonth: 0,
    rentGrowthPct: 0, investPct: 0, horizonYears: 1
  });
  near("all-cash, no costs, no rent: both paths level", flat.difference, 0, 0.5);
  ok("all-cash, no costs, no rent: a tie", flat.better === "tie", flat.better);

  var borrow = C.compute({
    price: 100000, downPct: 20, ratePct: 6, termYears: 30, closingPct: 0,
    taxPct: 0, maintPct: 0, insurancePerYear: 0, hoaPerMonth: 0,
    appreciationPct: 0, sellPct: 0, rentPerMonth: 0, rentersInsurancePerMonth: 0,
    rentGrowthPct: 0, investPct: 0, horizonYears: 1
  });
  var yearInterest = borrow.interestTotal;
  near("free rent against a mortgage: renting wins by the interest", borrow.difference, -yearInterest, 0.5);
  ok("free rent against a mortgage: renting ahead", borrow.better === "rent", borrow.better);

  /* ---------------- sensitivity ---------------- */

  var appr5 = C.compute({ appreciationPct: 5 });
  ok("5% appreciation: buying wins at 10 years", appr5.better === "buy", appr5.better);
  near("5% appreciation: difference", appr5.difference, 69057, 5);

  var inv7 = C.compute({ investPct: 7 });
  ok("7% return: buying never catches up in 30 years", inv7.breakEvenMonth === null, inv7.breakEvenMonth);

  var cheapRate = C.compute({ ratePct: 5 });
  near("5% rate: payment", cheapRate.payment, 2029.19, 0.05);
  ok("5% rate: buying wins at 10 years", cheapRate.better === "buy", cheapRate.better);

  var noMaint = C.compute({ maintPct: 0 });
  ok("no maintenance: warning raised", noMaint.warnings.join(" ").indexOf("Maintenance") >= 0);

  var lowDown = C.compute({ downPct: 5 });
  ok("5% down: mortgage insurance warning", lowDown.warnings.join(" ").indexOf("mortgage insurance") >= 0);

  var hot = C.compute({ appreciationPct: 10 });
  ok("10% appreciation: warning raised", hot.warnings.join(" ").indexOf("appreciation") >= 0);

  /* ---------------- clamping and bad input ---------------- */

  var wild = C.compute({ horizonYears: 99, ratePct: -5, downPct: 150 });
  ok("clamp: horizon to 30 years", wild.horizonYears === 30, wild.horizonYears);
  ok("clamp: rate to zero", wild.inputs.ratePct === 0, wild.inputs.ratePct);
  ok("clamp: down payment to 100", wild.inputs.downPct === 100, wild.inputs.downPct);
  ok("clamp: no loan with 100% down", wild.loan === 0, wild.loan);

  var empty = C.compute({ price: 0, rentPerMonth: 0 });
  ok("empty: price warning", empty.warnings.join(" ").indexOf("home price") >= 0);
  ok("empty: rent warning", empty.warnings.join(" ").indexOf("rent") >= 0);
  ok("empty: no crash with no house", empty.buyerWealth !== undefined);

  var text = C.compute({ price: "420000", downPct: "10", ratePct: "abc" });
  ok("strings: numbers parsed, junk falls back", text.inputs.ratePct === C.DEFAULTS.ratePct, text.inputs.ratePct);

  /* ---------------- the 30-year curve ---------------- */

  var long = C.project(C.DEFAULTS, 30);
  near("30 years: loan is repaid", long.balance, 0, 0.5);
  near("30 years: house value", long.homeValue, 1019450, 5);
  ok("30 years: equity equals the house", Math.abs(long.equity - long.homeValue) < 0.5);

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
