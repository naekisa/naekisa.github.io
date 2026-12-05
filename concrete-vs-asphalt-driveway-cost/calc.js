/*!
 * Concrete vs. Asphalt Driveway — cost core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.DriveCalc) and from tests (module.exports).
 *
 * Framework
 *  - A driveway is an area of pavement with a thickness. The initial price is
 *    area × installed rate, or — for concrete — the plant's price per cubic
 *    yard plus a labour and finishing rate per square foot.
 *  - Everything is scheduled on a calendar inside the holding period: the
 *    pavement is installed in year 0, resealed or joint-sealed every few
 *    years, and rebuilt when its rated life runs out. Every job due on or
 *    before the last year of the window is counted — a holding period equal to
 *    the material's own life therefore carries one rebuild at the end.
 *  - The 30-year total is the initial cost plus every scheduled job; the yearly
 *    figure is that total divided by the holding period. Two materials with
 *    different lives are only comparable on that total, never on the price of
 *    the first installation.
 *  - Prices are today's prices: no inflation, no interest, no resale effect on
 *    the house. The climate choice only changes how often the two pavements
 *    need upkeep, not the physics.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DriveCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    lengthFt: 24,
    widthFt: 24,
    concreteThickness: 4,
    asphaltThickness: 2,
    concreteBasis: "sqft",
    concreteSqftRate: 9,
    concreteYdRate: 185,
    concreteLaborRate: 5.5,
    asphaltSqftRate: 4,
    concreteLife: 35,
    asphaltLife: 18,
    concreteReplacementPct: 85,
    asphaltReplacementPct: 70,
    climate: "south",
    sealEvery: 3,
    sealRate: 0.25,
    jointEvery: 6,
    jointRate: 0.3,
    horizon: 30
  };

  var PRESETS = {
    twocar: {
      label: "Two-car driveway, 24 × 24 ft",
      lengthFt: 24,
      widthFt: 24
    },
    long: {
      label: "Long single lane, 12 × 60 ft",
      lengthFt: 12,
      widthFt: 60
    },
    short: {
      label: "Short city pad, 20 × 18 ft",
      lengthFt: 20,
      widthFt: 18
    }
  };

  /* Regional upkeep: a cold climate freezes and thaws the pavement, so both
     sealants go on more often. The rates themselves do not change. */
  var CLIMATES = {
    south: { label: "Mild winters (South, coastal West)", sealEvery: 3, jointEvery: 6 },
    north: { label: "Freeze-thaw winters (North, mountain West)", sealEvery: 2, jointEvery: 4 }
  };

  var HORIZONS = [10, 20, 30];
  var TABLE_YEARS = [5, 10, 15, 20, 25, 30];

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /*
   * The years inside the window at which something happens every `every`
   * years, starting after year 0 and stopping before the last year.
   */
  function cycleYears(every, horizon) {
    var gap = Math.max(1, Math.round(toNumber(every, 1)));
    var years = [];
    for (var y = gap; y <= horizon; y += gap) years.push(y);
    return years;
  }

  /* Installs in the window: year 0 and again at each rated life, including a
     rebuild that lands on the final year. */
  function installYears(life, horizon) {
    var l = Math.max(1, Math.round(toNumber(life, 1)));
    var years = [0];
    for (var y = l; y <= horizon; y += l) years.push(y);
    return years;
  }

  function scheduleTotal(events) {
    return events.reduce(function (sum, e) { return sum + e.cost; }, 0);
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var lengthFt = clamp(toNumber(i.lengthFt, DEFAULTS.lengthFt), 1, 400);
    var widthFt = clamp(toNumber(i.widthFt, DEFAULTS.widthFt), 1, 400);
    var horizon = clamp(Math.round(toNumber(i.horizon, DEFAULTS.horizon)), 5, 50);

    var concT = clamp(toNumber(i.concreteThickness, DEFAULTS.concreteThickness), 2, 12);
    var asphT = clamp(toNumber(i.asphaltThickness, DEFAULTS.asphaltThickness), 1, 6);
    var basis = i.concreteBasis === "cubic" ? "cubic" : "sqft";

    var concSqftRate = Math.max(0, toNumber(i.concreteSqftRate, DEFAULTS.concreteSqftRate));
    var concYdRate = Math.max(0, toNumber(i.concreteYdRate, DEFAULTS.concreteYdRate));
    var concLabor = Math.max(0, toNumber(i.concreteLaborRate, DEFAULTS.concreteLaborRate));
    var asphRate = Math.max(0, toNumber(i.asphaltSqftRate, DEFAULTS.asphaltSqftRate));

    var concLife = clamp(toNumber(i.concreteLife, DEFAULTS.concreteLife), 5, 60);
    var asphLife = clamp(toNumber(i.asphaltLife, DEFAULTS.asphaltLife), 3, 40);
    var concReplacePct = clamp(toNumber(i.concreteReplacementPct, DEFAULTS.concreteReplacementPct), 0, 150);
    var asphReplacePct = clamp(toNumber(i.asphaltReplacementPct, DEFAULTS.asphaltReplacementPct), 0, 150);

    var sealEvery = clamp(toNumber(i.sealEvery, DEFAULTS.sealEvery), 1, 15);
    var sealRate = Math.max(0, toNumber(i.sealRate, DEFAULTS.sealRate));
    var jointEvery = clamp(toNumber(i.jointEvery, DEFAULTS.jointEvery), 1, 20);
    var jointRate = Math.max(0, toNumber(i.jointRate, DEFAULTS.jointRate));

    var areaSqft = lengthFt * widthFt;

    /* ---------------- concrete ---------------- */
    var concVolumeCuFt = areaSqft * (concT / 12);
    var concVolumeCuYd = concVolumeCuFt / 27;
    var concMaterial = basis === "cubic"
      ? concVolumeCuYd * concYdRate + areaSqft * concLabor
      : areaSqft * concSqftRate;
    var concInitial = concMaterial;

    var concReplacements = installYears(concLife, horizon).slice(1).map(function (year) {
      return { year: year, cost: concInitial * concReplacePct / 100 };
    });
    var concSeals = cycleYears(jointEvery, horizon).map(function (year) {
      return { year: year, cost: areaSqft * jointRate };
    });
    var concUpkeep = scheduleTotal(concSeals);
    var concReplacementTotal = scheduleTotal(concReplacements);
    var concTotal = concInitial + concUpkeep + concReplacementTotal;

    var concrete = {
      thickness: concT,
      areaSqft: areaSqft,
      volumeCuFt: concVolumeCuFt,
      volumeCuYd: concVolumeCuYd,
      basis: basis,
      initial: concInitial,
      initialPerSqft: areaSqft > 0 ? concInitial / areaSqft : 0,
      life: concLife,
      maintenance: concUpkeep,
      maintenanceCount: concSeals.length,
      maintenanceEvery: jointEvery,
      maintenanceEach: areaSqft * jointRate,
      replacementTotal: concReplacementTotal,
      replacementCount: concReplacements.length,
      replacements: concReplacements,
      upkeepEvents: concSeals,
      total: concTotal,
      annual: horizon > 0 ? concTotal / horizon : 0,
      yearsPerRebuild: concLife
    };

    /* ---------------- asphalt ---------------- */
    var asphInitial = areaSqft * asphRate;
    var asphReplacements = installYears(asphLife, horizon).slice(1).map(function (year) {
      return { year: year, cost: asphInitial * asphReplacePct / 100 };
    });
    var asphSeals = cycleYears(sealEvery, horizon).map(function (year) {
      return { year: year, cost: areaSqft * sealRate };
    });
    var asphUpkeep = scheduleTotal(asphSeals);
    var asphReplacementTotal = scheduleTotal(asphReplacements);
    var asphTotal = asphInitial + asphUpkeep + asphReplacementTotal;

    var asphalt = {
      thickness: asphT,
      areaSqft: areaSqft,
      volumeCuYd: areaSqft * (asphT / 12) / 27,
      initial: asphInitial,
      initialPerSqft: areaSqft > 0 ? asphInitial / areaSqft : 0,
      life: asphLife,
      maintenance: asphUpkeep,
      maintenanceCount: asphSeals.length,
      maintenanceEvery: sealEvery,
      maintenanceEach: areaSqft * sealRate,
      replacementTotal: asphReplacementTotal,
      replacementCount: asphReplacements.length,
      replacements: asphReplacements,
      upkeepEvents: asphSeals,
      total: asphTotal,
      annual: horizon > 0 ? asphTotal / horizon : 0,
      yearsPerRebuild: asphLife
    };

    /* ---------------- the comparison ---------------- */
    var difference = concrete.total - asphalt.total;
    var cheaper = Math.abs(difference) < 0.005 ? "tie" : (difference > 0 ? "asphalt" : "concrete");

    /* cumulative spend year by year, for the chart and the table */
    function eventsOf(material) {
      var list = [{ year: 0, cost: material.initial, kind: "install" }];
      material.replacements.forEach(function (r) { list.push({ year: r.year, cost: r.cost, kind: "rebuild" }); });
      material.upkeepEvents.forEach(function (r) { list.push({ year: r.year, cost: r.cost, kind: "upkeep" }); });
      return list;
    }

    var concEvents = eventsOf(concrete);
    var asphEvents = eventsOf(asphalt);

    function cumulativeAt(events, year) {
      return events.reduce(function (sum, e) { return e.year <= year ? sum + e.cost : sum; }, 0);
    }

    var curve = [];
    for (var y = 0; y <= horizon; y++) {
      curve.push({ year: y, concrete: cumulativeAt(concEvents, y), asphalt: cumulativeAt(asphEvents, y) });
    }

    var table = TABLE_YEARS.filter(function (year) { return year <= horizon; }).map(function (year) {
      var c = cumulativeAt(concEvents, year);
      var a = cumulativeAt(asphEvents, year);
      return {
        year: year,
        concrete: c,
        asphalt: a,
        cheaper: Math.abs(c - a) < 0.005 ? "tie" : (c > a ? "asphalt" : "concrete"),
        difference: Math.abs(c - a)
      };
    });

    /* the year the cheaper material first pulls ahead, scanning the curve */
    var crossover = null;
    for (var k = 1; k < curve.length; k++) {
      var prev = curve[k - 1];
      var now = curve[k];
      if ((prev.concrete - prev.asphalt) * (now.concrete - now.asphalt) < 0) {
        crossover = k;
        break;
      }
    }

    /* ---------------- diagnostics ---------------- */
    if (areaSqft < 100) warnings.push("A driveway under 100 sq ft is a pad, not a driveway — most contractors charge a minimum job price that this estimate does not include.");
    if (areaSqft > 6000) warnings.push("Over 6,000 sq ft the per-square-foot prices below are usually negotiated down; treat the total as an upper estimate.");
    if (concT < 4) warnings.push("Concrete thinner than 4 inches cracks under a car within a few winters; 4 inches is the usual residential minimum.");
    if (concT >= 6) warnings.push("Six inches of concrete is for heavy vehicles (RVs, trucks). It costs about half again as much as 4 inches.");
    if (asphRate < 2) warnings.push("Asphalt under $2 a sq ft installed is below most US markets for a 2-inch layer — check that the quote includes base preparation.");
    if (concLife < 25) warnings.push("Concrete rated under 25 years is short for a well-built slab; 30 to 40 years is normal.");
    if (asphLife > 22) warnings.push("Asphalt rated over 22 years is optimistic unless it was laid over a good base and sealed on schedule.");
    if (concReplacePct >= 100) warnings.push("Pricing the concrete rebuild at 100% of new assumes the base has to be redone as well; often only the slab is replaced.");
    if (sealEvery <= 1) warnings.push("Sealing asphalt every year is more often than any manufacturer recommends; every two to three years is normal.");
    if (basis === "cubic" && concYdRate < 100) warnings.push("Ready-mix concrete under $100 a cubic yard is below recent US prices — check whether delivery and a short load are included.");
    if (difference === 0) warnings.push("The two totals come out equal — check that both prices are for the same area and thickness.");

    return {
      areaSqft: areaSqft,
      lengthFt: lengthFt,
      widthFt: widthFt,
      horizon: horizon,
      concrete: concrete,
      asphalt: asphalt,
      difference: difference,
      cheaper: cheaper,
      annualDifference: horizon > 0 ? Math.abs(difference) / horizon : 0,
      curve: curve,
      table: table,
      crossover: crossover,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    cycleYears: cycleYears,
    installYears: installYears,
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    CLIMATES: CLIMATES,
    HORIZONS: HORIZONS,
    TABLE_YEARS: TABLE_YEARS
  };
});
