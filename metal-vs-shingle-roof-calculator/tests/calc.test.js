/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Covers the square and pitch arithmetic, installations inside the horizon,
 * inflation, upkeep, the energy credit, the totals, the break-even year, the
 * holding-period table and hostile input.
 */

function runTests() {
  var C = RoofCalc;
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
      areaSqFt: 2000,
      complexity: "standard",
      tearOffPerSquare: 120,
      costInflationPct: 3.5,
      annualEnergyBill: 2400,
      metalEnergySavingPct: 8,
      energyEscalationPct: 3,
      horizonYears: 30,
      shingle: { costPerSquare: 550, lifeYears: 22, maintenancePerYear: 260 },
      metal: { costPerSquare: 1250, lifeYears: 45, maintenancePerYear: 90 }
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (k === "shingle" || k === "metal") {
          Object.keys(overrides[k]).forEach(function (kk) { i[k][kk] = overrides[k][kk]; });
        } else {
          i[k] = overrides[k];
        }
      });
    }
    return i;
  }

  /* ---------------- helpers ---------------- */

  close(C.escalationSum(0, 10), 10, 1e-12, "no inflation is a plain sum of years");
  close(C.escalationSum(3.5, 30), (Math.pow(1.035, 30) - 1) / 0.035, 1e-12, "escalation sum identity");
  close(C.escalationSum(3.5, 0), 0, 1e-12, "zero years is zero");
  close(C.complexityFactor("simple"), 1.05, 1e-12, "simple gable factor");
  close(C.complexityFactor("complex"), 1.35, 1e-12, "complex roof factor");
  close(C.complexityFactor("nonsense"), 1.15, 1e-12, "an unknown complexity falls back to standard");

  var iy = C.installYears(22, 30);
  ok(iy.length === 2 && iy[0] === 0 && iy[1] === 22, "a 22-year roof over 30 years is installed twice, got " + iy);
  var iy2 = C.installYears(45, 30);
  ok(iy2.length === 1 && iy2[0] === 0, "a 45-year roof over 30 years is installed once");
  var iy3 = C.installYears(10, 40);
  ok(iy3.length === 4 && iy3[3] === 30, "a 10-year roof over 40 years is installed at 0,10,20,30, got " + iy3);

  /* ---------------- defaults ---------------- */

  var r = C.compute(base());

  close(r.horizonYears, 30, 1e-12, "default horizon is 30 years");
  close(r.complexityFactor, 1.15, 1e-12, "default pitch factor");
  close(r.effectiveArea, 2300, 1e-9, "effective area is the footprint times the factor");
  close(r.squares, 23, 1e-9, "2,300 sq ft is 23 squares");

  close(r.shingle.installDetail[0].cost, (550 + 120) * 23, 1e-9, "first shingle installation");
  close(r.shingle.installDetail[0].cost, 15410, 1e-9, "first shingle installation is $15,410");
  close(r.shingle.installDetail[1].cost, 15410 * Math.pow(1.035, 22), 1e-6, "the replacement is inflated to year 22");
  close(r.shingle.installTotal, 15410 + 15410 * Math.pow(1.035, 22), 1e-6, "shingle installation total");
  close(r.shingle.upkeepTotal, 260 * (Math.pow(1.035, 30) - 1) / 0.035, 1e-6, "shingle upkeep is inflated");
  close(r.shingle.energyTotal, 0, 1e-12, "shingles earn no energy credit");
  close(r.shingle.total, r.shingle.installTotal + r.shingle.upkeepTotal, 1e-9, "shingle total identity");
  close(r.shingle.total, 61678.489, 1e-3, "default shingle total is $61,678");
  close(r.shingle.perYear, r.shingle.total / 30, 1e-9, "shingle cost per year");
  close(r.shingle.perSquareFoot, r.shingle.total / 2300, 1e-9, "shingle cost per square foot");
  close(r.shingle.installs, 2, 1e-12, "two shingle installations");
  close(r.shingle.firstReplacementYear, 22, 1e-12, "first shingle replacement in year 22");

  close(r.metal.installTotal, (1250 + 120) * 23, 1e-9, "metal is installed once, at year zero");
  close(r.metal.installs, 1, 1e-12, "one metal installation");
  ok(r.metal.firstReplacementYear === null, "no metal replacement inside 30 years, got " + r.metal.firstReplacementYear);
  close(r.metal.energyYear1, 192, 1e-9, "energy credit is 8% of $2,400");
  close(r.metal.energyTotal, 192 * (Math.pow(1.03, 30) - 1) / 0.03, 1e-6, "energy credit is inflated with energy prices");
  close(r.metal.upkeepTotal, 90 * (Math.pow(1.035, 30) - 1) / 0.035, 1e-6, "metal upkeep is inflated");
  close(r.metal.total, r.metal.installTotal + r.metal.upkeepTotal - r.metal.energyTotal, 1e-9, "metal total identity");
  close(r.metal.total, 27021.561, 1e-3, "default metal total is $27,022");

  ok(r.cheaper === "metal", "metal is cheaper over 30 years, got " + r.cheaper);
  close(r.margin, r.shingle.total - r.metal.total, 1e-9, "margin is the difference");
  ok(r.margin > 34000 && r.margin < 35000, "margin is about $34,657, got " + r.margin);
  ok(r.breakEvenYear === 22, "metal goes ahead in year 22, got " + r.breakEvenYear);
  ok(r.breakEvenWithinHorizon === true, "the break-even is inside the horizon");

  /* ---------------- the series ---------------- */

  close(r.series.length, 31, 1e-12, "thirty years gives thirty-one points");
  close(r.series[0].shingle, 15410, 1e-9, "year zero carries the first shingle installation");
  close(r.series[0].metal, 31510, 1e-9, "year zero carries the metal installation");
  close(r.series[30].shingle, r.shingle.total, 1e-9, "the series ends at the shingle total");
  close(r.series[30].metal, r.metal.total, 1e-9, "the series ends at the metal total");
  ok(r.series[21].metal > r.series[21].shingle, "at year 21 metal is still behind");
  ok(r.series[22].metal <= r.series[22].shingle, "at year 22 metal is level or ahead");
  ok(r.series[5].metal < r.series[5].shingle === false, "at year five metal has not overtaken");

  /* ---------------- holding period ---------------- */

  close(r.horizonsTable.length, C.HORIZONS.length, 1e-12, "one row per holding period");
  var ten = r.horizonsTable.filter(function (h) { return h.years === 10; })[0];
  var twentyFive = r.horizonsTable.filter(function (h) { return h.years === 25; })[0];
  var fifty = r.horizonsTable.filter(function (h) { return h.years === 50; })[0];
  ok(ten.best === "shingle", "over ten years the shingle roof wins, got " + ten.best);
  ok(twentyFive.best === "metal", "over twenty-five years metal wins, got " + twentyFive.best);
  ok(fifty.best === "shingle", "over fifty years metal is replaced too, so shingles win again, got " + fifty.best);
  close(ten.shingle, 18460.162, 1e-3, "ten-year shingle total");
  close(ten.metal, 30364.761, 1e-3, "ten-year metal total");
  close(twentyFive.difference, twentyFive.metal - twentyFive.shingle, 1e-9, "difference is metal minus shingle");

  /* ---------------- effects ---------------- */

  var noSaving = C.compute(base({ metalEnergySavingPct: 0 }));
  close(noSaving.metal.energyTotal, 0, 1e-12, "zero saving means no energy credit");
  ok(noSaving.metal.total > r.metal.total, "removing the energy credit makes metal dearer");
  ok(noSaving.cheaper === "metal", "metal still wins over thirty years without an energy saving");

  var cheapShingle = C.compute(base({ shingle: { costPerSquare: 420 } }));
  ok(cheapShingle.shingle.installTotal < r.shingle.installTotal, "a cheaper shingle square lowers its installation");

  var longMetal = C.compute(base({ metal: { lifeYears: 60 } }));
  ok(longMetal.metal.installs === 1, "a 60-year metal roof is still installed once in thirty years");

  var shortMetal = C.compute(base({ metal: { lifeYears: 10 }, horizonYears: 30 }));
  ok(shortMetal.metal.installs === 3, "a 10-year metal roof over 30 years is installed three times, got " +
     shortMetal.metal.installs);
  ok(shortMetal.metal.installTotal > r.metal.installTotal, "and costs more to install");

  var complex = C.compute(base({ complexity: "complex" }));
  ok(complex.squares > r.squares, "a cut-up roof has more squares");
  ok(complex.shingle.total > r.shingle.total, "and costs more");

  var noInflation = C.compute(base({ costInflationPct: 0 }));
  close(noInflation.shingle.installTotal, 15410 * 2, 1e-9, "no inflation means the second shingle roof costs the same");
  close(noInflation.shingle.upkeepTotal, 260 * 30, 1e-9, "and upkeep is a plain multiple");
  ok(noInflation.shingle.total < r.shingle.total, "inflation raises the shingle total");

  var tearOffFree = C.compute(base({ tearOffPerSquare: 0 }));
  close(tearOffFree.shingle.installDetail[0].cost, 550 * 23, 1e-9, "no tear-off means material and labour only");

  var longHorizon = C.compute(base({ horizonYears: 50 }));
  ok(longHorizon.series.length === 51, "fifty years gives fifty-one points");
  ok(longHorizon.metal.installs === 2, "fifty years needs a second metal roof");

  /* ---------------- break-even edges ---------------- */

  var cheapMetal = C.compute(base({ metal: { costPerSquare: 800 }, shingle: { costPerSquare: 700 } }));
  ok(cheapMetal.breakEvenYear !== null && cheapMetal.breakEvenYear < 10,
     "a metal roof priced near shingles pays back early, got " + cheapMetal.breakEvenYear);

  var dearMetal = C.compute(base({ metal: { costPerSquare: 4000, maintenancePerYear: 400 }, metalEnergySavingPct: 0 }));
  ok(dearMetal.cheaper === "shingle", "an expensive metal roof loses over thirty years, got " + dearMetal.cheaper);
  ok(dearMetal.breakEvenYear === null || dearMetal.breakEvenYear > 30,
     "and pays back only after the holding period, got " + dearMetal.breakEvenYear);

  var neverMetal = C.compute(base({
    metal: { costPerSquare: 20000, lifeYears: 10, maintenancePerYear: 3000 }, metalEnergySavingPct: 0
  }));
  ok(neverMetal.breakEvenYear === null, "a very dear metal roof never catches up in 60 years, got " + neverMetal.breakEvenYear);

  var tie = C.compute(base({
    metal: { costPerSquare: 550, lifeYears: 22, maintenancePerYear: 260 },
    shingle: { costPerSquare: 550, lifeYears: 22, maintenancePerYear: 260 },
    metalEnergySavingPct: 0
  }));
  ok(tie.cheaper === "tie", "identical materials are a tie, got " + tie.cheaper);
  close(tie.margin, 0, 1e-9, "a tie has no margin");

  /* ---------------- empty and hostile input ---------------- */

  var empty = C.compute({});
  ok(isFinite(empty.shingle.total) && isFinite(empty.metal.total), "an empty input falls back to the defaults");
  close(empty.shingle.total, r.shingle.total, 1e-9, "and reproduces the default shingle total");

  var zeroArea = C.compute(base({ areaSqFt: 0 }));
  close(zeroArea.shingle.total, 0, 1e-9, "no area means no installation cost");
  close(zeroArea.metal.total, 0, 1e-9, "and no metal cost either");
  ok(zeroArea.warnings.length >= 1, "zero area warns");

  var noLife = C.compute(base({ shingle: { lifeYears: 0 }, metal: { lifeYears: 0 } }));
  ok(noLife.shingle.installs >= 30, "a zero-year life is clamped to one year, not to infinity, got " +
     noLife.shingle.installs);
  ok(isFinite(noLife.shingle.total) && isFinite(noLife.metal.total), "and the totals stay finite");

  var negative = C.compute(base({ areaSqFt: -500, shingle: { costPerSquare: -100 } }));
  ok(isFinite(negative.shingle.total) && negative.shingle.total >= 0, "negative inputs cannot produce a negative total");

  var wild = C.compute(base({ metalEnergySavingPct: 400, costInflationPct: 40, horizonYears: 999 }));
  ok(wild.metalEnergySavingPct <= 100, "a saving above 100% is clamped");
  ok(wild.horizonYears === 60, "the horizon is clamped to sixty years");
  ok(isFinite(wild.metal.total), "and the total is finite");

  var bad = [];
  [["shingle", r.shingle], ["metal", r.metal]].forEach(function (pair) {
    Object.keys(pair[1]).forEach(function (field) {
      var v = pair[1][field];
      if (typeof v === "number" && !isFinite(v)) bad.push(pair[0] + "." + field);
    });
  });
  ok(bad.length === 0, "no infinite values in the result: " + bad.join(", "));

  return { passed: passed, failed: failed, failures: failures };
}

JSON.stringify(runTests());
