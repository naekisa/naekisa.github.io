/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Covers the implied price, year-by-year production and savings, self-consumption
 * caps, battery losses, payback interpolation and the hostile-input cases.
 */

function runTests() {
  var C = SolarCalc;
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
      systemKw: 8,
      yieldPerKw: 1400,
      degradationPct: 0.5,
      installCost: 24000,
      incentivePct: 30,
      monthlyBill: 180,
      monthlyKwh: 900,
      escalationPct: 3.5,
      selfConsumptionPct: 60,
      exportRate: 0.08,
      maintenancePerYear: 150,
      horizonYears: 25,
      battery: { enabled: true, cost: 9000, capacityKwh: 13.5, efficiencyPct: 90, selfConsumptionPct: 85 }
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (k === "battery") {
          Object.keys(overrides[k]).forEach(function (kk) { i.battery[kk] = overrides[k][kk]; });
        } else {
          i[k] = overrides[k];
        }
      });
    }
    return i;
  }

  /* ---------------- implied price ---------------- */

  close(C.impliedRate(180, 900), 0.2, 1e-12, "180 a month for 900 kWh is 0.20 per kWh");
  close(C.impliedRate(180, 0), 0, 1e-12, "no usage means no implied price");
  close(C.impliedRate(0, 900), 0, 1e-12, "no bill means no implied price");
  close(C.impliedRate("120", "800"), 0.15, 1e-12, "string inputs are parsed");

  /* ---------------- payback interpolation ---------------- */

  (function () {
    var flat = [
      { year: 0, cumulative: -1000 },
      { year: 1, cumulative: -500 },
      { year: 2, cumulative: 0 },
      { year: 3, cumulative: 500 }
    ];
    close(C.paybackYear(flat), 2, 1e-12, "exact crossing returns that year");
    var between = [
      { year: 0, cumulative: -1000 },
      { year: 1, cumulative: -250 },
      { year: 2, cumulative: 250 }
    ];
    close(C.paybackYear(between), 1.5, 1e-12, "even split interpolates to 1.5 years");
    var never = [
      { year: 0, cumulative: -1000 },
      { year: 1, cumulative: -900 }
    ];
    ok(C.paybackYear(never) === null, "no crossing returns null");
    ok(C.paybackYear([{ year: 0, cumulative: 100 }]) === null, "a single positive point is not a crossing");
  })();

  /* ---------------- year rows ---------------- */

  (function () {
    var rows = C.yearRows({
      years: 3, systemKw: 10, yieldPerKw: 1000, degradation: 0.1,
      rate0: 0.2, escalation: 0.05, annualKwh: 100000,
      selfShare: 1, exportRate: 0.05
    });
    close(rows[0].production, 10000, 1e-9, "year one production");
    close(rows[1].production, 9000, 1e-9, "10% degradation in year two");
    close(rows[2].rate, 0.2 * 1.05 * 1.05, 1e-12, "price escalates each year");
    close(rows[0].savings, 10000 * 0.2, 1e-9, "everything self-consumed when use is huge");
    close(rows[0].exportKwh, 0, 1e-12, "nothing exported when it is all used");
    close(rows[0].offsetPct, (10000 * 0.2) / (100000 * 0.2) * 100, 1e-9, "offset percentage");
  })();

  (function () {
    var rows = C.yearRows({
      years: 1, systemKw: 20, yieldPerKw: 1000, degradation: 0,
      rate0: 0.2, escalation: 0, annualKwh: 5000,
      selfShare: 0.5, exportRate: 0.05
    });
    close(rows[0].selfKwh, 5000, 1e-9, "self-consumption is capped by the house's use");
    close(rows[0].exportKwh, 15000, 1e-9, "the rest is exported");
    close(rows[0].savings, 5000 * 0.2 + 15000 * 0.05, 1e-9, "savings mix retail and export rates");
  })();

  /* ---------------- the whole model ---------------- */

  var r = C.compute(base());

  close(r.rate0, 0.2, 1e-12, "average price from bill and usage");
  close(r.annualKwh, 10800, 1e-9, "annual use");
  close(r.annualProduction, 11200, 1e-9, "annual production");
  close(r.solarOnly.netCost, 16800, 1e-9, "30% incentive on 24,000");
  close(r.solarOnly.year1.savings, 6720 * 0.2 + 4480 * 0.08, 1e-9, "year-one saving at 60% self-consumption");
  close(r.solarOnly.series[0].cumulative, -16800, 1e-9, "the series starts at minus the net cost");
  close(r.solarOnly.series[25].cumulative, r.solarOnly.lifetimeNet, 1e-9, "the series ends at the lifetime total");
  close(r.solarOnly.lifetimeNet,
    r.solarOnly.totalSavings - 150 * 25 - 16800, 1e-9, "lifetime identity");
  ok(r.solarOnly.paybackYears > 8 && r.solarOnly.paybackYears < 11,
     "payback is around nine to ten years, got " + r.solarOnly.paybackYears);

  /* battery */
  ok(r.withBattery.enabled, "battery is part of the comparison");
  close(r.withBattery.batteryNetCost, 6300, 1e-9, "battery net cost after the same incentive");
  close(r.withBattery.netCost, 16800 + 6300, 1e-9, "total net cost with the battery");
  ok(r.withBattery.selfSharePct === 85, "battery raises self-consumption");
  ok(r.withBattery.year1.savings > r.solarOnly.year1.savings, "the battery adds savings");
  ok(r.withBattery.extraSavingsPerYear > 300 && r.withBattery.extraSavingsPerYear < 900,
     "battery adds a few hundred a year, got " + r.withBattery.extraSavingsPerYear);
  ok(r.withBattery.batteryPaybackYears > 8 && r.withBattery.batteryPaybackYears < 20,
     "battery payback is in a plausible band, got " + r.withBattery.batteryPaybackYears);
  ok(r.withBattery.cyclesPerYear > 100 && r.withBattery.cyclesPerYear < 350,
     "battery cycles per year are plausible, got " + r.withBattery.cyclesPerYear);
  ok(r.betterOption === "battery" && r.lifetimeDifference > 0,
     "over 25 years the battery comes out ahead in the default example");

  /* round-trip losses must reduce the battery's contribution */
  var lossless = C.compute(base({ battery: { efficiencyPct: 100 } }));
  ok(lossless.withBattery.year1.savings > r.withBattery.year1.savings,
     "a lossless battery saves more than a 90% one");

  /* without a battery the comparison collapses to solar */
  var noBattery = C.compute(base({ battery: { enabled: false } }));
  ok(noBattery.withBattery.enabled === false, "battery can be switched off");
  close(noBattery.withBattery.netCost, 16800, 1e-9, "no battery means no battery cost");
  ok(noBattery.betterOption === "solar", "solar alone is the only option without a battery");
  ok(noBattery.withBattery.batteryPaybackYears === null, "no battery means no battery payback");

  /* no incentive */
  var noIncentive = C.compute(base({ incentivePct: 0 }));
  close(noIncentive.solarOnly.netCost, 24000, 1e-9, "no incentive means full price");
  ok(noIncentive.solarOnly.paybackYears > r.solarOnly.paybackYears, "no incentive lengthens payback");

  /* all export, cheap export rate: savings should be small */
  var exportOnly = C.compute(base({ selfConsumptionPct: 0, exportRate: 0.02, battery: { enabled: false } }));
  close(exportOnly.solarOnly.year1.savings, 11200 * 0.02, 1e-9, "all-export savings use the export rate");
  ok(exportOnly.solarOnly.paybackYears === null || exportOnly.solarOnly.paybackYears > 20,
     "export-only at 2 cents does not pay back inside the horizon, got " + exportOnly.solarOnly.paybackYears);

  /* flat electricity prices */
  var flat = C.compute(base({ escalationPct: 0 }));
  close(flat.solarOnly.rows[24].rate, 0.2, 1e-12, "zero escalation keeps the price flat");
  close(flat.solarOnly.rows[24].savings, flat.solarOnly.rows[0].savings * Math.pow(1 - 0.005, 24), 1e-9,
    "with flat prices only degradation reduces the saving");

  /* horizon changes the lifetime total but not year one */
  var shortHorizon = C.compute(base({ horizonYears: 10 }));
  close(shortHorizon.solarOnly.year1.savings, r.solarOnly.year1.savings, 1e-9, "year one does not depend on the horizon");
  ok(shortHorizon.solarOnly.lifetimeNet < r.solarOnly.lifetimeNet, "a shorter horizon leaves less saved");
  ok(shortHorizon.solarOnly.series.length === 11, "ten years gives eleven points");

  /* ---------------- empty and hostile input ---------------- */

  var empty = C.compute({
    systemKw: NaN, yieldPerKw: undefined, degradationPct: null, installCost: "",
    incentivePct: undefined, monthlyBill: null, monthlyKwh: "", escalationPct: NaN,
    selfConsumptionPct: undefined, exportRate: null, battery: {}, horizonYears: ""
  });
  ok(isFinite(empty.solarOnly.netCost), "empty input: net cost is finite");
  ok(isFinite(empty.solarOnly.lifetimeNet), "empty input: lifetime total is finite");
  ok(isFinite(empty.withBattery.netCost), "empty input: battery total is finite");
  ok(empty.warnings.length >= 3, "empty input produces warnings");
  ok(empty.rate0 === 0, "empty input cannot invent a price");

  ok(C.compute().solarOnly.netCost === 0, "compute() with no argument does not throw");
  ok(C.compute(base({ horizonYears: 99 })).horizonYears === 30, "horizon is clamped to 30 years");
  ok(C.compute(base({ horizonYears: 1 })).horizonYears === 5, "horizon floor is 5 years");
  ok(C.compute(base({ incentivePct: 300 })).solarOnly.netCost === 0, "an incentive over 100% is clamped");

  /* every produced number must be finite */
  var bad = [];
  ["solarOnly", "withBattery"].forEach(function (key) {
    var block = r[key];
    Object.keys(block).forEach(function (field) {
      var v = block[field];
      if (typeof v === "number" && !isFinite(v)) bad.push(key + "." + field);
    });
  });
  ok(bad.length === 0, "no infinite values in the result: " + bad.join(", "));

  return { passed: passed, failed: failed, failures: failures };
}

JSON.stringify(runTests());
