/*!
 * EV vs. Hybrid vs. Gas — five-year total cost of ownership core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.TcoCalc) and from tests (module.exports).
 *
 * Framework
 *  - Each car's cost over the horizon is four pieces:
 *      depreciation (price less what it is worth at the end),
 *      energy (electricity for the EV, gasoline for the other two),
 *      insurance, registration and maintenance,
 *      and nothing else — no financing, no taxes, no incentives.
 *  - Depreciation is a declining balance: value(y) = price × (1 - rate)^y.
 *  - Energy is priced per mile, then multiplied by the miles driven in each
 *    year, with that fuel rising at its own annual rate.
 *  - Break-even mileage is the annual mileage at which the EV's total equals
 *    another car's total. Both totals are linear in mileage, so it has a
 *    closed form — and when the EV's energy is not cheaper per mile, no
 *    break-even exists at any mileage and the result says so.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TcoCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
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

  var MILEAGE_POINTS = [5000, 7500, 10000, 12000, 15000, 20000, 25000, 30000];

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** Energy cost of one mile, before any price escalation. */
  function evCostPerMile(efficiency, lossPct, rate) {
    var eff = Math.max(0, toNumber(efficiency));
    if (eff <= 0) return 0;
    var usable = 1 - clamp(toNumber(lossPct), 0, 100) / 100;
    if (usable <= 0) return 0;
    var kwhPerMile = 1 / eff / usable;
    return kwhPerMile * Math.max(0, toNumber(rate));
  }

  function fuelCostPerMile(mpg, pricePerGal) {
    var m = Math.max(0, toNumber(mpg));
    if (m <= 0) return 0;
    return Math.max(0, toNumber(pricePerGal)) / m;
  }

  /** Electricity or fuel used per mile, for the "gallons" and "kWh" labels. */
  function evKwhPerMile(efficiency, lossPct) {
    var eff = Math.max(0, toNumber(efficiency));
    var usable = 1 - clamp(toNumber(lossPct), 0, 100) / 100;
    if (eff <= 0 || usable <= 0) return 0;
    return 1 / eff / usable;
  }

  /** Sum of (1 + rate)^(y-1) for y = 1..years: the price escalation multiplier. */
  function escalationSum(ratePct, years) {
    var r = clamp(toNumber(ratePct), 0, 20) / 100;
    if (r === 0) return years;
    return (Math.pow(1 + r, years) - 1) / r;
  }

  function buildVehicle(spec, opts) {
    var horizon = opts.horizon;
    var annualMiles = opts.annualMiles;
    var price = Math.max(0, toNumber(spec.price));
    var depreciationPct = clamp(toNumber(spec.depreciationPct), 0, 50);
    var rate = depreciationPct / 100;
    var ownership = Math.max(0, toNumber(spec.ownership));
    var costPerMile = opts.costPerMile;

    var rows = [{ year: 0, depreciation: 0, energy: 0, ownership: 0, cumulative: 0, value: price }];
    var energyRunning = 0;
    for (var y = 1; y <= horizon; y++) {
      var energyThisYear = annualMiles * costPerMile * Math.pow(1 + opts.escalationPct / 100, y - 1);
      energyRunning += energyThisYear;
      var valueAtEnd = price * Math.pow(1 - rate, y);
      var depreciationToDate = price - valueAtEnd;
      rows.push({
        year: y,
        depreciation: depreciationToDate,
        energy: energyRunning,
        ownership: ownership * y,
        cumulative: depreciationToDate + energyRunning + ownership * y,
        value: valueAtEnd
      });
    }

    var resaleValue = price * Math.pow(1 - rate, horizon);
    var depreciationCost = price - resaleValue;
    var energyTotal = energyRunning;
    var ownershipTotal = ownership * horizon;
    var total = depreciationCost + energyTotal + ownershipTotal;

    return {
      price: price,
      depreciationPct: depreciationPct,
      resaleValue: resaleValue,
      resalePct: price > 0 ? resaleValue / price * 100 : 0,
      depreciationCost: depreciationCost,
      costPerMile: costPerMile,
      energyYear1: annualMiles * costPerMile,
      energyTotal: energyTotal,
      ownershipPerYear: ownership,
      ownershipTotal: ownershipTotal,
      total: total,
      perYear: horizon > 0 ? total / horizon : 0,
      perMile: annualMiles * horizon > 0 ? total / (annualMiles * horizon) : 0,
      fixedTotal: depreciationCost + ownershipTotal,
      rows: rows
    };
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var annualMiles = Math.max(0, toNumber(i.annualMiles, DEFAULTS.annualMiles));
    var horizon = Math.round(clamp(toNumber(i.horizonYears, DEFAULTS.horizonYears), 1, 10));
    var elecRate = Math.max(0, toNumber(i.electricityRate, DEFAULTS.electricityRate));
    var gasPrice = Math.max(0, toNumber(i.gasPrice, DEFAULTS.gasPrice));
    var elecEsc = clamp(toNumber(i.elecEscalationPct, DEFAULTS.elecEscalationPct), 0, 20);
    var gasEsc = clamp(toNumber(i.gasEscalationPct, DEFAULTS.gasEscalationPct), 0, 20);

    var evIn = i.ev || {};
    var hyIn = i.hybrid || {};
    var gaIn = i.gas || {};

    var evEff = Math.max(0, toNumber(evIn.efficiency, DEFAULTS.ev.efficiency));
    var evLoss = clamp(toNumber(evIn.chargingLossPct, DEFAULTS.ev.chargingLossPct), 0, 100);
    var hyMpg = Math.max(0, toNumber(hyIn.mpg, DEFAULTS.hybrid.mpg));
    var gaMpg = Math.max(0, toNumber(gaIn.mpg, DEFAULTS.gas.mpg));

    var ev = buildVehicle({
      price: toNumber(evIn.price, DEFAULTS.ev.price),
      depreciationPct: toNumber(evIn.depreciationPct, DEFAULTS.ev.depreciationPct),
      ownership: toNumber(evIn.ownership, DEFAULTS.ev.ownership)
    }, {
      horizon: horizon,
      annualMiles: annualMiles,
      escalationPct: elecEsc,
      costPerMile: evCostPerMile(evEff, evLoss, elecRate)
    });
    var hybrid = buildVehicle({
      price: toNumber(hyIn.price, DEFAULTS.hybrid.price),
      depreciationPct: toNumber(hyIn.depreciationPct, DEFAULTS.hybrid.depreciationPct),
      ownership: toNumber(hyIn.ownership, DEFAULTS.hybrid.ownership)
    }, {
      horizon: horizon,
      annualMiles: annualMiles,
      escalationPct: gasEsc,
      costPerMile: fuelCostPerMile(hyMpg, gasPrice)
    });
    var gas = buildVehicle({
      price: toNumber(gaIn.price, DEFAULTS.gas.price),
      depreciationPct: toNumber(gaIn.depreciationPct, DEFAULTS.gas.depreciationPct),
      ownership: toNumber(gaIn.ownership, DEFAULTS.gas.ownership)
    }, {
      horizon: horizon,
      annualMiles: annualMiles,
      escalationPct: gasEsc,
      costPerMile: fuelCostPerMile(gaMpg, gasPrice)
    });

    ev.efficiency = evEff;
    ev.chargingLossPct = evLoss;
    ev.kwhPerMile = evKwhPerMile(evEff, evLoss);
    ev.kwhYear1 = annualMiles * ev.kwhPerMile;
    hybrid.mpg = hyMpg;
    hybrid.gallonsYear1 = hyMpg > 0 ? annualMiles / hyMpg : 0;
    gas.mpg = gaMpg;
    gas.gallonsYear1 = gaMpg > 0 ? annualMiles / gaMpg : 0;

    var totals = { ev: ev.total, hybrid: hybrid.total, gas: gas.total };
    var cheapest = "ev";
    ["hybrid", "gas"].forEach(function (key) {
      if (totals[key] < totals[cheapest]) cheapest = key;
    });

    var most = Math.max(totals.ev, totals.hybrid, totals.gas);
    var least = Math.min(totals.ev, totals.hybrid, totals.gas);
    // runner-up: the second-cheapest total, so the verdict can give a real margin
    var sorted = [totals.ev, totals.hybrid, totals.gas].slice().sort(function (a, b) { return a - b; });
    var margin = sorted[1] - sorted[0];
    // a genuine photo finish between the best two reports "tie" rather than a winner
    if (margin < 0.5) cheapest = "tie";

    /* ---------------- break-even annual mileage ---------------- */

    var elecFactor = escalationSum(elecEsc, horizon);
    var gasFactor = escalationSum(gasEsc, horizon);

    function breakEven(other) {
      var fixedDiff = ev.fixedTotal - other.fixedTotal;
      var perMileGap = other.costPerMile * gasFactor - ev.costPerMile * elecFactor;
      if (perMileGap <= 1e-9) return null;
      var miles = fixedDiff / perMileGap;
      return {
        annualMiles: Math.max(0, miles),
        totalMiles: Math.max(0, miles) * horizon,
        atZeroMilesEvcheaper: fixedDiff <= 0
      };
    }

    var breakEvenGas = breakEven(gas);
    var breakEvenHybrid = breakEven(hybrid);

    /* ---------------- year by year series ---------------- */

    var series = [];
    for (var y = 0; y <= horizon; y++) {
      series.push({
        year: y,
        ev: ev.rows[y].cumulative,
        hybrid: hybrid.rows[y].cumulative,
        gas: gas.rows[y].cumulative
      });
    }

    /* ---------------- mileage sensitivity ---------------- */

    var mileageTable = MILEAGE_POINTS.map(function (m) {
      var evM = ev.fixedTotal + m * ev.costPerMile * elecFactor;
      var hyM = hybrid.fixedTotal + m * hybrid.costPerMile * gasFactor;
      var gaM = gas.fixedTotal + m * gas.costPerMile * gasFactor;
      var best = Math.min(evM, hyM, gaM);
      return {
        annualMiles: m,
        totalMiles: m * horizon,
        ev: evM,
        hybrid: hyM,
        gas: gaM,
        best: best === evM ? "ev" : (best === hyM ? "hybrid" : "gas")
      };
    });

    /* ---------------- warnings ---------------- */

    if (annualMiles <= 0) warnings.push("Enter the miles you drive a year — at zero miles only depreciation and fixed costs are compared.");
    if (evEff <= 0) warnings.push("An EV efficiency of 0 mi/kWh leaves the electric car with no energy cost; check the figure.");
    if (hyMpg <= 0) warnings.push("A hybrid MPG of 0 leaves the hybrid with no fuel cost; check the figure.");
    if (gaMpg <= 0) warnings.push("A gasoline MPG of 0 leaves the gas car with no fuel cost; check the figure.");
    if (evLoss > 40) warnings.push("A charging loss above 40% is higher than any home or public charger in practice.");
    if (elecRate > 0.6) warnings.push("Electricity above $0.60 a kWh is unusually high for a US residential rate; check the units.");
    if (gasPrice > 8) warnings.push("Gasoline above $8 a gallon is unusually high for the US; check the units.");

    return {
      horizonYears: horizon,
      annualMiles: annualMiles,
      totalMiles: annualMiles * horizon,
      electricityRate: elecRate,
      gasPrice: gasPrice,
      elecEscalationPct: elecEsc,
      gasEscalationPct: gasEsc,
      elecFactor: elecFactor,
      gasFactor: gasFactor,
      ev: ev,
      hybrid: hybrid,
      gas: gas,
      totals: totals,
      cheapest: cheapest,
      difference: most - least,
      savings: most - least,
      margin: margin,
      sortedTotals: { best: sorted[0], second: sorted[1], worst: sorted[2] },
      breakEvenGas: breakEvenGas,
      breakEvenHybrid: breakEvenHybrid,
      series: series,
      mileageTable: mileageTable,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    evCostPerMile: evCostPerMile,
    fuelCostPerMile: fuelCostPerMile,
    evKwhPerMile: evKwhPerMile,
    escalationSum: escalationSum,
    DEFAULTS: DEFAULTS,
    MILEAGE_POINTS: MILEAGE_POINTS
  };
});
