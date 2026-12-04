/*!
 * 15-Year vs. 30-Year Mortgage — UI layer
 * Reads the form, calls TermCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.TermCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = { currency: D.currency };
  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };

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
    if (value === null || value === undefined) return "—";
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

  function readInputs() {
    return {
      loan: num("loan"),
      rate15: num("rate15"),
      rate30: num("rate30"),
      investReturn: num("investReturn"),
      currency: state.currency
    };
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function breakEvenText(be) {
    if (!be) return "—";
    if (be.state === "ahead-at-zero") return "already ahead at 0%";
    if (be.state === "above-search") return "above 30% a year";
    return percent(be.rate, 2) + " a year";
  }

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    var p15 = res.shortLoan.payment;
    var p30 = res.longLoan.payment;

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.loan <= 0) {
      $("verdictLabel").textContent = "Enter a loan amount";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "The comparison needs a balance to amortise.";
    } else if (res.breakEven.state === "ahead-at-zero") {
      $("verdictLabel").textContent = "The 30-year is ahead even with no investment return";
      $("verdictValue").textContent = "at these two rates";
      $("verdictSub").textContent = "The lower 30-year rate more than pays for the extra year of interest — check that the two rates are the right way round.";
    } else if (res.breakEven.state === "above-search") {
      $("verdictLabel").textContent = "No realistic return makes the 30-year win here";
      $("verdictValue").textContent = "15-year, on both counts";
      $("verdictSub").textContent = "It costs " + money(res.interestSaved) + " less interest and even a 30% " +
        "return on the difference does not close the gap at these rates.";
    } else {
      $("verdictLabel").textContent = "Return the difference has to earn to make the 30-year win";
      $("verdictValue").textContent = percent(res.breakEven.rate, 2) + " a year";
      $("verdictSub").textContent = "The 15-year costs " + money(res.interestSaved) + " less interest. At " +
        percent(res.investReturn, 1) + " the same monthly outlay leaves it " + money(Math.abs(res.gap)) + " ahead; " +
        "above " + percent(res.breakEven.rate, 2) + " the 30-year plus investing takes over.";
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
    $("statPay15").textContent = money(p15);
    $("statPay15Sub").textContent = "principal and interest at " + percent(res.rate15, 2);
    $("statPay30").textContent = money(p30);
    $("statPay30Sub").textContent = "principal and interest at " + percent(res.rate30, 2);
    $("statDiff").textContent = money(res.diff);
    $("statDiffSub").textContent = "more each month for the 15-year";

    $("statInterest15").textContent = money(res.shortLoan.totalInterest);
    $("statInterest15Sub").textContent = "on " + money(res.loan) + " over 15 years";
    $("statInterest30").textContent = money(res.longLoan.totalInterest);
    $("statInterest30Sub").textContent = "on " + money(res.loan) + " over 30 years";

    $("statSaved").textContent = money(res.interestSaved);
    $("statSavedSub").textContent = "interest the 15-year avoids";

    $("statBreakEven").textContent = res.breakEven.state === "found" ? percent(res.breakEven.rate, 2) : "—";
    $("statBreakEvenSub").textContent = res.breakEven.state === "found"
      ? "annual return on the difference to level the two paths"
      : (res.breakEven.state === "ahead-at-zero" ? "the 30-year is ahead without investing"
        : "no return up to 30% levels them");

    $("statFaster").textContent = duration(res.fasterPay.months);
    $("statFasterSub").textContent = "the 30-year paid at the 15-year amount · " +
      money(res.fasterSaving) + " saved";

    $("statSide15").textContent = money(res.shortSide);
    $("statSide15Sub").textContent = "15-year, then " + money(p15) + " a month invested at " + percent(res.investReturn, 1);
    $("statSide30").textContent = money(res.longSide);
    $("statSide30Sub").textContent = "30-year, with " + money(res.diff) + " a month invested at " + percent(res.investReturn, 1);

    /* ----- the two loans ----- */
    function row(term, rate, loanData) {
      return "<tr><th scope=\"row\">" + term + " fixed</th>" +
        "<td>" + percent(rate, 2) + "</td>" +
        "<td>" + money(loanData.payment) + "</td>" +
        "<td>" + money(loanData.totalInterest) + "</td>" +
        "<td>" + money(loanData.totalPaid) + "</td></tr>";
    }
    var fasterRow = "<tr><th scope=\"row\">30-year, paid like a 15</th>" +
      "<td>" + percent(res.rate30, 2) + "</td>" +
      "<td>" + money(p15) + "</td>" +
      "<td>" + money(res.fasterPay.totalInterest) + "</td>" +
      "<td>" + money(res.fasterPay.totalPaid) + "</td></tr>";
    $("loanBody").innerHTML = row("15-year", res.rate15, res.shortLoan) +
      row("30-year", res.rate30, res.longLoan) + fasterRow;

    /* ----- return sensitivity ----- */
    $("returnBody").innerHTML = res.scenarios.map(function (s) {
      var current = Math.abs(s.ret - res.investReturn) < 0.01;
      var best = s.better === "long" ? "30-year" : (s.better === "short" ? "15-year" : "level");
      return "<tr" + (current ? " class=\"is-current\"" : "") + ">" +
        "<th scope=\"row\">" + percent(s.ret, 1) + (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        "<td>" + money(s.shortSide) + "</td>" +
        "<td>" + money(s.longSide) + "</td>" +
        "<td" + (s.better === "long" ? ' class="is-best-cell"' : "") + ">" + best + "</td>" +
        "<td>" + money(Math.abs(s.gap)) + "</td></tr>";
    }).join("");

    /* ----- breakdown ----- */
    $("detailDifference").textContent = money(p15) + " against " + money(p30) + " — " + money(res.diff) +
      " a month, or " + money(res.diff * 12) + " a year";
    $("detailSaved").textContent = money(res.shortLoan.totalInterest) + " against " +
      money(res.longLoan.totalInterest) + " — the 15-year pays " + money(res.interestSaved) + " less";
    $("detailBreakEven").textContent = breakEvenText(res.breakEven) +
      (res.breakEven.state === "found" ? " · that is the return the invested difference has to earn every year for 30 years" : "");
    $("detailFaster").textContent = res.fasterPay.months === null
      ? "the payment does not clear the 30-year loan"
      : "clears in " + duration(res.fasterPay.months) + " and costs " + money(res.fasterPay.totalInterest) +
        " of interest — " + money(res.fasterSaving) + " less than the 30-year, without selling anything";
    $("detailAssumption").textContent = "same monthly outlay for 360 months, invested at " + percent(res.investReturn, 1) +
      " a year after tax, no closing costs, no PMI, no mortgage-interest deduction";

    var note = $("noteBox");
    note.hidden = false;
    if (res.loan <= 0) {
      note.textContent = "Enter the amount you are borrowing — the purchase price minus the down payment.";
    } else if (res.betterAtReturn === "short") {
      note.textContent = "At " + percent(res.investReturn, 1) + " a year the 15-year path finishes " +
        money(Math.abs(res.gap)) + " ahead, so the shorter loan wins on money and on risk. The 30-year only " +
        "overtakes at " + breakEvenText(res.breakEven) + ".";
    } else {
      note.textContent = "At " + percent(res.investReturn, 1) + " a year the 30-year plus investing finishes " +
        money(Math.abs(res.gap)) + " ahead of the 15-year, which is what has to happen above " +
        breakEvenText(res.breakEven) + ". That advantage depends on actually investing the difference every month.";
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
    var span = 360;
    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var maxV = 0;
    data.forEach(function (p) {
      maxV = Math.max(maxV, p.b15, p.b30, p.bfaster);
    });
    maxV = maxV * 1.06 || 1;

    var step = niceStep(maxV, 5);
    var ticks = [];
    for (var t = 0; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(m) { return pad.l + (m / span) * iw; }
    function y(v) { return pad.t + ((maxV - v) / maxV) * ih; }

    function path(key) {
      return data.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.month).toFixed(1) + " " + y(p[key]).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Mortgage balance over 30 years: the 15-year loan clears at month 180, the 30-year at 360, and the 30-year paid at the 15-year amount at month ' +
      (res.fasterPay.months === null ? 360 : res.fasterPay.months) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(v)) + "</text>");
    });

    ["b30", "bfaster", "b15"].forEach(function (key) {
      svg.push('<path class="chart-line chart-line--' + key + '" d="' + path(key) + '"/>');
    });

    for (var m = 0; m <= span; m += 60) {
      var anchor = m === 0 ? "start" : (m + 60 > span ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(m).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (m === 0 ? "Now" : (m / 12) + " yr") + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "The 15-year line reaches zero at year 15. The 30-year line is still at " +
        money(res.series[180].b30) + " then and does not clear until year 30. Paid at the 15-year amount it clears in " +
        duration(res.fasterPay.months) + ".";
    }
  }

  /* ------------------------------------------------------------------ */
  /* presets, currency, reset, copy                                      */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function applyPreset(key) {
    var preset = core.PRESETS[key];
    if (!preset) return;
    setValue("loan", preset.loan);
    setValue("rate15", preset.rate15);
    setValue("rate30", preset.rate30);
    paint();
    var note = $("formNote");
    if (note) {
      note.textContent = "Loaded the " + preset.label.toLowerCase().replace(" — ", " example — ");
      setTimeout(function () { note.textContent = ""; }, 3000);
    }
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
  }

  function resetAll() {
    state.currency = D.currency;
    setValue("loan", D.loan);
    setValue("rate15", D.rate15);
    setValue("rate30", D.rate30);
    setValue("investReturn", D.investReturn);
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
    lines.push("Loan: " + money(res.loan) + " · 15-year at " + percent(res.rate15, 2) + " · 30-year at " + percent(res.rate30, 2));
    lines.push("15-year: " + money(res.shortLoan.payment) + " a month, " + money(res.shortLoan.totalInterest) + " of interest");
    lines.push("30-year: " + money(res.longLoan.payment) + " a month, " + money(res.longLoan.totalInterest) + " of interest");
    lines.push("Difference: " + money(res.diff) + " a month, " + money(res.interestSaved) + " of interest");
    lines.push("30-year paid at the 15-year amount: " + duration(res.fasterPay.months) + ", " +
      money(res.fasterPay.totalInterest) + " of interest");
    lines.push("Break-even return on the invested difference: " + breakEvenText(res.breakEven));
    lines.push("At " + percent(res.investReturn, 1) + ": 15-year side " + money(res.shortSide) +
      ", 30-year side " + money(res.longSide));
    lines.push("Estimate only - Mortgage Term Math");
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
