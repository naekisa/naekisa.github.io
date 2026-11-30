/*!
 * Commute vs. Remote Work — cost and time core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.CommuteCalc) and from tests (module.exports).
 *
 * Framework
 *  - One working year is turned into two money numbers per schedule: cash out
 *    of pocket (driving, parking, tolls, home-office running costs) and the
 *    time spent travelling, which is reported in hours and optionally priced
 *    at an hourly value the caller chooses.
 *  - Distances are entered in miles or kilometres; fuel economy is always per
 *    US gallon, which the UI labels.
 *  - Nothing here decides whether remote work is allowed or advisable; it only
 *    prices the two schedules the caller describes.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CommuteCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var KM_PER_MILE = 1.609344;
  var MILES_PER_KM = 1 / KM_PER_MILE;

  var DEFAULTS = {
    currency: "USD",
    distanceUnit: "mi",
    oneWayDistance: 12,
    daysPerWeek: 5,
    weeksPerYear: 48,
    remoteDaysPerWeek: 2,
    minutesEachWay: 25,
    mpg: 26,
    fuelPricePerGal: 3.35,
    wearPerDistance: 0.10,
    parkingPerDay: 8,
    tollsPerDay: 2.25,
    homeOfficePerDay: 2.50,
    timeValuePerHour: 28
  };

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* ---------- one schedule of the week ---------- */

  /**
   * Cost and time of one weekly schedule.
   * @param {Object} p normalised parameters (see normalise)
   * @param {number} remoteDays days worked from home in the week
   */
  function schedule(p, remoteDays) {
    var remote = clamp(Math.round(remoteDays), 0, p.daysPerWeek);
    var commuteDaysPerYear = (p.daysPerWeek - remote) * p.weeksPerYear;
    var miles = p.oneWayDistance * 2 * commuteDaysPerYear;

    // fuel economy is quoted per US gallon, so the distance is taken in miles
    var milesForFuel = p.unit === "km" ? miles * MILES_PER_KM : miles;
    var fuelCost = p.mpg > 0 ? (milesForFuel / p.mpg) * p.fuelPricePerGal : 0;
    var wearCost = miles * p.wearPerUnit;
    var parkingCost = p.parkingPerDay * commuteDaysPerYear;
    var tollsCost = p.tollsPerDay * commuteDaysPerYear;
    var drivingCost = fuelCost + wearCost;
    var cashCost = drivingCost + parkingCost + tollsCost;
    var homeOfficeCost = remote * p.weeksPerYear * p.homeOfficePerDay;
    var totalCash = cashCost + homeOfficeCost;

    var hours = (p.minutesEachWay * 2 * commuteDaysPerYear) / 60;
    var timeValue = hours * p.timeValuePerHour;

    return {
      remoteDays: remote,
      commuteDaysPerYear: commuteDaysPerYear,
      miles: miles,
      fuelCost: fuelCost,
      wearCost: wearCost,
      drivingCost: drivingCost,
      parkingCost: parkingCost,
      tollsCost: tollsCost,
      cashCost: cashCost,
      homeOfficeCost: homeOfficeCost,
      totalCash: totalCash,
      hours: hours,
      timeValue: timeValue,
      totalWithTime: totalCash + timeValue
    };
  }

  /* ---------- normalisation ---------- */

  function normalise(input) {
    var i = input || {};
    var unit = i.distanceUnit === "km" ? "km" : "mi";
    var daysPerWeek = Math.round(clamp(toNumber(i.daysPerWeek, 5), 1, 7));
    var weeksPerYear = Math.round(clamp(toNumber(i.weeksPerYear, 48), 1, 52));
    var oneWay = Math.max(0, toNumber(i.oneWayDistance));
    var wearEntered = Math.max(0, toNumber(i.wearPerDistance));

    return {
      unit: unit,
      oneWayDistance: oneWay,
      daysPerWeek: daysPerWeek,
      weeksPerYear: weeksPerYear,
      remoteDaysPerWeek: clamp(Math.round(toNumber(i.remoteDaysPerWeek, 0)), 0, daysPerWeek),
      minutesEachWay: clamp(toNumber(i.minutesEachWay), 0, 600),
      mpg: clamp(toNumber(i.mpg), 0, 300),
      fuelPricePerGal: Math.max(0, toNumber(i.fuelPricePerGal)),
     wearPerUnit: wearEntered,
      parkingPerDay: Math.max(0, toNumber(i.parkingPerDay)),
      tollsPerDay: Math.max(0, toNumber(i.tollsPerDay)),
      homeOfficePerDay: Math.max(0, toNumber(i.homeOfficePerDay)),
      timeValuePerHour: clamp(toNumber(i.timeValuePerHour), 0, 2000)
    };
  }

  /* ---------- main computation ---------- */

  function compute(input) {
    var p = normalise(input);
    var warnings = [];

    var everyDay = schedule(p, 0);
    var current = schedule(p, p.remoteDaysPerWeek);
    var fullyRemote = schedule(p, p.daysPerWeek);

    var savingsCash = everyDay.totalCash - current.totalCash;
    var savingsHours = everyDay.hours - current.hours;
    var savingsWithTime = everyDay.totalWithTime - current.totalWithTime;
    var remoteDaysPerYear = p.remoteDaysPerWeek * p.weeksPerYear;
    var perRemoteDay = remoteDaysPerYear > 0 ? savingsCash / remoteDaysPerYear : 0;
    var effectiveHourly = savingsHours > 0 ? savingsCash / savingsHours : null;

    var fullyRemoteCash = everyDay.totalCash - fullyRemote.totalCash;
    var fullyRemoteHours = everyDay.hours - fullyRemote.hours;

    /* one entry per working week: what the year costs with 0, 1, … remote days */
    var series = [];
    for (var r = 0; r <= p.daysPerWeek; r++) {
      var row = schedule(p, r);
      series.push({
        remoteDaysPerWeek: r,
        cash: row.totalCash,
        withTime: row.totalWithTime,
        hours: row.hours,
        miles: row.miles
      });
    }

    if (p.oneWayDistance <= 0) warnings.push("Enter the one-way distance of your commute to price the drive.");
    if (p.mpg <= 0 && p.fuelPricePerGal > 0) warnings.push("Fuel economy is zero, so fuel cost is left out. Enter your miles per gallon.");
    if (p.remoteDaysPerWeek >= p.daysPerWeek) warnings.push("Every working day is remote, so no commuting costs are counted at all.");
    if (p.remoteDaysPerWeek > 0 && p.homeOfficePerDay > current.cashCost / Math.max(1, remoteDaysPerYear) && current.cashCost > 0) {
      warnings.push("Your home-office cost per remote day is higher than the driving cost per commute day, so remote days add money here.");
    }
    if (p.timeValuePerHour === 0) warnings.push("Time is valued at zero, so the hours saved are reported but not priced.");

    return {
      unit: p.unit,
      daysPerWeek: p.daysPerWeek,
      weeksPerYear: p.weeksPerYear,
      workingDaysPerYear: p.daysPerWeek * p.weeksPerYear,
      remoteDaysPerWeek: p.remoteDaysPerWeek,
      remoteDaysPerYear: remoteDaysPerYear,
      minutesEachWay: p.minutesEachWay,
      oneWayDistance: p.oneWayDistance,
      commuteDistancePerDay: p.oneWayDistance * 2,
      mpg: p.mpg,
      fuelPricePerGal: p.fuelPricePerGal,
      wearPerDistance: p.wearPerUnit,
      parkingPerDay: p.parkingPerDay,
      tollsPerDay: p.tollsPerDay,
      homeOfficePerDay: p.homeOfficePerDay,
      timeValuePerHour: p.timeValuePerHour,
      everyDay: everyDay,
      current: current,
      fullyRemote: fullyRemote,
      savingsCash: savingsCash,
      savingsHours: savingsHours,
      savingsWithTime: savingsWithTime,
      perRemoteDay: perRemoteDay,
      effectiveHourly: effectiveHourly,
      fullyRemoteCash: fullyRemoteCash,
      fullyRemoteHours: fullyRemoteHours,
      milesAvoided: everyDay.miles - current.miles,
      costPerCommuteDay: current.commuteDaysPerYear > 0 ? current.cashCost / current.commuteDaysPerYear : null,
      fuelPerMile: everyDay.miles > 0 ? everyDay.fuelCost / everyDay.miles : 0,
      series: series,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    schedule: schedule,
    normalise: normalise,
    DEFAULTS: DEFAULTS,
    KM_PER_MILE: KM_PER_MILE,
    MILES_PER_KM: MILES_PER_KM
  };
});
