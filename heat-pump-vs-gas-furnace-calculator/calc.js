/*!
 * Heat Pump vs. Gas Furnace — heating cost core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.HeatCalc) and from tests (module.exports).
 *
 * Framework
 *  - A house needs a fixed amount of delivered heat each year, in BTU.
 *  - A gas furnace burns fuel at its AFUE; a heat pump moves heat at its
 *    seasonal COP, derived from HSPF2.
 *  - Fuel prices rise at their own escalation rates over the horizon.
 *  - Total cost of ownership = installed cost after incentives + running cost.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HeatCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var BTU_PER_KWH = 3412.14;
  var BTU_PER_THERM = 100000;
  var W_PER_BTU_PER_H = 3.412142;
  var SQFT_PER_SQFT = 1;
  var SQFT_PER_SQM = 10.7639104;

  var CLIMATES = {
    warm: { label: "Warm — 18,000 BTU per sq ft", intensity: 18000 },
    mixed: { label: "Mixed — 26,000 BTU per sq ft", intensity: 26000 },
    cold: { label: "Cold — 36,000 BTU per sq ft", intensity: 36000 },
    verycold: { label: "Very cold — 48,000 BTU per sq ft", intensity: 48000 }
  };

  var DEFAULTS = {
    currency: "USD",
    homeSize: 2000,
    sizeUnit: "sqft",
    climate: "mixed",
    horizonYears: 15,
    gas: { pricePerTherm: 1.2, afue: 96, installCost: 8000, incentivePct: 0, escalationPct: 3 },
    heatPump: { hspf2: 8.5, electricRate: 0.17, installCost: 14000, incentivePct: 30, escalationPct: 2.5 }
  };

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** Floor area in square feet, whatever unit was entered. */
  function toSquareFeet(value, unit) {
    var v = Math.max(0, toNumber(value));
    return unit === "sqm" ? v * SQFT_PER_SQM : v * SQFT_PER_SQFT;
  }

  /** Seasonal COP from HSPF2 (BTU of heat per watt-hour of electricity). */
  function hspf2ToCop(hspf2) {
    var v = Math.max(0, toNumber(hspf2));
    return v / W_PER_BTU_PER_H;
  }

  function climateIntensity(key) {
    var c = CLIMATES[key];
    return c ? c.intensity : CLIMATES.mixed.intensity;
  }

  function annualDemandBtu(sqft, intensity) {
    return Math.max(0, sqft) * Math.max(0, intensity);
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var sizeUnit = i.sizeUnit === "sqm" ? "sqm" : "sqft";
    var sqft = toSquareFeet(i.homeSize, sizeUnit);
    var climateKey = CLIMATES[i.climate] ? i.climate : "mixed";
    var intensity = climateIntensity(climateKey);
    var horizon = Math.round(clamp(toNumber(i.horizonYears, 15), 5, 30));

    var g = i.gas || {};
    var gasPrice = Math.max(0, toNumber(g.pricePerTherm, 1.2));
    var afue = clamp(toNumber(g.afue, 96), 40, 100) / 100;
    var gasInstall = Math.max(0, toNumber(g.installCost, 8000));
    var gasIncentive = clamp(toNumber(g.incentivePct), 0, 100) / 100;
    var gasEscalation = clamp(toNumber(g.escalationPct, 3), 0, 20) / 100;

    var h = i.heatPump || {};
    var hspf2 = Math.max(0, toNumber(h.hspf2, 8.5));
    var cop = hspf2ToCop(hspf2);
    var elecRate = Math.max(0, toNumber(h.electricRate, 0.17));
    var hpInstall = Math.max(0, toNumber(h.installCost, 14000));
    var hpIncentive = clamp(toNumber(h.incentivePct), 0, 100) / 100;
    var elecEscalation = clamp(toNumber(h.escalationPct, 2.5), 0, 20) / 100;

    var demandBtu = annualDemandBtu(sqft, intensity);
    var demandMmbTU = demandBtu / 1000000;

    /* ---------------- energy per year ---------------- */
    var thermsPerYear = afue > 0 ? demandBtu / afue / BTU_PER_THERM : 0;
    var kwhPerYear = cop > 0 ? demandBtu / (cop * BTU_PER_KWH) : 0;

    var gasYear1 = thermsPerYear * gasPrice;
    var hpYear1 = kwhPerYear * elecRate;

    /* ---------------- year by year ---------------- */
    var gasRows = [];
    var hpRows = [];
    var gasRunning = 0;
    var hpRunning = 0;
    for (var y = 1; y <= horizon; y++) {
      var gasCost = gasYear1 * Math.pow(1 + gasEscalation, y - 1);
      var hpCost = hpYear1 * Math.pow(1 + elecEscalation, y - 1);
      gasRunning += gasCost;
      hpRunning += hpCost;
      gasRows.push({ year: y, cost: gasCost, cumulative: gasRunning });
      hpRows.push({ year: y, cost: hpCost, cumulative: hpRunning });
    }

    var gasNetInstall = gasInstall * (1 - gasIncentive);
    var hpNetInstall = hpInstall * (1 - hpIncentive);

    var gasTotal = gasNetInstall + gasRunning;
    var hpTotal = hpNetInstall + hpRunning;
    var difference = hpTotal - gasTotal;

    /* ---------------- payback of the extra installed cost ---------------- */
    // Compare the two cumulative totals year by year: the heat pump's higher
    // upfront cost is paid back when its lower running cost catches up.
    var paybackYears = null;
    if (hpNetInstall > gasNetInstall) {
      var gapStart = hpNetInstall - gasNetInstall;
      var runningSaved = 0;
      for (var k = 0; k < horizon; k++) {
        var saveThisYear = gasRows[k].cost - hpRows[k].cost;
        var before = gapStart - runningSaved;
        runningSaved += saveThisYear;
        if (runningSaved >= gapStart) {
          paybackYears = k + (saveThisYear > 0 ? before / saveThisYear : 0);
          break;
        }
      }
    } else if (hpTotal <= gasTotal) {
      paybackYears = 0;
    }

    /* ---------------- break-even electricity price ---------------- */
    // The price per kWh at which the heat pump's first-year running cost equals
    // the furnace's, with today's gas price.
    var breakevenElecRate = kwhPerYear > 0 ? gasYear1 / kwhPerYear : null;
    var breakevenGasPrice = thermsPerYear > 0 ? hpYear1 / thermsPerYear : null;

    var gasPerMmbTU = demandMmbTU > 0 ? gasYear1 / demandMmbTU : null;
    var hpPerMmbTU = demandMmbTU > 0 ? hpYear1 / demandMmbTU : null;

    /* ---------------- series for the chart ---------------- */
    var series = [{ year: 0, gas: gasNetInstall, heatPump: hpNetInstall }];
    for (var m = 0; m < horizon; m++) {
      series.push({
        year: m + 1,
        gas: gasNetInstall + gasRows[m].cumulative,
        heatPump: hpNetInstall + hpRows[m].cumulative
      });
    }

    var gasShare = gasTotal + hpTotal > 0 ? gasTotal / (gasTotal + hpTotal) : 0;
    var cheaper = hpTotal < gasTotal ? "heatPump" : (gasTotal < hpTotal ? "gas" : "tie");

    /* ---------------- warnings ---------------- */
    if (sqft <= 0) warnings.push("Enter the floor area so the annual heating demand can be estimated.");
    if (afue <= 0) warnings.push("A furnace efficiency of 0% cannot deliver any heat.");
    if (cop <= 0) warnings.push("Enter the heat pump's HSPF2 rating; without it no electricity use can be calculated.");
    if (demandBtu > 0 && demandBtu / 1000000 > sqft * 0.05 && sqft > 0) {
      // 48,000 BTU/sq ft is the coldest preset; anything above it needs a note.
      warnings.push("The heating intensity is very high. Check the climate preset against your own heating bills.");
    }
    if (hspf2 > 0 && hspf2 < 6) warnings.push("An HSPF2 below 6 is unusual for a new heat pump; check the rating.");

    return {
      horizonYears: horizon,
      homeSize: Math.max(0, toNumber(i.homeSize)),
      sizeUnit: sizeUnit,
      squareFeet: sqft,
      squareMetres: sqft / SQFT_PER_SQM,
      climateKey: climateKey,
      climateLabel: CLIMATES[climateKey].label,
      intensity: intensity,
      demandBtu: demandBtu,
      demandMmbTU: demandMmbTU,
      afuePct: afue * 100,
      cop: cop,
      hspf2: hspf2,
      gas: {
        pricePerTherm: gasPrice,
        thermsPerYear: thermsPerYear,
        year1: gasYear1,
        runningTotal: gasRunning,
        installCost: gasInstall,
        incentivePct: gasIncentive * 100,
        netInstall: gasNetInstall,
        total: gasTotal,
        perMmbTU: gasPerMmbTU,
        escalationPct: gasEscalation * 100,
        rows: gasRows
      },
      heatPump: {
        electricRate: elecRate,
        kwhPerYear: kwhPerYear,
        year1: hpYear1,
        runningTotal: hpRunning,
        installCost: hpInstall,
        incentivePct: hpIncentive * 100,
        netInstall: hpNetInstall,
        total: hpTotal,
        perMmbTU: hpPerMmbTU,
        escalationPct: elecEscalation * 100,
        rows: hpRows
      },
      difference: difference,
      differencePerYear: difference / horizon,
      cheaper: cheaper,
      paybackYears: paybackYears,
      breakevenElecRate: breakevenElecRate,
      breakevenGasPrice: breakevenGasPrice,
      gasShare: gasShare,
      series: series,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    toSquareFeet: toSquareFeet,
    hspf2ToCop: hspf2ToCop,
    climateIntensity: climateIntensity,
    DEFAULTS: DEFAULTS,
    CLIMATES: CLIMATES,
    BTU_PER_KWH: BTU_PER_KWH,
    BTU_PER_THERM: BTU_PER_THERM,
    SQFT_PER_SQM: SQFT_PER_SQM
  };
});
