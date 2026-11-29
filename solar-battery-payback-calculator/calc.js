/*!
 * Solar + Home Battery Payback & Bill Offset — core math
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.SolarCalc) and from tests (module.exports).
 *
 * Framework
 *  - Production falls each year by the degradation rate.
 *  - The electricity price rises each year by the escalation rate.
 *  - Self-consumed energy is worth the retail rate; exported energy is worth
 *    the export rate; battery round-trip losses are taken off the energy that
 *    passes through the battery.
 *  - Payback is the first year in which cumulative savings cover the net cost.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SolarCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var HORIZON_YEARS = 25;

  var DEFAULTS = {
    currency: "USD",
    systemKw: 8,
    yieldPerKw: 1400,
    degradationPct: 0.5,
    installCost: 24000,
    incentivePct: 30,
    monthlyBill: 180,
    monthlyKwh: 900,
    escalationPct: 3.5,
    selfConsumptionPct: 60,
    exportRate: 0.08,
    battery: {
      enabled: true,
      cost: 9000,
      capacityKwh: 13.5,
      efficiencyPct: 90,
      selfConsumptionPct: 85
    },
    maintenancePerYear: 150,
    horizonYears: HORIZON_YEARS
  };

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
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }

  /** Electricity price implied by a monthly bill and usage. */
  function impliedRate(monthlyBill, monthlyKwh) {
    var kwh = Math.max(0, toNumber(monthlyKwh));
    if (kwh <= 0) return 0;
    return Math.max(0, toNumber(monthlyBill)) / kwh;
  }

  /** Year-by-year savings detail for one configuration. */
  function yearRows(opts) {
    var rows = [];
    for (var y = 1; y <= opts.years; y++) {
      var production = opts.systemKw * opts.yieldPerKw * Math.pow(1 - opts.degradation, y - 1);
      var rate = opts.rate0 * Math.pow(1 + opts.escalation, y - 1);
      var consumption = opts.annualKwh;
      var selfKwh = Math.min(production * opts.selfShare, consumption);
      var exportKwh = Math.max(0, production - selfKwh);
      var savings = selfKwh * rate + exportKwh * opts.exportRate;
      var billWithout = consumption * rate;
      var billWith = Math.max(0, billWithout - savings);
      rows.push({
        year: y,
        production: production,
        rate: rate,
        selfKwh: selfKwh,
        exportKwh: exportKwh,
        savings: savings,
        billWithout: billWithout,
        billWith: billWith,
        offsetPct: billWithout > 0 ? clamp(savings / billWithout, 0, 1) * 100 : 0
      });
    }
    return rows;
  }

  /** Cumulative net cash position: savings minus cost minus maintenance. */
  function cumulativeSeries(rows, netCost, maintenance) {
    var out = [{ year: 0, cumulative: -netCost }];
    var running = -netCost;
    rows.forEach(function (r) {
      running += r.savings - maintenance;
      out.push({ year: r.year, cumulative: running });
    });
    return out;
  }

  /** First year where the cumulative figure turns positive, interpolated. */
  function paybackYear(series) {
    for (var i = 1; i < series.length; i++) {
      if (series[i].cumulative >= 0) {
        var prev = series[i - 1].cumulative;
        var now = series[i].cumulative;
        var span = now - prev;
        var fraction = span > 0 ? (-prev) / span : 0;
        return series[i - 1].year + fraction;
      }
    }
    return null;
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var systemKw = Math.max(0, toNumber(i.systemKw));
    var yieldPerKw = Math.max(0, toNumber(i.yieldPerKw, 1400));
    var degradation = clamp(toNumber(i.degradationPct), 0, 5) / 100;
    var installCost = Math.max(0, toNumber(i.installCost));
    var incentivePct = clamp(toNumber(i.incentivePct), 0, 100);
    var monthlyBill = Math.max(0, toNumber(i.monthlyBill));
    var monthlyKwh = Math.max(0, toNumber(i.monthlyKwh));
    var escalation = clamp(toNumber(i.escalationPct), 0, 20) / 100;
    var baseShare = clamp(toNumber(i.selfConsumptionPct), 0, 100) / 100;
    var exportRate = Math.max(0, toNumber(i.exportRate));
    var maintenance = Math.max(0, toNumber(i.maintenancePerYear));
    var years = Math.round(clamp(toNumber(i.horizonYears, HORIZON_YEARS), 5, 30));

    var b = i.battery || {};
    var batteryEnabled = !!b.enabled;
    var batteryCost = Math.max(0, toNumber(b.cost));
    var batteryCapacity = Math.max(0, toNumber(b.capacityKwh));
    var batteryEff = clamp(toNumber(b.efficiencyPct, 90), 50, 100) / 100;
    var batteryShare = clamp(toNumber(b.selfConsumptionPct, 85), 0, 100) / 100;

    var rate0 = impliedRate(monthlyBill, monthlyKwh);
    var annualKwh = monthlyKwh * 12;
    var annualProduction = systemKw * yieldPerKw;

    var shared = {
      systemKw: systemKw,
      yieldPerKw: yieldPerKw,
      degradation: degradation,
      rate0: rate0,
      annualKwh: annualKwh,
      escalation: escalation,
      exportRate: exportRate,
      years: years
    };

    /* ---------- solar only ---------- */
    var solarRows = yearRows(extend(shared, { selfShare: baseShare }));
    var solarNetCost = installCost * (1 - incentivePct / 100);
    var solarSeries = cumulativeSeries(solarRows, solarNetCost, maintenance);
    var solarTotalSavings = solarRows.reduce(function (a, r) { return a + r.savings; }, 0);

    /* ---------- solar + battery ---------- */
    // Energy above what the house used directly now goes through the battery,
    // and part of it is lost on the way in and out again.
    var batteryRows = yearRows(extend(shared, { selfShare: Math.max(baseShare, batteryShare) }));
    var batteryExtraSavings = 0;
    var batteryThroughput = 0;
    batteryRows.forEach(function (r, idx) {
      var extraSelf = Math.max(0, r.selfKwh - solarRows[idx].selfKwh);
      var loss = extraSelf * (1 / batteryEff - 1);
      var lossValue = loss * r.rate;
      r.selfKwh = Math.max(0, r.selfKwh - loss);
      r.savings = Math.max(0, r.savings - lossValue);
      r.billWith = Math.max(0, r.billWithout - r.savings);
      r.offsetPct = r.billWithout > 0 ? clamp(r.savings / r.billWithout, 0, 1) * 100 : 0;
      r.batteryThroughput = extraSelf;
      batteryThroughput += extraSelf;
      batteryExtraSavings += r.savings - solarRows[idx].savings;
    });
    var batteryNetCost = solarNetCost + (batteryEnabled ? batteryCost * (1 - incentivePct / 100) : 0);
    var batterySeries = cumulativeSeries(batteryRows, batteryNetCost, maintenance);
    var batteryTotalSavings = batteryRows.reduce(function (a, r) { return a + r.savings; }, 0);

    var solarPayback = paybackYear(solarSeries);
    var batteryPayback = paybackYear(batterySeries);
    var batteryOnlyCost = batteryCost * (1 - incentivePct / 100);
    var batteryOnlyPayback = batteryEnabled && batteryExtraSavings > 0
      ? batteryOnlyCost / (batteryExtraSavings / years)
      : null;

    var solarLifetime = solarTotalSavings - maintenance * years - solarNetCost;
    var batteryLifetime = batteryTotalSavings - maintenance * years - batteryNetCost;

    var first = solarRows[0] || { savings: 0, production: 0, selfKwh: 0, exportKwh: 0, billWith: 0, billWithout: 0, offsetPct: 0, rate: rate0 };
    var firstBattery = batteryRows[0] || first;

    /* ---------- warnings ---------- */
    if (monthlyKwh <= 0) warnings.push("Enter your average monthly electricity use in kWh so the price per kWh can be worked out.");
    if (monthlyBill <= 0) warnings.push("Enter your average monthly electricity bill.");
    if (systemKw <= 0) warnings.push("Enter the size of the solar system in kW.");
    if (installCost <= 0) warnings.push("Enter the installed cost of the solar system before incentives.");
    if (annualProduction > annualKwh * 2.2 && annualKwh > 0) {
      warnings.push("This system would produce more than twice your annual use. Exported energy is usually worth much less than retail, so check the export rate.");
    }
    if (batteryEnabled && batteryCapacity > 0 && batteryThroughput > 0) {
      var cycles = batteryThroughput / batteryCapacity / years;
      if (cycles > 400) warnings.push("The battery would cycle about " + Math.round(cycles) + " times a year, which is high for a home battery.");
    }

    return {
      horizonYears: years,
      rate0: rate0,
      monthlyBill: monthlyBill,
      monthlyKwh: monthlyKwh,
      annualKwh: annualKwh,
      annualProduction: annualProduction,
      productionToUseRatio: annualKwh > 0 ? annualProduction / annualKwh : 0,
      degradationPct: degradation * 100,
      escalationPct: escalation * 100,
      exportRate: exportRate,
      incentivePct: incentivePct,
      installCost: installCost,
      maintenancePerYear: maintenance,
      systemKw: systemKw,
      yieldPerKw: yieldPerKw,
      solarOnly: {
        netCost: solarNetCost,
        year1: first,
        totalSavings: solarTotalSavings,
        lifetimeNet: solarLifetime,
        paybackYears: solarPayback,
        rows: solarRows,
        series: solarSeries,
        selfSharePct: baseShare * 100
      },
      withBattery: {
        enabled: batteryEnabled,
        netCost: batteryNetCost,
        year1: firstBattery,
        totalSavings: batteryTotalSavings,
        lifetimeNet: batteryLifetime,
        paybackYears: batteryPayback,
        rows: batteryRows,
        series: batterySeries,
        selfSharePct: Math.max(baseShare, batteryShare) * 100,
        batteryCost: batteryCost,
        batteryNetCost: batteryOnlyCost,
        batteryCapacityKwh: batteryCapacity,
        batteryEfficiencyPct: batteryEff * 100,
        extraSavingsTotal: batteryExtraSavings,
        extraSavingsPerYear: years > 0 ? batteryExtraSavings / years : 0,
        batteryPaybackYears: batteryOnlyPayback,
        batteryThroughputPerYear: years > 0 ? batteryThroughput / years : 0,
        cyclesPerYear: (batteryCapacity > 0 && years > 0) ? batteryThroughput / batteryCapacity / years : 0
      },
      /** Which configuration ends up ahead over the horizon. */
      betterOption: batteryEnabled
        ? (batteryLifetime >= solarLifetime ? "battery" : "solar")
        : "solar",
      lifetimeDifference: batteryEnabled ? batteryLifetime - solarLifetime : 0,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    impliedRate: impliedRate,
    paybackYear: paybackYear,
    yearRows: yearRows,
    DEFAULTS: DEFAULTS,
    HORIZON_YEARS: HORIZON_YEARS
  };
});
