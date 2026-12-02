/*!
 * Debt Avalanche vs. Snowball — UI layer
 * Reads the form, calls DebtCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.DebtCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };
  var DEBT_ROWS = 4;

  var state = { currency: D.currency };
  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };
  var NAME = { avalanche: "Avalanche", snowball: "Snowball", minimum: "Minimums only" };

  /* ------------------------------------------------------------------ */
  /* formatting                                                          */
  /* ------------------------------------------------------------------ */

  function money(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    if (Math.abs(value) < 1e-9) value = 0;
    var d = digits === undefined ? 0 : digits;
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency", currency: state.currency,
        minimumFractionDigits: d, maximumFractionDigits: d
      }).format(value);
    } catch (err) {
      return (CURRENCY_SYMBOL[state.currency] || "") + number(value, d);
    }
  }

  function number(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    var d = digits === undefined ? 0 : digits;
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: d, maximumFractionDigits: d
    }).format(value);
  }

  function percent(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    return number(value, digits === undefined ? 2 : digits) + "%";
  }

  function months(value) {
    if (value === null || value === undefined) return "never";
    var whole = Math.round(value);
    if (whole <= 0) return "now";
    return whole + (whole === 1 ? " month" : " months");
  }

  function duration(value) {
    if (value === null || value === undefined) return "never within 60 years";
    var whole = Math.round(value);
    var years = Math.floor(whole / 12);
    var rest = whole % 12;
    if (years === 0) return rest + (rest === 1 ? " month" : " months");
    if (rest === 0) return years + (years === 1 ? " year" : " years");
    return years + " yr " + rest + " mo";
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ------------------------------------------------------------------ */
  /* form reading                                                        */
  /* ------------------------------------------------------------------ */

  function num(id, fallback) {
    var el = $(id);
    if (!el) return fallback === undefined ? 0 : fallback;
    var v = parseFloat(el.value);
    return isFinite(v) ? v : (fallback === undefined ? 0 : fallback);
  }

  function readDebts() {
    var out = [];
    for (var k = 0; k < DEBT_ROWS; k++) {
      var nameEl = $("debt" + k + "Name");
      out.push({
        name: nameEl ? nameEl.value : "Debt " + (k + 1),
        balance: num("debt" + k + "Balance"),
        apr: num("debt" + k + "Apr"),
        minPayment: num("debt" + k + "Min")
      });
    }
    return out;
  }

  function readInputs() {
    return {
      debts: readDebts(),
      extraMonthly: num("extra"),
      currency: state.currency
    };
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    var ava = res.avalanche;
    var snow = res.snowball;
    var min = res.minimum;

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.debts.length === 0) {
      $("verdictLabel").textContent = "Nothing to pay off";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "Enter a balance for at least one debt.";
    } else if (res.samePlan) {
      $("verdictLabel").textContent = "The two orders behave the same here";
      $("verdictValue").textContent = "within " + money(Math.abs(res.interestSaved));
      $("verdictSub").textContent = "Avalanche " + duration(ava.months) + " and " + money(ava.totalInterest) +
        " of interest against snowball " + duration(snow.months) + " and " + money(snow.totalInterest) + ".";
    } else {
      $("verdictLabel").textContent = NAME[res.better] + " costs less on these debts";
      $("verdictValue").textContent = money(Math.abs(res.interestSaved)) + " less interest";
      $("verdictSub").textContent = "Debt-free in " + duration(ava.months) + " (avalanche) and " +
        duration(snow.months) + " (snowball)" +
        (res.monthsEarlier && res.monthsEarlier !== 0
          ? " · " + Math.abs(res.monthsEarlier) + (Math.abs(res.monthsEarlier) === 1 ? " month" : " months") +
            (res.monthsEarlier > 0 ? " sooner" : " later")
          : "") + ".";
    }

    /* ----- warnings ----- */
    var box = $("warningBox");
    if (res.warnings.length) {
      box.hidden = false;
      box.innerHTML = res.warnings.map(escapeHtml).join("<br>");
    } else {
      box.hidden = true;
      box.textContent = "";
    }

    /* ----- KPI cards ----- */
    $("statAvaMonths").textContent = duration(ava.months);
    $("statAvaMonthsSub").textContent = ava.months === null
      ? "the budget never clears the balance"
      : months(ava.months) + " at " + money(res.budget) + " a month";
    $("statSnowMonths").textContent = duration(snow.months);
    $("statSnowMonthsSub").textContent = snow.months === null
      ? "the budget never clears the balance"
      : months(snow.months) + " paying the smallest balance first";

    $("statAvaInterest").textContent = money(ava.totalInterest);
    $("statAvaInterestSub").textContent = "interest on " + money(res.totalBalance) + " of debt";
    $("statSnowInterest").textContent = money(snow.totalInterest);
    $("statSnowInterestSub").textContent = "interest paying smallest first";

    $("statSaved").textContent = money(Math.abs(res.interestSaved));
    var savedNote = "";
    if (!res.samePlan) {
      savedNote = res.interestSaved >= 0 ? "avalanche saves" : "snowball saves";
      if (res.monthsEarlier === 0) {
        savedNote += " · same payoff month";
      } else if (res.monthsEarlier) {
        savedNote += " · " + Math.abs(res.monthsEarlier) +
          (Math.abs(res.monthsEarlier) === 1 ? " month" : " months") +
          (res.monthsEarlier > 0 ? " sooner" : " later");
      }
    }
    $("statSavedSub").textContent = res.samePlan
      ? "the two orders are level at these numbers"
      : savedNote;

    $("statBudget").textContent = money(res.budget);
    $("statBudgetSub").textContent = money(res.totalMinimum) + " of minimums plus " + money(res.extraMonthly);

    $("statBalance").textContent = money(res.totalBalance);
    $("statBalanceSub").textContent = res.debts.length + (res.debts.length === 1 ? " debt" : " debts") + " · " +
      percent(res.weightedApr, 2) + " average APR";

    $("statMinimum").textContent = duration(min.months);
    $("statMinimumSub").textContent = money(min.totalInterest) + " of interest if you only pay minimums";

    /* ----- method table ----- */

    var minInterest = Math.min(
      ava.months === null ? Infinity : ava.totalInterest,
      snow.months === null ? Infinity : snow.totalInterest
    );
    function row(key, data) {
      var isBest = (data.months !== null && data.totalInterest === minInterest);
      return "<tr class=\"" + (isBest ? "is-best" : "") + "\">" +
        "<th scope=\"row\">" + NAME[key] +
        (isBest ? ' <span class="best-tag">cheapest</span>' : "") + "</th>" +
        "<td" + (isBest ? ' class="is-best-cell"' : "") + ">" + duration(data.months) + "</td>" +
        "<td" + (isBest ? ' class="is-best-cell"' : "") + ">" + money(data.totalInterest) + "</td>" +
        "<td>" + money(data.totalPaid) + "</td>" +
        "</tr>";
    }
    $("methodBody").innerHTML = row("avalanche", ava) + row("snowball", snow) + row("minimum", min);

    /* ----- payoff order table ----- */
    var orderRows = res.debts.map(function (d) {
      var a = ava.paidOff.filter(function (x) { return x.key === d.key; })[0] ||
        ava.paidOff.filter(function (x) { return x.name === d.name; })[0];
      var s = snow.paidOff.filter(function (x) { return x.key === d.key; })[0] ||
        snow.paidOff.filter(function (x) { return x.name === d.name; })[0];
      return {
        name: d.name,
        balance: d.balance,
        apr: d.apr,
        min: d.minPayment,
        a: a ? a.month : null,
        s: s ? s.month : null
      };
    }).sort(function (x, y) {
      var ax = x.a === null ? 9999 : x.a;
      var ay = y.a === null ? 9999 : y.a;
      return ax - ay;
    });

    $("orderBody").innerHTML = orderRows.map(function (r) {
      return "<tr><th scope=\"row\">" + escapeHtml(r.name) + "</th>" +
        "<td>" + money(r.balance) + "</td>" +
        "<td>" + percent(r.apr, 2) + "</td>" +
        "<td>" + money(r.min) + "</td>" +
        "<td>" + (r.a === null ? "—" : months(r.a)) + "</td>" +
        "<td>" + (r.s === null ? "—" : months(r.s)) + "</td></tr>";
    }).join("");

    /* ----- extra payment table ----- */
    $("extraBody").innerHTML = res.extraSteps.map(function (s) {
      var current = Math.abs(s.extra - res.extraMonthly) < 0.5;
      return "<tr" + (current ? ' class="is-current"' : "") + "><th scope=\"row\">" + money(s.extra) +
        (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        "<td>" + duration(s.avalancheMonths) + "</td>" +
        "<td>" + duration(s.snowballMonths) + "</td>" +
        "<td>" + money(s.saved) + "</td></tr>";
    }).join("");

    /* ----- breakdown ----- */
    $("detailBudget").textContent = money(res.totalMinimum) + " of minimum payments plus " + money(res.extraMonthly) +
      " extra = " + money(res.budget) + " a month";
    $("detailDifference").textContent = res.samePlan
      ? "the same payoff month and the same interest to within a few dollars"
      : "avalanche " + months(ava.months) + " and " + money(ava.totalInterest) + " of interest · snowball " +
        months(snow.months) + " and " + money(snow.totalInterest);
    $("detailTargets").textContent = "avalanche starts with " +
      (res.avalancheOrder[0] || "—") + " · snowball starts with " + (res.snowballOrder[0] || "—");
    $("detailExtra").textContent = res.extraMonthly <= 0
      ? "no extra payment: the ordering is all that differs"
      : "minimums only " + duration(min.months) + " and " + money(min.totalInterest) + " of interest, so the extra " +
        money(res.extraMonthly) + " is worth " +
        (min.months !== null && ava.months !== null ? (min.months - ava.months) + " months and " : "") +
        money(min.totalInterest - ava.totalInterest);
    $("detailOrder").textContent = "avalanche " + res.avalancheOrder.join(" → ") +
      " · snowball " + res.snowballOrder.join(" → ");

    var note = $("noteBox");
    note.hidden = false;
    if (res.debts.length === 0) {
      note.textContent = "Enter the balances, rates and minimums from your statements to compare the two orders.";
    } else if (res.samePlan) {
      note.textContent = "These debts pay off in the same month either way, because the smallest balance and the " +
        "highest rate point at debts that clear together. Add a card with a big balance and a high rate, or a small " +
        "loan with a low one, and the orders separate.";
    } else {
      note.textContent = "The order is worth " + money(Math.abs(res.interestSaved)) + " here" +
        (res.monthsEarlier ? (res.monthsEarlier === 0 ? ", with the same payoff month" :
          ", and " + Math.abs(res.monthsEarlier) + (Math.abs(res.monthsEarlier) === 1 ? " month" : " months") +
          (res.monthsEarlier > 0 ? " sooner" : " later")) : "") +
        ". The extra " + money(res.extraMonthly) + " a month is worth far more: against minimums only it takes " +
        (min.months !== null && ava.months !== null ? (min.months - ava.months) + " months and " : "") +
        money(min.totalInterest - ava.totalInterest) + " of interest off the total.";
    }

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* balance chart                                                       */
  /* ------------------------------------------------------------------ */

  function niceStep(range, targetTicks) {
    var raw = range / Math.max(1, targetTicks);
    var mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    var norm = raw / mag;
    var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  }

  function compactMoney(value) {
    var abs = Math.abs(value);
    if (abs >= 1000000) return money(abs / 1000000, 1) + "M";
    if (abs >= 1000) return money(abs / 1000, Math.abs(abs % 1000) < 1 ? 0 : 1) + "k";
    return money(value, 0);
  }

  function renderChart(res) {
    var host = $("costChart");
    if (!host) return;

    var data = res.series;
    var span = res.maxMonth;
    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var maxV = 0;
    data.forEach(function (p) {
      maxV = Math.max(maxV, p.avalanche, p.snowball, p.minimum);
    });
    maxV = maxV * 1.06 || 1;

    var step = niceStep(maxV, 5);
    var ticks = [];
    for (var t = 0; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(m) { return pad.l + (m / Math.max(span, 1)) * iw; }
    function y(v) { return pad.t + ((maxV - v) / maxV) * ih; }

    function path(key) {
      return data.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.month).toFixed(1) + " " + y(p[key]).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Total debt over ' + span +
      " months: avalanche " + escapeHtml(duration(res.avalanche.months)) + ", snowball " +
      escapeHtml(duration(res.snowball.months)) + ", minimums " + escapeHtml(duration(res.minimum.months)) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(v)) + "</text>");
    });

    ["minimum", "snowball", "avalanche"].forEach(function (key) {
      svg.push('<path class="chart-line chart-line--' + key + '" d="' + path(key) + '"/>');
    });

    var xStep = span <= 24 ? 3 : (span <= 60 ? 6 : (span <= 120 ? 12 : 24));
    for (var m = 0; m <= span; m += xStep) {
      var anchor = m === 0 ? "start" : (m + xStep > span ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(m).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (m === 0 ? "Now" : (m % 12 === 0 ? (m / 12) + " yr" : m + " mo")) + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Avalanche clears in " + duration(res.avalanche.months) + ", snowball in " +
        duration(res.snowball.months) + ", and the minimums alone in " + duration(res.minimum.months) + ". Interest: " +
        money(res.avalanche.totalInterest) + " against " + money(res.snowball.totalInterest) + " and " +
        money(res.minimum.totalInterest) + ".";
    }
  }

  /* ------------------------------------------------------------------ */
  /* presets, currency, reset, copy                                      */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function fillDebts(debts, extra, currency) {
    for (var k = 0; k < DEBT_ROWS; k++) {
      var d = debts[k];
      setValue("debt" + k + "Name", d ? d.name : "");
      setValue("debt" + k + "Balance", d ? d.balance : 0);
      setValue("debt" + k + "Apr", d ? d.apr : 0);
      setValue("debt" + k + "Min", d ? d.minPayment : 0);
    }
    setValue("extra", extra);
    if (currency) {
      state.currency = currency;
      setValue("currency", currency);
      syncCurrency();
    }
  }

  function applyPreset(key) {
    var preset = core.PRESETS[key];
    if (!preset) return;
    fillDebts(preset.debts, preset.extraMonthly);
    paint();
    var note = $("formNote");
    if (note) {
      note.textContent = "Loaded the " + preset.label.toLowerCase() + " example — edit anything.";
      setTimeout(function () { note.textContent = ""; }, 3000);
    }
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
  }

  function resetAll() {
    state.currency = D.currency;
    fillDebts(D.debts, D.extraMonthly, D.currency);
    setValue("currency", D.currency);
    syncCurrency();
    paint();
    var note = $("formNote");
    if (note) {
      note.textContent = "Reset to the example values.";
      setTimeout(function () { note.textContent = ""; }, 2500);
    }
  }

  function summaryText() {
    var res = lastResult;
    if (!res) return "";
    var lines = [];
    lines.push("Debts: " + money(res.totalBalance) + " at " + percent(res.weightedApr, 2) +
      " average APR, " + money(res.totalMinimum) + " of minimums plus " + money(res.extraMonthly) +
      " extra = " + money(res.budget) + " a month");
    res.debts.forEach(function (d) {
      lines.push("  " + d.name + ": " + money(d.balance) + " at " + percent(d.apr, 2) + ", minimum " + money(d.minPayment));
    });
    lines.push("Avalanche: " + duration(res.avalanche.months) + ", " + money(res.avalanche.totalInterest) + " of interest");
    lines.push("Snowball: " + duration(res.snowball.months) + ", " + money(res.snowball.totalInterest) + " of interest");
    lines.push("Minimums only: " + duration(res.minimum.months) + ", " + money(res.minimum.totalInterest) + " of interest");
    lines.push("Difference: " + (res.samePlan ? "level" : NAME[res.better] + " costs " +
      money(Math.abs(res.interestSaved)) + " less"));
    lines.push("Estimate only - Debt Payoff Math");
    return lines.join("\n");
  }

  function copySummary() {
    var text = summaryText();
    var note = $("formNote");
    function done(ok) {
      if (!note) return;
      note.textContent = ok ? "Summary copied to your clipboard." : "Copy failed — select the numbers and copy manually.";
      setTimeout(function () { note.textContent = ""; }, 3000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      return;
    }
    try {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(area);
      done(ok);
    } catch (err) {
      done(false);
    }
  }

  function init() {
    var form = $("calcForm");
    if (!form) return;
    var year = $("footerYear");
    if (year) year.textContent = new Date().getFullYear();

    form.addEventListener("input", paint);
    form.addEventListener("change", paint);
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });
    $("preset").addEventListener("change", function () {
      applyPreset(this.value);
    });
    $("resetBtn").addEventListener("click", resetAll);
    $("copyBtn").addEventListener("click", copySummary);

    syncCurrency();
    paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
