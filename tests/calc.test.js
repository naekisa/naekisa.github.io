/*
 * Unit tests for calc.js — runs under QuickJS (see tests/run_tests.py).
 * Verifies conversions, the cost model, TOU blending, charging time, CO2 and payback.
 * Ends with a JSON report so the Python runner can parse it.
 */
function runTests() {
  var C = EVCalc;
  var passed = 0;
  var failed = 0;
  var failures = [];

  function ok(condition, msg) {
    if (condition) { passed += 1; } else { failed += 1; failures.push(msg); }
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

  function baseInput(overrides) {
    var i = {
      distance: { value: 1200, unit: "mi" },
      evEfficiency: { value: 3.5, unit: "mi_per_kwh" },
      gasEfficiency: { value: 28, unit: "mpg" },
      gasPrice: { value: 3.2, unit: "per_gallon" },
      electricity: {
        flatRate: 0.17, touEnabled: false,
        offPeakRate: 0.10, peakRate: 0.32, offPeakShare: 75,
        publicShare: 0, publicRate: 0.45
      },
      battery: { sizeKwh: 75, startSoc: 20, endSoc: 80 },
      charging: { powerKw: 7.7, efficiency: 0.9 },
      co2: { gridKgPerKwh: 0.386 },
      vehiclePremium: 0
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (k === "electricity" || k === "battery" || k === "charging" || k === "co2") {
          Object.keys(overrides[k]).forEach(function (kk) { i[k][kk] = overrides[k][kk]; });
        } else {
          i[k] = overrides[k];
        }
      });
    }
    return i;
  }

  /* ---------------- conversions ---------------- */
  close(C.distanceToMiles(100, "mi"), 100, 1e-12, "distance: 100 mi");
  close(C.distanceToMiles(160.9344, "km"), 100, 1e-12, "distance: 160.9344 km = 100 mi");
  close(C.convert("distance", 100, "mi", "km"), 160.9344, 1e-12, "convert mi→km");
  close(C.convert("distance", C.convert("distance", 123.4, "mi", "km"), "km", "mi"), 123.4, 1e-12, "distance round trip");

  close(C.evEfficiencyToKwhPerMile(4, "mi_per_kwh"), 0.25, 1e-12, "mi/kWh → kWh/mi");
  close(C.evEfficiencyToKwhPerMile(30, "kwh_per_100mi"), 0.30, 1e-12, "kWh/100mi → kWh/mi");
  close(C.evEfficiencyToKwhPerMile(18, "kwh_per_100km"), 0.18 * 1.609344, 1e-12, "kWh/100km → kWh/mi");
  close(C.convert("evEfficiency", 3.5, "mi_per_kwh", "kwh_per_100km"), 17.7522, 1e-4, "3.5 mi/kWh → kWh/100km");
  close(C.convert("evEfficiency", 18, "kwh_per_100km", "mi_per_kwh"), 100 / (18 * 1.609344), 1e-12, "18 kWh/100km → mi/kWh");
  close(C.convert("evEfficiency", C.convert("evEfficiency", 3.7, "mi_per_kwh", "kwh_per_100mi"), "kwh_per_100mi", "mi_per_kwh"), 3.7, 1e-12, "EV efficiency round trip");

  close(C.fuelEfficiencyToMpg(28, "mpg"), 28, 1e-12, "MPG passthrough");
  close(C.fuelEfficiencyToMpg(235.214583 / 28, "l_per_100km"), 28, 1e-6, "L/100km → MPG");
  close(C.convert("gasEfficiency", 28, "mpg", "l_per_100km"), 8.40052, 1e-4, "28 MPG → L/100km");
  close(C.convert("gasEfficiency", C.convert("gasEfficiency", 7.8, "l_per_100km", "mpg"), "mpg", "l_per_100km"), 7.8, 1e-12, "fuel efficiency round trip");

  close(C.gasPriceToPerGallon(0.845, "per_liter"), 0.845 * 3.785411784, 1e-12, "$/L → $/gal");
  close(C.convert("gasPrice", 3.2, "per_gallon", "per_liter"), 3.2 / 3.785411784, 1e-12, "$3.20/gal → $/L");
  close(C.convert("gasPrice", C.convert("gasPrice", 1.75, "per_liter", "per_gallon"), "per_gallon", "per_liter"), 1.75, 1e-12, "gas price round trip");

  /* ---------------- TOU blending ---------------- */
  close(C.blendHomeRate({ flatRate: 0.17, touEnabled: false }), 0.17, 1e-12, "flat rate when TOU off");
  close(C.blendHomeRate({ touEnabled: true, offPeakRate: 0.10, peakRate: 0.32, offPeakShare: 75 }), 0.155, 1e-12, "TOU 75% off-peak blend");
  close(C.blendHomeRate({ touEnabled: true, offPeakRate: 0.10, peakRate: 0.32, offPeakShare: 0 }), 0.32, 1e-12, "TOU 0% off-peak");
  close(C.blendHomeRate({ touEnabled: true, offPeakRate: 0.10, peakRate: 0.32, offPeakShare: 100 }), 0.10, 1e-12, "TOU 100% off-peak");
  close(C.blendHomeRate({ touEnabled: true, offPeakRate: 0.10, peakRate: 0.32, offPeakShare: 250 }), 0.10, 1e-12, "TOU share clamped to 100");

  /* ---------------- main scenario ---------------- */
  var r = C.compute(baseInput());
  close(r.monthlyMiles, 1200, 1e-12, "monthly miles");
  close(r.monthlyKwh, 1200 / 3.5, 1e-12, "monthly kWh");
  close(r.evMonthlyCost, (1200 / 3.5) * 0.17, 1e-12, "EV monthly cost");
  close(r.gallonsPerMonth, 1200 / 28, 1e-12, "gallons per month");
  close(r.gasMonthlyCost, (1200 / 28) * 3.2, 1e-12, "gas monthly cost");
  close(r.monthlySavings, (1200 / 28) * 3.2 - (1200 / 3.5) * 0.17, 1e-12, "monthly savings");
  close(r.annualSavings, r.monthlySavings * 12, 1e-12, "annual savings");
  close(r.fiveYearSavings, r.monthlySavings * 60, 1e-12, "five-year savings");
  close(r.evCostPerMile, ((1200 / 3.5) * 0.17) / 1200, 1e-12, "EV cost per mile");
  close(r.gasCostPerMile, 3.2 / 28, 1e-12, "gas cost per mile");
  close(r.effectiveEvRate, 0.17, 1e-12, "effective EV rate, no public share");
  close(r.co2EvMonthly, (1200 / 3.5) * 0.386, 1e-12, "EV CO2 per month");
  close(r.co2GasMonthly, (1200 / 28) * 8.887, 1e-12, "gas CO2 per month");
  close(r.co2SavedAnnual, ((1200 / 28) * 8.887 - (1200 / 3.5) * 0.386) * 12, 1e-12, "CO2 saved per year");
  ok(r.monthlySavings > 0, "defaults should show EV saving money");
  ok(r.warnings.length === 0, "default scenario has no warnings, got: " + r.warnings.join("; "));
  ok(r.cumulative.length === 61, "61 monthly cumulative points");
  close(r.cumulative[60].savings, r.fiveYearSavings, 1e-12, "cumulative final equals five-year savings");
  close(r.cumulative[0].savings, 0, 1e-12, "cumulative starts at zero");

  /* charging */
  close(r.chargeEnergyKwh, 45, 1e-12, "20→80% of 75 kWh = 45 kWh");
  close(r.wallEnergyKwh, 50, 1e-12, "45 kWh at 90% efficiency = 50 kWh wall");
  close(r.chargeHours, 50 / 7.7, 1e-12, "charge hours at 7.7 kW");
  close(r.milesPerHour, 7.7 * 0.9 * 3.5, 1e-12, "miles added per charging hour");
  close(r.sessionCost, 50 * 0.17, 1e-12, "session cost at effective rate");

  /* ---------------- public charging mix ---------------- */
  var pub = C.compute(baseInput({ electricity: { publicShare: 20, publicRate: 0.45 } }));
  close(pub.effectiveEvRate, 0.17 * 0.8 + 0.45 * 0.2, 1e-12, "blended home/public rate");
  close(pub.evMonthlyCost, (1200 / 3.5) * (0.17 * 0.8 + 0.45 * 0.2), 1e-12, "EV cost with 20% public");
  close(pub.homeKwh + pub.publicKwh, pub.monthlyKwh, 1e-12, "home + public kWh equals total");

  /* ---------------- TOU through compute() ---------------- */
  var tou = C.compute(baseInput({ electricity: { touEnabled: true, offPeakRate: 0.10, peakRate: 0.32, offPeakShare: 75 } }));
  close(tou.homeRate, 0.155, 1e-12, "compute() TOU blended rate");
  close(tou.evMonthlyCost, (1200 / 3.5) * 0.155, 1e-12, "compute() TOU EV cost");

  /* ---------------- metric input equivalence ---------------- */
  var metric = C.compute({
    distance: { value: 1200 * 1.609344, unit: "km" },
    evEfficiency: { value: 100 / (3.5 * 1.609344), unit: "kwh_per_100km" },
    gasEfficiency: { value: 235.214583 / 28, unit: "l_per_100km" },
    gasPrice: { value: 3.2 / 3.785411784, unit: "per_liter" },
    electricity: { flatRate: 0.17 },
    battery: { sizeKwh: 75, startSoc: 20, endSoc: 80 },
    charging: { powerKw: 7.7, efficiency: 0.9 },
    co2: { gridKgPerKwh: 0.386 }
  });
  close(metric.monthlyKwh, r.monthlyKwh, 1e-9, "metric vs US: monthly kWh identical");
  close(metric.evMonthlyCost, r.evMonthlyCost, 1e-9, "metric vs US: EV cost identical");
  close(metric.gasMonthlyCost, r.gasMonthlyCost, 1e-9, "metric vs US: gas cost identical");
  close(metric.monthlySavings, r.monthlySavings, 1e-9, "metric vs US: savings identical");

  /* ---------------- payback ---------------- */
  var pay = C.compute(baseInput({ vehiclePremium: 5000 }));
  close(pay.paybackMonths, 5000 / r.monthlySavings, 1e-12, "payback months");
  ok(C.compute(baseInput({ vehiclePremium: 0 })).paybackMonths === null, "no premium, no payback");
  ok(C.compute(baseInput({ vehiclePremium: 5000, electricity: { flatRate: 1.0 } })).paybackMonths === null,
    "negative savings cannot pay back a premium");

  /* ---------------- negative savings / edge cases ---------------- */
  var expensive = C.compute(baseInput({ electricity: { flatRate: 1.0 } }));
  ok(expensive.monthlySavings < 0, "expensive electricity produces negative savings");
  close(expensive.savingsRatio, expensive.monthlySavings / expensive.gasMonthlyCost, 1e-12, "savings ratio on negative case");

  var idle = C.compute(baseInput({ distance: { value: 0, unit: "mi" } }));
  ok(idle.evCostPerMile === null, "zero distance gives null cost per mile");
  ok(idle.warnings.join(" ").indexOf("distance") !== -1, "zero distance warns");

  var badSoc = C.compute(baseInput({ battery: { startSoc: 80, endSoc: 20 } }));
  ok(badSoc.chargeHours === 0, "reversed SOC gives zero charge energy");
  ok(badSoc.warnings.length > 0, "reversed SOC warns");

  /* empty / garbage values must not produce NaN */
  var empty = C.compute({
    distance: { value: NaN, unit: "mi" },
    evEfficiency: { value: undefined, unit: "mi_per_kwh" },
    gasEfficiency: { value: null, unit: "mpg" },
    gasPrice: { value: "", unit: "per_gallon" },
    electricity: {},
    battery: {},
    charging: {},
    co2: {}
  });
  ok(isFinite(empty.evMonthlyCost) && empty.evMonthlyCost === 0, "empty input: EV cost is a finite zero");
  ok(isFinite(empty.gasMonthlyCost) && empty.gasMonthlyCost === 0, "empty input: gas cost is a finite zero");
  ok(empty.warnings.length >= 3, "empty input produces warnings");

  /* fast charging time sanity */
  var fast = C.compute(baseInput({ charging: { powerKw: 150 } }));
  ok(fast.chargeHours > 0.30 && fast.chargeHours < 0.36, "150 kW adds 50 kWh in ~20 minutes, got " + fast.chargeHours);

  /* level 1 sanity */
  var slow = C.compute(baseInput({ charging: { powerKw: 1.4 } }));
  ok(slow.chargeHours > 35 && slow.chargeHours < 36, "1.4 kW needs ~35.7 h for 45 kWh, got " + slow.chargeHours);

  /* efficiency defaults produce plausible cost per mile */
  ok(r.evCostPerMile > 0.03 && r.evCostPerMile < 0.08, "EV cost per mile is in a plausible range");

  return { passed: passed, failed: failed, failures: failures };
}

JSON.stringify(runTests());
