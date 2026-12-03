/*
 * Unit tests for the window replacement payback core, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = WindowRoiCalc;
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

  /* ---------------- conduction through glass ---------------- */

  var cfg = C.DEFAULTS;
  var old = C.energyModel(cfg, 1.10, 0.76);
  near("area: 12 windows of 18 sq ft", old.area, 216, 0.001);
  near("old glass: heat lost a year", old.heatLossBtu, 28512000, 1);
  near("old glass: therms through a 92% furnace", old.heatUnits, 309.913, 0.01);
  near("old glass: heating bill", old.heatCost, 402.887, 0.01);
  near("old glass: conduction gain in summer", old.conductGainBtu, 7413120, 1);
  near("old glass: solar gain", old.solarGainBtu, 10670400, 1);
  near("old glass: cooling electricity", old.coolKwh, 1264.58, 0.02);
  near("old glass: cooling bill", old.coolCost, 214.98, 0.02);
  near("old glass: total bill", old.totalCost, 617.87, 0.02);

  var fresh = C.energyModel(cfg, 0.28, 0.25);
  near("new glass: heat lost a year", fresh.heatLossBtu, 7257600, 1);
  near("new glass: heating bill", fresh.heatCost, 102.553, 0.01);
  near("new glass: cooling electricity", fresh.coolKwh, 377.41, 0.02);
  near("new glass: total bill", fresh.totalCost, 166.71, 0.02);

  /* ---------------- fuel conversions ---------------- */

  var hp = C.energyModel({ windowCount: 1, areaPerWindow: 100, hdd: 1000, cdd: 0,
    solarFactor: 0, gasPrice: 1.3, propanePrice: 2.6, electricityPrice: 0.17,
    heatFuel: "heatpump", hspf2: 8.5, afue: 92, seer: 14.3 }, 1.0, 0);
  /* 100 sq ft at U 1.0 over 1,000 °F-days = 2.4 MMBtu; HSPF2 8.5 = COP 2.491 */
  near("heat pump: kWh of electricity", hp.heatUnits, 2400000 / (8.5 / 3.412) / 3412, 0.05);
  near("heat pump: bill", hp.heatCost, hp.heatUnits * 0.17, 0.01);

  var res1 = C.energyModel({ windowCount: 1, areaPerWindow: 100, hdd: 1000, cdd: 0,
    solarFactor: 0, gasPrice: 1.3, propanePrice: 2.6, electricityPrice: 0.17,
    heatFuel: "electric", hspf2: 8.5, afue: 92, seer: 14.3 }, 1.0, 0);
  near("resistance heat: kWh of electricity", res1.heatUnits, 2400000 / 3412, 0.001);
  ok("a heat pump needs about 40% of resistance kWh (COP 2.49)",
    Math.abs(hp.heatUnits / res1.heatUnits - 1 / (8.5 / 3.412)) < 0.001,
    hp.heatUnits + " vs " + res1.heatUnits);

  var prop = C.energyModel({ windowCount: 1, areaPerWindow: 100, hdd: 1000, cdd: 0,
    solarFactor: 0, gasPrice: 1.3, propanePrice: 2.6, electricityPrice: 0.17,
    heatFuel: "propane", hspf2: 8.5, afue: 90, seer: 14.3 }, 1.0, 0);
  near("propane: gallons a year", prop.heatUnits, 2400000 / 0.9 / 91500, 0.001);
  near("propane: bill", prop.heatCost, prop.heatUnits * 2.6, 0.01);

  /* ---------------- the default scenario ---------------- */

  var r = C.compute({});
  near("defaults: saving a year", r.annualSavings, 451.15, 0.05);
  near("defaults: heating saving", r.heatingSaved, 300.33, 0.05);
  near("defaults: cooling saving", r.coolingSaved, 150.82, 0.05);
  near("defaults: share of the window bill", r.annualSavingsPct, 73.02, 0.05);
  near("defaults: installed cost", r.grossCost, 13800, 0.01);
  near("defaults: no federal credit any more", r.credit, 0, 0.01);
  near("defaults: net price is the price", r.netCost, 13800, 0.01);
  near("defaults: upgrade premium", r.premiumCost, 3600, 0.01);
  near("defaults: full-price payback in months", r.paybackFullMonths, 273.65, 0.1);
  near("defaults: premium payback in months", r.paybackPremiumMonths, 87.48, 0.1);
  near("defaults: savings at 25 years", r.savedAtHorizon, 15410.38, 1);
  near("defaults: net at 25 years", r.netAtHorizonFull, 1610.38, 1);
  near("defaults: net on the premium at 25 years", r.netAtHorizonPremium, 11810.38, 1);
  near("defaults: CO2 a year", r.co2LbPerYear, 3461.54, 1);
  ok("defaults: no warnings on the example", r.warnings.length === 0, r.warnings.join(" | "));

  /* ---------------- cumulative savings and payback ---------------- */

  near("cumulative: no escalation is linear", C.cumulativeSavings(100, 10, 0), 1000, 1e-9);
  near("cumulative: 2.5% over 25 years", C.cumulativeSavings(451.15, 25, 2.5), 15410.38, 1);
  near("cumulative: one year at 2.5%", C.cumulativeSavings(451.15, 1, 2.5), 451.15, 0.01);
  near("cumulative: nothing saved is nothing",
    C.cumulativeSavings(0, 10, 2.5), 0, 1e-9);

  near("payback: flat prices divide evenly", C.paybackMonths(1200, 1200, 0), 12, 1e-9);
  near("payback: escalation shortens it",
    C.paybackMonths(1200, 1200, 2.5), 11.87, 0.02);
  ok("payback: no saving never repays", C.paybackMonths(1200, 0, 2.5) === null);
  ok("payback: beyond the cap returns null", C.paybackMonths(1200, 10, 2.5, 120) === null);
  ok("payback: nothing to pay back is zero", C.paybackMonths(0, 1200, 2.5) === 0);

  /* ---------------- tables ---------------- */

  ok("table: seven horizons", r.table.length === 7, r.table.length);
  ok("table: the last is 25 years", r.table[6].years === 25);
  ok("table: full price still negative at ten years", r.table[3].full < 0, r.table[3].full);
  ok("table: premium positive at ten years", r.table[3].premium > 0, r.table[3].premium);
  ok("table: savings grow every row",
    r.table[0].saved < r.table[3].saved && r.table[3].saved < r.table[6].saved);

  ok("what if: one row per U-value plus the chosen one", r.whatIf.length === 7, r.whatIf.length);
  ok("what if: marks the current U-factor",
    r.whatIf.filter(function (w) { return w.current; }).length === 1);
  ok("what if: a lower U-factor saves more",
    r.whatIf[0].savings < r.whatIf[r.whatIf.length - 1].savings,
    r.whatIf[0].savings + " vs " + r.whatIf[r.whatIf.length - 1].savings);

  /* ---------------- behaviour and warnings ---------------- */

  var worse = C.compute({ newU: 1.30, newShgc: 0.80 });
  ok("a worse U-factor: warning", worse.warnings.join(" ").indexOf("U-factor") >= 0);
  ok("a worse U-factor: saving falls", worse.annualSavings < r.annualSavings);

  var sameGlass = C.compute({ newU: 1.10, newShgc: 0.76 });
  near("identical glass saves nothing", sameGlass.annualSavings, 0, 0.01);
  ok("identical glass: payback never arrives", sameGlass.paybackFullMonths === null);

  var already = C.compute({ oldU: 0.30, oldShgc: 0.28 });
  ok("already-efficient windows: warning", already.warnings.join(" ").indexOf("high-performance") >= 0);
  ok("already-efficient windows: a smaller saving", already.annualSavings < r.annualSavings);

  var hot = C.compute({ hdd: 0 });
  ok("no heating degree days: warning", hot.warnings.join(" ").indexOf("heating degree days") >= 0);
  ok("no heating degree days: all the saving is cooling",
    Math.abs(hot.heatingSaved) < 0.01 && hot.coolingSaved > 0);

  var credit = C.compute({ incentivePct: 30, incentiveCap: 600 });
  near("a rebate entered: the credit reduces the price", credit.netCost, 13200, 0.01);
  ok("a rebate entered: payback shortens", credit.paybackFullMonths < r.paybackFullMonths);
  var capped = C.compute({ windowCount: 40, incentivePct: 30, incentiveCap: 600 });
  near("many windows: the credit is capped", capped.credit, 600, 0.01);
  ok("many windows: the credit is smaller than 30% of the price",
    capped.credit < capped.grossCost * 0.3);

  var cheapWindows = C.compute({ costPerWindow: 850 });
  near("cheaper windows: no premium", cheapWindows.premiumCost, 0, 0.01);
  ok("cheaper windows: payback from the full price", cheapWindows.paybackPremiumMonths === 0);

  /* ---------------- clamping and bad input ---------------- */

  var wild = C.compute({ windowCount: 500, oldU: 9, newShgc: 3, hdd: 99999, seer: 1 });
  ok("clamp: window count stops at 200", wild.inputs.windowCount === 200, wild.inputs.windowCount);
  ok("clamp: U-factor stops at 2.5", wild.inputs.oldU === 2.5, wild.inputs.oldU);
  ok("clamp: SHGC stops at 1", wild.inputs.newShgc === 1, wild.inputs.newShgc);
  ok("clamp: degree days stop at 20,000", wild.inputs.hdd === 20000, wild.inputs.hdd);
  ok("clamp: SEER stops at 6", wild.inputs.seer === 6, wild.inputs.seer);

  var empty = C.compute({ windowCount: 0 });
  ok("no windows: warning", empty.warnings.join(" ").indexOf("at least one window") >= 0);
  near("no windows: nothing saved", empty.annualSavings, 0, 0.01);

  var junk = C.compute({ windowCount: "12", oldU: "abc" });
  ok("strings: numbers parsed, junk falls back", junk.inputs.oldU === C.DEFAULTS.oldU, junk.inputs.oldU);
  near("strings: the count is parsed", junk.inputs.windowCount, 12, 0.001);

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
