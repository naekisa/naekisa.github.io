/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Covers area conversion, HSPF2 to COP, the demand calculation, both running
 * costs, escalation, payback, break-even prices and hostile input.
 */

function runTests() {
  var C = HeatCalc;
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
      homeSize: 2000,
      sizeUnit: "sqft",
      climate: "mixed",
      horizonYears: 15,
      gas: { pricePerTherm: 1.2, afue: 96, installCost: 8000, incentivePct: 0, escalationPct: 3 },
      heatPump: { hspf2: 8.5, electricRate: 0.17, installCost: 14000, incentivePct: 30, escalationPct: 2.5 }
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (k === "gas" || k === "heatPump") {
          Object.keys(overrides[k]).forEach(function (kk) { i[k][kk] = overrides[k][kk]; });
        } else {
          i[k] = overrides[k];
        }
      });
    }
    return i;
  }

  /* ---------------- conversions ---------------- */

  close(C.toSquareFeet(2000, "sqft"), 2000, 1e-12, "square feet pass through");
  close(C.toSquareFeet(185.806, "sqm"), 2000, 1e-2, "185.8 square metres is about 2,000 sq ft");
  close(C.toSquareFeet(-10, "sqft"), 0, 1e-12, "negative area becomes zero");
  close(C.hspf2ToCop(3.412142), 1, 1e-6, "an HSPF2 of 3.412 is a COP of 1");
  close(C.hspf2ToCop(8.5), 2.4911, 1e-4, "8.5 HSPF2 is a seasonal COP of about 2.49");
  close(C.hspf2ToCop(0), 0, 1e-12, "no rating means no COP");
  close(C.climateIntensity("mixed"), 26000, 1e-12, "mixed climate intensity");
  close(C.climateIntensity("nonsense"), 26000, 1e-12, "an unknown climate falls back to mixed");

  /* ---------------- defaults ---------------- */

  var r = C.compute(base());

  close(r.squareFeet, 2000, 1e-9, "floor area");
  close(r.demandBtu, 52000000, 1e-6, "2,000 sq ft at 26,000 BTU is 52 MMBtu");
  close(r.demandMmbTU, 52, 1e-9, "demand in MMBtu");
  close(r.cop, 2.4911, 1e-4, "seasonal COP from HSPF2");
  close(r.gas.thermsPerYear, 52000000 / 0.96 / 100000, 1e-9, "therms for a 96% furnace");
  close(r.gas.year1, r.gas.thermsPerYear * 1.2, 1e-9, "furnace year-one cost");
  close(r.gas.year1, 650, 1e-6, "the furnace costs 650 a year at these prices");
  close(r.heatPump.kwhPerYear, 52000000 / (r.cop * 3412.14), 1e-9, "kWh for the heat pump");
  close(r.heatPump.year1, 1040, 1e-6, "the heat pump costs 1,040 a year at these prices");
  close(r.gas.netInstall, 8000, 1e-9, "furnace installed cost with no incentive");
  close(r.heatPump.netInstall, 9800, 1e-9, "heat pump installed cost after 30%");
  close(r.gas.perMmbTU, 12.5, 1e-6, "furnace cost per MMBtu of heat");
  close(r.heatPump.perMmbTU, 20, 1e-6, "heat pump cost per MMBtu of heat");
  close(r.breakevenElecRate, 650 / r.heatPump.kwhPerYear, 1e-9, "break-even electricity price identity");
  ok(r.breakevenElecRate > 0.1 && r.breakevenElecRate < 0.11,
     "break-even electricity price is about 10.6 cents, got " + r.breakevenElecRate);
  close(r.breakevenGasPrice, 1040 / r.gas.thermsPerYear, 1e-5, "break-even gas price identity");

  /* totals and the series */
  close(r.gas.total, 8000 + r.gas.runningTotal, 1e-9, "furnace total identity");
  close(r.heatPump.total, 9800 + r.heatPump.runningTotal, 1e-9, "heat pump total identity");
  close(r.difference, r.heatPump.total - r.gas.total, 1e-9, "difference identity");
  ok(r.cheaper === "gas", "the gas furnace wins on the defaults");
  ok(r.paybackYears === null, "a system that costs more up front and more to run never pays back");
  close(r.series.length, 16, 1e-12, "fifteen years gives sixteen points");
  close(r.series[0].gas, 8000, 1e-9, "the series starts at the installed cost");
  close(r.series[15].heatPump, r.heatPump.total, 1e-9, "the series ends at the total");
  ok(r.gas.runningTotal > r.gas.year1 * 15, "escalation makes the running total exceed fifteen flat years");

  /* ---------------- a heat pump that does pay back ---------------- */

  var cheapPower = C.compute(base({ heatPump: { electricRate: 0.07 } }));
  ok(cheapPower.cheaper === "heatPump", "cheap electricity makes the heat pump cheaper overall");
  ok(cheapPower.paybackYears !== null, "and gives it a payback year");
  ok(cheapPower.paybackYears > 4 && cheapPower.paybackYears < 10,
     "payback lands within the first decade, got " + cheapPower.paybackYears);
  ok(cheapPower.paybackYears === 0 || cheapPower.heatPump.total < cheapPower.gas.total,
     "a payback is only reported when the heat pump ends ahead");
  close(cheapPower.heatPump.year1, 6118 * 0.07, 2, "cheaper electricity lowers the running cost");

  /* with a much bigger heat pump price the payback must be later or absent */
  var expensive = C.compute(base({ heatPump: { electricRate: 0.07, installCost: 30000 } }));
  ok(expensive.paybackYears === null || expensive.paybackYears > cheapPower.paybackYears,
     "a dearer heat pump takes longer to pay back");

  /* heat pump cheaper to install and cheaper to run: payback is immediate */
  var noUpfront = C.compute(base({ heatPump: { electricRate: 0.07, installCost: 5000, incentivePct: 0 } }));
  ok(noUpfront.paybackYears === 0, "a heat pump that costs no more up front pays back at once, got " + noUpfront.paybackYears);

  /* ---------------- efficiency effects ---------------- */

  var betterHspf = C.compute(base({ heatPump: { hspf2: 10 } }));
  ok(betterHspf.heatPump.year1 < r.heatPump.year1, "a higher HSPF2 lowers running cost");
  close(betterHspf.cop, 10 / 3.412142, 1e-6, "COP follows HSPF2");

  var olderFurnace = C.compute(base({ gas: { afue: 80 } }));
  ok(olderFurnace.gas.year1 > r.gas.year1, "a less efficient furnace costs more to run");
  close(olderFurnace.gas.thermsPerYear, 52000000 / 0.8 / 100000, 1e-9, "AFUE 80 therms");

  /* ---------------- climate and area ---------------- */

  var cold = C.compute(base({ climate: "cold" }));
  ok(cold.demandMmbTU > r.demandMmbTU, "a colder climate needs more heat");
  close(cold.demandBtu, 2000 * 36000, 1e-9, "cold climate demand");

  var big = C.compute(base({ homeSize: 3000 }));
  close(big.demandMmbTU, 78, 1e-9, "3,000 sq ft at 26,000 BTU");
  close(big.gas.year1, r.gas.year1 * 1.5, 1e-6, "running cost scales with the house");

  var metric = C.compute(base({ homeSize: 185.806, sizeUnit: "sqm" }));
  close(metric.squareFeet, 2000, 1e-2, "a metric house is converted to square feet");
  close(metric.demandBtu, r.demandBtu, 1e-6, "and gives the same demand");

  /* ---------------- escalation and horizon ---------------- */

  var flatPrices = C.compute(base({ gas: { escalationPct: 0 }, heatPump: { escalationPct: 0 } }));
  close(flatPrices.gas.rows[14].cost, flatPrices.gas.rows[0].cost, 1e-9, "no escalation keeps the bill flat");
  close(flatPrices.gas.runningTotal, flatPrices.gas.year1 * 15, 1e-6, "fifteen identical years");

  var shortHorizon = C.compute(base({ horizonYears: 10 }));
  ok(shortHorizon.gas.total < r.gas.total, "a shorter horizon costs less in total");
  ok(shortHorizon.series.length === 11, "ten years gives eleven points");

  /* ---------------- incentives ---------------- */

  var noIncentive = C.compute(base({ heatPump: { incentivePct: 0 } }));
  close(noIncentive.heatPump.netInstall, 14000, 1e-9, "no incentive means full price");
  ok(noIncentive.difference > r.difference, "no incentive makes the heat pump look worse");

  /* ---------------- empty and hostile input ---------------- */

  var empty = C.compute({
    homeSize: NaN, sizeUnit: undefined, climate: undefined, horizonYears: "",
    gas: {}, heatPump: {}
  });
  ok(isFinite(empty.gas.total), "empty input: furnace total is finite");
  ok(isFinite(empty.heatPump.total), "empty input: heat pump total is finite");
  ok(isFinite(empty.difference), "empty input: difference is finite");
  ok(empty.warnings.length >= 1 || empty.demandBtu === 0, "empty input is handled without inventing numbers");

  var zeroAfue = C.compute(base({ gas: { afue: 0 } }));
  ok(zeroAfue.afuePct === 40, "an impossible furnace efficiency is clamped to the 40% floor");
  ok(isFinite(zeroAfue.gas.year1), "a 0% furnace does not divide by zero");

  var zeroHspf = C.compute(base({ heatPump: { hspf2: 0 } }));
  ok(zeroHspf.heatPump.kwhPerYear === 0 && isFinite(zeroHspf.heatPump.year1), "a 0 HSPF2 rating does not divide by zero");

  ok(C.compute().gas.total === C.compute().gas.total, "compute() with no argument is stable");
  ok(C.compute(base({ horizonYears: 99 })).horizonYears === 30, "horizon is clamped to 30 years");
  ok(C.compute(base({ horizonYears: 1 })).horizonYears === 5, "horizon floor is 5 years");
  ok(C.compute(base({ gas: { afue: 500 } })).afuePct === 100, "AFUE is clamped to 100%");

  var bad = [];
  ["gas", "heatPump"].forEach(function (key) {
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
