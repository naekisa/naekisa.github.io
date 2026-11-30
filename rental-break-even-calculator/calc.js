/*!
 * Short-Term Rental Break-Even — cost core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.RentalCalc) and from tests (module.exports).
 *
 * Framework
 *  - One occupied night earns the nightly rate less platform and processing fees
 *    less the per-night costs of hosting. A turnover adds a cleaning fee and a
 *    cleaning cost.
 *  - Fixed monthly costs — the ones you pay whether or not anyone books — are
 *    divided by the contribution of one occupied night to give the break-even
 *    number of nights and the break-even occupancy.
 *  - Occupancy taxes collected from guests are not revenue and are left out;
 *    the calculator never gives tax advice.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RentalCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    mortgage: 1450,
    propertyTax: 280,
    insurance: 210,
    hoa: 0,
    utilities: 240,
    software: 85,
    supplies: 110,
    nightlyRate: 165,
    avgStayNights: 3,
    cleaningFee: 90,
    cleaningCost: 90,
    platformFeePct: 3,
    processingPct: 3,
    perNightVariable: 8,
    availableNights: 30,
    occupancyPct: 65,
    ltrRent: 1700,
    ltrVacancyPct: 5
  };

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* ---------- main ---------- */

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var ownerMonthly = Math.max(0, toNumber(i.mortgage)) + Math.max(0, toNumber(i.propertyTax)) +
      Math.max(0, toNumber(i.insurance)) + Math.max(0, toNumber(i.hoa));
    var strMonthly = Math.max(0, toNumber(i.utilities)) + Math.max(0, toNumber(i.software)) +
      Math.max(0, toNumber(i.supplies));
    var fixedMonthly = ownerMonthly + strMonthly;

    var rate = Math.max(0, toNumber(i.nightlyRate));
    var stay = clamp(toNumber(i.avgStayNights, 3), 1, 60);
    var cleaningFee = Math.max(0, toNumber(i.cleaningFee));
    var cleaningCost = Math.max(0, toNumber(i.cleaningCost));
    var platformPct = clamp(toNumber(i.platformFeePct), 0, 50);
    var processingPct = clamp(toNumber(i.processingPct), 0, 20);
    var feeRate = (platformPct + processingPct) / 100;
    var perNight = Math.max(0, toNumber(i.perNightVariable));
    var available = clamp(toNumber(i.availableNights, 30), 1, 31);
    var occupancyPct = clamp(toNumber(i.occupancyPct, 65), 0, 100);

    var netRatePerNight = rate * (1 - feeRate) - perNight;
    var cleaningNetPerBooking = cleaningFee * (1 - feeRate) - cleaningCost;
    var cleaningPerNight = cleaningNetPerBooking / stay;
    var contributionPerNight = netRatePerNight + cleaningPerNight;

    var breakEvenNights = contributionPerNight > 0 ? fixedMonthly / contributionPerNight : null;
    var breakEvenOccupancyPct = breakEvenNights === null ? null : (breakEvenNights / available) * 100;

    /* ----- one month at a given occupancy ----- */
    function month(occPct) {
      var occ = clamp(occPct, 0, 100) / 100;
      var nights = available * occ;
      var turnovers = nights / stay;
      var gross = nights * rate + turnovers * cleaningFee;
      var fees = gross * feeRate;
      var cleaning = turnovers * cleaningCost;
      var variable = nights * perNight;
      var beforeFixed = gross - fees - cleaning - variable;
      return {
        occupancyPct: clamp(occPct, 0, 100),
        nights: nights,
        turnovers: turnovers,
        gross: gross,
        fees: fees,
        cleaning: cleaning,
        variable: variable,
        beforeFixed: beforeFixed,
        net: beforeFixed - fixedMonthly,
        perNight: nights > 0 ? (beforeFixed - fixedMonthly) / nights : null,
        revPAR: beforeFixed / available
      };
    }

    var chosen = month(occupancyPct);

    /* ----- long-term rental alternative ----- */
    var ltrRent = Math.max(0, toNumber(i.ltrRent));
    var ltrVacancy = clamp(toNumber(i.ltrVacancyPct, 5), 0, 50) / 100;
    var ltrGrossYear = ltrRent * 12 * (1 - ltrVacancy);
    var ltrNetYear = ltrGrossYear - ownerMonthly * 12;
    var strNetYear = chosen.net * 12;

    /* ----- chart ----- */
    var series = [];
    for (var p = 0; p <= 100; p += 5) {
      var m = month(p);
      series.push({ occupancyPct: p, net: m.net, beforeFixed: m.beforeFixed });
    }

    /* ----- scenarios for the table ----- */
    var scenarios = [40, 50, 60, 70, 80].map(function (p) { return month(p); });

    if (rate <= 0) warnings.push("Enter the nightly rate you would charge — every figure depends on it.");
    if (contributionPerNight <= 0 && rate > 0) {
      warnings.push("After platform fees and per-night costs, one occupied night contributes nothing toward the fixed costs. Check the rate, the fees and the cleaning figures.");
    }
    if (breakEvenOccupancyPct !== null && breakEvenOccupancyPct > 100) {
      warnings.push("Even at 100% occupancy this property does not cover its fixed monthly costs of " +
        Math.round(fixedMonthly) + ". The gap is " + Math.round(Math.abs(chosen.net)) + " a month at your current occupancy.");
    }
    if (occupancyPct >= 95) warnings.push("95% occupancy or more leaves no room for maintenance, owner stays or a bad month; the model still takes the figure at face value.");
    if (cleaningFee > 0 && cleaningCost > cleaningFee) warnings.push("The cleaning cost is higher than the cleaning fee charged to guests, so each turnover loses money on cleaning.");
    if (chosen.nights > 0 && chosen.turnovers > 0 && stay < 2) warnings.push("One-night stays mean a cleaning turnover for every night; the cleaning margin is spread over a single night.");

    return {
      ownerMonthly: ownerMonthly,
      strMonthly: strMonthly,
      fixedMonthly: fixedMonthly,
      rate: rate,
      avgStayNights: stay,
      cleaningFee: cleaningFee,
      cleaningCost: cleaningCost,
      feeRate: feeRate,
      platformPct: platformPct,
      processingPct: processingPct,
      perNight: perNight,
      availableNights: available,
      occupancyPct: occupancyPct,
      netRatePerNight: netRatePerNight,
      cleaningNetPerBooking: cleaningNetPerBooking,
      cleaningPerNight: cleaningPerNight,
      contributionPerNight: contributionPerNight,
      breakEvenNights: breakEvenNights,
      breakEvenOccupancyPct: breakEvenOccupancyPct,
      chosen: chosen,
      scenarios: scenarios,
      ltr: {
        rent: ltrRent,
        vacancyPct: ltrVacancy * 100,
        grossYear: ltrGrossYear,
        netYear: ltrNetYear
      },
      strNetYear: strNetYear,
      advantage: strNetYear - ltrNetYear,
      series: series,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    DEFAULTS: DEFAULTS
  };
});
