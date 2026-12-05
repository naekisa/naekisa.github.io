/*!
 * Hot Tub Operating Cost — core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.TubCalc) and from tests (module.exports).
 *
 * Framework
 *  - A hot tub loses heat in two ways. Through the cover, all the time: a
 *    surface heat-loss coefficient times the water surface times the gap
 *    between the water and the air. And through the open surface whenever the
 *    cover is off, where evaporation makes the same surface lose heat several
 *    times faster.
 *  - The heat that leaves has to be put back. A resistance heater turns one
 *    kilowatt-hour of electricity into 3,412 Btu of heat; a heat pump moves
 *    two to four times that per kilowatt-hour, which is why the choice of
 *    heater changes the bill more than the choice of tub.
 *  - The shell, cabinet, plumbing and frame leak a little more, so the surface
 *    loss is multiplied by a shell factor between 1.10 and 1.40 depending on
 *    how well the tub is insulated.
 *  - Heating the water from the tap on fill day is a separate, one-off cost:
 *    the mass of the water times 8.33 lb per gallon times the temperature rise.
 *  - A circulation pump runs all day whether or not anyone is in the tub, so
 *    its wattage is added as a flat monthly block on top of the heat.
 *  - Everything here is an estimate. Real tubs differ by brand, by wind, by how
 *    often the lid is left off, and by how cold the winter actually is.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TubCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    volumeGal: 350,
    lengthFt: 7,
    widthFt: 7,
    setpointF: 102,
    ambientF: 40,
    cover: "foam",
    shell: "full",
    openHoursPerWeek: 5,
    pricePerKwh: 0.17,
    heater: "resistance",
    heaterKw: 5.5,
    hpCop: 3.5,
    fillTempF: 55,
    pumpWatts: 60
  };

  /* Btu per hour, per square foot of water surface, per °F of difference
     between the water and the air. A 4-inch foam cover is the best case; an
     open surface loses heat mostly by evaporation, several times faster. */
  var COVER_U = {
    foam: { u: 0.35, label: "Foam cover, 4 in, snug" },
    vinyl: { u: 0.8, label: "Vinyl cover, thin or ill-fitting" },
    none: { u: 3.0, label: "No cover" }
  };

  var U_OPEN = 3.0;

  /* Extra loss through the shell, cabinet and plumbing, as a multiplier on the
     surface figure. */
  var SHELL = {
    full: { factor: 1.10, label: "Full foam insulation" },
    partial: { factor: 1.22, label: "Partial or older insulation" },
    none: { factor: 1.40, label: "Bare cabinet, no insulation" }
  };

  var AMBIENTS = [30, 40, 50, 60, 70, 80];
  var BTU_PER_KWH = 3412;
  var LB_PER_GAL = 8.33;
  var WEEKS_PER_YEAR = 52;

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function copOf(input) {
    if (input.heater === "heatpump") return clamp(toNumber(input.hpCop, DEFAULTS.hpCop), 1, 6);
    return 1;
  }

  /* Weekly heat lost through covered hours and open hours, in Btu. */
  function weeklyLoss(spec) {
    var deltaT = Math.max(0, spec.setpointF - spec.ambientF);
    var area = spec.areaSqft;
    var coveredHours = Math.max(0, 168 - spec.openHoursPerWeek);
    var coveredBtu = spec.coverU * area * deltaT * coveredHours;
    var openBtu = U_OPEN * area * deltaT * spec.openHoursPerWeek * spec.openMultiplier;
    return {
      deltaT: deltaT,
      coveredBtu: coveredBtu,
      openBtu: openBtu,
      totalBtu: (coveredBtu + openBtu) * spec.shellFactor
    };
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var volumeGal = clamp(toNumber(i.volumeGal, DEFAULTS.volumeGal), 50, 2000);
    var lengthFt = clamp(toNumber(i.lengthFt, DEFAULTS.lengthFt), 1, 30);
    var widthFt = clamp(toNumber(i.widthFt, DEFAULTS.widthFt), 1, 30);
    var setpointF = clamp(toNumber(i.setpointF, DEFAULTS.setpointF), 60, 110);
    var ambientF = clamp(toNumber(i.ambientF, DEFAULTS.ambientF), -20, 100);
    var openHoursPerWeek = clamp(toNumber(i.openHoursPerWeek, DEFAULTS.openHoursPerWeek), 0, 168);
    var pricePerKwh = Math.max(0, toNumber(i.pricePerKwh, DEFAULTS.pricePerKwh));
    var heaterKw = clamp(toNumber(i.heaterKw, DEFAULTS.heaterKw), 0.5, 30);
    var fillTempF = clamp(toNumber(i.fillTempF, DEFAULTS.fillTempF), 33, 90);
    var hpCop = clamp(toNumber(i.hpCop, DEFAULTS.hpCop), 1, 6);
    var pumpWatts = clamp(toNumber(i.pumpWatts, DEFAULTS.pumpWatts), 0, 1500);

    var coverKey = COVER_U[i.cover] ? i.cover : DEFAULTS.cover;
    var shellKey = SHELL[i.shell] ? i.shell : DEFAULTS.shell;
    var heater = i.heater === "heatpump" ? "heatpump" : "resistance";

    var areaSqft = lengthFt * widthFt;
    var cop = heater === "heatpump" ? hpCop : 1;

    var spec = {
      setpointF: setpointF,
      ambientF: ambientF,
      areaSqft: areaSqft,
      coverU: COVER_U[coverKey].u,
      shellFactor: SHELL[shellKey].factor,
      openHoursPerWeek: openHoursPerWeek,
      openMultiplier: 1
    };

    var loss = weeklyLoss(spec);
    var weeklyKwhHeat = loss.totalBtu / BTU_PER_KWH;
    var weeklyKwh = weeklyKwhHeat / cop;
    var monthlyKwh = weeklyKwh * WEEKS_PER_YEAR / 12;
    var annualKwh = weeklyKwh * WEEKS_PER_YEAR;

    var monthlyCost = monthlyKwh * pricePerKwh;
    var annualCost = annualKwh * pricePerKwh;
    var dailyKwh = weeklyKwh / 7;
    var dailyCost = dailyKwh * pricePerKwh;

    /* the circulation pump, running every hour of every day */
    var pumpDailyKwh = pumpWatts / 1000 * 24;
    var pumpMonthlyKwh = pumpDailyKwh * 365 / 12;
    var pumpAnnualKwh = pumpDailyKwh * 365;
    var pumpMonthlyCost = pumpMonthlyKwh * pricePerKwh;
    var pumpAnnualCost = pumpAnnualKwh * pricePerKwh;

    var heatMonthlyKwh = monthlyKwh;
    var heatMonthlyCost = monthlyCost;
    monthlyKwh = heatMonthlyKwh + pumpMonthlyKwh;
    monthlyCost = monthlyKwh * pricePerKwh;
    annualKwh = annualKwh + pumpAnnualKwh;
    annualCost = annualKwh * pricePerKwh;
    dailyKwh = monthlyKwh / (365 / 12);
    dailyCost = dailyKwh * pricePerKwh;

    /* the same tub with the cover left off all week */
    var noCoverLoss = weeklyLoss({
      setpointF: setpointF,
      ambientF: ambientF,
      areaSqft: areaSqft,
      coverU: U_OPEN,
      shellFactor: SHELL[shellKey].factor,
      openHoursPerWeek: 0,
      openMultiplier: 1
    });
    var noCoverAnnualKwh = noCoverLoss.totalBtu / BTU_PER_KWH * WEEKS_PER_YEAR / cop;
    var noCoverAnnualCost = noCoverAnnualKwh * pricePerKwh;

    /* resistance against a heat pump, on the same delivered heat — the pump
       draws the same either way, so it is left out of both sides */
    var heatAnnualKwh = heatMonthlyKwh * 12;
    var annualKwhResistance = heatAnnualKwh * cop;
    var annualCostResistance = annualKwhResistance * pricePerKwh;
    var annualKwhHeatPump = annualKwhResistance / hpCop;
    var annualCostHeatPump = annualKwhHeatPump * pricePerKwh;
    var heatPumpSaving = annualCostResistance - annualCostHeatPump;

    /* a cover is worth what the open surface would have cost, pump aside */
    var coverSaving = noCoverAnnualCost - (heatMonthlyCost * 12);
    var coverSavingPct = noCoverAnnualCost > 0 ? coverSaving / noCoverAnnualCost : 0;

    /* fill-day heat-up */
    var heatUpBtu = volumeGal * LB_PER_GAL * Math.max(0, setpointF - fillTempF);
    var heatUpKwhHeat = heatUpBtu / BTU_PER_KWH;
    var heatUpKwh = heatUpKwhHeat / cop;
    var heatUpCost = heatUpKwh * pricePerKwh;
    var heatUpHours = heaterKw > 0 ? heatUpBtu / (heaterKw * BTU_PER_KWH * cop) : 0;

    /* every cover type at these settings */
    var coverRows = Object.keys(COVER_U).map(function (key) {
      var l = weeklyLoss({
        setpointF: setpointF,
        ambientF: ambientF,
        areaSqft: areaSqft,
        coverU: COVER_U[key].u,
        shellFactor: SHELL[shellKey].factor,
        openHoursPerWeek: openHoursPerWeek,
        openMultiplier: 1
      });
      var kwh = l.totalBtu / BTU_PER_KWH * WEEKS_PER_YEAR / 12 / cop;
      return {
        key: key,
        label: COVER_U[key].label,
        u: COVER_U[key].u,
        monthlyKwh: kwh,
        monthlyCost: kwh * pricePerKwh,
        annualCost: kwh * pricePerKwh * 12,
        isCurrent: key === coverKey
      };
    });

    /* the same tub at a range of outdoor temperatures */
    var ambientRows = AMBIENTS.map(function (amb) {
      var l = weeklyLoss({
        setpointF: setpointF,
        ambientF: amb,
        areaSqft: areaSqft,
        coverU: COVER_U[coverKey].u,
        shellFactor: SHELL[shellKey].factor,
        openHoursPerWeek: openHoursPerWeek,
        openMultiplier: 1
      });
      var kwh = l.totalBtu / BTU_PER_KWH * WEEKS_PER_YEAR / 12 / cop;
      return {
        ambientF: amb,
        deltaT: l.deltaT,
        monthlyKwh: kwh,
        monthlyCost: kwh * pricePerKwh,
        isCurrent: Math.abs(amb - ambientF) < 0.5
      };
    });

    /* ---------------- diagnostics ---------------- */
    if (volumeGal < 150) warnings.push("Under 150 gallons is a small two-person tub; the loss figures still apply, but pumps and jets start to dominate the bill.");
    if (setpointF > 104) warnings.push("Above 104 °F is hotter than most public health codes allow in a spa, and it costs more to hold.");
    if (setpointF - ambientF > 80) warnings.push("A water-to-air gap above 80 °F is a tub held hot in real winter — expect the top of the range and a slower heat pump.");
    if (openHoursPerWeek > 21) warnings.push("More than three hours a day with the cover off is a heavily used tub; the open-surface loss will dominate the estimate.");
    if (coverKey === "none") warnings.push("With no cover the tub loses several times more heat and evaporates a lot of water — the saving shown below is what a cover would be worth.");
    if (heater === "heatpump" && ambientF < 40) warnings.push("A heat pump's COP falls as the air gets colder; below about 40 °F many models switch to a resistance element, so the saving shown is optimistic.");
    if (pricePerKwh < 0.08) warnings.push("Under 8 cents a kWh is below the US residential average in 2026 — check whether the rate includes delivery charges.");
    if (pricePerKwh > 0.45) warnings.push("Above 45 cents a kWh is among the highest US residential rates; check the tariff before trusting the total.");
    if (pumpWatts > 400) warnings.push("A circulation pump over 400 W running all day is unusual; most are 50 to 100 W, and some tubs run the jet pumps on a timer instead.");
    if (heatUpHours > 36) warnings.push("More than a day and a half to heat from the tap means a small heater for this volume.")

    return {
      areaSqft: areaSqft,
      volumeGal: volumeGal,
      setpointF: setpointF,
      ambientF: ambientF,
      deltaT: loss.deltaT,
      coverKey: coverKey,
      coverLabel: COVER_U[coverKey].label,
      shellKey: shellKey,
      shellLabel: SHELL[shellKey].label,
      shellFactor: SHELL[shellKey].factor,
      openHoursPerWeek: openHoursPerWeek,
      heater: heater,
      cop: cop,
      heaterKw: heaterKw,
      pricePerKwh: pricePerKwh,
      weeklyBtu: loss.totalBtu,
      coveredBtu: loss.coveredBtu * SHELL[shellKey].factor,
      openBtu: loss.openBtu * SHELL[shellKey].factor,
      monthlyKwh: monthlyKwh,
      annualKwh: annualKwh,
      heatMonthlyKwh: heatMonthlyKwh,
      heatMonthlyCost: heatMonthlyCost,
      heatAnnualKwh: heatAnnualKwh,
      heatAnnualCost: heatAnnualKwh * pricePerKwh,
      pumpWatts: pumpWatts,
      pumpMonthlyKwh: pumpMonthlyKwh,
      pumpMonthlyCost: pumpMonthlyCost,
      pumpAnnualCost: pumpAnnualCost,
      monthlyCost: monthlyCost,
      annualCost: annualCost,
      dailyKwh: dailyKwh,
      dailyCost: dailyCost,
      noCoverAnnualCost: noCoverAnnualCost,
      noCoverAnnualKwh: noCoverAnnualKwh,
      coverSaving: coverSaving,
      coverSavingPct: coverSavingPct,
      annualKwhResistance: annualKwhResistance,
      annualCostResistance: annualCostResistance,
      annualKwhHeatPump: annualKwhHeatPump,
      annualCostHeatPump: annualCostHeatPump,
      heatPumpSaving: heatPumpSaving,
      heatUpBtu: heatUpBtu,
      heatUpKwh: heatUpKwh,
      heatUpCost: heatUpCost,
      heatUpHours: heatUpHours,
      coverRows: coverRows,
      ambientRows: ambientRows,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    weeklyLoss: weeklyLoss,
    COVER_U: COVER_U,
    SHELL: SHELL,
    AMBIENTS: AMBIENTS,
    BTU_PER_KWH: BTU_PER_KWH,
    DEFAULTS: DEFAULTS
  };
});
