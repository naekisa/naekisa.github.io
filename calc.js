/*!
 * EV Charging Cost & Gas vs. Electric Savings Calculator — core math
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.EVCalc) and from tests (module.exports).
 *
 * Unit conventions
 *  - Distance is normalised to miles.
 *  - EV efficiency is normalised to kWh per mile.
 *  - Fuel efficiency is normalised to miles per US gallon (MPG).
 *  - Fuel price is normalised to currency per US gallon.
 *  - All money values are in the caller's currency; the core never assumes one.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.EVCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var KM_PER_MILE = 1.609344;
  var MILES_PER_KM = 1 / KM_PER_MILE;
  var LITERS_PER_GALLON = 3.785411784;
  var MPG_TO_L_PER_100KM = 235.214583; // 100 * 3.785411784 / 1.609344
  var KG_CO2_PER_GALLON_GASOLINE = 8.887; // U.S. EPA, direct combustion of gasoline
  var MONTHS_PER_YEAR = 12;
  var YEARS_IN_HORIZON = 5;

  var DEFAULTS = {
    currency: "USD",
    units: "us",
    distance: { value: 1200, unit: "mi" },
    evEfficiency: { value: 3.5, unit: "mi_per_kwh" },
    gasEfficiency: { value: 28, unit: "mpg" },
    gasPrice: { value: 3.2, unit: "per_gallon" },
    electricity: {
      flatRate: 0.17,
      touEnabled: false,
      offPeakRate: 0.1,
      peakRate: 0.32,
      offPeakShare: 75,
      publicShare: 0,
      publicRate: 0.45
    },
    battery: { sizeKwh: 75, startSoc: 20, endSoc: 80 },
    charging: { powerKw: 7.7, efficiency: 0.9 },
    co2: { gridKgPerKwh: 0.386 },
    vehiclePremium: 0
  };

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* ---------- unit conversion ---------- */

  function distanceToMiles(value, unit) {
    var v = toNumber(value);
    return unit === "km" ? v * MILES_PER_KM : v;
  }

  function evEfficiencyToKwhPerMile(value, unit) {
    var v = toNumber(value);
    switch (unit) {
      case "kwh_per_100km":
        return (v / 100) * KM_PER_MILE; // kWh/km * km per mile
      case "kwh_per_100mi":
        return v / 100;
      case "mi_per_kwh":
      default:
        return v > 0 ? 1 / v : 0;
    }
  }

  function fuelEfficiencyToMpg(value, unit) {
    var v = toNumber(value);
    if (unit === "l_per_100km") {
      return v > 0 ? MPG_TO_L_PER_100KM / v : 0;
    }
    return v; // mpg
  }

  function gasPriceToPerGallon(value, unit) {
    var v = toNumber(value);
    return unit === "per_liter" ? v * LITERS_PER_GALLON : v;
  }

  /**
   * Convert a value between units of the same kind. Used by the UI when the
   * visitor flips the unit system, so the physical quantity is preserved.
   * kind: "distance" | "evEfficiency" | "gasEfficiency" | "gasPrice"
   */
  function convert(kind, value, from, to) {
    var v = toNumber(value);
    if (from === to) return v;
    switch (kind) {
      case "distance":
        return from === "mi" ? v * KM_PER_MILE : v * MILES_PER_KM;
      case "evEfficiency": {
        var kwhPerMile = evEfficiencyToKwhPerMile(v, from);
        if (to === "mi_per_kwh") return kwhPerMile > 0 ? 1 / kwhPerMile : 0;
        if (to === "kwh_per_100mi") return kwhPerMile * 100;
        return (kwhPerMile * 100) * MILES_PER_KM; // kWh per 100 km
      }
      case "gasEfficiency": {
        var mpg = fuelEfficiencyToMpg(v, from);
        if (to === "mpg") return mpg;
        return mpg > 0 ? MPG_TO_L_PER_100KM / mpg : 0;
      }
      case "gasPrice":
        return from === "per_gallon" ? v / LITERS_PER_GALLON : v * LITERS_PER_GALLON;
      default:
        return v;
    }
  }

  /* ---------- helpers ---------- */

  function blendHomeRate(electricity) {
    var e = electricity || {};
    var flat = Math.max(0, toNumber(e.flatRate));
    if (!e.touEnabled) return flat;
    var offPeak = Math.max(0, toNumber(e.offPeakRate));
    var peak = Math.max(0, toNumber(e.peakRate));
    var share = clamp(toNumber(e.offPeakShare, 100), 0, 100) / 100;
    return offPeak * share + peak * (1 - share);
  }

  /* ---------- main computation ---------- */

  /**
   * input: {
   *   distance: {value, unit: "mi"|"km"},
   *   evEfficiency: {value, unit: "mi_per_kwh"|"kwh_per_100mi"|"kwh_per_100km"},
   *   gasEfficiency: {value, unit: "mpg"|"l_per_100km"},
   *   gasPrice: {value, unit: "per_gallon"|"per_liter"},
   *   electricity: {flatRate, touEnabled, offPeakRate, peakRate, offPeakShare,
   *                 publicShare (%), publicRate},
   *   battery: {sizeKwh, startSoc, endSoc},
   *   charging: {powerKw, efficiency},
   *   co2: {gridKgPerKwh},
   *   vehiclePremium
   * }
   */
  function compute(input) {
    var i = input || {};
    var warnings = [];

    var monthlyMiles = Math.max(0, distanceToMiles(i.distance && i.distance.value, i.distance && i.distance.unit));
    var kwhPerMile = Math.max(0, evEfficiencyToKwhPerMile(
      i.evEfficiency && i.evEfficiency.value,
      i.evEfficiency && i.evEfficiency.unit
    ));
    var mpg = Math.max(0, fuelEfficiencyToMpg(
      i.gasEfficiency && i.gasEfficiency.value,
      i.gasEfficiency && i.gasEfficiency.unit
    ));
    var gasPerGallon = Math.max(0, gasPriceToPerGallon(
      i.gasPrice && i.gasPrice.value,
      i.gasPrice && i.gasPrice.unit
    ));

    var electricity = i.electricity || {};
    var homeRate = blendHomeRate(electricity);
    var publicSharePct = clamp(toNumber(electricity.publicShare, 0), 0, 100);
    var publicShare = publicSharePct / 100;
    var publicRate = Math.max(0, toNumber(electricity.publicRate));

    var monthlyKwh = monthlyMiles * kwhPerMile;
    var homeKwh = monthlyKwh * (1 - publicShare);
    var publicKwh = monthlyKwh * publicShare;

    var evMonthlyCost = homeKwh * homeRate + publicKwh * publicRate;
    var effectiveEvRate = monthlyKwh > 0 ? evMonthlyCost / monthlyKwh : 0;

    var gallonsPerMonth = mpg > 0 ? monthlyMiles / mpg : 0;
    var gasMonthlyCost = gallonsPerMonth * gasPerGallon;

    var monthlySavings = gasMonthlyCost - evMonthlyCost;
    var annualSavings = monthlySavings * MONTHS_PER_YEAR;
    var fiveYearSavings = monthlySavings * MONTHS_PER_YEAR * YEARS_IN_HORIZON;

    var evCostPerMile = monthlyMiles > 0 ? evMonthlyCost / monthlyMiles : null;
    var gasCostPerMile = monthlyMiles > 0 ? gasMonthlyCost / monthlyMiles : null;

    var gridKgPerKwh = Math.max(0, toNumber(i.co2 && i.co2.gridKgPerKwh, 0));
    var co2EvMonthly = monthlyKwh * gridKgPerKwh;
    var co2GasMonthly = gallonsPerMonth * KG_CO2_PER_GALLON_GASOLINE;
    var co2SavedMonthly = co2GasMonthly - co2EvMonthly;

    var battery = i.battery || {};
    var sizeKwh = Math.max(0, toNumber(battery.sizeKwh));
    var startSoc = clamp(toNumber(battery.startSoc, 0), 0, 100);
    var endSoc = clamp(toNumber(battery.endSoc, 0), 0, 100);
    var charging = i.charging || {};
    var powerKw = Math.max(0, toNumber(charging.powerKw));
    var chargeEfficiency = clamp(toNumber(charging.efficiency, 0.9), 0.5, 1);

    var socDelta = Math.max(0, endSoc - startSoc);
    var chargeEnergyKwh = sizeKwh * (socDelta / 100);
    var chargeLossKwh = chargeEfficiency > 0 ? chargeEnergyKwh / chargeEfficiency - chargeEnergyKwh : 0;
    var wallEnergyKwh = chargeEnergyKwh + chargeLossKwh;
    var chargeHours = powerKw > 0 ? wallEnergyKwh / powerKw : null;
    var milesPerHour = powerKw > 0 && kwhPerMile > 0
      ? (powerKw * chargeEfficiency) / kwhPerMile
      : null;
    var sessionCost = wallEnergyKwh * effectiveEvRate;

    var premium = Math.max(0, toNumber(i.vehiclePremium));
    var paybackMonths = premium > 0 && monthlySavings > 0 ? premium / monthlySavings : null;

    var cumulative = [];
    for (var m = 0; m <= MONTHS_PER_YEAR * YEARS_IN_HORIZON; m++) {
      cumulative.push({ month: m, savings: monthlySavings * m });
    }

    /* validation hints */
    if (monthlyMiles <= 0) warnings.push("Enter the distance you drive in a month to see results.");
    if (kwhPerMile <= 0) warnings.push("EV efficiency must be greater than zero.");
    if (mpg <= 0) warnings.push("Gasoline efficiency must be greater than zero.");
    if (homeRate <= 0 && publicShare < 1) warnings.push("Electricity price must be greater than zero.");
    if (endSoc <= startSoc) warnings.push("Charging target must be higher than the starting charge level.");
    if (sizeKwh <= 0) warnings.push("Enter your battery's usable capacity for a charging-time estimate.");

    return {
      monthlyMiles: monthlyMiles,
      monthlyKm: monthlyMiles * KM_PER_MILE,
      kwhPerMile: kwhPerMile,
      kwhPer100km: kwhPerMile * 100 * KM_PER_MILE,
      kwhPer100mi: kwhPerMile * 100,
      evMilesPerKwh: kwhPerMile > 0 ? 1 / kwhPerMile : 0,
      monthlyKwh: monthlyKwh,
      annualKwh: monthlyKwh * MONTHS_PER_YEAR,
      homeKwh: homeKwh,
      publicKwh: publicKwh,
      homeRate: homeRate,
      publicRate: publicRate,
      publicSharePct: publicSharePct,
      effectiveEvRate: effectiveEvRate,
      evMonthlyCost: evMonthlyCost,
      evAnnualCost: evMonthlyCost * MONTHS_PER_YEAR,
      evFiveYearCost: evMonthlyCost * MONTHS_PER_YEAR * YEARS_IN_HORIZON,
      gallonsPerMonth: gallonsPerMonth,
      gallonsPerYear: gallonsPerMonth * MONTHS_PER_YEAR,
      mpg: mpg,
      lPer100km: mpg > 0 ? MPG_TO_L_PER_100KM / mpg : 0,
      gasPerGallon: gasPerGallon,
      gasMonthlyCost: gasMonthlyCost,
      gasAnnualCost: gasMonthlyCost * MONTHS_PER_YEAR,
      gasFiveYearCost: gasMonthlyCost * MONTHS_PER_YEAR * YEARS_IN_HORIZON,
      monthlySavings: monthlySavings,
      annualSavings: annualSavings,
      fiveYearSavings: fiveYearSavings,
      savingsRatio: gasMonthlyCost > 0 ? monthlySavings / gasMonthlyCost : null,
      evCostPerMile: evCostPerMile,
      gasCostPerMile: gasCostPerMile,
      evCostPer100Miles: evCostPerMile === null ? null : evCostPerMile * 100,
      gasCostPer100Miles: gasCostPerMile === null ? null : gasCostPerMile * 100,
      co2EvMonthly: co2EvMonthly,
      co2GasMonthly: co2GasMonthly,
      co2SavedMonthly: co2SavedMonthly,
      co2SavedAnnual: co2SavedMonthly * MONTHS_PER_YEAR,
      co2EvAnnual: co2EvMonthly * MONTHS_PER_YEAR,
      co2GasAnnual: co2GasMonthly * MONTHS_PER_YEAR,
      gridKgPerKwh: gridKgPerKwh,
      batteryKwh: sizeKwh,
      startSoc: startSoc,
      endSoc: endSoc,
      socDelta: socDelta,
      chargerKw: powerKw,
      chargeEfficiency: chargeEfficiency,
      chargeEnergyKwh: chargeEnergyKwh,
      wallEnergyKwh: wallEnergyKwh,
      chargeLossKwh: chargeLossKwh,
      chargeHours: chargeHours,
      milesPerHour: milesPerHour,
      sessionCost: sessionCost,
      vehiclePremium: premium,
      paybackMonths: paybackMonths,
      cumulative: cumulative,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    convert: convert,
    distanceToMiles: distanceToMiles,
    evEfficiencyToKwhPerMile: evEfficiencyToKwhPerMile,
    fuelEfficiencyToMpg: fuelEfficiencyToMpg,
    gasPriceToPerGallon: gasPriceToPerGallon,
    blendHomeRate: blendHomeRate,
    DEFAULTS: DEFAULTS,
    KG_CO2_PER_GALLON_GASOLINE: KG_CO2_PER_GALLON_GASOLINE,
    KM_PER_MILE: KM_PER_MILE,
    LITERS_PER_GALLON: LITERS_PER_GALLON,
    MPG_TO_L_PER_100KM: MPG_TO_L_PER_100KM
  };
});
