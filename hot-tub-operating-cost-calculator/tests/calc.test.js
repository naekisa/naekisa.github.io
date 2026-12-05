/*
 * Unit tests for calc.js, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = TubCalc;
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

  /* ---------------- the default tub ---------------- */

  var r = C.compute({});
  ok("default: 49 sq ft of surface", r.areaSqft === 49, r.areaSqft);
  ok("default: a 62 °F gap", r.deltaT === 62, r.deltaT);
  near("default: surface loss coefficient of the cover", C.COVER_U.foam.u, 0.35, 1e-9);

  /* the closed-form weekly loss, rebuilt by hand */
  var covered = 0.35 * 49 * 62 * (168 - 5);
  var open = 3.0 * 49 * 62 * 5;
  near("default: covered hours contribute the covered figure", r.coveredBtu, covered * 1.1, 0.01);
  near("default: open hours contribute the open figure", r.openBtu, open * 1.1, 0.01);
  near("default: weekly loss is the sum", r.weeklyBtu, (covered + open) * 1.1, 0.01);
  near("default: the open lid is a fifth of the loss", r.openBtu / r.weeklyBtu, open / (covered + open), 1e-9);

  near("default: heat kWh a month", r.heatMonthlyKwh, r.weeklyBtu / 3412 * 52 / 12, 1e-9);
  near("default: heat cost a month", r.heatMonthlyCost, r.heatMonthlyKwh * 0.17, 1e-9);
  near("default: pump kWh a month", r.pumpMonthlyKwh, 0.06 * 24 * 365 / 12, 1e-9);
  near("default: total kWh a month", r.monthlyKwh, r.heatMonthlyKwh + r.pumpMonthlyKwh, 1e-9);
  near("default: total cost a month", r.monthlyCost, r.monthlyKwh * 0.17, 1e-9);
  near("default: total cost a year", r.annualCost, r.monthlyKwh * 12 * 0.17, 1e-9);
  near("default: a year is twelve months", r.annualCost, r.monthlyCost * 12, 1e-6);
  near("default: a day is the month over 30.4", r.dailyCost, r.monthlyCost / (365 / 12), 1e-9);

  near("default: no cover would cost this much a year", r.noCoverAnnualCost, 3.0 * 49 * 62 * 168 * 1.1 / 3412 * 52 * 0.17, 0.01);
  near("default: the cover is worth the difference", r.coverSaving, r.noCoverAnnualCost - r.heatAnnualCost, 1e-9);
  ok("default: the cover is worth most of the bill", r.coverSavingPct > 0.8 && r.coverSavingPct < 0.9, r.coverSavingPct);

  /* ---------------- heat-up ---------------- */

  near("heat-up: Btu for 350 gallons raised 47 °F", r.heatUpBtu, 350 * 8.33 * 47, 1e-9);
  near("heat-up: kWh at COP 1", r.heatUpKwh, r.heatUpBtu / 3412, 1e-9);
  near("heat-up: hours on a 5.5 kW element", r.heatUpHours, r.heatUpBtu / (5.5 * 3412), 1e-9);
  near("heat-up: dollars", r.heatUpCost, r.heatUpKwh * 0.17, 1e-9);

  /* ---------------- the heater ---------------- */

  var hp = C.compute({ heater: "heatpump" });
  ok("heat pump: COP is the one entered", hp.cop === 3.5, hp.cop);
  near("heat pump: a third of the heat kWh", hp.heatMonthlyKwh, r.heatMonthlyKwh / 3.5, 1e-9);
  near("heat pump: the pump is unchanged", hp.pumpMonthlyKwh, r.pumpMonthlyKwh, 1e-9);
  near("heat pump: resistance would cost", hp.annualCostResistance, r.annualCostResistance, 1e-9);
  near("heat pump: the saving is the difference", hp.heatPumpSaving, hp.annualCostResistance - hp.annualCostHeatPump, 1e-9);
  ok("heat pump: heats from cold faster", hp.heatUpHours < r.heatUpHours / 3, hp.heatUpHours);
  near("heat pump: heat-up costs the COP", hp.heatUpCost, r.heatUpCost / 3.5, 1e-9);

  var cop2 = C.compute({ hpCop: 2 });
  ok("COP 2: costs more than COP 3.5 and less than resistance",
    cop2.annualCostHeatPump > hp.annualCostHeatPump && cop2.annualCostHeatPump < r.annualCostResistance);

  /* ---------------- covers ---------------- */

  ok("covers: three rows", r.coverRows.length === 3, r.coverRows.length);
  ok("covers: foam is the current one", r.coverRows[0].isCurrent);
  ok("covers: the vinyl cover costs more than foam", r.coverRows[1].monthlyCost > r.coverRows[0].monthlyCost);
  ok("covers: no cover costs the most", r.coverRows[2].monthlyCost > r.coverRows[1].monthlyCost);
  near("covers: the vinyl cover is a little over twice the foam", r.coverRows[1].monthlyCost / r.coverRows[0].monthlyCost, (0.8 * 163 + 3 * 5) / (0.35 * 163 + 3 * 5), 1e-9);

  var noCover = C.compute({ cover: "none" });
  near("no cover: matches the no-cover comparison", noCover.heatAnnualCost, r.noCoverAnnualCost, 1e-6);
  near("no cover: nothing left to save", noCover.coverSaving, 0, 1e-9);
  ok("no cover: warned", noCover.warnings.some(function (w) { return /With no cover/.test(w); }));

  /* ---------------- insulation and weather ---------------- */

  var bare = C.compute({ shell: "none" });
  near("bare cabinet: 1.40 as the multiplier", bare.shellFactor, 1.40, 1e-9);
  near("bare cabinet: weekly loss scales", bare.weeklyBtu, r.weeklyBtu * 1.4 / 1.1, 1e-6);
  ok("bare cabinet: costs more", bare.monthlyCost > r.monthlyCost);

  var warm = C.compute({ ambientF: 70 });
  ok("70 °F air: cheaper than 40 °F", warm.monthlyCost < r.monthlyCost, warm.monthlyCost);
  near("70 °F air: the gap is 32 °F", warm.deltaT, 32, 1e-9);
  near("70 °F air: cost scales with the gap", warm.monthlyCost, 0.17 * (warm.heatMonthlyKwh + warm.pumpMonthlyKwh), 1e-9);

  var cold = C.compute({ ambientF: 0 });
  ok("0 °F air: costs more than 40 °F", cold.monthlyCost > r.monthlyCost);

  var same = C.compute({ setpointF: 100, ambientF: 100 });
  near("water and air equal: no standing loss", same.weeklyBtu, 0, 1e-9);
  ok("water and air equal: only the pump bills", Math.abs(same.monthlyCost - same.pumpMonthlyCost) < 1e-9);

  ok("ambient table: six rows", r.ambientRows.length === 6, r.ambientRows.length);
  ok("ambient table: marks the current one", r.ambientRows[1].isCurrent && r.ambientRows[1].ambientF === 40);
  ok("ambient table: colder is dearer",
    r.ambientRows[0].monthlyCost > r.ambientRows[5].monthlyCost);

  /* ---------------- price, pump, volume ---------------- */

  var pricey = C.compute({ pricePerKwh: 0.34 });
  near("double the tariff: double the bill", pricey.monthlyCost, r.monthlyCost * 2, 1e-9);

  var noPump = C.compute({ pumpWatts: 0 });
  near("no pump: heat only", noPump.monthlyCost, r.heatMonthlyCost, 1e-9);

  var bigPump = C.compute({ pumpWatts: 200 });
  near("200 W pump: 146 kWh a month", bigPump.pumpMonthlyKwh, 0.2 * 24 * 365 / 12, 1e-9);
  ok("200 W pump: warned? no", !bigPump.warnings.some(function (w) { return /400 W/.test(w); }));
  var hugePump = C.compute({ pumpWatts: 600 });
  ok("600 W pump: warned", hugePump.warnings.some(function (w) { return /400 W/.test(w); }));

  var bigger = C.compute({ volumeGal: 500, lengthFt: 7, widthFt: 8 });
  ok("bigger tub: more surface, more cost", bigger.areaSqft === 56 && bigger.monthlyCost > r.monthlyCost);
  near("volume only changes the heat-up", bigger.heatUpBtu, 500 * 8.33 * 47, 1e-9);

  var openMore = C.compute({ openHoursPerWeek: 21 });
  ok("21 open hours: a lot dearer", openMore.monthlyCost > r.monthlyCost * 1.4, openMore.monthlyCost);
  ok("21 open hours: the lid is over half the loss", openMore.openBtu / openMore.weeklyBtu > 0.5);

  var alwaysOpen = C.compute({ openHoursPerWeek: 168 });
  near("open all week: matches no cover", alwaysOpen.weeklyBtu, r.noCoverAnnualCost / 52 / 0.17 * 3412 / 1, 1e-6);

  /* ---------------- edge cases ---------------- */

  var strings = C.compute({
    volumeGal: "400", lengthFt: "7", widthFt: "7.5", setpointF: "104", ambientF: "35",
    openHoursPerWeek: "6", pricePerKwh: "0.21", hpCop: "3"
  });
  ok("strings: parsed", strings.areaSqft === 52.5 && strings.deltaT === 69, strings.areaSqft + "/" + strings.deltaT);
  ok("strings: finite", isFinite(strings.monthlyCost) && strings.monthlyCost > 0);

  var hot = C.compute({ setpointF: 107 });
  ok("107 °F: warned about the code limit", hot.warnings.some(function (w) { return /104 °F/.test(w); }));

  var extreme = C.compute({ setpointF: 105, ambientF: 10 });
  ok("a 95 °F gap: warned as real winter", extreme.warnings.some(function (w) { return /80 °F/.test(w); }));

  var coldHp = C.compute({ heater: "heatpump", ambientF: 30 });
  ok("heat pump below 40 °F: warned", coldHp.warnings.some(function (w) { return /COP falls/.test(w); }));

  var tiny = C.compute({ volumeGal: 100 });
  ok("100 gallons: warned as a small tub", tiny.warnings.some(function (w) { return /150 gallons/.test(w); }));

  var cheapPower = C.compute({ pricePerKwh: 0.05 });
  ok("5 cents a kWh: warned", cheapPower.warnings.some(function (w) { return /8 cents/.test(w); }));

  var clamped = C.compute({ volumeGal: 0, lengthFt: 0, widthFt: 0, setpointF: 500, ambientF: -500 });
  ok("nonsense inputs: clamped and finite",
    clamped.volumeGal === 50 && clamped.areaSqft === 1 && clamped.deltaT === 130 && isFinite(clamped.monthlyCost),
    clamped.volumeGal + "/" + clamped.areaSqft + "/" + clamped.deltaT);

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
