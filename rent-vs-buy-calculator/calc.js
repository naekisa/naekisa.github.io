/*!
 * Rent vs. Buy — wealth-after-N-years core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.RentBuyCalc) and from tests (module.exports).
 *
 * Framework
 *  - Both paths start with the same cash: the down payment plus the closing
 *    costs a purchase would consume. One path spends it on a house; the other
 *    keeps it invested.
 *  - The buyer pays mortgage principal and interest, property tax, insurance,
 *    HOA dues and maintenance every month. The renter pays rent and renters
 *    insurance. Rent rises each year; tax and maintenance rise with the house.
 *  - Whatever the owner spends in a month beyond the renter's outlay is money
 *    the renter can invest; whatever the renter pays beyond the owner is money
 *    drawn back out of that portfolio. Both are counted, so neither path gets
 *    a free lunch.
 *  - At the end the buyer owns a house worth what it appreciated to, less the
 *    cost of selling it and the mortgage still owed. The renter owns the
 *    portfolio. Those two numbers are compared.
 *  - No tax deduction, no capital-gains treatment, no PMI, no rent-vs-buy
 *    credit: all deliberately out of scope, and printed as such on the page.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RentBuyCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    price: 420000,
    downPct: 10,
    ratePct: 6.5,
    termYears: 30,
    closingPct: 2.5,
    taxPct: 1.1,
    insurancePerYear: 1800,
    hoaPerMonth: 0,
    maintPct: 1.0,
    appreciationPct: 3.0,
    sellPct: 6.0,
    rentPerMonth: 2100,
    rentersInsurancePerMonth: 15,
    rentGrowthPct: 3.0,
    investPct: 5.0,
    horizonYears: 10
  };

  var HORIZONS = [1, 2, 3, 5, 7, 10, 15, 20, 30];
  var MAX_MONTHS = 30 * 12;

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** Fixed monthly payment that retires `principal` over `months` at `monthlyRate`. */
  function pmt(principal, monthlyRate, months) {
    if (!(principal > 0) || !(months > 0)) return 0;
    if (monthlyRate === 0) return principal / months;
    var f = Math.pow(1 + monthlyRate, -months);
    return principal * monthlyRate / (1 - f);
  }

  /** Remaining balance after `months` payments of `payment`. */
  function balanceAfter(principal, monthlyRate, months, payment) {
    if (!(principal > 0)) return 0;
    if (monthlyRate === 0) return Math.max(0, principal - payment * months);
    var b = principal * Math.pow(1 + monthlyRate, months) -
      payment * (Math.pow(1 + monthlyRate, months) - 1) / monthlyRate;
    return Math.max(0, b);
  }

  /**
   * Run both paths over a horizon. Exposed for tests and for the holding table.
   * `cfg` carries the already-validated inputs.
   */
  function project(cfg, horizonYears) {
    var months = Math.max(1, Math.round(horizonYears * 12));
    var down = cfg.price * cfg.downPct / 100;
    var closing = cfg.price * cfg.closingPct / 100;
    var cash = down + closing;
    var loan0 = Math.max(0, cfg.price - down);
    var monthlyRate = cfg.ratePct / 100 / 12;
    var payment = pmt(loan0, monthlyRate, cfg.termYears * 12);
    var growth = Math.pow(1 + cfg.appreciationPct / 100, 1 / 12);
    var investMonthly = cfg.investPct / 100 / 12;

    var value = cfg.price;
    var balance = loan0;
    var portfolio = cash;
    var ownerOutTotal = 0;
    var renterOutTotal = 0;
    var interestTotal = 0;
    var principalTotal = 0;
    var taxTotal = 0;
    var upkeepTotal = 0;
    var firstOwner = 0;
    var firstRenter = 0;

    var series = [{
      month: 0,
      buy: value * (1 - cfg.sellPct / 100) - balance,
      rent: portfolio,
      balance: balance,
      value: value,
      ownerOut: 0,
      renterOut: 0
    }];

    for (var m = 1; m <= months; m++) {
      var payNow = 0;
      if (balance > 0) {
        var interest = balance * monthlyRate;
        payNow = Math.min(payment, balance + interest);
        balance = balance + interest - payNow;
        if (balance < 1e-7) balance = 0;
        interestTotal += interest;
        principalTotal += payNow - interest;
      }

      value *= growth;

      var tax = value * cfg.taxPct / 100 / 12;
      var upkeep = value * cfg.maintPct / 100 / 12;
      var owner = payNow + tax + cfg.insurancePerYear / 12 + cfg.hoaPerMonth + upkeep;

      var rentYear = Math.floor((m - 1) / 12);
      var rentNow = cfg.rentPerMonth * Math.pow(1 + cfg.rentGrowthPct / 100, rentYear);
      var renter = rentNow + cfg.rentersInsurancePerMonth;

      if (m === 1) { firstOwner = owner; firstRenter = renter; }

      portfolio = portfolio * (1 + investMonthly) + (owner - renter);

      ownerOutTotal += owner;
      renterOutTotal += renter;
      taxTotal += tax;
      upkeepTotal += upkeep;

      series.push({
        month: m,
        buy: value * (1 - cfg.sellPct / 100) - balance,
        rent: portfolio,
        balance: balance,
        value: value,
        ownerOut: owner,
        renterOut: renter
      });
    }

    var saleNet = value * (1 - cfg.sellPct / 100) - balance;

    return {
      months: months,
      downPayment: down,
      closingCosts: closing,
      cashToClose: cash,
      loan0: loan0,
      payment: payment,
      firstOwnerMonthly: firstOwner,
      firstRenterMonthly: firstRenter,
      ownerOutTotal: ownerOutTotal,
      renterOutTotal: renterOutTotal,
      interestTotal: interestTotal,
      principalTotal: principalTotal,
      taxTotal: taxTotal,
      upkeepTotal: upkeepTotal,
      homeValue: value,
      balance: balance,
      equity: value - balance,
      saleNet: saleNet,
      portfolio: portfolio,
      series: series
    };
  }

  function compute(input) {
    var i = input || {};
    var d = DEFAULTS;
    var warnings = [];

    var cfg = {
      price: Math.max(0, toNumber(i.price, d.price)),
      downPct: clamp(toNumber(i.downPct, d.downPct), 0, 100),
      ratePct: clamp(toNumber(i.ratePct, d.ratePct), 0, 25),
      termYears: Math.round(clamp(toNumber(i.termYears, d.termYears), 1, 40)),
      closingPct: clamp(toNumber(i.closingPct, d.closingPct), 0, 10),
      taxPct: clamp(toNumber(i.taxPct, d.taxPct), 0, 5),
      insurancePerYear: Math.max(0, toNumber(i.insurancePerYear, d.insurancePerYear)),
      hoaPerMonth: Math.max(0, toNumber(i.hoaPerMonth, d.hoaPerMonth)),
      maintPct: clamp(toNumber(i.maintPct, d.maintPct), 0, 5),
      appreciationPct: clamp(toNumber(i.appreciationPct, d.appreciationPct), -10, 15),
      sellPct: clamp(toNumber(i.sellPct, d.sellPct), 0, 12),
      rentPerMonth: Math.max(0, toNumber(i.rentPerMonth, d.rentPerMonth)),
      rentersInsurancePerMonth: Math.max(0, toNumber(i.rentersInsurancePerMonth, d.rentersInsurancePerMonth)),
      rentGrowthPct: clamp(toNumber(i.rentGrowthPct, d.rentGrowthPct), -5, 15),
      investPct: clamp(toNumber(i.investPct, d.investPct), 0, 15),
      horizonYears: Math.round(clamp(toNumber(i.horizonYears, d.horizonYears), 1, 30))
    };

    if (cfg.price <= 0) warnings.push("Enter a home price — with no price there is nothing to buy.");
    if (cfg.rentPerMonth <= 0) warnings.push("Enter the rent for a comparable home — a free rental is not a real alternative.");
    if (cfg.downPct < 20 && cfg.downPct > 0) {
      warnings.push("Private mortgage insurance is not counted. Below 20% down your real payment is usually higher by 0.3% to 1.5% of the loan a year.");
    } else if (cfg.downPct === 0) {
      warnings.push("A 0% down loan carries mortgage insurance and a higher rate than the one entered here; the real monthly cost is higher.");
    }
    if (cfg.ratePct > 12) warnings.push("A mortgage rate above 12% is far above anything offered in the US in the last two decades — check the figure.");
    if (cfg.appreciationPct > 8) warnings.push("Home appreciation above 8% a year would double the value in nine years; the long-run US average is nearer 3% to 4%.");
    if (cfg.investPct > 10) warnings.push("An investment return above 10% a year is above what most diversified portfolios have delivered after inflation — check the figure.");
    if (cfg.termYears * 12 <= cfg.horizonYears * 12 && cfg.termYears < cfg.horizonYears) {
      warnings.push("The loan is paid off inside the period, so the last years have no mortgage payment — that is the strongest case for owning.");
    }
    if (cfg.maintPct === 0 && cfg.price > 0) warnings.push("Maintenance at $0 a year is optimistic for a house; 1% of value a year is the usual planning figure.");

    var main = project(cfg, cfg.horizonYears);
    var difference = main.saleNet - main.portfolio;

    var breakEvenMonth = null;
    for (var k = 1; k < main.series.length; k++) {
      if (main.series[k].buy >= main.series[k].rent) { breakEvenMonth = k; break; }
    }

    /* the whole 30-year curve, so a break-even after the chosen horizon is
       still reported honestly, and the chart can grow if the horizon grows */
    var longRun = project(cfg, 30);
    if (breakEvenMonth === null) {
      for (var j = 1; j < longRun.series.length; j++) {
        if (longRun.series[j].buy >= longRun.series[j].rent) { breakEvenMonth = j; break; }
      }
    }

    var horizonsTable = HORIZONS.map(function (years) {
      /* reuse the 30-year run: a shorter horizon is a prefix of it */
      var end = longRun.series[Math.min(years * 12, longRun.series.length - 1)];
      var rowProject = years <= 30 ? project(cfg, years) : project(cfg, 30);
      return {
        years: years,
        buy: rowProject.saleNet,
        rent: rowProject.portfolio,
        difference: rowProject.saleNet - rowProject.portfolio,
        better: Math.abs(rowProject.saleNet - rowProject.portfolio) < 1
          ? "tie"
          : (rowProject.saleNet > rowProject.portfolio ? "buy" : "rent")
      };
    });

    var monthlyGap = main.firstOwnerMonthly - main.firstRenterMonthly;

    return {
      inputs: cfg,
      horizonYears: cfg.horizonYears,
      cashToClose: main.cashToClose,
      downPayment: main.downPayment,
      closingCosts: main.closingCosts,
      loan: main.loan0,
      payment: main.payment,
      monthlyOwner: main.firstOwnerMonthly,
      monthlyRent: main.firstRenterMonthly,
      monthlyGap: monthlyGap,
      ownerOutTotal: main.ownerOutTotal,
      renterOutTotal: main.renterOutTotal,
      interestTotal: main.interestTotal,
      principalTotal: main.principalTotal,
      taxTotal: main.taxTotal,
      upkeepTotal: main.upkeepTotal,
      homeValue: main.homeValue,
      balance: main.balance,
      equity: main.equity,
      saleNet: main.saleNet,
      portfolio: main.portfolio,
      buyerWealth: main.saleNet,
      renterWealth: main.portfolio,
      difference: difference,
      better: Math.abs(difference) < 1 ? "tie" : (difference > 0 ? "buy" : "rent"),
      margin: Math.abs(difference),
      perMonth: difference / (cfg.horizonYears * 12),
      breakEvenMonth: breakEvenMonth,
      breakEvenYears: breakEvenMonth === null ? null : breakEvenMonth / 12,
      breakEvenWithinHorizon: breakEvenMonth !== null && breakEvenMonth <= cfg.horizonYears * 12,
      series: longRun.series.slice(0, cfg.horizonYears * 12 + 1),
      longRunSeries: longRun.series,
      horizonsTable: horizonsTable,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    project: project,
    pmt: pmt,
    balanceAfter: balanceAfter,
    DEFAULTS: DEFAULTS,
    HORIZONS: HORIZONS,
    MAX_MONTHS: MAX_MONTHS
  };
});
