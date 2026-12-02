/*
 * Unit tests for calc.js, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = DebtCalc;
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

  /* ---------------- the example debts ---------------- */

  var r = C.compute({});
  near("example: total balance", r.totalBalance, 35400, 0.01);
  near("example: minimums", r.totalMinimum, 700, 0.01);
  near("example: budget", r.budget, 900, 0.01);
  near("example: weighted APR", r.weightedApr, 12.23, 0.01);
  ok("example: avalanche clears in 48 months", r.avalanche.months === 48, r.avalanche.months);
  ok("example: snowball clears in 48 months", r.snowball.months === 48, r.snowball.months);
  near("example: avalanche interest", r.avalanche.totalInterest, 7445, 1);
  near("example: snowball interest", r.snowball.totalInterest, 7707, 1);
  near("example: avalanche saves", r.interestSaved, 262, 1);
  ok("example: avalanche is cheaper", r.better === "avalanche", r.better);
  ok("example: same payoff month", r.avalanche.months === r.snowball.months);
  ok("example: minimums only never roll over", r.minimum.months === 113, r.minimum.months);
  near("example: minimums interest", r.minimum.totalInterest, 15249, 1);

  near("example: avalanche paid", r.avalanche.totalPaid, 42845, 1);
  near("paid = principal + interest (avalanche)",
    r.avalanche.totalPaid - r.avalanche.totalInterest, 35400, 0.05);
  near("paid = principal + interest (snowball)",
    r.snowball.totalPaid - r.snowball.totalInterest, 35400, 0.05);
  near("paid = principal + interest (minimums)",
    r.minimum.totalPaid - r.minimum.totalInterest, 35400, 0.05);

  /* ---------------- the orders ---------------- */

  var avaOrder = r.avalancheOrder;
  var snowOrder = r.snowballOrder;
  ok("avalanche starts on the highest rate", avaOrder[0] === "Credit card", avaOrder[0]);
  ok("snowball starts on the smallest balance", snowOrder[0] === "Store card", snowOrder[0]);
  ok("avalanche order is by rate",
    avaOrder.join("|") === "Credit card|Store card|Car loan|Student loan", avaOrder.join("|"));
  ok("snowball order is by balance",
    snowOrder.join("|") === "Store card|Credit card|Car loan|Student loan", snowOrder.join("|"));

  var months = r.avalanche.paidOff.map(function (d) { return d.month; });
  ok("payoff months are non-decreasing",
    months.every(function (m, i) { return i === 0 || m >= months[i - 1]; }), months.join(","));
  ok("every debt is recorded as paid", r.avalanche.paidOff.every(function (d) { return d.month !== null; }));

  /* ---------------- single debt ---------------- */

  var one = C.compute({
    debts: [{ name: "A", balance: 1000, apr: 12, minPayment: 100 }],
    extraMonthly: 0
  });
  ok("single debt: 11 months", one.avalanche.months === 11, one.avalanche.months);
  near("single debt: interest", one.avalanche.totalInterest, 58.98, 0.02);
  ok("single debt: the two methods agree", one.samePlan === true, one.samePlan);
  ok("single debt: only one payoff entry", one.avalanche.paidOff.length === 1);

  /* ---------------- rollover against no rollover ---------------- */

  ok("rollover: no extra still beats no rollover",
    C.simulate(C.cleanDebts(C.DEFAULTS.debts), 0, "avalanche").months === 71,
    C.simulate(C.cleanDebts(C.DEFAULTS.debts), 0, "avalanche").months);
  ok("no rollover: the control takes longer",
    one.minimum.months >= one.avalanche.months);
  ok("rollover at zero extra equals the minimums rolled over",
    C.simulate(C.cleanDebts(C.DEFAULTS.debts), 0, "avalanche").months ===
    C.simulate(C.cleanDebts(C.DEFAULTS.debts), 0, "snowball").months);

  /* ---------------- extra payment sensitivity ---------------- */

  var steps = r.extraSteps;
  ok("extra steps: seven rows", steps.length === 7, steps.length);
  ok("extra steps: start at zero", steps[0].extra === 0);
  ok("extra steps: end at a thousand", steps[6].extra === 1000);
  ok("extra steps: more money, fewer months",
    steps[0].avalancheMonths > steps[6].avalancheMonths);
  ok("extra steps: 1000 a month clears in 23", steps[6].avalancheMonths === 23, steps[6].avalancheMonths);
  ok("extra steps: interest falls as the payment rises",
    steps[0].avalancheInterest > steps[6].avalancheInterest);

  /* ---------------- warnings ---------------- */

  var grow = C.compute({
    debts: [{ name: "Card", balance: 1000, apr: 30, minPayment: 10 }],
    extraMonthly: 0
  });
  ok("minimum below interest: warning", grow.warnings.join(" ").indexOf("below its monthly interest") >= 0);
  ok("minimum below interest: never clears", grow.avalanche.months === null, grow.avalanche.months);

  var noExtra = C.compute({ extraMonthly: 0 });
  ok("no extra payment: warning", noExtra.warnings.join(" ").indexOf("no extra payment") >= 0);

  var empty = C.compute({ debts: [{ name: "x", balance: 0, apr: 10, minPayment: 0 }] });
  ok("empty: no debts left", empty.debts.length === 0);
  ok("empty: warning raised", empty.warnings.join(" ").indexOf("at least one debt") >= 0);
  ok("empty: no crash", empty.avalanche.months === 0 || empty.avalanche.months === null);

  var badApr = C.compute({
    debts: [{ name: "Payday", balance: 500, apr: 45, minPayment: 60 }]
  });
  ok("high APR: warning", badApr.warnings.join(" ").indexOf("36%") >= 0);

  /* ---------------- clamping and parsing ---------------- */

  var clamped = C.compute({
    extraMonthly: -50,
    debts: [
      { name: "A", balance: -100, apr: 10, minPayment: 10 },
      { name: "B", balance: 2000, apr: -5, minPayment: 50 }
    ]
  });
  ok("clamp: negative extra becomes zero", clamped.extraMonthly === 0, clamped.extraMonthly);
  ok("clamp: negative balance dropped", clamped.debts.length === 1, clamped.debts.length);
  ok("clamp: negative APR becomes zero", clamped.debts[0].apr === 0, clamped.debts[0].apr);

  var strings = C.compute({
    debts: [{ name: "A", balance: "1000", apr: "12", minPayment: "100" }],
    extraMonthly: "50"
  });
  ok("strings: parsed", strings.debts[0].balance === 1000 && strings.extraMonthly === 50);

  var unnamed = C.compute({ debts: [{ balance: 500, apr: 12, minPayment: 50 }] });
  ok("unnamed: given a default name", unnamed.debts[0].name === "Debt 1", unnamed.debts[0].name);

  /* ---------------- series ---------------- */

  ok("series: starts at the full balance", r.series[0].avalanche === 35400);
  ok("series: ends at zero", r.series[r.series.length - 1].avalanche < 0.01);
  ok("series: length matches the longest plan", r.series.length === r.maxMonth + 1);
  ok("series: every point is finite",
    r.series.every(function (p) { return isFinite(p.avalanche) && isFinite(p.snowball) && isFinite(p.minimum); }));

  /* ---------------- presets ---------------- */

  ok("presets: three", Object.keys(C.PRESETS).length === 3);
  var cards = C.compute({
    debts: C.PRESETS.cards.debts,
    extraMonthly: C.PRESETS.cards.extraMonthly
  });
  ok("card preset: avalanche 44 months", cards.avalanche.months === 44, cards.avalanche.months);
  ok("card preset: snowball 45 months", cards.snowball.months === 45, cards.snowball.months);
  near("card preset: order worth", cards.interestSaved, 1708, 2);

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
