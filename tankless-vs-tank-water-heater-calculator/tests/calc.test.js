/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Covers the water-heating physics, the fuel conversions, escalation,
 * replacements, the ten- and fifteen-year totals, payback, flow sizing and
 * hostile input.
 */

function runTests() {
  var C = HeaterCalc;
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
      horizonYears: 15,
      household: 3,
      gallonsPerDay: 60,
      incomingTempF: 58,
      targetTempF: 120,
      fuelType: "gas",
      gasRate: 1.2,
      elecRate: 0.17,
      escalationPct: 2.5,
      tank: { price: 1600, lifespan: 10, efficiency: 0.64, maintenance: 50 },
      tankless: { price: 3200, lifespan: 20, efficiency: 0.9, maintenance: 150 }
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (k === "tank" || k === "tankless") {
          Object.keys(overrides[k]).forEach(function (kk) { i[k][kk] = overrides[k][kk]; });
        } else {
          i[k] = overrides[k];
        }
      });
    }
    return i;
  }

  /* ---------------- physics ---------------- */

  close(C.btuPerGallon(1), 8.33, 1e-12, "a gallon raised 1 °F takes 8.33 BTU");
  close(C.btuPerGallon(62), 516.46, 1e-9, "a 62 °F rise takes 516 BTU a gallon");
  close(C.btuPerGallon(-5), 0, 1e-12, "a negative rise needs no heat");

  close(C.btuhForGpm(1, 1), 500, 1e-12, "one GPM through 1 °F is 500 BTU/h");
  close(C.btuhForGpm(2.1, 62), 65100, 1e-9, "2.1 GPM through 62 °F is 65,100 BTU/h");
  close(C.gpmForBtuh(65100, 62), 2.1, 1e-12, "and that inverts to 2.1 GPM");
  close(C.gpmForBtuh(199000, 62), 199000 / (500 * 62), 1e-12, "a 199,000 BTU/h unit at a 62 °F rise");
  close(C.gpmForBtuh(1000, 0), 0, 1e-12, "no temperature rise cannot size a flow");

  close(C.annualFuel(100000, "gas", 1), 1, 1e-12, "1 therm of heat at UEF 1 is 1 therm of gas");
  close(C.annualFuel(100000, "gas", 0.5), 2, 1e-12, "at UEF 0.5 it takes twice the fuel");
  close(C.annualFuel(3412.14, "electric", 1), 1, 1e-9, "3,412 BTU at UEF 1 is one kWh");
  close(C.annualFuel(100000, "gas", 0), 0, 1e-12, "zero efficiency cannot divide");

  close(C.escalationSum(0, 15), 15, 1e-12, "no escalation is a plain sum of years");
  close(C.escalationSum(2.5, 15), (Math.pow(1.025, 15) - 1) / 0.025, 1e-12, "escalation sum identity");

  close(C.unitsOverHorizon(10, 10), 1, 1e-12, "a ten-year tank in a ten-year horizon is bought once");
  close(C.unitsOverHorizon(15, 10), 2, 1e-12, "in fifteen years it is replaced once");
  close(C.unitsOverHorizon(20, 10), 2, 1e-12, "twenty years, two units");
  close(C.unitsOverHorizon(25, 10), 3, 1e-12, "twenty-five years, three units");
  close(C.unitsOverHorizon(15, 20), 1, 1e-12, "a twenty-year tankless unit lasts the horizon");

  /* ---------------- defaults ---------------- */

  var r = C.compute(base());

  close(r.deltaT, 62, 1e-12, "temperature rise");
  close(r.btuPerGallon, 516.46, 1e-9, "BTU a gallon at the default rise");
  close(r.dailyBtu, 60 * 516.46, 1e-9, "daily heat");
  close(r.annualBtu, 60 * 516.46 * 365, 1e-6, "annual heat");
  close(r.annualMmbTU, 11.310474, 1e-6, "11.31 MMBtu a year");
  ok(r.fuelType === "gas", "gas by default");
  ok(r.energyUnit === "therms", "gas is priced in therms");

  close(r.tank.fuelPerYear, r.annualBtu / (100000 * 0.64), 1e-9, "tank therms");
  close(r.tank.fuelPerYear, 176.726, 1e-3, "about 177 therms");
  close(r.tank.energyYear1, 176.726 * 1.2, 1e-3, "about $212 a year");
  close(r.tankless.fuelPerYear, r.annualBtu / (100000 * 0.9), 1e-9, "tankless therms");
  close(r.tankless.energyYear1, 150.806, 1e-3, "about $151 a year");
  close(r.annualEnergySaving, r.tank.energyYear1 - r.tankless.energyYear1, 1e-9, "energy saving identity");
  ok(Math.abs(r.annualEnergySaving - 61.3) < 0.2, "about $61 saved a year, got " + r.annualEnergySaving);

  close(r.tank.units, 2, 1e-12, "the tank is bought twice in fifteen years");
  close(r.tank.equipmentTotal, 3200, 1e-9, "so its equipment cost doubles");
  close(r.tank.replacementTotal, 1600, 1e-9, "one replacement");
  close(r.tankless.units, 1, 1e-12, "the tankless unit is bought once");
  close(r.tankless.replacementTotal, 0, 1e-9, "with no replacement");

  close(r.tank.total, 3200 + r.tank.energyTotal + 750, 1e-9, "tank total identity");
  close(r.tank.total, 7752.85, 0.02, "tank total over fifteen years");
  close(r.tankless.total, 3200 + r.tankless.energyTotal + 2250, 1e-9, "tankless total identity");
  close(r.tankless.total, 8154.25, 0.02, "tankless total over fifteen years");
  close(r.difference, r.tankless.total - r.tank.total, 1e-12, "difference identity");
  ok(r.cheaper === "tank", "the tank wins over fifteen years, got " + r.cheaper);

  close(r.tenYear.tank, 4475.92, 0.05, "ten-year tank total");
  close(r.tenYear.tankless, 6389.54, 0.05, "ten-year tankless total");
  ok(r.tenYear.cheaper === "tank", "the tank wins over ten years too");
  ok(r.tenYear.tank < r.fifteenYear.tank, "the fifteen-year total is higher than the ten-year");
  close(r.fifteenYear.tank, r.tank.total, 1e-9, "the fifteen-year figure matches the horizon total");

  /* payback on the default numbers: the descaling costs more than the gas saved */
  ok(r.upfrontPremium === 1600, "the tankless premium is the install difference");
  ok(r.annualSaving < 0, "after descaling the tankless costs more to run, got " + r.annualSaving);
  ok(r.paybackYears === null, "so there is no payback, got " + r.paybackYears);
  ok(r.requiredSaving > r.annualEnergySaving,
     "and the saving needed is above the saving available, got " + r.requiredSaving);

  /* ---------------- a case that does pay back ---------------- */

  var heavy = C.compute(base({
    gallonsPerDay: 100,
    gasRate: 1.6,
    tank: { price: 1800, efficiency: 0.6 },
    tankless: { price: 2600, efficiency: 0.96, maintenance: 60 }
  }));
  ok(heavy.cheaper === "tankless", "a big household with dear gas favours the tankless");
  ok(heavy.paybackYears !== null && heavy.paybackYears > 3 && heavy.paybackYears < 6,
     "and pays back in about four years, got " + heavy.paybackYears);
  ok(heavy.difference < 0, "and is ahead over the horizon");

  // a dearer tankless premium pushes the payback later
  var dear = C.compute(base({
    gallonsPerDay: 100, gasRate: 1.6,
    tank: { price: 1800, efficiency: 0.6 },
    tankless: { price: 5000, efficiency: 0.96, maintenance: 60 }
  }));
  ok(dear.paybackYears === null || dear.paybackYears > heavy.paybackYears,
     "a dearer tankless unit takes longer to pay back");

  // a tankless unit that costs no more to install has nothing to pay back
  var level = C.compute(base({ tankless: { price: 1600 } }));
  ok(level.paybackYears === 0, "no instalment premium means no payback period, got " + level.paybackYears);

  /* ---------------- electric operation ---------------- */

  var elec = C.compute(base({
    fuelType: "electric",
    tank: { efficiency: 0.95 },
    tankless: { efficiency: 0.99 }
  }));
  ok(elec.fuelType === "electric" && elec.energyUnit === "kWh", "electric is priced in kWh");
  close(elec.tank.fuelPerYear, elec.annualBtu / (3412.14 * 0.95), 1e-9, "electric tank kWh");
  close(elec.tank.energyYear1, elec.tank.fuelPerYear * 0.17, 1e-9, "priced at the electric rate");
  ok(elec.annualEnergySaving < r.annualEnergySaving,
     "an electric tankless saves less energy than a gas one at these efficiencies");

  /* ---------------- temperatures and volume ---------------- */

  var cold = C.compute(base({ incomingTempF: 40 }));
  ok(cold.deltaT > r.deltaT, "colder incoming water means a bigger rise");
  ok(cold.annualBtu > r.annualBtu, "and more energy");
  ok(cold.peakGpm === r.peakGpm, "the flow estimate depends on gallons, not temperature");
  ok(cold.requiredBtuh > r.requiredBtuh, "but the input needed rises with ΔT");

  var big = C.compute(base({ gallonsPerDay: 120 }));
  close(big.annualBtu, r.annualBtu * 2, 1e-9, "twice the water is twice the heat");
  close(big.peakGpm, r.peakGpm * 2, 1e-12, "and twice the peak flow");

  /* ---------------- flow sizing ---------------- */

  close(r.peakGpm, 60 * C.PEAK_HOUR_SHARE / C.PEAK_RUN_MINUTES, 1e-12, "peak flow identity");
  close(r.peakGpm, 2.1, 1e-9, "60 gallons a day implies about 2.1 GPM");
  close(r.requiredBtuh, 65100, 1e-6, "which needs 65,100 BTU/h");
  close(r.requiredKw, 65100 / 3412.14, 1e-9, "and 19 kW if electric");
  ok(r.maxGpmGas > r.peakGpm, "a 199,000 BTU/h gas unit covers this draw");
  ok(r.maxGpmElectric < r.requiredKw, "a 24 kW electric unit does not cover it as a single unit");

  /* ---------------- horizon ---------------- */

  var ten = C.compute(base({ horizonYears: 10 }));
  ok(ten.tank.units === 1, "no replacement inside a ten-year horizon for a ten-year tank");
  ok(ten.series.length === 11, "ten years gives eleven points");
  ok(C.compute(base({ horizonYears: 99 })).horizonYears === 25, "the horizon is clamped to 25 years");
  ok(C.compute(base({ horizonYears: 1 })).horizonYears === 5, "the horizon floor is five years");

  var flat = C.compute(base({ escalationPct: 0 }));
  close(flat.tank.energyTotal, flat.tank.energyYear1 * 15, 1e-9, "no escalation means fifteen flat years");
  ok(r.tank.energyTotal > flat.tank.energyTotal, "escalation raises the energy total");

  /* ---------------- warnings ---------------- */

  ok(r.warnings.length === 1, "the defaults raise one warning (the replacement), got " + r.warnings.length);
  var noWater = C.compute(base({ gallonsPerDay: 0 }));
  ok(noWater.annualBtu === 0 && noWater.tank.energyYear1 === 0, "no water means no energy");
  ok(noWater.warnings.length >= 1, "and a warning");
  var backwards = C.compute(base({ targetTempF: 90, incomingTempF: 90 }));
  ok(backwards.deltaT === 0, "no rise when the temperatures match");
  ok(backwards.warnings.length >= 1, "which warns instead of dividing by zero");
  ok(isFinite(backwards.requiredBtuh) && backwards.requiredBtuh === 0, "with a finite zero input");
  var oddities = C.compute(base({ tank: { efficiency: 0 }, tankless: { efficiency: 1.4 } }));
  ok(oddities.tank.energyYear1 === 0, "a zero efficiency produces no fuel cost rather than infinity");
  ok(isFinite(oddities.tankless.total), "and the total stays finite");
  ok(oddities.warnings.length >= 2, "unusual efficiencies are called out");

  var household = C.compute(base({ household: 1, gallonsPerDay: 60 }));
  ok(household.warnings.join(" ").indexOf("40 gallons a person") !== -1, "an implausible use per person is flagged");

  /* ---------------- empty input ---------------- */

  var empty = C.compute({});
  ok(isFinite(empty.tank.total) && isFinite(empty.tankless.total), "an empty input falls back to the defaults");
  close(empty.tank.total, r.tank.total, 1e-9, "and produces the default totals");

  var bad = [];
  ["tank", "tankless"].forEach(function (key) {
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
