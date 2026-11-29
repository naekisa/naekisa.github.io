/*!
 * Auto Loan vs. Lease vs. Cash — true cost core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.CarCalc) and from tests (module.exports).
 *
 * Framework
 *  - "True cost" of a car over a horizon = what you paid + what that money
 *    would have earned elsewhere while it was spent - what you still own.
 *  - Money is in the caller's currency; the core never assumes one.
 *  - Outstanding loan balance at the horizon is added, because selling the
 *    car then means paying the loan off first.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CarCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var MONTHS_PER_YEAR = 12;
  var KM_PER_MILE = 1.609344;
  var MILES_PER_KM = 1 / KM_PER_MILE;

  var DEFAULTS = {
    currency: "USD",
    price: 40000,
    salesTaxPct: 6.5,
    fees: 1200,
    horizonMonths: 36,
    milesPerYear: 12000,
    distanceUnit: "mi",
    investReturnPct: 4,
    depreciationPct: 12,
    loan: { downPayment: 5000, aprPct: 6.9, termMonths: 60 },
    lease: {
      dueAtSigning: 3500,
      monthly: 399,
      termMonths: 36,
      milesPerYear: 12000,
      excessPenalty: 0.25,
      dispositionFee: 395,
      buyout: false,
      residualPct: 55
    }
  };

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* ---------- loan maths ---------- */

  /** Level monthly payment for a fully amortising loan. */
  function amortizedPayment(principal, annualRatePct, months) {
    var p = Math.max(0, toNumber(principal));
    var n = Math.round(toNumber(months));
    if (n <= 0) return 0;
    var i = Math.max(0, toNumber(annualRatePct)) / 100 / MONTHS_PER_YEAR;
    if (i === 0) return p / n;
    var f = Math.pow(1 + i, n);
    return (p * i * f) / (f - 1);
  }

  /** Remaining principal after `paid` payments. */
  function balanceAfter(principal, annualRatePct, months, paid) {
    var p = Math.max(0, toNumber(principal));
    var n = Math.round(toNumber(months));
    var k = Math.min(Math.max(0, Math.round(toNumber(paid))), n);
    if (k >= n) return 0;
    var i = Math.max(0, toNumber(annualRatePct)) / 100 / MONTHS_PER_YEAR;
    var a = amortizedPayment(p, annualRatePct, n);
    if (i === 0) return Math.max(0, p - a * k);
    var f = Math.pow(1 + i, k);
    return Math.max(0, p * f - a * ((f - 1) / i));
  }

  /** Growth of one money amount over `months` at `annualRatePct`. */
  function growthFactor(annualRatePct, months) {
    var r = toNumber(annualRatePct) / 100;
    return Math.pow(1 + r, Math.max(0, months) / MONTHS_PER_YEAR);
  }

  /* ---------- inputs ---------- */

  /** Miles per year in the caller's distance unit, normalised to miles. */
  function toMilesPerYear(value, unit) {
    var v = Math.max(0, toNumber(value));
    return unit === "km" ? v * MILES_PER_KM : v;
  }

  /** Estimated market value of the car after `months`, from the price and an annual rate. */
  function marketValue(price, depreciationPct, months) {
    var p = Math.max(0, toNumber(price));
    var d = clamp(toNumber(depreciationPct), 0, 60) / 100;
    return p * Math.pow(1 - d, Math.max(0, months) / MONTHS_PER_YEAR);
  }

  /* ---------- main computation ---------- */

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var price = Math.max(0, toNumber(i.price));
    var salesTaxPct = clamp(toNumber(i.salesTaxPct), 0, 25);
    var fees = Math.max(0, toNumber(i.fees));
    var horizon = Math.round(clamp(toNumber(i.horizonMonths, 36), 6, 120));
    var distanceUnit = i.distanceUnit === "km" ? "km" : "mi";
    var milesPerYear = toMilesPerYear(i.milesPerYear, distanceUnit);
    var investPct = clamp(toNumber(i.investReturnPct), 0, 25);
    var depreciationPct = clamp(toNumber(i.depreciationPct), 0, 60);

    var loanIn = i.loan || {};
    var downPayment = Math.max(0, toNumber(loanIn.downPayment));
    var apr = clamp(toNumber(loanIn.aprPct), 0, 35);
    var loanTerm = Math.round(clamp(toNumber(loanIn.termMonths, 60), 6, 120));

    var leaseIn = i.lease || {};
    var dueAtSigning = Math.max(0, toNumber(leaseIn.dueAtSigning));
    var leaseMonthly = Math.max(0, toNumber(leaseIn.monthly));
    var leaseTerm = Math.round(clamp(toNumber(leaseIn.termMonths, 36), 6, 60));
    var leaseMilesPerYear = toMilesPerYear(leaseIn.milesPerYear, distanceUnit);
    var excessPenalty = Math.max(0, toNumber(leaseIn.excessPenalty));
    var dispositionFee = Math.max(0, toNumber(leaseIn.dispositionFee));
    var buyout = !!leaseIn.buyout;
    var residualPct = clamp(toNumber(leaseIn.residualPct, 55), 0, 100);

    var taxAmount = price * (salesTaxPct / 100);
    var valueAtHorizon = marketValue(price, depreciationPct, horizon);

    /* ---------------- cash ---------------- */
    var cashUpfront = price + taxAmount + fees;
    var cashOpp = cashUpfront * (growthFactor(investPct, horizon) - 1);
    var cashNet = cashUpfront + cashOpp - valueAtHorizon;

    /* ---------------- loan ---------------- */
    var financed = Math.max(0, price + taxAmount + fees - downPayment);
    var loanPayment = amortizedPayment(financed, apr, loanTerm);
    var loanPaidMonths = Math.min(loanTerm, horizon);
    var loanTotalPaid = downPayment + loanPayment * loanPaidMonths;
    var loanBalance = balanceAfter(financed, apr, loanTerm, loanPaidMonths);
    var loanOpp = downPayment * (growthFactor(investPct, horizon) - 1);
    for (var j = 1; j <= loanPaidMonths; j++) {
      loanOpp += loanPayment * (growthFactor(investPct, horizon - j) - 1);
    }
    var loanNet = loanTotalPaid + loanBalance + loanOpp - valueAtHorizon;

    /* ---------------- lease ---------------- */
    // Payments run monthly for the horizon; a new lease starts at every cycle
    // boundary when the horizon is longer than one lease term.
    var leaseCycles = Math.ceil(horizon / leaseTerm);
    var cycleStarts = [];
    for (var c = 0; c < leaseCycles; c++) cycleStarts.push(c * leaseTerm);
    var leaseUpfront = dueAtSigning * leaseCycles;
    var leasePayments = leaseMonthly * horizon;
    var allowedMiles = leaseMilesPerYear * (horizon / MONTHS_PER_YEAR);
    var drivenMiles = milesPerYear * (horizon / MONTHS_PER_YEAR);
    var excessMiles = Math.max(0, drivenMiles - allowedMiles);
    var excessCost = excessMiles * excessPenalty;
    var residualValue = price * (residualPct / 100);
    var buyoutCost = buyout ? residualValue : 0;
    var endFee = buyout ? 0 : dispositionFee;
    var leaseTotalPaid = leaseUpfront + leasePayments + excessCost + endFee + buyoutCost;
    var leaseTerminal = buyout ? valueAtHorizon : 0;
    var leaseOpp = 0;
    cycleStarts.forEach(function (start) {
      if (start <= horizon) leaseOpp += dueAtSigning * (growthFactor(investPct, horizon - start) - 1);
    });
    for (var m = 1; m <= horizon; m++) {
      leaseOpp += leaseMonthly * (growthFactor(investPct, horizon - m) - 1);
    }
    var leaseNet = leaseTotalPaid + leaseOpp - leaseTerminal;

    /* ---------------- monthly series for the chart ---------------- */
    // Net cost to date: everything paid so far, plus what that money would have
    // earned if it had stayed invested, plus any loan still owed, minus what the
    // car is worth at that moment. At month 0 the buyer's immediate cost is tax
    // plus fees, which is the same for cash and for a loan.
    var series = [];
    for (var t = 0; t <= horizon; t++) {
      var cashValue = marketValue(price, depreciationPct, t);
      var cashOppT = cashUpfront * (growthFactor(investPct, t) - 1);
      var cashSeries = cashUpfront + cashOppT - cashValue;

      var loanPaidT = downPayment + loanPayment * Math.min(loanTerm, t);
      var loanValueT = marketValue(price, depreciationPct, t);
      var loanBalanceT = balanceAfter(financed, apr, loanTerm, Math.min(loanTerm, t));
      var loanOppT = downPayment * (growthFactor(investPct, t) - 1);
      for (var q = 1; q <= Math.min(loanTerm, t); q++) {
        loanOppT += loanPayment * (growthFactor(investPct, t - q) - 1);
      }
      var loanSeries = loanPaidT + loanBalanceT + loanOppT - loanValueT;

      var leasePaidT = 0;
      cycleStarts.forEach(function (start) { if (start <= t) leasePaidT += dueAtSigning; });
      leasePaidT += leaseMonthly * t;
      var leaseOppT = 0;
      cycleStarts.forEach(function (start) {
        if (start <= t) leaseOppT += dueAtSigning * (growthFactor(investPct, t - start) - 1);
      });
      for (var w = 1; w <= t; w++) leaseOppT += leaseMonthly * (growthFactor(investPct, t - w) - 1);
      var leaseExtraT = t >= horizon ? (excessCost + endFee + buyoutCost) : 0;
      var leaseValueT = (t >= horizon && buyout) ? marketValue(price, depreciationPct, t) : 0;
      var leaseSeries = leasePaidT + leaseOppT + leaseExtraT - leaseValueT;

      series.push({
        month: t,
        cash: cashSeries,
        loan: loanSeries,
        lease: leaseSeries
      });
    }

    /* ---------------- ranking ---------------- */
    var options = [
      { key: "cash", label: "Pay cash", net: cashNet, monthly: cashNet / horizon, paid: cashUpfront, opportunity: cashOpp, terminal: valueAtHorizon },
      { key: "loan", label: "Finance with a loan", net: loanNet, monthly: loanNet / horizon, paid: loanTotalPaid, opportunity: loanOpp, terminal: valueAtHorizon },
      { key: "lease", label: "Lease", net: leaseNet, monthly: leaseNet / horizon, paid: leaseTotalPaid, opportunity: leaseOpp, terminal: leaseTerminal }
    ];
    var ranked = options.slice().sort(function (a, b) { return a.net - b.net; });
    var cheapest = ranked[0];
    var costs = ranked.map(function (o) { return o.net; });
    var spread = Math.max.apply(null, costs) - Math.min.apply(null, costs);

    var miles = milesPerYear * (horizon / MONTHS_PER_YEAR);

    /* ---------------- warnings ---------------- */
    if (price <= 0) warnings.push("Enter the vehicle price to compare the three ways of paying for it.");
    if (milesPerYear <= 0) warnings.push("Enter how far you drive in a year so cost per mile can be calculated.");
    if (downPayment > price + taxAmount + fees) warnings.push("Your down payment is larger than the price plus tax and fees, so the loan amount is zero.");
    if (loanTerm > horizon) warnings.push("The loan runs longer than the comparison period, so the remaining balance is counted as a cost at the end.");
    if (leaseTerm > horizon) warnings.push("The lease term is longer than the comparison period, so lease figures stop at the horizon.");
    if (leaseCycles > 1) warnings.push("The comparison period spans " + leaseCycles + " back-to-back leases, each with the same amount due at signing.");
    if (buyout) warnings.push("Buying the car at lease end is modelled: you pay the residual value and keep a car worth its market value.");
    if (apr === 0 && financed > 0) warnings.push("A 0% APR is applied to the loan.");

    return {
      horizonMonths: horizon,
      horizonYears: horizon / MONTHS_PER_YEAR,
      miles: miles,
      price: price,
      salesTaxPct: salesTaxPct,
      taxAmount: taxAmount,
      fees: fees,
      valueAtHorizon: valueAtHorizon,
      investReturnPct: investPct,
      depreciationPct: depreciationPct,
      maxRecordedLife: 60,
      milesPerYear: milesPerYear,
      distanceUnit: distanceUnit,
      options: options,
      ranked: ranked,
      cheapestKey: cheapest.key,
      cheapestLabel: cheapest.label,
      cheapestNet: cheapest.net,
      cheapestMonthly: cheapest.monthly,
      cheapestPerMile: miles > 0 ? cheapest.net / miles : null,
      spread: spread,
      cash: {
        upfront: cashUpfront,
        totalPaid: cashUpfront,
        opportunityCost: cashOpp,
        terminalValue: valueAtHorizon,
        netCost: cashNet,
        perMonth: cashNet / horizon,
        perMile: miles > 0 ? cashNet / miles : null
      },
      loan: {
        downPayment: downPayment,
        amountFinanced: financed,
        aprPct: apr,
        termMonths: loanTerm,
        monthlyPayment: loanPayment,
        paymentsMade: loanPaidMonths,
        totalPaid: loanTotalPaid,
        balanceAtHorizon: loanBalance,
        opportunityCost: loanOpp,
        terminalValue: valueAtHorizon,
        netCost: loanNet,
        perMonth: loanNet / horizon,
        perMile: miles > 0 ? loanNet / miles : null
      },
      lease: {
        dueAtSigning: dueAtSigning,
        monthly: leaseMonthly,
        termMonths: leaseTerm,
        cycles: leaseCycles,
        upfrontTotal: leaseUpfront,
        paymentsTotal: leasePayments,
        allowedMiles: allowedMiles,
        drivenMiles: drivenMiles,
        excessMiles: excessMiles,
        excessCost: excessCost,
        dispositionFee: endFee,
        buyout: buyout,
        buyoutCost: buyoutCost,
        residualValue: residualValue,
        totalPaid: leaseTotalPaid,
        opportunityCost: leaseOpp,
        terminalValue: leaseTerminal,
        netCost: leaseNet,
        perMonth: leaseNet / horizon,
        perMile: miles > 0 ? leaseNet / miles : null
      },
      series: series,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    amortizedPayment: amortizedPayment,
    balanceAfter: balanceAfter,
    growthFactor: growthFactor,
    marketValue: marketValue,
    toMilesPerYear: toMilesPerYear,
    DEFAULTS: DEFAULTS,
    KM_PER_MILE: KM_PER_MILE,
    MILES_PER_KM: MILES_PER_KM,
    MONTHS_PER_YEAR: MONTHS_PER_YEAR
  };
});
