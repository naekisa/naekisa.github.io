/*!
 * Debt Avalanche vs. Snowball — payoff order core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.DebtCalc) and from tests (module.exports).
 *
 * Framework
 *  - Every debt carries a balance, an APR and the minimum the lender asks for.
 *    Interest accrues monthly at APR ÷ 12 and is added before the payment.
 *  - Each month the budget pays every minimum first. Whatever is left goes at
 *    one target debt: the highest APR (avalanche) or the smallest balance
 *    (snowball). As a debt closes its minimum is not returned to you — it stays
 *    in the budget and attacks the next target, which is the whole point.
 *  - The minimum-only run is the control: no extra payment and no rollover, the
 *    budget shrinks as each debt closes, so you can see what the extra payment
 *    and the ordering are each worth.
 *  - No fees, no late payments, no new borrowing, no tax treatment.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DebtCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    extraMonthly: 200,
    debts: [
      { name: "Credit card", balance: 6800, apr: 27.99, minPayment: 200 },
      { name: "Store card", balance: 2400, apr: 21.99, minPayment: 75 },
      { name: "Car loan", balance: 9800, apr: 9.5, minPayment: 235 },
      { name: "Student loan", balance: 16400, apr: 5.9, minPayment: 190 }
    ]
  };

  var PRESETS = {
    typical: {
      label: "Typical mix",
      extraMonthly: 200,
      debts: DEFAULTS.debts
    },
    cards: {
      label: "Card-heavy",
      extraMonthly: 200,
      debts: [
        { name: "Credit card A", balance: 12500, apr: 27.99, minPayment: 310 },
        { name: "Credit card B", balance: 5200, apr: 23.99, minPayment: 145 },
        { name: "Store card", balance: 2900, apr: 19.99, minPayment: 85 },
        { name: "Car loan", balance: 7400, apr: 8.9, minPayment: 195 }
      ]
    },
    student: {
      label: "Student-loan heavy",
      extraMonthly: 250,
      debts: [
        { name: "Student loan A", balance: 28000, apr: 6.5, minPayment: 300 },
        { name: "Student loan B", balance: 12000, apr: 5.2, minPayment: 130 },
        { name: "Credit card", balance: 4200, apr: 25.99, minPayment: 110 },
        { name: "Car loan", balance: 11000, apr: 8.4, minPayment: 260 }
      ]
    }
  };

  var MAX_MONTHS = 720;
  var EXTRA_STEPS = [0, 100, 200, 300, 500, 750, 1000];
  var METHODS = {
    avalanche: { label: "Avalanche", blurb: "Highest interest rate first" },
    snowball: { label: "Snowball", blurb: "Smallest balance first" },
    minimum: { label: "Minimums only", blurb: "No extra payment, no rollover" }
  };

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function cleanDebts(list) {
    var out = [];
    (list || []).forEach(function (d, index) {
      var balance = Math.max(0, toNumber(d && d.balance));
      var apr = clamp(toNumber(d && d.apr), 0, 60);
      var minPayment = Math.max(0, toNumber(d && d.minPayment));
      var name = (d && d.name ? String(d.name) : "").trim();
      if (balance <= 0) return;
      out.push({
        key: index,
        name: name || "Debt " + (index + 1),
        balance: balance,
        apr: apr,
        minPayment: minPayment
      });
    });
    return out;
  }

  function orderFor(debts, strategy) {
    var active = debts.filter(function (d) { return d.balance > 0; });
    if (strategy === "snowball") {
      return active.slice().sort(function (a, b) {
        return (a.balance - b.balance) || (b.apr - a.apr) || (-a.minPayment + b.minPayment);
      });
    }
    return active.slice().sort(function (a, b) {
      return (b.apr - a.apr) || (a.balance - b.balance);
    });
  }

  /**
   * Run one strategy to the end.
   *   debts    – cleaned debts {name, balance, apr, minPayment}
   *   extra    – money added to the budget each month
   *   strategy – "avalanche" | "snowball" | "minimum"
   */
  function simulate(debts, extra, strategy) {
    var working = debts.map(function (d) {
      return { key: d.key, name: d.name, balance: d.balance, apr: d.apr, minPayment: d.minPayment, paidOff: null };
    });
    var startBalance = working.reduce(function (s, d) { return s + d.balance; }, 0);
    var baseMinimums = working.reduce(function (s, d) { return s + d.minPayment; }, 0);
    var rollover = strategy !== "minimum";
    var totalInterest = 0;
    var totalPaid = 0;
    var series = [{ month: 0, balance: startBalance }];
    var month = 0;
    var frozenBudget = baseMinimums + (rollover ? extra : 0);

    function remaining() {
      return working.reduce(function (s, d) { return s + (d.balance > 0.005 ? d.balance : 0); }, 0);
    }

    while (month < MAX_MONTHS && remaining() > 0.005) {
      month += 1;

      /* 1. interest accrues on what is still owed */
      working.forEach(function (d) {
        if (d.balance <= 0.005) { d.balance = 0; return; }
        var interest = d.balance * (d.apr / 100 / 12);
        d.balance += interest;
        totalInterest += interest;
      });

      /* 2. the budget: fixed with rollover, or the live sum of minimums */
      var budget = frozenBudget;
      if (!rollover) {
        budget = working.reduce(function (s, d) {
          return s + (d.balance > 0.005 ? Math.min(d.minPayment, d.balance) : 0);
        }, 0);
      }

      var left = budget;

      /* 3. every minimum gets paid, up to what is owed */
      working.forEach(function (d) {
        if (left <= 0.005 || d.balance <= 0.005) return;
        var pay = Math.min(d.minPayment, d.balance, left);
        d.balance -= pay;
        left -= pay;
        totalPaid += pay;
        if (d.balance < 0.005) { d.balance = 0; d.paidOff = month; }
      });

      if (rollover) {
        /* 4. the remainder attacks the target, rolling down the list as
              debts disappear inside the same month */
        var guard = 0;
        while (left > 0.005 && guard < 200) {
          guard += 1;
          var order = orderFor(working, strategy);
          var target = order.filter(function (d) { return d.balance > 0.005; })[0];
          if (!target) break;
          var pay = Math.min(left, target.balance);
          target.balance -= pay;
          left -= pay;
          totalPaid += pay;
          if (target.balance < 0.005) { target.balance = 0; target.paidOff = month; }
        }
      }

      series.push({ month: month, balance: remaining() });
    }

    var cleared = remaining() <= 0.005;

    return {
      strategy: strategy,
      label: METHODS[strategy].label,
      months: cleared ? month : null,
      totalInterest: totalInterest,
      totalPaid: totalPaid,
      startBalance: startBalance,
      monthlyBudget: frozenBudget,
      paidOff: working
        .map(function (d) { return { key: d.key, name: d.name, balance: d.balance, apr: d.apr, month: d.paidOff }; })
        .sort(function (a, b) {
          if (a.month === null) return 1;
          if (b.month === null) return -1;
          return a.month - b.month;
        }),
      series: series,
      cleared: cleared
    };
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var debts = cleanDebts(i.debts && i.debts.length ? i.debts : DEFAULTS.debts);
    var extra = Math.max(0, toNumber(i.extraMonthly, DEFAULTS.extraMonthly));

    var totalBalance = debts.reduce(function (s, d) { return s + d.balance; }, 0);
    var totalMinimum = debts.reduce(function (s, d) { return s + d.minPayment; }, 0);
    var weightedApr = totalBalance > 0
      ? debts.reduce(function (s, d) { return s + d.balance * d.apr; }, 0) / totalBalance
      : 0;

    var avalanche = simulate(debts, extra, "avalanche");
    var snowball = simulate(debts, extra, "snowball");
    var minimum = simulate(debts, 0, "minimum");

    var avalancheOrder = orderFor(debts, "avalanche");
    var snowballOrder = orderFor(debts, "snowball");

    var interestSaved = snowball.totalInterest - avalanche.totalInterest;
    var monthsEarlier = (avalanche.months !== null && snowball.months !== null)
      ? snowball.months - avalanche.months
      : null;

    var samePlan = interestSaved < 0.01 && monthsEarlier === 0;

    /* ---------------- diagnostics ---------------- */

    debts.forEach(function (d) {
      var monthlyInterest = d.balance * d.apr / 100 / 12;
      if (d.minPayment > 0 && d.minPayment < monthlyInterest) {
        warnings.push("The minimum on " + d.name + " (" + moneyish(d.minPayment) + ") is below its monthly interest (" +
          moneyish(monthlyInterest) + "), so that balance grows even while you pay it.");
      }
      if (d.minPayment === 0) {
        warnings.push(d.name + " has no minimum payment entered — nothing is paid on it until it becomes the target.");
      }
    });
    if (debts.length === 0) warnings.push("Enter at least one debt with a balance; there is nothing to pay off.");
    if (extra === 0) warnings.push("With no extra payment, avalanche and snowball are both just the minimums — the ordering only matters once there is money above the minimums.");
    if (extra > 0 && extra < 25) warnings.push("An extra payment under $25 a month barely changes the date; the snowball effect needs something to roll.");
    debts.forEach(function (d) {
      if (d.apr > 36) warnings.push("An APR above 36% on " + d.name + " is higher than most cards charge — check whether that is the rate or the fee-inclusive figure.");
    });
    if (totalBalance > 0 && totalMinimum === 0) warnings.push("No minimum payments are entered, so the budget is only the extra payment.");
    if ((avalanche.months === null || snowball.months === null) && debts.length) {
      warnings.push("At these payments the debts do not clear within 60 years; the budget is smaller than the interest.");
    }

    /* ---------------- extra-payment sensitivity ---------------- */

    var extraSteps = EXTRA_STEPS.map(function (step) {
      var a = simulate(debts, step, "avalanche");
      var s = simulate(debts, step, "snowball");
      return {
        extra: step,
        avalancheMonths: a.months,
        snowballMonths: s.months,
        avalancheInterest: a.totalInterest,
        snowballInterest: s.totalInterest,
        saved: s.totalInterest - a.totalInterest
      };
    });

    /* ---------------- chart series ---------------- */

    var maxMonth = Math.max(
      avalanche.months || MAX_MONTHS,
      snowball.months || MAX_MONTHS,
      minimum.months || MAX_MONTHS
    );
    maxMonth = Math.min(maxMonth, MAX_MONTHS);
    var series = [];
    for (var m = 0; m <= maxMonth; m++) {
      series.push({
        month: m,
        avalanche: avalanche.series[Math.min(m, avalanche.series.length - 1)].balance,
        snowball: snowball.series[Math.min(m, snowball.series.length - 1)].balance,
        minimum: minimum.series[Math.min(m, minimum.series.length - 1)].balance
      });
    }

    return {
      debts: debts,
      extraMonthly: extra,
      totalBalance: totalBalance,
      totalMinimum: totalMinimum,
      weightedApr: weightedApr,
      budget: totalMinimum + extra,
      avalanche: avalanche,
      snowball: snowball,
      minimum: minimum,
      interestSaved: interestSaved,
      monthsEarlier: monthsEarlier,
      samePlan: samePlan,
      better: samePlan ? "tie" : (interestSaved > 0 ? "avalanche" : "snowball"),
      avalancheOrder: avalancheOrder.map(function (d) { return d.name; }),
      snowballOrder: snowballOrder.map(function (d) { return d.name; }),
      extraSteps: extraSteps,
      series: series,
      maxMonth: maxMonth,
      warnings: warnings
    };
  }

  function moneyish(value) {
    return "$" + Math.round(value).toLocaleString("en-US");
  }

  return {
    compute: compute,
    simulate: simulate,
    cleanDebts: cleanDebts,
    orderFor: orderFor,
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    MAX_MONTHS: MAX_MONTHS,
    EXTRA_STEPS: EXTRA_STEPS,
    METHODS: METHODS
  };
});
