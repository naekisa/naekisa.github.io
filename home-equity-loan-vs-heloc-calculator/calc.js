/*!
 * Home Equity Loan vs. HELOC — cost-of-credit core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.EquityLineCalc) and from tests (module.exports).
 *
 * Framework
 *  - Both products borrow the same amount against the same house. One is a
 *    fixed-rate, fully amortizing second mortgage; the other is a variable-rate
 *    line with an interest-only draw period followed by an amortizing
 *    repayment period.
 *  - The number compared is not the monthly payment but the cost of the
 *    credit at a given month:
 *
 *        cost(m) = payments made + balance still owed + fees paid − amount borrowed
 *
 *    At month zero that is just the fees; at the end of a fully repaid loan it
 *    is the total interest plus fees. In between it is what the borrowing has
 *    cost you so far if you settled the balance that month. A lower payment
 *    that leaves the balance untouched does not reduce it.
 *  - The HELOC rate is variable. "Rate change" is a stress test applied to the
 *    whole schedule: the line's rate plus that many points from month one, in
 *    the draw period and in the repayment period alike. At zero the schedule
 *    runs at the rate you entered.
 *  - No tax deduction for home equity interest, no early-closure fee, no
 *    appraisal or title variance by state: all deliberately out of scope and
 *    printed on the page.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.EquityLineCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    homeValue: 500000,
    mortgageBalance: 280000,
    maxCltvPct: 85,
    amount: 60000,
    helRatePct: 8.25,
    helTermYears: 15,
    helClosingPct: 2.0,
    helFlatFee: 0,
    helocRatePct: 8.0,
    drawYears: 10,
    repayYears: 20,
    helocClosingFee: 0,
    helocAnnualFee: 50,
    rateChangePts: 0,
    horizonYears: 10
  };

  var HORIZONS = [3, 5, 7, 10, 15, 20, 25];
  var RATE_SHOCKS = [0, 1, 2, 3];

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

  function roundMonths(years) {
    return Math.max(0, Math.round(years * 12));
  }

  /* ------------------------------------------------------------------ */
  /* the fixed-rate second mortgage                                      */
  /* ------------------------------------------------------------------ */

  function projectHel(cfg, months) {
    var r = cfg.helRatePct / 100 / 12;
    var termMonths = roundMonths(cfg.helTermYears);
    var payment = pmt(cfg.amount, r, termMonths);
    var fees = cfg.amount * cfg.helClosingPct / 100 + cfg.helFlatFee;

    var balance = cfg.amount;
    var paid = 0;
    var interest = 0;
    var series = [{ month: 0, cost: fees, payment: 0, balance: balance, interest: 0 }];

    for (var m = 1; m <= months; m++) {
      var monthInterest = 0;
      var pay = 0;
      if (balance > 0) {
        monthInterest = balance * r;
        pay = Math.min(payment, balance + monthInterest);
        balance = balance + monthInterest - pay;
        if (balance < 1e-7) balance = 0;
        paid += pay;
        interest += monthInterest;
      }
      series.push({
        month: m,
        cost: paid + balance + fees - cfg.amount,
        payment: pay,
        balance: balance,
        interest: interest
      });
    }

    return {
      payment: payment,
      termMonths: termMonths,
      fees: fees,
      series: series,
      totalInterest: interest,
      totalPaid: paid,
      balance: balance,
      finalCost: paid + balance + fees - cfg.amount
    };
  }

  /* ------------------------------------------------------------------ */
  /* the variable-rate line                                              */
  /* ------------------------------------------------------------------ */

  function projectHeloc(cfg, months) {
    var drawMonths = roundMonths(cfg.drawYears);
    var repayMonths = roundMonths(cfg.repayYears);
    var lineRate = Math.max(0, cfg.helocRatePct + cfg.rateChangePts);
    var rDraw = lineRate / 100 / 12;
    var rRepay = rDraw;

    var balance = cfg.amount;
    var repayPayment = pmt(balance, rRepay, repayMonths);
    var drawPayment = drawMonths > 0 ? balance * rDraw : repayPayment;

    var fees = cfg.helocClosingFee;
    var paid = 0;
    var interest = 0;
    var peakPayment = drawPayment;
    var series = [{
      month: 0, cost: fees, payment: 0, balance: balance, interest: 0, phase: "draw"
    }];

    for (var m = 1; m <= months; m++) {
      var inDraw = drawMonths > 0 && m <= drawMonths;
      var rate = inDraw ? rDraw : rRepay;
      var pay = 0;
      var monthInterest = 0;

      if (balance > 0) {
        monthInterest = balance * rate;
        if (inDraw) {
          pay = monthInterest; /* interest-only: the balance does not move */
        } else {
          pay = Math.min(repayPayment, balance + monthInterest);
        }
        balance = balance + monthInterest - pay;
        if (balance < 1e-7) balance = 0;
        interest += monthInterest;
      }

      paid += pay;
      fees += cfg.helocAnnualFee / 12;
      if (pay > peakPayment) peakPayment = pay;

      series.push({
        month: m,
        cost: paid + balance + fees - cfg.amount,
        payment: pay,
        balance: balance,
        interest: interest,
        phase: inDraw ? "draw" : "repay"
      });
    }

    return {
      drawMonths: drawMonths,
      repayMonths: repayMonths,
      drawPayment: drawPayment,
      repayPayment: repayPayment,
      peakPayment: peakPayment,
      fees: fees,
      series: series,
      totalInterest: interest,
      totalPaid: paid,
      balance: balance,
      finalCost: paid + balance + fees - cfg.amount
    };
  }

  /* ------------------------------------------------------------------ */
  /* the HELOC paid at the fixed loan's payment                          */
  /* ------------------------------------------------------------------ */

  function projectHelocPaidLikeLoan(cfg, targetPayment, maxMonths) {
    var drawMonths = roundMonths(cfg.drawYears);
    var lineRate = Math.max(0, cfg.helocRatePct + cfg.rateChangePts);
    var rDraw = lineRate / 100 / 12;
    var rRepay = rDraw;
    var balance = cfg.amount;
    var paid = 0;
    var interest = 0;
    var months = 0;

    while (balance > 0 && months < maxMonths) {
      months += 1;
      var inDraw = drawMonths > 0 && months <= drawMonths;
      var rate = inDraw ? rDraw : rRepay;
      var required = inDraw ? balance * rate : pmt(balance, rate, Math.max(1, roundMonths(cfg.repayYears)));
      var pay = Math.min(balance + balance * rate, Math.max(targetPayment, required, 0));
      var monthInterest = balance * rate;
      balance = balance + monthInterest - pay;
      if (balance < 1e-7) balance = 0;
      paid += pay;
      interest += monthInterest;
    }

    return {
      months: balance > 0 ? null : months,
      interest: interest,
      paid: paid,
      balance: balance
    };
  }

  /* ------------------------------------------------------------------ */
  /* the full comparison                                                 */
  /* ------------------------------------------------------------------ */

  function compute(input) {
    var i = input || {};
    var d = DEFAULTS;
    var warnings = [];

    var cfg = {
      homeValue: Math.max(0, toNumber(i.homeValue, d.homeValue)),
      mortgageBalance: Math.max(0, toNumber(i.mortgageBalance, d.mortgageBalance)),
      maxCltvPct: clamp(toNumber(i.maxCltvPct, d.maxCltvPct), 50, 100),
      amount: Math.max(0, toNumber(i.amount, d.amount)),
      helRatePct: clamp(toNumber(i.helRatePct, d.helRatePct), 0, 30),
      helTermYears: Math.round(clamp(toNumber(i.helTermYears, d.helTermYears), 1, 30)),
      helClosingPct: clamp(toNumber(i.helClosingPct, d.helClosingPct), 0, 10),
      helFlatFee: Math.max(0, toNumber(i.helFlatFee, d.helFlatFee)),
      helocRatePct: clamp(toNumber(i.helocRatePct, d.helocRatePct), 0, 30),
      drawYears: Math.round(clamp(toNumber(i.drawYears, d.drawYears), 0, 10)),
      repayYears: Math.round(clamp(toNumber(i.repayYears, d.repayYears), 1, 30)),
      helocClosingFee: Math.max(0, toNumber(i.helocClosingFee, d.helocClosingFee)),
      helocAnnualFee: Math.max(0, toNumber(i.helocAnnualFee, d.helocAnnualFee)),
      rateChangePts: clamp(toNumber(i.rateChangePts, d.rateChangePts), -3, 6),
      horizonYears: Math.round(clamp(toNumber(i.horizonYears, d.horizonYears), 1, 30))
    };

    var maxTotalDebt = cfg.homeValue * cfg.maxCltvPct / 100;
    var equityAvailable = Math.max(0, maxTotalDebt - cfg.mortgageBalance);
    var ltvNow = cfg.homeValue > 0 ? cfg.mortgageBalance / cfg.homeValue * 100 : 0;
    var cltvAfter = cfg.homeValue > 0 ? (cfg.mortgageBalance + cfg.amount) / cfg.homeValue * 100 : 0;
    var equityNow = Math.max(0, cfg.homeValue - cfg.mortgageBalance);

    /* the whole 30-year horizon is always simulated, so a horizon shorter than
       either product is a prefix of the same run and nothing is clamped */
    var chartMonths = 30 * 12;
    var horizonMonths = roundMonths(cfg.horizonYears);

    var hel = projectHel(cfg, chartMonths);
    var heloc = projectHeloc(cfg, chartMonths);

    function costAt(schedule, month) {
      var idx = Math.min(month, schedule.series.length - 1);
      return schedule.series[idx].cost;
    }

    var netHel = costAt(hel, horizonMonths);
    var netHeloc = costAt(heloc, horizonMonths);
    var difference = netHeloc - netHel; /* positive: the line costs more */
    var cheaper = Math.abs(difference) < 1 ? "tie" : (difference > 0 ? "hel" : "heloc");

    /* the first month the line's early advantage is used up */
    var breakEvenMonth = null;
    for (var m = 1; m < heloc.series.length; m++) {
      if (heloc.series[m].cost > hel.series[m].cost) { breakEvenMonth = m; break; }
    }

    var horizonTable = HORIZONS.filter(function (years) {
      return years * 12 <= chartMonths;
    }).map(function (years) {
      var a = costAt(hel, years * 12);
      var b = costAt(heloc, years * 12);
      return {
        years: years,
        hel: a,
        heloc: b,
        difference: b - a,
        cheaper: Math.abs(b - a) < 1 ? "tie" : (b > a ? "hel" : "heloc")
      };
    });

    var rateShockTable = RATE_SHOCKS.map(function (pts) {
      var alt = {};
      for (var k in cfg) alt[k] = cfg[k];
      alt.rateChangePts = pts;
      var line = projectHeloc(alt, chartMonths);
      var costHere = costAt(line, horizonMonths);
      var cross = null;
      for (var j = 1; j < line.series.length; j++) {
        if (line.series[j].cost > hel.series[j].cost) { cross = j; break; }
      }
      return {
        pts: pts,
        repayPayment: line.repayPayment,
        totalInterest: line.totalInterest,
        costAtHorizon: costHere,
        difference: costHere - netHel,
        breakEvenMonth: cross
      };
    });

    var samePayment = projectHelocPaidLikeLoan(cfg, hel.payment, 40 * 12);

    if (cfg.amount <= 0) warnings.push("Enter the amount you want to borrow — with nothing borrowed there is nothing to compare.");
    if (cfg.amount > equityAvailable + 1) {
      warnings.push("The amount is above the borrowing room at " + cfg.maxCltvPct +
        "% combined loan-to-value. Most lenders would cap the request near " +
        Math.round(equityAvailable) + " — the comparison below still runs, but that loan may not be approved.");
    }
    if (cltvAfter > 90) {
      warnings.push("A combined loan-to-value above 90% is high for a second mortgage: expect a higher rate, a smaller line or a refusal.");
    }
    if (cfg.mortgageBalance >= cfg.homeValue) {
      warnings.push("The mortgage alone is at or above the home's value, so there is no equity to borrow against.");
    }
    if (cfg.drawYears === 0) {
      warnings.push("With no draw period the line behaves like a plain amortizing loan at the line's rate — check the rate you entered is the one you would pay.");
    }
    if (cfg.rateChangePts !== 0) {
      warnings.push("A rate change of " + (cfg.rateChangePts > 0 ? "+" : "") + cfg.rateChangePts +
        " points is applied to the whole line schedule, so the draw-period payment changes too.");
    }
    if (cfg.helocRatePct > 15 || cfg.helRatePct > 15) {
      warnings.push("A rate above 15% is far above second-mortgage pricing in the US over the past two decades — check the figure.");
    }
    if (cfg.helTermYears > 20) warnings.push("A fixed home equity loan longer than 20 years is unusual; check the term.");
    if (cfg.helClosingPct === 0 && cfg.helFlatFee === 0) {
      warnings.push("No closing costs entered. A fixed home equity loan normally carries appraisal, title and recording fees of roughly 2% to 5% of the amount.");
    }

    return {
      inputs: cfg,
      homeValue: cfg.homeValue,
      equityNow: equityNow,
      maxTotalDebt: maxTotalDebt,
      equityAvailable: equityAvailable,
      ltvNow: ltvNow,
      cltvAfter: cltvAfter,
      amount: cfg.amount,
      horizonYears: cfg.horizonYears,
      horizonMonths: horizonMonths,
      chartMonths: chartMonths,
      hel: {
        payment: hel.payment,
        termMonths: hel.termMonths,
        fees: hel.fees,
        totalInterest: hel.totalInterest,
        totalPaid: hel.totalPaid,
        finalCost: hel.finalCost,
        costAtHorizon: netHel,
        balanceAtHorizon: hel.series[Math.min(horizonMonths, hel.series.length - 1)].balance,
        interestAtHorizon: hel.series[Math.min(horizonMonths, hel.series.length - 1)].interest
      },
      heloc: {
        drawMonths: heloc.drawMonths,
        repayMonths: heloc.repayMonths,
        drawPayment: heloc.drawPayment,
        repayPayment: heloc.repayPayment,
        peakPayment: heloc.peakPayment,
        feesAtHorizon: cfg.helocClosingFee + cfg.helocAnnualFee * horizonMonths / 12,
        totalInterest: heloc.totalInterest,
        totalPaid: heloc.totalPaid,
        finalCost: heloc.finalCost,
        costAtHorizon: netHeloc,
        balanceAtHorizon: heloc.series[Math.min(horizonMonths, heloc.series.length - 1)].balance,
        interestAtHorizon: heloc.series[Math.min(horizonMonths, heloc.series.length - 1)].interest
      },
      netHel: netHel,
      netHeloc: netHeloc,
      difference: difference,
      cheaper: cheaper,
      margin: Math.abs(difference),
      breakEvenMonth: breakEvenMonth,
      breakEvenYears: breakEvenMonth === null ? null : breakEvenMonth / 12,
      breakEvenWithinHorizon: breakEvenMonth !== null && breakEvenMonth <= horizonMonths,
      samePayment: samePayment,
      samePaymentSaves: heloc.totalInterest - samePayment.interest,
      samePaymentVsHel: heloc.totalInterest > 0 ? hel.totalInterest - samePayment.interest : 0,
      series: {
        months: chartMonths,
        rows: hel.series.slice(0, chartMonths + 1).map(function (row, idx) {
          return {
            month: row.month,
            hel: row.cost,
            heloc: heloc.series[idx].cost,
            helBalance: row.balance,
            helocBalance: heloc.series[idx].balance
          };
        })
      },
      horizonTable: horizonTable,
      rateShockTable: rateShockTable,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    projectHel: projectHel,
    projectHeloc: projectHeloc,
    projectHelocPaidLikeLoan: projectHelocPaidLikeLoan,
    pmt: pmt,
    balanceAfter: balanceAfter,
    DEFAULTS: DEFAULTS,
    HORIZONS: HORIZONS,
    RATE_SHOCKS: RATE_SHOCKS
  };
});
