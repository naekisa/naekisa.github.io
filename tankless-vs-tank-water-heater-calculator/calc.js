/*!
 * Tankless vs. Tank Water Heater — ten-year cost and payback core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.HeaterCalc) and from tests (module.exports).
 *
 * Framework
 *  - Heating water takes a fixed amount (BTU) of energy, set by the volume and
 *    the temperature rise:
 *       1 gallon of water weighs 8.33 lb, and 1 BTU raises 1 lb by 1 °F,
 *       so a gallon raised by ΔT °F needs 8.33 × ΔT BTU.
 *  - A heater delivers that heat at its efficiency (EF/UEF), which already
 *    includes standby and cycling losses, so:
 *       gas:     therms = BTU ÷ (100,000 × UEF), priced per therm
 *       electric: kWh   = BTU ÷ (3,412.14 × UEF), priced per kWh
 *  - A tankless unit must heat water as it flows, so its required input follows
 *    the same physics in flow terms:
 *       GPM = BTU/h ÷ (500 × ΔT),  where 500 = 8.33 lb/gal × 60 min/h
 *  - Total cost over the horizon = equipment bought (with replacements) +
 *    energy + annual maintenance.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HeaterCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var BTU_PER_KWH = 3412.14;
  var BTU_PER_THERM = 100000;
  var LB_PER_GALLON = 8.33;
  var BTUH_PER_GPM_DEGF = 500;         // 8.33 lb/gal × 60 min/h × 1 BTU/(lb·°F)
  var DAYS_PER_YEAR = 365;

  /* Peak sizing assumptions, both printed on the page:
     the busiest hour of the day carries about 35% of the hot water, and the
     taps in that hour actually run for about ten minutes. */
  var PEAK_HOUR_SHARE = 0.35;
  var PEAK_RUN_MINUTES = 10;

  /* Reference capacities of common whole-house units, used only for context. */
  var TYPICAL_GAS_BTUH = 199000;
  var TYPICAL_ELECTRIC_KW = 24;

  var DEFAULTS = {
    currency: "USD",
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

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** Energy needed to raise one gallon by deltaT °F, in BTU. */
  function btuPerGallon(deltaT) {
    return LB_PER_GALLON * Math.max(0, toNumber(deltaT));
  }

  /** Flow that the same heat implies, given a required input in BTU/h. */
  function gpmForBtuh(btuh, deltaT) {
    var dt = Math.max(0, toNumber(deltaT));
    if (dt <= 0) return 0;
    return Math.max(0, toNumber(btuh)) / (BTUH_PER_GPM_DEGF * dt);
  }

  /** Input BTU/h needed to lift a flow of gpm through deltaT °F. */
  function btuhForGpm(gpm, deltaT) {
    return Math.max(0, toNumber(gpm)) * BTUH_PER_GPM_DEGF * Math.max(0, toNumber(deltaT));
  }

  /** Fuel used in a year by a heater with the given efficiency. */
  function annualFuel(annualBtu, fuelType, efficiency) {
    var eff = Math.max(0, toNumber(efficiency));
    if (eff <= 0) return 0;
    return fuelType === "electric"
      ? annualBtu / (BTU_PER_KWH * eff)
      : annualBtu / (BTU_PER_THERM * eff);
  }

  function escalationSum(ratePct, years) {
    var r = clamp(toNumber(ratePct), 0, 20) / 100;
    if (r === 0) return years;
    return (Math.pow(1 + r, years) - 1) / r;
  }

  /** How many units are bought over the horizon, counting the first at year 0. */
  function unitsOverHorizon(horizon, lifespan) {
    var life = Math.max(1, Math.round(toNumber(lifespan, 10)));
    return 1 + Math.floor((horizon - 1) / life);
  }

  function buildSide(spec, opts) {
    var horizon = opts.horizon;
    var price = Math.max(0, toNumber(spec.price));
    var lifespan = Math.max(1, Math.round(toNumber(spec.lifespan, 10)));
    var maintenance = Math.max(0, toNumber(spec.maintenance));
    var units = unitsOverHorizon(horizon, lifespan);

    var fuel = annualFuel(opts.annualBtu, opts.fuelType, spec.efficiency);
    var energyYear1 = fuel * opts.rate;
    var factor = escalationSum(opts.escalationPct, horizon);
    var energyTotal = energyYear1 * factor;
    var replacementTotal = price * (units - 1);
    var equipmentTotal = price * units;
    var maintenanceTotal = maintenance * horizon;
    var total = equipmentTotal + energyTotal + maintenanceTotal;

    // cumulative cost, year by year, for the payback and the chart
    var rows = [{ year: 0, cumulative: price, equipment: price, energy: 0, maintenance: 0 }];
    var energyRunning = 0;
    var replacements = 0;
    for (var y = 1; y <= horizon; y++) {
      energyRunning += energyYear1 * Math.pow(1 + opts.escalationPct / 100, y - 1);
      // a replacement lands in the year the old unit reaches its lifespan
      if (lifespan > 0 && y % lifespan === 0 && y < horizon + 1) {
        replacements += 1;
      }
      rows.push({
        year: y,
        cumulative: price * (1 + replacements) + energyRunning + maintenance * y,
        equipment: price * (1 + replacements),
        energy: energyRunning,
        maintenance: maintenance * y
      });
    }

    return {
      price: price,
      lifespan: lifespan,
      efficiency: Math.max(0, toNumber(spec.efficiency)),
      maintenancePerYear: maintenance,
      units: units,
      fuelPerYear: fuel,
      energyYear1: energyYear1,
      energyTotal: energyTotal,
      replacementTotal: replacementTotal,
      equipmentTotal: equipmentTotal,
      maintenanceTotal: maintenanceTotal,
      total: total,
      perYear: horizon > 0 ? total / horizon : 0,
      escalationFactor: factor,
      rows: rows
    };
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var fuelType = i.fuelType === "electric" ? "electric" : "gas";
    var horizon = Math.round(clamp(toNumber(i.horizonYears, DEFAULTS.horizonYears), 5, 25));
    var gallons = Math.max(0, toNumber(i.gallonsPerDay, DEFAULTS.gallonsPerDay));
    var household = Math.max(0, toNumber(i.household, DEFAULTS.household));
    var incoming = clamp(toNumber(i.incomingTempF, DEFAULTS.incomingTempF), 32, 90);
    var target = clamp(toNumber(i.targetTempF, DEFAULTS.targetTempF), 90, 160);
    var deltaT = Math.max(0, target - incoming);
    var escalationPct = clamp(toNumber(i.escalationPct, DEFAULTS.escalationPct), 0, 15);

    var rate = fuelType === "electric"
      ? Math.max(0, toNumber(i.elecRate, DEFAULTS.elecRate))
      : Math.max(0, toNumber(i.gasRate, DEFAULTS.gasRate));

    var tankIn = i.tank || {};
    var tanklessIn = i.tankless || {};

    /* ---------------- hot water demand ---------------- */

    var perGallonBtu = btuPerGallon(deltaT);
    var dailyBtu = gallons * perGallonBtu;
    var annualBtu = dailyBtu * DAYS_PER_YEAR;
    var annualMmbTU = annualBtu / 1000000;

    var tank = buildSide({
      price: toNumber(tankIn.price, DEFAULTS.tank.price),
      lifespan: toNumber(tankIn.lifespan, DEFAULTS.tank.lifespan),
      efficiency: toNumber(tankIn.efficiency, DEFAULTS.tank.efficiency),
      maintenance: toNumber(tankIn.maintenance, DEFAULTS.tank.maintenance)
    }, {
      horizon: horizon, annualBtu: annualBtu, fuelType: fuelType, rate: rate, escalationPct: escalationPct
    });

    var tankless = buildSide({
      price: toNumber(tanklessIn.price, DEFAULTS.tankless.price),
      lifespan: toNumber(tanklessIn.lifespan, DEFAULTS.tankless.lifespan),
      efficiency: toNumber(tanklessIn.efficiency, DEFAULTS.tankless.efficiency),
      maintenance: toNumber(tanklessIn.maintenance, DEFAULTS.tankless.maintenance)
    }, {
      horizon: horizon, annualBtu: annualBtu, fuelType: fuelType, rate: rate, escalationPct: escalationPct
    });

    /* ---------------- the ten- and fifteen-year figures ---------------- */

    function totalsOver(years) {
      var factor = escalationSum(escalationPct, years);
      var tankUnits = unitsOverHorizon(years, tank.lifespan);
      var tanklessUnits = unitsOverHorizon(years, tankless.lifespan);
      var tankTotal = tank.price * tankUnits + tank.energyYear1 * factor + tank.maintenancePerYear * years;
      var tanklessTotal = tankless.price * tanklessUnits + tankless.energyYear1 * factor +
        tankless.maintenancePerYear * years;
      return {
        years: years,
        tank: tankTotal,
        tankless: tanklessTotal,
        difference: tanklessTotal - tankTotal,
        cheaper: tankTotal < tanklessTotal ? "tank" : (tanklessTotal < tankTotal ? "tankless" : "tie")
      };
    }

    var tenYear = totalsOver(10);
    var fifteenYear = totalsOver(15);

    /* ---------------- payback of the tankless premium ---------------- */

    // Payback is the tankless unit's lower running cost repaying whatever it
    // cost more to install. A unit that is no dearer up front has nothing to
    // repay; a unit that costs more every year never repays anything.
    var upfrontPremium = tankless.price - tank.price;
    var annualEnergySaving = tank.energyYear1 - tankless.energyYear1;
    var annualUpkeepSaving = tank.maintenancePerYear - tankless.maintenancePerYear;
    var annualSaving = annualEnergySaving + annualUpkeepSaving;
    var paybackYears;
    if (upfrontPremium <= 0) {
      paybackYears = 0;
    } else if (annualSaving <= 0) {
      paybackYears = null;
    } else {
      paybackYears = null;
      var saved = 0;
      for (var y = 1; y <= 40; y++) {
        var thisYear = annualEnergySaving * Math.pow(1 + escalationPct / 100, y - 1) + annualUpkeepSaving;
        var before = upfrontPremium - saved;
        saved += thisYear;
        if (saved >= upfrontPremium && thisYear > 0) {
          paybackYears = y - 1 + before / thisYear;
          break;
        }
      }
    }

    /* ---------------- how much saving the tankless would need ---------------- */

    var equipmentAndUpkeepDiff = (tankless.equipmentTotal + tankless.maintenanceTotal) -
      (tank.equipmentTotal + tank.maintenanceTotal);
    var requiredSaving = tank.escalationFactor > 0
      ? equipmentAndUpkeepDiff / tank.escalationFactor
      : 0;

    /* ---------------- flow and input sizing ---------------- */

    var peakGpm = gallons * PEAK_HOUR_SHARE / PEAK_RUN_MINUTES;
    var requiredBtuh = btuhForGpm(peakGpm, deltaT);
    var requiredKw = requiredBtuh / BTU_PER_KWH;
    var maxGpmGas = gpmForBtuh(TYPICAL_GAS_BTUH, deltaT);
    var maxGpmElectric = gpmForBtuh(TYPICAL_ELECTRIC_KW * BTU_PER_KWH, deltaT);

    /* ---------------- series ---------------- */

    var series = [];
    for (var s = 0; s <= horizon; s++) {
      series.push({ year: s, tank: tank.rows[s].cumulative, tankless: tankless.rows[s].cumulative });
    }

    var difference = tankless.total - tank.total;

    /* ---------------- warnings ---------------- */

    if (gallons <= 0) warnings.push("Enter how many gallons of hot water the household uses a day; without it no energy can be calculated.");
    if (deltaT <= 0) warnings.push("The target temperature must be above the incoming water temperature.");
    if (deltaT > 0 && deltaT < 40) warnings.push("A temperature rise below 40 °F is low for a water heater; check the incoming temperature in winter.");
    if (household > 0 && gallons > 0) {
      var perPerson = gallons / household;
      if (perPerson < 10) warnings.push("That is under 10 gallons a person a day, below a typical household's use; the energy saving will look small.");
      if (perPerson > 40) warnings.push("That is over 40 gallons a person a day, above a typical household's use; check the figure.");
    }
    if (tank.efficiency > 0.95) warnings.push("A storage tank above 0.95 UEF is unusual for gas; electric storage tops out around 0.95.");
    if (tankless.efficiency > 1) warnings.push("A UEF above 1.0 is only possible for heat-pump water heaters, not for a gas or resistance tankless unit.");
    if (requiredKw > TYPICAL_ELECTRIC_KW && fuelType === "electric") {
      warnings.push("An electric tankless unit of " + Math.round(requiredKw) + " kW needs a large electrical service; most homes would need a panel upgrade.");
    }
    if (requiredBtuh > TYPICAL_GAS_BTUH && fuelType === "gas") {
      warnings.push("That peak draw exceeds the input of a typical 199,000 BTU/h gas tankless unit; you would limit simultaneous fixtures.");
    }
    if (tank.lifespan < horizon) {
      warnings.push("The tank is replaced inside the horizon, so its equipment cost is counted twice.");
    }

    return {
      horizonYears: horizon,
      fuelType: fuelType,
      energyRate: rate,
      escalationPct: escalationPct,
      household: household,
      gallonsPerDay: gallons,
      gallonsPerPerson: household > 0 ? gallons / household : 0,
      incomingTempF: incoming,
      targetTempF: target,
      deltaT: deltaT,
      btuPerGallon: perGallonBtu,
      dailyBtu: dailyBtu,
      annualBtu: annualBtu,
      annualMmbTU: annualMmbTU,
      energyUnit: fuelType === "electric" ? "kWh" : "therms",
      tank: tank,
      tankless: tankless,
      tenYear: tenYear,
      fifteenYear: fifteenYear,
      cheaper: difference < 0 ? "tankless" : (difference > 0 ? "tank" : "tie"),
      difference: difference,
      paybackYears: paybackYears,
      upfrontPremium: upfrontPremium,
      annualEnergySaving: annualEnergySaving,
      annualUpkeepSaving: annualUpkeepSaving,
      annualSaving: annualSaving,
      requiredSaving: requiredSaving,
      peakGpm: peakGpm,
      peakGallonsPerHour: peakGpm * 60,
      requiredBtuh: requiredBtuh,
      requiredKw: requiredKw,
      maxGpmGas: maxGpmGas,
      maxGpmElectric: maxGpmElectric,
      typicalGasBtuh: TYPICAL_GAS_BTUH,
      typicalElectricKw: TYPICAL_ELECTRIC_KW,
      series: series,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    btuPerGallon: btuPerGallon,
    gpmForBtuh: gpmForBtuh,
    btuhForGpm: btuhForGpm,
    annualFuel: annualFuel,
    escalationSum: escalationSum,
    unitsOverHorizon: unitsOverHorizon,
    DEFAULTS: DEFAULTS,
    BTU_PER_KWH: BTU_PER_KWH,
    BTU_PER_THERM: BTU_PER_THERM,
    LB_PER_GALLON: LB_PER_GALLON,
    BTUH_PER_GPM_DEGF: BTUH_PER_GPM_DEGF,
    PEAK_HOUR_SHARE: PEAK_HOUR_SHARE,
    PEAK_RUN_MINUTES: PEAK_RUN_MINUTES
  };
});
