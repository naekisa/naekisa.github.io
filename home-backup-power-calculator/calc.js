/*!
 * Home Battery Backup vs. Gas Generator — cost core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.BackupCalc) and from tests (module.exports).
 *
 * Framework
 *  - An outage is described by the essentials that must keep running and for
 *    how many hours. That load fixes the battery capacity needed and the load
 *    the generator must carry.
 *  - Both options are then annualised: capital spread over the years the
 *    equipment is expected to last, plus fuel (or recharge electricity) and
 *    maintenance for the outage hours you expect in a year.
 *  - Nothing here recommends equipment, wiring or an installation method.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BackupCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var MAX_YEARS = 15; /* calendar life cap, whichever the cycle count says */

  var DEFAULTS = {
    currency: "USD",
    runningWatts: 720,
    extraWatts: 0,
    surgePct: 100,
    hoursPerOutage: 8,
    outagesPerYear: 4,
    dodPct: 90,
    efficiencyPct: 90,
    batteryCostPerKWh: 900,
    batteryCycles: 6000,
    electricityPrice: 0.18,
    genPrice: 1100,
    genInstall: 900,
    galPerHour: 0.6,
    fuelPrice: 3.35,
    maintPerYear: 80,
    genLifeHours: 1000,
    genRatedKW: 7.5
  };

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* ---------- load ---------- */

  function loadProfile(i) {
    var runningW = Math.max(0, toNumber(i.runningWatts)) + Math.max(0, toNumber(i.extraWatts));
    var surgePct = clamp(toNumber(i.surgePct, 100), 0, 400);
    var hours = clamp(toNumber(i.hoursPerOutage, 8), 0, 720);
    return {
      runningW: runningW,
      surgeW: runningW * (1 + surgePct / 100),
      continuousKW: runningW / 1000,
      recommendedKW: (runningW / 1000) * 1.25,
      surgeKW: (runningW * (1 + surgePct / 100)) / 1000,
      energyPerOutageKWh: (runningW / 1000) * hours,
      hoursPerOutage: hours
    };
  }

  /* ---------- main ---------- */

  function compute(input) {
    var i = input || {};
    var warnings = [];
    var load = loadProfile(i);

    var outages = clamp(toNumber(i.outagesPerYear, 4), 0, 200);
    var dod = clamp(toNumber(i.dodPct, 90), 10, 100) / 100;
    var eff = clamp(toNumber(i.efficiencyPct, 90), 50, 100) / 100;
    var costPerKWh = Math.max(0, toNumber(i.batteryCostPerKWh, 900));
    var cycles = clamp(toNumber(i.batteryCycles, 6000), 100, 20000);
    var elecPrice = Math.max(0, toNumber(i.electricityPrice, 0.18));

    var genPrice = Math.max(0, toNumber(i.genPrice, 1100));
    var genInstall = Math.max(0, toNumber(i.genInstall, 900));
    var galPerHour = Math.max(0, toNumber(i.galPerHour, 0.6));
    var fuelPrice = Math.max(0, toNumber(i.fuelPrice, 3.35));
    var maintYear = Math.max(0, toNumber(i.maintPerYear, 80));
    var genLifeHours = clamp(toNumber(i.genLifeHours, 1000), 50, 20000);
    var genRatedKW = clamp(toNumber(i.genRatedKW, 7.5), 0, 100);

    /* ----- battery ----- */
    var installedKWh = load.energyPerOutageKWh > 0
      ? load.energyPerOutageKWh / (dod * eff)
      : 0;
    var batteryCapital = installedKWh * costPerKWh;
    var annualLoadKWh = load.energyPerOutageKWh * outages;
    var rechargePerOutage = (load.energyPerOutageKWh / eff) * elecPrice;
    var batteryVariableYear = rechargePerOutage * outages;
    var cyclesPerOutage = installedKWh > 0 ? load.energyPerOutageKWh / installedKWh : 0;
    var cyclesPerYear = cyclesPerOutage * outages;
    var batteryLifeYears = cyclesPerYear > 0
      ? Math.min(MAX_YEARS, cycles / cyclesPerYear)
      : MAX_YEARS;
    var batteryAnnualCapital = batteryLifeYears > 0 ? batteryCapital / batteryLifeYears : batteryCapital;
    var batteryAnnual = batteryAnnualCapital + batteryVariableYear;
    var batteryTenYear = batteryCapital * (1 + Math.floor(10 / Math.max(batteryLifeYears, 0.1))) +
      batteryVariableYear * 10;

    /* ----- generator ----- */
    var genCapital = genPrice + genInstall;
    var hoursYear = load.hoursPerOutage * outages;
    var fuelPerOutage = load.hoursPerOutage * galPerHour * fuelPrice;
    var fuelYear = fuelPerOutage * outages;
    var genLifeYears = hoursYear > 0 ? Math.min(MAX_YEARS, genLifeHours / hoursYear) : MAX_YEARS;
    var genAnnualCapital = genLifeYears > 0 ? genCapital / genLifeYears : genCapital;
    var genAnnual = genAnnualCapital + fuelYear + maintYear;
    var genTenYear = genCapital * (1 + Math.floor(10 / Math.max(genLifeYears, 0.1))) +
      (fuelYear + maintYear) * 10;

    var annualHours = hoursYear;
    var batteryPerHour = annualHours > 0 ? batteryAnnual / annualHours : null;
    var genPerHour = annualHours > 0 ? genAnnual / annualHours : null;
    var batteryPerKWh = annualLoadKWh > 0 ? batteryAnnual / annualLoadKWh : null;
    var genPerKWh = annualLoadKWh > 0 ? genAnnual / annualLoadKWh : null;

    var cheaper = batteryAnnual <= genAnnual ? "battery" : "generator";
    var annualGap = Math.abs(batteryAnnual - genAnnual);

    /* ----- break-even: annual cost is compared across outage hours ----- */
    var breakEvenHours = null;
    var prev = null;
    for (var h = 1; h <= 400; h += 1) {
      var b = batteryAnnualAt(h, load.runningW / 1000, installedKWh, batteryCapital, eff, cycles, elecPrice);
      var g = genAnnualAt(h, galPerHour, fuelPrice, maintYear, genCapital, genLifeHours);
      if (prev && ((prev.b - prev.g) < 0) !== ((b - g) < 0)) {
        breakEvenHours = h;
        break;
      }
      prev = { b: b, g: g };
    }

    /* ----- chart series: annual cost by outage hours per year ----- */
    var series = [];
    for (var hrs = 0; hrs <= 120; hrs += 4) {
      series.push({
        hours: hrs,
        battery: batteryAnnualAt(hrs, load.runningW / 1000, installedKWh, batteryCapital, eff, cycles, elecPrice),
        generator: genAnnualAt(hrs, galPerHour, fuelPrice, maintYear, genCapital, genLifeHours)
      });
    }

    /* ----- warnings ----- */
    if (load.runningW <= 0) warnings.push("Tick the appliances you need during an outage, or enter their watts, so the load can be sized.");
    if (outages <= 0) warnings.push("With no outages a year, neither option has anything to run. Set at least one outage to compare annual costs.");
    if (load.hoursPerOutage <= 0) warnings.push("The outage length is zero, so the battery would need no capacity at all.");
    if (genRatedKW > 0 && genRatedKW < load.recommendedKW) {
      warnings.push("A " + genRatedKW.toFixed(1) + " kW generator is below the " + load.recommendedKW.toFixed(1) +
        " kW your essentials need with 25% headroom.");
    }
    if (genRatedKW > 0 && genRatedKW < load.surgeKW) {
      warnings.push("Starting motors can draw " + load.surgeKW.toFixed(1) +
        " kW for a moment; a " + genRatedKW.toFixed(1) + " kW generator may stall on that surge.");
    }
    if (load.recommendedKW > 0 && load.recommendedKW > 12) {
      warnings.push("Above roughly 12 kW of continuous load, a permanently installed standby generator or a larger battery system is the usual route; this comparison still prices both by the same method.");
    }

    return {
      runningW: load.runningW,
      surgeW: load.surgeW,
      continuousKW: load.continuousKW,
      recommendedKW: load.recommendedKW,
      surgeKW: load.surgeKW,
      hoursPerOutage: load.hoursPerOutage,
      outagesPerYear: outages,
      annualHours: annualHours,
      energyPerOutageKWh: load.energyPerOutageKWh,
      annualLoadKWh: annualLoadKWh,
      dodPct: dod * 100,
      efficiencyPct: eff * 100,
      battery: {
        installedKWh: installedKWh,
        costPerKWh: costPerKWh,
        capital: batteryCapital,
        lifeYears: batteryLifeYears,
        cyclesPerYear: cyclesPerYear,
        annualCapital: batteryAnnualCapital,
        rechargePerOutage: rechargePerOutage,
        rechargeYear: batteryVariableYear,
        annualCost: batteryAnnual,
        tenYearCost: batteryTenYear,
        perHour: batteryPerHour,
        perKWh: batteryPerKWh
      },
      generator: {
        price: genPrice,
        install: genInstall,
        capital: genCapital,
        ratedKW: genRatedKW,
        hoursPerYear: hoursYear,
        lifeHours: genLifeHours,
        lifeYears: genLifeYears,
        annualCapital: genAnnualCapital,
        fuelPerOutage: fuelPerOutage,
        fuelYear: fuelYear,
        maintenanceYear: maintYear,
        annualCost: genAnnual,
        tenYearCost: genTenYear,
        perHour: genPerHour,
        perKWh: genPerKWh
      },
      cheaper: cheaper,
      annualGap: annualGap,
      breakEvenHours: breakEvenHours,
      series: series,
      warnings: warnings
    };
  }

  /**
   * Annual cost of the chosen battery over a year with `hoursYear` outage hours.
   * The installed capacity is fixed by the outage the user described; only the
   * hours run and the replacement pressure change with the chart position.
   */
  function batteryAnnualAt(hoursYear, runningKW, installedKWh, capital, eff, cycles, elecPrice) {
    if (hoursYear <= 0 || installedKWh <= 0) return 0;
    var annualKWh = runningKW * hoursYear;
    var cyclesPerYear = annualKWh / installedKWh;
    var life = Math.min(MAX_YEARS, cycles / Math.max(cyclesPerYear, 1e-9));
    var annualCapital = capital / Math.max(life, 0.1);
    var recharge = (annualKWh / eff) * elecPrice;
    return annualCapital + recharge;
  }

  /* annual generator cost at a given number of outage hours a year */
  function genAnnualAt(hoursYear, galPerHour, fuelPrice, maintYear, genCapital, genLifeHours) {
    if (hoursYear <= 0) return 0;
    var life = Math.min(MAX_YEARS, genLifeHours / hoursYear);
    return genCapital / Math.max(life, 0.1) + hoursYear * galPerHour * fuelPrice + maintYear;
  }

  return {
    compute: compute,
    loadProfile: loadProfile,
    batteryAnnualAt: batteryAnnualAt,
    genAnnualAt: genAnnualAt,
    DEFAULTS: DEFAULTS,
    MAX_YEARS: MAX_YEARS
  };
});
