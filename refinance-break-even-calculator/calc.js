/*!
 * Mortgage Refinance — break-even and total cost core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.RefiCalc) and from tests (module.exports).
 *
 * Framework
 *  - A loan is fully described by its balance, monthly rate and remaining
 *    months: the payment is the level amount that amortises it to zero.
 *  - Closing costs are either paid in cash at the closing table or added to
 *    the new balance. The first case costs cash now, the second costs interest
 *    for the whole term. Both are in the model, and the difference is why the
 *    same loan can look cheap on a payment basis and dear on a total basis.
 *  - The monthly saving alone is not a break-even: after a few years the two
 *    loans owe different balances. The honest measure is what you have paid
 *    plus what you still owe. That total is what the break-even month and the
 *    net benefit are built from.
 *  - No tax deductibility, no escrow, no PMI, no credit-score pricing, no
 *    investment return on the money not spent. Those change the decision and
 *    are deliberately outside a repayment calculation.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RefiCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    balance: 320000,
    currentRatePct: 6.75,
    remainingYears: 25,
    newRatePct: 6.0,
    newTermYears: 30,
    pointsPct: 1.0,
    otherClosingCosts: 3200,
    financeClosingCosts: false,
    holdYears: 5
  };

  var HOLD_YEARS = [2, 3, 5, 7, 10, 15, 20, 25, 30];

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** Level payment that amortises `loan` over `months` at monthly rate `rate`. */
  function payment(loan, monthlyRate, months) {
    var L = Math.max(0, toNumber(loan));
    var n = Math.max(1, Math.round(toNumber(months, 1)));
    var r = Math.max(0, toNumber(monthlyRate));
    if (L <= 0) return 0;
    if (r <= 0) return L / n;
    var growth = Math.pow(1 + r, n);
    if (!isFinite(growth) || growth <= 1) return L / n;
    return L * r * growth / (growth - 1);
  }

  /** Balance still owed after `m` payments. */
  function balanceAfter(loan, monthlyRate, months, m) {
    var L = Math.max(0, toNumber(loan));
    var n = Math.max(1, Math.round(toNumber(months, 1)));
    var r = Math.max(0, toNumber(monthlyRate));
    var k = Math.max(0, Math.min(n, Math.round(m)));
    if (k >= n) return 0;
    if (L <= 0) return 0;
    if (r <= 0) return L * (1 - k / n);
    var pay = payment(L, r, n);
    var growth = Math.pow(1 + r, k);
    return Math.max(0, L * growth - pay * (growth - 1) / r);
  }

  /** Interest paid over the first `m` payments. */
  function interestAfter(loan, monthlyRate, months, m) {
    var k = Math.max(0, Math.min(Math.round(months), Math.round(m)));
    var pay = payment(loan, monthlyRate, months);
    var principalPaid = Math.max(0, toNumber(loan)) - balanceAfter(loan, monthlyRate, months, k);
    return Math.max(0, pay * k - principalPaid);
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var balance = Math.max(0, toNumber(i.balance, DEFAULTS.balance));
    var oldRatePct = clamp(toNumber(i.currentRatePct, DEFAULTS.currentRatePct), 0, 25);
    var newRatePct = clamp(toNumber(i.newRatePct, DEFAULTS.newRatePct), 0, 25);
    var oldMonths = Math.round(clamp(toNumber(i.remainingYears, DEFAULTS.remainingYears), 1, 40) * 12);
    var newMonths = Math.round(clamp(toNumber(i.newTermYears, DEFAULTS.newTermYears), 5, 40) * 12);
    var pointsPct = clamp(toNumber(i.pointsPct, DEFAULTS.pointsPct), 0, 10);
    var otherCosts = Math.max(0, toNumber(i.otherClosingCosts, DEFAULTS.otherClosingCosts));
    var finance = !!i.financeClosingCosts;

    var closingCosts = balance * pointsPct / 100 + otherCosts;
    var newLoan = balance + (finance ? closingCosts : 0);
    var cashAtClosing = finance ? 0 : closingCosts;

    var oldPay = payment(balance, oldRatePct / 100 / 12, oldMonths);
    var newPay = payment(newLoan, newRatePct / 100 / 12, newMonths);

    var oldTotalInterest = oldPay * oldMonths - balance;
    var newTotalInterest = newPay * newMonths - newLoan;
    var lifetimeInterestChange = oldTotalInterest - newTotalInterest;

    var monthlySaving = oldPay - newPay;
    var annualSaving = monthlySaving * 12;

    var maxMonths = Math.max(oldMonths, newMonths);
    var holdYears = clamp(toNumber(i.holdYears, DEFAULTS.holdYears), 1, 40);
    var holdMonths = Math.min(maxMonths, Math.round(holdYears * 12));

    /* The cost of each path at month m: everything paid so far, plus what is
       still owed. Equity is not a cost, so the remaining balance is the right
       thing to add back, and it is what makes a longer term look as expensive
       as it is. */
    function netPositionAt(which, m) {
      if (which === "old") {
        var payOld = payment(balance, oldRatePct / 100 / 12, oldMonths);
        var balOld = balanceAfter(balance, oldRatePct / 100 / 12, oldMonths, m);
        var paidOld = payOld * Math.min(oldMonths, Math.round(m));
        return { paid: paidOld, balance: balOld, total: paidOld + balOld };
      }
      var rate = newRatePct / 100 / 12;
      var payNew = payment(newLoan, rate, newMonths);
      var balNew = balanceAfter(newLoan, rate, newMonths, m);
      var paidNew = payNew * Math.min(newMonths, Math.round(m)) + cashAtClosing;
      return { paid: paidNew, balance: balNew, total: paidNew + balNew };
    }

    function benefitAt(m) {
      var o = netPositionAt("old", m);
      var n = netPositionAt("new", m);
      return o.total - n.total;
    }

    var naivePaybackMonths = monthlySaving > 0 && closingCosts > 0
      ? closingCosts / monthlySaving
      : (monthlySaving > 0 ? 0 : null);

    var trueBreakEvenMonth = null;
    for (var m = 1; m <= maxMonths; m++) {
      if (benefitAt(m) >= -1e-6) { trueBreakEvenMonth = m; break; }
    }

    var oldAtHold = netPositionAt("old", holdMonths);
    var newAtHold = netPositionAt("new", holdMonths);
    var netAtHold = oldAtHold.total - newAtHold.total;
    var interestSavedAtHold = interestAfter(balance, oldRatePct / 100 / 12, oldMonths, holdMonths) -
      interestAfter(newLoan, newRatePct / 100 / 12, newMonths, holdMonths);
    var paymentsSavedAtHold = monthlySaving * holdMonths;

    /* ---------------- the rate that would break even over the hold ----------------
       Net benefit falls as the new rate rises, so a bisection finds the rate at
       which refinancing is exactly break-even after the months you plan to stay.
       Above it the refinance loses money; below it the refinance wins. */
    function benefitAtRate(ratePct) {
      var r = ratePct / 100 / 12;
      var payNew = payment(newLoan, r, newMonths);
      var balNew = balanceAfter(newLoan, r, newMonths, holdMonths);
      var paidNew = payNew * Math.min(newMonths, holdMonths) + cashAtClosing;
      return oldAtHold.total - (paidNew + balNew);
    }

    var breakEvenRatePct = null;
    if (balance > 0) {
      var lo = 0.0001;
      var hi = oldRatePct;
      if (benefitAtRate(lo) < -1e-6) {
        breakEvenRatePct = null;            // even interest-free, the costs do not come back
      } else if (benefitAtRate(hi) >= -1e-6) {
        breakEvenRatePct = hi;              // already breaking even at the current rate
      } else {
        for (var it = 0; it < 80; it++) {
          var mid = (lo + hi) / 2;
          if (benefitAtRate(mid) >= 0) lo = mid; else hi = mid;
        }
        breakEvenRatePct = (lo + hi) / 2;
      }
    }

    /* ---------------- holding-period table ---------------- */

    var holdsTable = HOLD_YEARS.filter(function (years) {
      return years * 12 <= maxMonths + 1;
    }).map(function (years) {
      var m = Math.min(maxMonths, Math.round(years * 12));
      var net = benefitAt(m);
      return {
        years: years,
        months: m,
        monthlySaving: monthlySaving,
        interestSaved: interestAfter(balance, oldRatePct / 100 / 12, oldMonths, m) -
          interestAfter(newLoan, newRatePct / 100 / 12, newMonths, m),
        net: net,
        best: net >= 0 ? "refinance" : "keep"
      };
    });

    /* ---------------- chart series ----------------
       Sample the whole loan life, not only the hold: the crossing can sit far
       to the right of the five years that decide the answer. */
    var step = Math.max(1, Math.ceil(maxMonths / 120));
    var series = [];
    for (var k = 0; k <= maxMonths; k += step) {
      var o = netPositionAt("old", k);
      var n = netPositionAt("new", k);
      series.push({ month: k, oldCost: o.total, newCost: n.total, net: o.total - n.total });
    }
    if (series[series.length - 1].month !== maxMonths) {
      var oEnd = netPositionAt("old", maxMonths);
      var nEnd = netPositionAt("new", maxMonths);
      series.push({ month: maxMonths, oldCost: oEnd.total, newCost: nEnd.total, net: oEnd.total - nEnd.total });
    }

    /* ---------------- warnings ---------------- */

    if (balance <= 0) warnings.push("Enter the balance you still owe — with no balance there is nothing to refinance.");
    if (newRatePct >= oldRatePct) warnings.push("The new rate is not below your current rate, so the payment does not fall and the closing costs buy nothing.");
    if (monthlySaving <= 0 && balance > 0) warnings.push("The new payment is not lower than the current one; the monthly saving is zero or negative.");
    if (closingCosts <= 0) warnings.push("Closing costs are zero in this run; a real refinance is rarely free.");
    if (pointsPct > 5) warnings.push("Points above 5% of the balance are unusual outside a credit-repair loan.");

    return {
      balance: balance,
      currentRatePct: oldRatePct,
      newRatePct: newRatePct,
      oldMonths: oldMonths,
      newMonths: newMonths,
      holdYears: holdYears,
      holdMonths: holdMonths,
      pointsPct: pointsPct,
      otherClosingCosts: otherCosts,
      closingCosts: closingCosts,
      financeClosingCosts: finance,
      newLoanAmount: newLoan,
      cashAtClosing: cashAtClosing,
      oldPayment: oldPay,
      newPayment: newPay,
      oldTotalInterest: oldTotalInterest,
      newTotalInterest: newTotalInterest,
      lifetimeInterestChange: lifetimeInterestChange,
      monthlySaving: monthlySaving,
      annualSaving: annualSaving,
      naivePaybackMonths: naivePaybackMonths,
      trueBreakEvenMonth: trueBreakEvenMonth,
      oldAtHold: oldAtHold,
      newAtHold: newAtHold,
      netAtHold: netAtHold,
      interestSavedAtHold: interestSavedAtHold,
      paymentsSavedAtHold: paymentsSavedAtHold,
      breakEvenRatePct: breakEvenRatePct,
      holdsTable: holdsTable,
      series: series,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    payment: payment,
    balanceAfter: balanceAfter,
    interestAfter: interestAfter,
    DEFAULTS: DEFAULTS,
    HOLD_YEARS: HOLD_YEARS
  };
});
