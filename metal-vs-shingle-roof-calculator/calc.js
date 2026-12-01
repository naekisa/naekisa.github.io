/*!
 * Metal vs. Asphalt Shingle Roof — cost and lifespan core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.RoofCalc) and from tests (module.exports).
 *
 * Framework
 *  - A roof is priced per "square" of 100 sq ft of finished surface. The
 *    measured footprint is multiplied by a pitch-and-complexity factor,
 *    because a steep hip roof with valleys and dormers uses more material and
 *    far more labour than the same footprint as a plain gable.
 *  - Every installation in the horizon costs material plus labour plus
 *    tear-off, and each one is inflated to the year it happens.
 *  - A roof whose life is shorter than the horizon is bought again; a roof
 *    whose life is longer is bought once.
 *  - Upkeep is an annual figure, itself inflated.
 *  - A metal roof may cut the annual heating and cooling bill; that saving is
 *    a credit against its cost, and it too rises with energy prices.
 *  - Nothing else is counted: no resale premium, no insurance discount, no
 *    solar-ready credit, no tax treatment.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RoofCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var COMPLEXITY = {
    simple: { factor: 1.05, label: "Simple gable roof" },
    standard: { factor: 1.15, label: "Average roof with some hips and valleys" },
    complex: { factor: 1.35, label: "Steep, cut-up roof with dormers and valleys" }
  };

  var DEFAULTS = {
    currency: "USD",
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

  var HORIZONS = [10, 15, 20, 25, 30, 40, 50];
  var BREAK_EVEN_WINDOW = 60;

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function extend(base, extra) {
    var out = {};
    var key;
    for (key in base) if (Object.prototype.hasOwnProperty.call(base, key)) out[key] = base[key];
    for (key in extra) if (Object.prototype.hasOwnProperty.call(extra, key)) out[key] = extra[key];
    return out;
  }

  /** Sum of (1 + rate)^(y-1) for y = 1..years, or for a list of years offset. */
  function escalationSum(ratePct, years) {
    var r = clamp(toNumber(ratePct), 0, 25) / 100;
    if (years <= 0) return 0;
    if (r === 0) return years;
    return (Math.pow(1 + r, years) - 1) / r;
  }

  /**
   * Years at which a roof of this life is installed inside the horizon: 0, L, 2L…
   * A replacement due exactly on the last year of the horizon is left out: it
   * only has to cover the day the comparison ends, so charging for a whole
   * installation there would overstate the short-lived material.
   */
  function installYears(lifeYears, horizonYears) {
    var life = Math.max(1, Math.round(toNumber(lifeYears, 1)));
    var years = [];
    for (var y = 0; y < horizonYears; y += life) years.push(y);
    if (years.length === 0) years.push(0);
    return years;
  }

  function complexityFactor(key) {
    return COMPLEXITY[key] ? COMPLEXITY[key].factor : COMPLEXITY.standard.factor;
  }

  /**
   * One material, priced over a horizon.
   *   installs   – every tear-off and re-roof, inflated to the year it happens
   *   upkeep     – annual maintenance, inflated
   *   energy     – the heating and cooling credit, inflated (0 for shingles)
   */
  function buildMaterial(spec, opts) {
    var horizon = opts.horizon;
    var squares = opts.squares;
    var pricePerSquare = Math.max(0, toNumber(spec.costPerSquare));
    var tearOff = Math.max(0, toNumber(opts.tearOffPerSquare));
    var life = Math.max(1, Math.round(toNumber(spec.lifeYears, 1)));
    var upkeepPerYear = Math.max(0, toNumber(spec.maintenancePerYear));
    var installRate = opts.installInflation;   // decimal
    var upkeepRate = opts.upkeepInflation;     // decimal
    var energyRate = opts.energyInflation;     // decimal
    var energySavingYear1 = Math.max(0, toNumber(opts.energySavingYear1));

    var years = installYears(life, horizon);
    var installTotal = 0;
    var installDetail = years.map(function (year) {
      var cost = (pricePerSquare + tearOff) * squares * Math.pow(1 + installRate, year);
      installTotal += cost;
      return { year: year, cost: cost };
    });

    var upkeepFactor = escalationSum(opts.upkeepingPct, horizon);
    var upkeepTotal = squares > 0 ? upkeepPerYear * upkeepFactor : 0;

    var energyFactor = escalationSum(opts.energyPct, horizon);
    var energyTotal = squares > 0 ? energySavingYear1 * energyFactor : 0;

    var firstInstall = installDetail[0] ? installDetail[0].cost : 0;
    var rows = [{ year: 0, install: firstInstall, upkeep: 0, energy: 0, cumulative: firstInstall }];
    var runningInstall = firstInstall;
    var runningUpkeep = 0;
    var runningEnergy = 0;
    for (var y = 1; y <= horizon; y++) {
      var stepInstall = installDetail.filter(function (d) { return d.year === y; })
        .reduce(function (sum, d) { return sum + d.cost; }, 0);
      runningInstall += stepInstall;
      runningUpkeep += squares > 0 ? upkeepPerYear * Math.pow(1 + upkeepRate, y - 1) : 0;
      runningEnergy += squares > 0 ? energySavingYear1 * Math.pow(1 + energyRate, y - 1) : 0;
      rows.push({
        year: y,
        install: runningInstall,
        upkeep: runningUpkeep,
        energy: runningEnergy,
        cumulative: runningInstall + runningUpkeep - runningEnergy
      });
    }
    var total = installTotal + upkeepTotal - energyTotal;
    var area = squares * 100;

    return {
      costPerSquare: pricePerSquare,
      lifeYears: life,
      maintenancePerYear: upkeepPerYear,
      squares: squares,
      installs: installDetail.length,
      installYears: installDetail.map(function (d) { return d.year; }),
      installDetail: installDetail,
      installTotal: installTotal,
      upkeepTotal: upkeepTotal,
      energyTotal: energyTotal,
      energyYear1: energySavingYear1,
      total: total,
      perYear: horizon > 0 ? total / horizon : 0,
      perSquareFoot: area > 0 ? total / area : 0,
      firstReplacementYear: installDetail.length > 1 ? installDetail[1].year : null,
      rows: rows
    };
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var area = Math.max(0, toNumber(i.areaSqFt, DEFAULTS.areaSqFt));
    var factor = complexityFactor(i.complexity);
    var horizon = Math.round(clamp(toNumber(i.horizonYears, DEFAULTS.horizonYears), 5, 60));
    var inflPct = clamp(toNumber(i.costInflationPct, DEFAULTS.costInflationPct), 0, 20);
    var energyEscPct = clamp(toNumber(i.energyEscalationPct, DEFAULTS.energyEscalationPct), 0, 20);
    var tearOff = Math.max(0, toNumber(i.tearOffPerSquare, DEFAULTS.tearOffPerSquare));
    var annualBill = Math.max(0, toNumber(i.annualEnergyBill, DEFAULTS.annualEnergyBill));
    var savingPct = clamp(toNumber(i.metalEnergySavingPct, DEFAULTS.metalEnergySavingPct), 0, 100);

    var squares = area * factor / 100;

    var shIn = i.shingle || {};
    var meIn = i.metal || {};

    var common = {
      horizon: horizon,
      squares: squares,
      tearOffPerSquare: tearOff,
      installInflation: inflPct / 100,
      upkeepInflation: inflPct / 100,
      upkeepingPct: inflPct,
      energyPct: energyEscPct,
      energyInflation: energyEscPct / 100
    };

    var shingle = buildMaterial({
      costPerSquare: toNumber(shIn.costPerSquare, DEFAULTS.shingle.costPerSquare),
      lifeYears: toNumber(shIn.lifeYears, DEFAULTS.shingle.lifeYears),
      maintenancePerYear: toNumber(shIn.maintenancePerYear, DEFAULTS.shingle.maintenancePerYear)
    }, extend(common, { energySavingYear1: 0 }));

    var metal = buildMaterial({
      costPerSquare: toNumber(meIn.costPerSquare, DEFAULTS.metal.costPerSquare),
      lifeYears: toNumber(meIn.lifeYears, DEFAULTS.metal.lifeYears),
      maintenancePerYear: toNumber(meIn.maintenancePerYear, DEFAULTS.metal.maintenancePerYear)
    }, extend(common, { energySavingYear1: annualBill * savingPct / 100 }));

    var difference = metal.total - shingle.total;
    var cheaper = Math.abs(difference) < 1 ? "tie" : (difference < 0 ? "metal" : "shingle");
    var margin = Math.abs(difference);

    /* ---------------- break-even year ----------------
       Both cost curves are step functions: installation years jump, the rest
       accumulate slowly. Walk a 60-year window (long enough for any real
       comparison) and take the first year the metal roof is level or ahead. */
    function cumulativeAt(material, year) {
      var installs = 0;
      // replacements are counted over the whole window, not only inside the
      // horizon, so a break-even after the holding period is still honest
      for (var j = 0; j <= year; j += material.lifeYears) {
        installs += (material.costPerSquare + tearOff) * squares * Math.pow(1 + inflPct / 100, j);
      }
      var upkeep = material.maintenancePerYear * escalationSum(inflPct, year);
      var energy = material.energyYear1 * escalationSum(energyEscPct, year);
      return installs + upkeep - energy;
    }

    var breakEvenYear = null;
    if (squares > 0) {
      for (var y = 1; y <= BREAK_EVEN_WINDOW; y++) {
        if (cumulativeAt(metal, y) <= cumulativeAt(shingle, y)) { breakEvenYear = y; break; }
      }
    }

    /* ---------------- holding-period table ---------------- */

    var horizonsTable = HORIZONS.map(function (years) {
      var s = buildMaterial({
        costPerSquare: shingle.costPerSquare,
        lifeYears: shingle.lifeYears,
        maintenancePerYear: shingle.maintenancePerYear
      }, extend(common, { horizon: years, energySavingYear1: 0 }));
      var m = buildMaterial({
        costPerSquare: metal.costPerSquare,
        lifeYears: metal.lifeYears,
        maintenancePerYear: metal.maintenancePerYear
      }, extend(common, { horizon: years, energySavingYear1: metal.energyYear1 }));
      var best = Math.abs(m.total - s.total) < 1 ? "tie" : (m.total < s.total ? "metal" : "shingle");
      return { years: years, shingle: s.total, metal: m.total, difference: m.total - s.total, best: best };
    });

    /* ---------------- series ---------------- */

    var series = [];
    for (var k = 0; k <= horizon; k++) {
      series.push({ year: k, shingle: shingle.rows[k].cumulative, metal: metal.rows[k].cumulative });
    }

    /* ---------------- warnings ---------------- */

    if (area <= 0) warnings.push("Enter the roof area — with no area there is nothing to install, maintain or save energy on.");
    if (shingle.lifeYears > 40) warnings.push("An asphalt shingle roof lasting more than 40 years is unusual; 20 to 25 is typical.");
    if (metal.lifeYears < 25) warnings.push("A metal roof rated under 25 years is unusual; 40 to 50 is typical for standing seam.");
    if (savingPct > 25) warnings.push("An energy saving above 25% from a metal roof is higher than field studies usually find; 5% to 15% is typical.");
    if (shingle.costPerSquare > 0 && metal.costPerSquare > 0 && metal.costPerSquare < shingle.costPerSquare) {
      warnings.push("The metal roof is priced below the shingle roof — check whether the metal figure includes labour and tear-off.");
    }
    if (inflPct > 12) warnings.push("Construction inflation above 12% a year would double costs every six years; check the figure.");
    if (horizon > metal.lifeYears && metal.lifeYears < 30) {
      warnings.push("The holding period is longer than the metal roof's rated life, so it is replaced too.");
    }

    return {
      horizonYears: horizon,
      areaSqFt: area,
      complexity: COMPLEXITY[i.complexity] ? i.complexity : "standard",
      complexityFactor: factor,
      effectiveArea: squares * 100,
      squares: squares,
      tearOffPerSquare: tearOff,
      costInflationPct: inflPct,
      energyEscalationPct: energyEscPct,
      annualEnergyBill: annualBill,
      metalEnergySavingPct: savingPct,
      shingle: shingle,
      metal: metal,
      cheaper: cheaper,
      margin: margin,
      difference: difference,
      breakEvenYear: breakEvenYear,
      breakEvenWithinHorizon: breakEvenYear !== null && breakEvenYear <= horizon,
      horizonsTable: horizonsTable,
      series: series,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    escalationSum: escalationSum,
    installYears: installYears,
    complexityFactor: complexityFactor,
    COMPLEXITY: COMPLEXITY,
    DEFAULTS: DEFAULTS,
    HORIZONS: HORIZONS,
    BREAK_EVEN_WINDOW: BREAK_EVEN_WINDOW
  };
});
