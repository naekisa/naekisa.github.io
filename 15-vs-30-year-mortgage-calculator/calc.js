/*!
 * 15-Year vs. 30-Year Mortgage — term comparison core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.TermCalc) and from tests (module.exports).
 *
 * Framework
 *  - Both loans amortise monthly at the quoted fixed rate: interest is charged
 *    on the balance outstanding, then the level payment is applied. The payment
 *    is L·i / (1 − (1+i)^−n) with i = rate ÷ 12 and n = 180 or 360 months.
 *  - The comparison that matters is not the payment but what the household ends
 *    up with after 30 years, spending the same amount every month. The 15-year
 *    path pays the bigger payment for 180 months, then invests that same payment
 *    for the remaining 180. The 30-year path pays the smaller payment for 360
 *    months and invests the difference every month. Same cash out, 360 months.
 *  - The break-even return is the annual return on the invested difference that
 *    makes the two paths finish level. Below it the 15-year wins, above it the
 *    30-year plus investing wins. It is solved by bisection, not approximated.
 *  - No closing costs, no points, no PMI, no property tax, no insurance, no
 *    prepayment penalty, no mortgage-interest deduction, no tax on the returns.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TermCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    loan: 400000,
    rate15: 6.0,
    rate30: 6.6,
    investReturn: 7.0
  };

  var PRESETS = {
    typical: { label: "Typical loan — $400,000", loan: 400000, rate15: 6.0, rate30: 6.6 },
    starter: { label: "Starter home — $300,000", loan: 300000, rate15: 5.9, rate30: 6.5 },
    expensive: { label: "High-cost metro — $650,000", loan: 650000, rate15: 6.1, rate30: 6.75 },
    highrate: { label: "High-rate market — $400,000 at 7.5% / 8.1%", loan: 400000, rate15: 7.5, rate30: 8.1 }
  };

  var TERMS = { short: 15, long: 30 };
  var RETURNS = [0, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.1];
  var MAX_SEARCH = 0.30;

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* Level payment on a fully amortising loan. ratePct is an annual percentage. */
  function payment(principal, ratePct, months) {
    if (principal <= 0 || months <= 0) return 0;
    var i = ratePct / 100 / 12;
    if (i === 0) return principal / months;
    return principal * i / (1 - Math.pow(1 + i, -months));
  }

  /* Remaining balance after `paid` payments. */
  function balanceAfter(principal, ratePct, months, paid) {
    if (paid >= months) return 0;
    var i = ratePct / 100 / 12;
    var p = payment(principal, ratePct, months);
    if (i === 0) return Math.max(0, principal - p * paid);
    var growth = Math.pow(1 + i, paid);
    return Math.max(0, principal * growth - p * (growth - 1) / i);
  }

  /* Total interest and the balance path for a level payment. */
  function amortise(principal, ratePct, months) {
    var p = payment(principal, ratePct, months);
    var series = [];
    var i = ratePct / 100 / 12;
    var bal = principal;
    series.push(bal);
    for (var m = 1; m <= months; m++) {
      bal = bal * (1 + i) - p;
      if (bal < 0.005) bal = 0;
      series.push(bal);
    }
    var totalPaid = p * months;
    return {
      payment: p,
      months: months,
      totalPaid: totalPaid,
      totalInterest: totalPaid - principal,
      series: series
    };
  }

  /* A loan paid at `pay` a month until it clears; returns the month it clears. */
  function payOffWith(principal, ratePct, pay, limit) {
    limit = limit || 720;
    var i = ratePct / 100 / 12;
    var bal = principal;
    var paid = 0;
    var interest = 0;
    var series = [bal];
    while (bal > 0.005 && paid < limit) {
      var charge = bal * i;
      interest += charge;
      bal = bal - (pay - charge);
      if (bal < 0.005) bal = 0;
      paid += 1;
      series.push(bal);
    }
    return {
      months: bal <= 0.005 ? paid : null,
      totalPaid: pay * paid,
      totalInterest: interest,
      series: series
    };
  }

  /* Future value at month end of `months` equal end-of-month deposits. */
  function fvAnnuity(amount, annualPct, months) {
    if (amount <= 0 || months <= 0) return 0;
    var m = annualPct / 100 / 12;
    if (m === 0) return amount * months;
    return amount * (Math.pow(1 + m, months) - 1) / m;
  }

  /*
   * The two paths, valued at month 360 with the same monthly outflow.
   *   short  : pay the 15-year payment for 180 months, then invest it for 180
   *   long   : pay the 30-year payment for 360 months, invest the difference
   * Returns the terminal value of each and the gap (long − short).
   */
  function paths(loan, rate15, rate30, annualReturn) {
    var p15 = payment(loan, rate15, 180);
    var p30 = payment(loan, rate30, 360);
    var diff = p15 - p30;
    var shortSide = fvAnnuity(p15, annualReturn, 180);
    var longSide = fvAnnuity(diff, annualReturn, 360);
    return {
      p15: p15,
      p30: p30,
      diff: diff,
      shortSide: shortSide,
      longSide: longSide,
      gap: longSide - shortSide
    };
  }

  /* Annual return at which the 30-year-plus-investing path catches the 15-year. */
  function breakEvenReturn(loan, rate15, rate30) {
    var gapAtZero = paths(loan, rate15, rate30, 0).gap;
    if (gapAtZero >= 0) return { rate: 0, state: "ahead-at-zero" };
    var gapAtMax = paths(loan, rate15, rate30, MAX_SEARCH * 100).gap;
    if (gapAtMax < 0) return { rate: null, state: "above-search" };
    var lo = 0;
    var hi = MAX_SEARCH * 100;
    for (var k = 0; k < 80; k++) {
      var mid = (lo + hi) / 2;
      if (paths(loan, rate15, rate30, mid).gap < 0) lo = mid; else hi = mid;
    }
    return { rate: (lo + hi) / 2, state: "found" };
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var loan = Math.max(0, toNumber(i.loan, DEFAULTS.loan));
    var rate15 = clamp(toNumber(i.rate15, DEFAULTS.rate15), 0, 25);
    var rate30 = clamp(toNumber(i.rate30, DEFAULTS.rate30), 0, 25);
    var investReturn = clamp(toNumber(i.investReturn, DEFAULTS.investReturn), 0, 30);

    var shortLoan = amortise(loan, rate15, 180);
    var longLoan = amortise(loan, rate30, 360);
    var diff = shortLoan.payment - longLoan.payment;

    var fasterPay = payOffWith(loan, rate30, shortLoan.payment);
    var fasterSaving = longLoan.totalInterest - fasterPay.totalInterest;

    var p = paths(loan, rate15, rate30, investReturn);
    var be = breakEvenReturn(loan, rate15, rate30);

    var scenarios = RETURNS.map(function (ret) {
      var s = paths(loan, rate15, rate30, ret * 100);
      return {
        ret: ret * 100,
        shortSide: s.shortSide,
        longSide: s.longSide,
        gap: s.gap,
        better: Math.abs(s.gap) < 1 ? "tie" : (s.gap > 0 ? "long" : "short")
      };
    });

    /* ---------------- diagnostics ---------------- */

    if (loan <= 0) warnings.push("Enter a loan amount — the calculator needs a balance to amortise.");
    if (rate30 < rate15) {
      warnings.push("The 30-year rate is lower than the 15-year rate here, which is unusual: normally the longer loan costs more per year. Check the two rates are the right way round.");
    }
    if (rate15 > 0 && rate15 < 0.5) {
      warnings.push("A 15-year rate of " + rate15 + "% looks like a decimal. Rates are entered in percent, so 6% is 6, not 0.06.");
    }
    if (diff <= 0) {
      warnings.push("The 15-year payment is not higher than the 30-year payment at these rates, so there is nothing to invest on the long side — compare the totals directly.");
    }
    if (loan > 832750) {
      warnings.push("A loan above $832,750 is above the 2026 conforming limit for a single-family home in most of the US, so a jumbo rate and stricter underwriting would apply. The arithmetic still holds; the rate probably does not.");
    }
    if (diff > 0 && diff < 50) {
      warnings.push("The payment difference is under $50 a month, so the two terms are close on cash flow and the result will hinge on the interest saved.");
    }
    if (be.state === "above-search") {
      warnings.push("No return up to 30% a year makes the 30-year-plus-investing path catch the 15-year at these figures, which usually means the rate gap between the two loans is small.");
    }

    /* ---------------- chart series ---------------- */

    var fasterSeries = fasterPay.series;
    var series = [];
    for (var m = 0; m <= 360; m++) {
      series.push({
        month: m,
        b15: m <= 180 ? shortLoan.series[m] : 0,
        b30: longLoan.series[m],
        bfaster: m < fasterSeries.length ? fasterSeries[m] : 0
      });
    }

    return {
      loan: loan,
      rate15: rate15,
      rate30: rate30,
      investReturn: investReturn,
      shortLoan: shortLoan,
      longLoan: longLoan,
      diff: diff,
      interestSaved: longLoan.totalInterest - shortLoan.totalInterest,
      totalPaidSaved: longLoan.totalPaid - shortLoan.totalPaid,
      fasterPay: fasterPay,
      fasterSaving: fasterSaving,
      fasterMonthsSaved: fasterPay.months === null ? null : 360 - fasterPay.months,
      p15: p.p15,
      p30: p.p30,
      shortSide: p.shortSide,
      longSide: p.longSide,
      gap: p.gap,
      betterAtReturn: Math.abs(p.gap) < 1 ? "tie" : (p.gap > 0 ? "long" : "short"),
      breakEven: be,
      scenarios: scenarios,
      series: series,
      warnings: warnings
    };
  }

  function moneyish(value) {
    return "$" + Math.round(value).toLocaleString("en-US");
  }

  return {
    compute: compute,
    payment: payment,
    amortise: amortise,
    balanceAfter: balanceAfter,
    payOffWith: payOffWith,
    fvAnnuity: fvAnnuity,
    paths: paths,
    breakEvenReturn: breakEvenReturn,
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    TERMS: TERMS,
    RETURNS: RETURNS,
    moneyish: moneyish
  };
});
