/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Covers the per-mile energy identities, escalation, depreciation, the three
 * totals, the break-even mileage, the mileage table and hostile input.
 */

function runTests() {
  var C = TcoCalc;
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
      annualMiles: 12000,
      horizonYears: 5,
      electricityRate: 0.17,
      gasPrice: 3.4,
      elecEscalationPct: 2.5,
      gasEscalationPct: 3,
      ev: { price: 38000, efficiency: 3.5, chargingLossPct: 10, ownership: 1300, depreciationPct: 15 },
      hybrid: { price: 33000, mpg: 50, ownership: 1400, depreciationPct: 13 },
      gas: { price: 28000, mpg: 32, ownership: 1550, depreciationPct: 12 }
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (k === "ev" || k === "hybrid" || k === "gas") {
          Object.keys(overrides[k]).forEach(function (kk) { i[k][kk] = overrides[k][kk]; });
        } else {
          i[k] = overrides[k];
        }
      });
    }
    return i;
  }

  /* ---------------- per-mile energy ---------------- */

  close(C.fuelCostPerMile(32, 3.4), 0.10625, 1e-12, "32 MPG at $3.40 is 10.6 cents a mile");
  close(C.fuelCostPerMile(50, 3.4), 0.068, 1e-12, "50 MPG at $3.40 is 6.8 cents a mile");
  close(C.fuelCostPerMile(0, 3.4), 0, 1e-12, "zero MPG cannot divide");
  close(C.fuelCostPerMile(32, -3), 0, 1e-12, "a negative price gives no cost");

  close(C.evCostPerMile(3.5, 10, 0.17), 1 / 3.5 / 0.9 * 0.17, 1e-12, "EV cost per mile identity");
  close(C.evCostPerMile(3.5, 10, 0.17), 0.0539683, 1e-6, "3.5 mi/kWh at 10% loss is 5.4 cents a mile");
  close(C.evCostPerMile(3.5, 0, 0.17), 1 / 3.5 * 0.17, 1e-12, "no charging loss means battery kWh only");
  ok(C.evCostPerMile(3.5, 10, 0.17) > C.evCostPerMile(3.5, 0, 0.17), "charging loss raises the cost of a mile");
  close(C.evCostPerMile(0, 10, 0.17), 0, 1e-12, "zero efficiency cannot divide");
  close(C.evKwhPerMile(3.5, 10), 1 / 3.5 / 0.9, 1e-12, "kWh drawn from the wall per mile");

  close(C.escalationSum(0, 5), 5, 1e-12, "no escalation is a plain sum of years");
  close(C.escalationSum(2.5, 5), (Math.pow(1.025, 5) - 1) / 0.025, 1e-12, "escalation sum identity");
  close(C.escalationSum(2.5, 1), 1, 1e-12, "one year is not escalated");

  /* ---------------- defaults ---------------- */

  var r = C.compute(base());

  close(r.horizonYears, 5, 1e-12, "default horizon");
  close(r.annualMiles, 12000, 1e-12, "default mileage");
  close(r.totalMiles, 60000, 1e-12, "total mileage");

  close(r.ev.resaleValue, 38000 * Math.pow(0.85, 5), 1e-12, "EV resale is a declining balance");
  close(r.ev.resaleValue, 16860.8019, 1e-4, "EV resale after five years at 15%");
  close(r.ev.depreciationCost, 38000 - 16860.8019, 1e-6, "EV value lost");
  close(r.ev.energyYear1, 12000 * 0.0539683, 1e-4, "EV energy in year one");
  close(r.ev.ownershipTotal, 6500, 1e-9, "EV upkeep over five years");
  close(r.ev.total, r.ev.depreciationCost + r.ev.energyTotal + r.ev.ownershipTotal, 1e-9, "EV total identity");
  close(r.ev.perYear, r.ev.total / 5, 1e-12, "EV cost per year");
  close(r.ev.perMile, r.ev.total / 60000, 1e-12, "EV cost per mile");

  close(r.hybrid.energyYear1, 12000 * 0.068, 1e-9, "hybrid fuel in year one");
  close(r.gas.energyYear1, 12000 * 0.10625, 1e-9, "gas fuel in year one");
  ok(r.ev.energyYear1 < r.hybrid.energyYear1 && r.hybrid.energyYear1 < r.gas.energyYear1,
     "energy per year ranks EV below hybrid below gas");
  ok(r.gas.resalePct > r.hybrid.resalePct && r.hybrid.resalePct > r.ev.resalePct,
     "the EV loses the largest share of its price");

  close(r.totals.ev, r.ev.total, 1e-12, "totals map matches the EV block");
  ok(r.cheapest === "gas", "the gas car is cheapest on the defaults, got " + r.cheapest);
  ok(r.margin > 100 && r.margin < 200, "and wins by about $140 over the hybrid, got " + r.margin);
  close(r.difference, Math.max(r.totals.ev, r.totals.hybrid, r.totals.gas) -
    Math.min(r.totals.ev, r.totals.hybrid, r.totals.gas), 1e-9, "difference is worst minus best");

  close(r.series.length, 6, 1e-12, "five years gives six points");
  close(r.series[0].ev, 0, 1e-12, "the series starts at zero cost incurred");
  close(r.series[5].ev, r.ev.total, 1e-9, "the series ends at the total");
  ok(r.series[1].ev < r.series[2].ev && r.series[2].ev < r.series[3].ev, "cumulative cost only grows");

  /* ---------------- break-even mileage ---------------- */

  ok(r.breakEvenGas !== null, "with cheaper electric miles the EV has a break-even against gas");
  ok(r.breakEvenGas.annualMiles > 20000 && r.breakEvenGas.annualMiles < 26000,
     "break-even against gas is about 23,770 miles, got " + (r.breakEvenGas && r.breakEvenGas.annualMiles));
  close(r.breakEvenGas.totalMiles, r.breakEvenGas.annualMiles * 5, 1e-9, "break-even total miles");
  ok(r.breakEvenHybrid.annualMiles > r.breakEvenGas.annualMiles,
     "the hybrid is harder to beat than the gas car");

  // at exactly the break-even mileage the EV must equal the gas car
  var atBreak = C.compute(base({ annualMiles: r.breakEvenGas.annualMiles }));
  close(atBreak.totals.ev, atBreak.totals.gas, 1e-6, "at break-even mileage the EV and gas totals match");

  // a higher gas price moves the break-even mileage down
  var dearGas = C.compute(base({ gasPrice: 5 }));
  ok(dearGas.breakEvenGas.annualMiles < r.breakEvenGas.annualMiles,
     "dearer gasoline lowers the break-even mileage");

  // when the EV is no cheaper per mile, there is no break-even at all
  var slowEv = C.compute(base({ ev: { efficiency: 1.5 }, electricityRate: 0.4 }));
  ok(slowEv.breakEvenGas === null, "an EV with dearer miles never breaks even, got " +
     (slowEv.breakEvenGas && slowEv.breakEvenGas.annualMiles));

  // an EV that is already cheaper with no miles has a zero break-even
  var cheapEv = C.compute(base({ ev: { price: 20000, depreciationPct: 10 } }));
  ok(cheapEv.breakEvenGas !== null && cheapEv.breakEvenGas.annualMiles === 0,
     "an EV cheaper at zero miles reports a zero break-even, got " +
     (cheapEv.breakEvenGas && cheapEv.breakEvenGas.annualMiles));

  /* ---------------- mileage table ---------------- */

  close(r.mileageTable.length, C.MILEAGE_POINTS.length, 1e-12, "one row per mileage point");
  var row12k = r.mileageTable.filter(function (m) { return m.annualMiles === 12000; })[0];
  ok(row12k !== undefined, "the table includes 12,000 miles");
  close(row12k.ev, r.ev.total, 1e-6, "the table agrees with the main result at the same mileage");
  close(row12k.gas, r.gas.total, 1e-6, "and for the gas car");
  ok(r.mileageTable[0].best === "gas" && r.mileageTable[r.mileageTable.length - 1].best !== "gas",
     "the winner changes across the mileage range");

  /* ---------------- horizon ---------------- */

  var longRun = C.compute(base({ horizonYears: 10 }));
  ok(longRun.totals.ev < r.totals.ev * 2, "ten years does not double a five-year total (depreciation slows)");
  ok(longRun.breakEvenGas.annualMiles < r.breakEvenGas.annualMiles,
     "a longer horizon lowers the EV's break-even mileage");
  ok(longRun.series.length === 11, "ten years gives eleven points");

  var shortRun = C.compute(base({ horizonYears: 3 }));
  ok(shortRun.ev.ownershipTotal === 3900, "three years of EV upkeep");
  ok(shortRun.series.length === 4, "three years gives four points");
  ok(C.compute(base({ horizonYears: 99 })).horizonYears === 10, "horizon is clamped to ten years");
  ok(C.compute(base({ horizonYears: 0 })).horizonYears === 1, "horizon floor is one year");

  /* ---------------- escalation ---------------- */

  var flat = C.compute(base({ elecEscalationPct: 0, gasEscalationPct: 0 }));
  close(flat.ev.energyTotal, flat.ev.energyYear1 * 5, 1e-9, "no escalation means five identical years");
  close(flat.gas.energyTotal, flat.gas.energyYear1 * 5, 1e-9, "same for gasoline");
  ok(r.ev.energyTotal > flat.ev.energyTotal, "escalation raises the energy total");
  ok(C.compute(base({ gasEscalationPct: 12 })).gas.energyTotal > r.gas.energyTotal,
     "faster gasoline escalation raises the gas total");

  /* ---------------- efficiency and price effects ---------------- */

  var betterEv = C.compute(base({ ev: { efficiency: 4.5 } }));
  ok(betterEv.ev.energyTotal < r.ev.energyTotal, "better mi/kWh lowers EV energy");
  ok(betterEv.breakEvenGas.annualMiles < r.breakEvenGas.annualMiles, "and lowers the break-even mileage");

  var dearHybrid = C.compute(base({ hybrid: { price: 40000 } }));
  ok(dearHybrid.totals.hybrid > r.totals.hybrid, "a dearer hybrid costs more");

  var valueKeeper = C.compute(base({ ev: { depreciationPct: 8 } }));
  ok(valueKeeper.ev.resaleValue > r.ev.resaleValue, "a slower depreciation rate leaves more resale value");
  ok(valueKeeper.totals.ev < r.totals.ev, "and a lower total");

  /* ---------------- ties ---------------- */

  var tie = C.compute(base({
    ev: { price: 60000 },
    hybrid: { price: 28000, mpg: 32, ownership: 1550, depreciationPct: 12 },
    gas: { price: 28000, mpg: 32, ownership: 1550, depreciationPct: 12 }
  }));
  ok(tie.cheapest === "tie", "an identical hybrid and gas car are a tie, got " + tie.cheapest);
  close(tie.margin, 0, 1e-9, "a tie has no margin");

  /* ---------------- empty and hostile input ---------------- */

  var empty = C.compute({});
  ok(isFinite(empty.totals.ev) && isFinite(empty.totals.hybrid) && isFinite(empty.totals.gas),
     "an empty input object falls back to the defaults");
  ok(empty.horizonYears === 5 && empty.annualMiles === 12000, "and keeps the default horizon and mileage");

  var zero = C.compute(base({ annualMiles: 0 }));
  ok(zero.ev.total === zero.ev.depreciationCost + zero.ev.ownershipTotal, "zero miles means no energy cost");
  ok(zero.warnings.length >= 1, "zero miles warns that only fixed costs are compared");

  var badEv = C.compute(base({ ev: { efficiency: 0 } }));
  ok(isFinite(badEv.totals.ev) && badEv.ev.costPerMile === 0, "a zero efficiency does not divide by zero");
  ok(badEv.warnings.length >= 1, "and warns about it");

  var hugeLoss = C.compute(base({ ev: { chargingLossPct: 140 } }));
  ok(hugeLoss.ev.costPerMile === 0, "a loss above 100% is clamped and cannot produce a negative cost");
  ok(isFinite(hugeLoss.totals.ev), "and the total stays finite");

  var noMpg = C.compute(base({ hybrid: { mpg: 0 }, gas: { mpg: 0 } }));
  ok(noMpg.hybrid.energyTotal === 0 && noMpg.gas.energyTotal === 0, "zero MPG produces no fuel cost");
  ok(isFinite(noMpg.totals.hybrid) && isFinite(noMpg.totals.gas), "and no infinity");

  var bad = [];
  ["ev", "hybrid", "gas"].forEach(function (key) {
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
