/*!
 * Mortgage Refinance — UI layer
 * Reads the form, calls RefiCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.RefiCalc;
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
    return number(value, digits === undefined ? 0 : digits) + "%";
  }

  /** Money with an explicit sign, for "ahead" and "behind" figures. */
  function signedMoney(value) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    var body = money(Math.abs(value));
    if (Math.abs(value) < 0.5) return body;
    return (value > 0 ? "+" : "−") + body;
  }

  function months(value) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    return number(Math.round(value)) + (Math.round(value) === 1 ? " month" : " months");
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
      currency: state.currency,
      balance: num("balance"),
      currentRatePct: num("currentRate"),
      remainingYears: parseFloat($("remainingYears").value) || 25,
      newRatePct: num("newRate"),
      newTermYears: parseFloat($("newTermYears").value) || 30,
      pointsPct: num("points"),
      otherClosingCosts: num("otherCosts"),
      financeClosingCosts: $("financeCosts").checked,
      holdYears: parseFloat($("holdYears").value) || 5
    };
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    var holdText = res.holdYears === 1 ? "a year" : res.holdYears + " years";

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.trueBreakEvenMonth === null) {
      $("verdictLabel").textContent = "Does not pay back over the new term";
      $("verdictValue").textContent = "no break-even";
      $("verdictSub").textContent = "At these numbers the refinance is still behind after " +
        months(res.newMonths) + ": " + signedMoney(res.netAtHold) + " at " + holdText + ".";
      verdict.classList.add("is-negative");
    } else if (res.trueBreakEvenMonth <= res.holdMonths) {
      $("verdictLabel").textContent = "Pays for itself in month " + months(res.trueBreakEvenMonth).replace(" months", "") +
        " — before you sell";
      $("verdictValue").textContent = "month " + number(res.trueBreakEvenMonth);
      $("verdictSub").textContent = "After " + holdText + " the refinance is " + signedMoney(res.netAtHold) +
        " ahead, closing costs included.";
    } else {
      $("verdictLabel").textContent = "Pays back in month " + number(res.trueBreakEvenMonth) + ", after your " + holdText;
      $("verdictValue").textContent = "month " + number(res.trueBreakEvenMonth);
      $("verdictSub").textContent = "Sell at " + holdText + " and you are " + signedMoney(res.netAtHold) +
        " behind; the closing costs have not come back yet.";
      verdict.classList.add("is-negative");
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
    $("statPayment").textContent = money(res.newPayment);
    $("statPaymentSub").textContent = res.monthlySaving >= 0
      ? money(res.monthlySaving) + " lower than " + money(res.oldPayment)
      : money(-res.monthlySaving) + " higher than " + money(res.oldPayment);

    if (res.trueBreakEvenMonth === null) {
      $("statBreakEven").textContent = "none over " + Math.round(res.newMonths / 12) + " years";
      $("statBreakEvenSub").textContent = "the refinance never gets ahead on total cost";
    } else {
      $("statBreakEven").textContent = "month " + number(res.trueBreakEvenMonth);
      $("statBreakEvenSub").textContent = "counting payments, closing costs and the balance still owed";
    }

    $("statNet").textContent = signedMoney(res.netAtHold);
    $("statNetSub").textContent = "at " + holdText + ", after " + money(res.closingCosts) + " of closing costs";

    $("statInterestSaved").textContent = money(res.interestSavedAtHold);
    $("statInterestSavedSub").textContent = "interest paid on the two loans by month " + number(res.holdMonths);

    $("statClosing").textContent = money(res.closingCosts);
    $("statClosingSub").textContent = money(res.closingCosts) + " = " + percent(res.pointsPct, 1) + " points plus " +
      money(res.otherClosingCosts) + " · " + (res.financeClosingCosts ? "added to the balance" : "paid in cash");

    if (res.naivePaybackMonths === null) {
      $("statNaive").textContent = "never";
      $("statNaiveSub").textContent = "the payment does not fall, so there is nothing to pay the costs back with";
    } else {
      $("statNaive").textContent = res.naivePaybackMonths < 1
        ? "at closing"
        : number(res.naivePaybackMonths, 1) + " months";
      $("statNaiveSub").textContent = res.closingCosts > 0 && res.monthlySaving > 0
        ? money(res.closingCosts) + " ÷ the " + money(res.monthlySaving) + " monthly saving"
        : "closing costs divided by the monthly saving";
    }

    $("statLifetime").textContent = money(res.newTotalInterest);
    $("statLifetimeSub").textContent = "keeping the loan: " + money(res.oldTotalInterest) + " · " +
      (res.lifetimeInterestChange >= 0
        ? money(res.lifetimeInterestChange) + " less"
        : money(-res.lifetimeInterestChange) + " more");

    if (res.breakEvenRatePct === null) {
      $("statRate").textContent = "none";
      $("statRateSub").textContent = "no rate makes the costs back inside " + holdText;
    } else if (res.breakEvenRatePct >= res.currentRatePct - 1e-9) {
      $("statRate").textContent = "any cut";
      $("statRateSub").textContent = "the refinance is already ahead at your current rate";
    } else {
      $("statRate").textContent = percent(res.breakEvenRatePct, 2);
      $("statRateSub").textContent = "at or below this the refinance wins over " + holdText;
    }

    /* ----- comparison table ----- */
    var best = res.netAtHold >= 0 ? "refi" : "keep";
    var rows = [
      {
        key: "keep", name: "Keep the loan",
        payment: res.oldPayment,
        interest: core.interestAfter(res.balance, res.currentRatePct / 100 / 12, res.oldMonths, res.holdMonths),
        balance: res.oldAtHold.balance,
        total: res.oldAtHold.total
      },
      {
        key: "refi", name: "Refinance",
        payment: res.newPayment,
        interest: core.interestAfter(res.newLoanAmount, res.newRatePct / 100 / 12, res.newMonths, res.holdMonths),
        balance: res.newAtHold.balance,
        total: res.newAtHold.total
      }
    ];
    $("compareBody").innerHTML = rows.map(function (row) {
      var isBest = row.key === best;
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        '<th scope="row">' + escapeHtml(row.name) +
        (isBest ? ' <span class="best-tag">cheaper</span>' : "") + "</th>" +
        "<td>" + money(row.payment) + "</td>" +
        "<td>" + money(row.interest) + "</td>" +
        "<td>" + money(row.balance) + "</td>" +
        "<td><strong>" + money(row.total) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailOld").textContent = money(res.balance) + " at " + percent(res.currentRatePct, 2) + " · " +
      months(res.oldMonths) + " left · " + money(res.oldTotalInterest) + " of interest to come";
    $("detailNew").textContent = money(res.newLoanAmount) + " at " + percent(res.newRatePct, 2) + " · " +
      months(res.newMonths) + " · " + money(res.newTotalInterest) + " of interest in total" +
      (res.financeClosingCosts ? " (closing costs financed)" : "");
    $("detailClosing").textContent = money(res.closingCosts) + " = " + percent(res.pointsPct, 1) + " of " +
      money(res.balance) + " plus " + money(res.otherClosingCosts) + " · " +
      (res.financeClosingCosts ? "added to the new balance" : "paid in cash at closing");
    $("detailPayment").textContent = money(res.oldPayment) + " → " + money(res.newPayment) + " · " +
      (res.monthlySaving >= 0 ? money(res.monthlySaving) + " lower" : money(-res.monthlySaving) + " higher");
    $("detailLifetime").textContent = money(res.oldTotalInterest) + " → " + money(res.newTotalInterest) + " · " +
      (res.lifetimeInterestChange >= 0
        ? money(res.lifetimeInterestChange) + " less interest"
        : money(-res.lifetimeInterestChange) + " more interest");
    $("detailHold").textContent = "at month " + number(res.holdMonths) + ": keep " + money(res.oldAtHold.total) +
      " (paid " + money(res.oldAtHold.paid) + " + owed " + money(res.oldAtHold.balance) + ") · refinance " +
      money(res.newAtHold.total) + " (paid " + money(res.newAtHold.paid) + " + owed " +
      money(res.newAtHold.balance) + ")";

    /* ----- break-even note ----- */
    var note = $("breakEvenNote");
    note.hidden = false;
    if (res.trueBreakEvenMonth === null) {
      note.textContent = "The refinance never gets ahead at these numbers: the closing costs are not recovered " +
        "even over the life of the new loan. A lower rate or lower closing costs would change that.";
    } else if (res.trueBreakEvenMonth <= res.holdMonths) {
      note.textContent = "The closing costs are back by month " + number(res.trueBreakEvenMonth) + ", which is " +
        (res.holdMonths - res.trueBreakEvenMonth) + " months before the end of your " + holdText +
        ". The interest saved by then is " + money(res.interestSavedAtHold) + "; after the closing costs, " +
        signedMoney(res.netAtHold) + ".";
    } else {
      note.textContent = "The costs come back only in month " + number(res.trueBreakEvenMonth) + ", which is " +
        (res.trueBreakEvenMonth - res.holdMonths) + " months after you plan to sell. At " + holdText + " you are " +
        signedMoney(res.netAtHold) + ", so a shorter stay needs a lower rate or cheaper closing costs.";
    }

    renderChart(res);
    renderHolding(res);
  }

  /* ------------------------------------------------------------------ */
  /* cost chart                                                          */
  /* ------------------------------------------------------------------ */

  function niceStep(range, targetTicks) {
    var raw = range / Math.max(1, targetTicks);
    var mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    var norm = raw / mag;
    var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  }

  function compactMoney(value, step) {
    var abs = Math.abs(value);
    if (abs >= 1000000) return money(value / 1000000, 1) + "M";
    if (abs >= 1000) return money(value / 1000, Math.abs(value % 1000) < 1 ? 0 : 1) + "k";
    return money(value, step && step < 1 ? 2 : 0);
  }

  function renderChart(res) {
    var host = $("costChart");
    if (!host) return;

    var data = res.series;
    var monthsTotal = Math.max(1, res.series[res.series.length - 1].month);
    var W = 720, H = 300;
    var pad = { t: 26, r: 24, b: 38, l: 78 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    /* The two totals are hundreds of thousands of dollars and differ by a few
       thousand, so plotting them side by side hides the answer. What matters is
       the gap: how far ahead or behind the refinance is at each month. */
    var values = [0];
    data.forEach(function (p) { values.push(p.net); });
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV || 1;
    maxV += span * 0.12;
    minV -= span * 0.12;

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(m) { return pad.l + (m / monthsTotal) * iw; }
    function y(v) { return pad.t + ((maxV - v) / (maxV - minV)) * ih; }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="How far ahead or behind the refinance is by month: ' +
      escapeHtml(signedMoney(res.netAtHold)) + " at month " + res.holdMonths +
      ", " + (res.trueBreakEvenMonth === null ? "no break-even" : "level at month " + res.trueBreakEvenMonth) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="' + (Math.abs(v) < 1e-9 ? "chart-zero" : "chart-grid") + '" x1="' + pad.l +
        '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(signedMoney(v)) + "</text>");
    });

    var path = data.map(function (p, i) {
      return (i === 0 ? "M" : "L") + x(p.month).toFixed(1) + " " + y(p.net).toFixed(1);
    }).join(" ");
    svg.push('<path class="chart-line chart-line--net" d="' + path + '"/>');

    if (res.trueBreakEvenMonth !== null && res.trueBreakEvenMonth <= monthsTotal) {
      var bx = x(res.trueBreakEvenMonth);
      svg.push('<line class="payback-marker" x1="' + bx.toFixed(1) + '" y1="' + pad.t + '" x2="' + bx.toFixed(1) +
        '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (bx + 5).toFixed(1) + '" y="' + (pad.t + 12) + '">break-even</text>');
    }
    if (res.holdMonths < monthsTotal) {
      var hx = x(res.holdMonths);
      svg.push('<line class="hold-marker" x1="' + hx.toFixed(1) + '" y1="' + pad.t + '" x2="' + hx.toFixed(1) +
        '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="hold-label" x="' + (hx - 5).toFixed(1) + '" y="' + (pad.t + ih - 6) +
        '" text-anchor="end">you sell</text>');
    }

    // the point that decides the answer
    svg.push('<circle class="chart-dot chart-dot--net" cx="' + x(res.holdMonths).toFixed(1) + '" cy="' +
      y(res.series.filter(function (p) { return Math.abs(p.month - res.holdMonths) < 1e-9; })[0] ?
        res.series.filter(function (p) { return Math.abs(p.month - res.holdMonths) < 1e-9; })[0].net :
        res.netAtHold).toFixed(1) + '" r="4.5"/>');

    var xStep = monthsTotal <= 60 ? 12 : (monthsTotal <= 180 ? 24 : 60);
    for (var m = 0; m <= monthsTotal; m += xStep) {
      var anchor = m === 0 ? "start" : (m + xStep > monthsTotal ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(m).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (m === 0 ? "Now" : (m / 12) + " yr") + "</text>");
    }

    svg.push('<text class="chart-axis-text" x="' + (pad.l + iw) + '" y="' + (pad.t - 10) +
      '" text-anchor="end">ahead of keeping the loan</text>');

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Above the zero line the refinance is ahead. At month " + number(res.holdMonths) + " it is " +
        signedMoney(res.netAtHold) + "; " + (res.trueBreakEvenMonth === null
          ? "it never crosses zero over the life of the new loan."
          : "it crosses at month " + res.trueBreakEvenMonth + " and peaks in the middle years, before the longer term's extra interest pulls it back.");
    }
  }

  /* ------------------------------------------------------------------ */
  /* holding-period table                                                */
  /* ------------------------------------------------------------------ */

  function renderHolding(res) {
    var body = $("holdingBody");
    if (!body) return;

    body.innerHTML = res.holdsTable.map(function (row) {
      var current = row.years === res.holdYears;
      function cell(value, isBest) {
        return "<td" + (isBest ? ' class="is-best-cell"' : "") + ">" +
          (isBest ? "<strong>" : "") + signedMoney(value) + (isBest ? "</strong>" : "") + "</td>";
      }
      return "<tr" + (current ? ' class="is-current"' : "") + '><th scope="row">' + row.years +
        (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        "<td>" + money(row.interestSaved) + "</td>" +
        cell(row.net, row.best === "refinance") +
        "<td>" + (row.best === "refinance" ? "refinance" : "keep") + "</td></tr>";
    }).join("");

    var note = $("holdingNote");
    if (!note) return;
    if (res.holdsTable.length === 0) { note.textContent = ""; return; }
    var firstGood = res.holdsTable.filter(function (r) { return r.best === "refinance"; })[0];
    var firstBad = res.holdsTable.filter(function (r) { return r.best === "keep" && r.years > (firstGood ? firstGood.years : 0); })[0];
    note.textContent = (res.netAtHold >= 0
      ? "You picked " + res.holdYears + " years, where the refinance is " + signedMoney(res.netAtHold) + " ahead."
      : "You picked " + res.holdYears + " years, where the refinance is " + signedMoney(res.netAtHold) + " behind.") +
      (firstGood ? " It beats keeping the loan from " + firstGood.years + " years in this table." : "") +
      (firstBad ? " From " + firstBad.years + " years the longer term's extra interest turns it negative again." : "");
  }

  /* ------------------------------------------------------------------ */
  /* currency, reset, copy                                               */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
  }

  function resetAll() {
    state.currency = D.currency;
    setValue("balance", D.balance);
    setValue("currentRate", D.currentRatePct);
    setValue("remainingYears", String(D.remainingYears));
    setValue("newRate", D.newRatePct);
    setValue("newTermYears", String(D.newTermYears));
    setValue("points", D.pointsPct);
    setValue("otherCosts", D.otherClosingCosts);
    setValue("holdYears", String(D.holdYears));
    setValue("currency", D.currency);
    if ($("financeCosts")) $("financeCosts").checked = !!D.financeClosingCosts;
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
    lines.push("Refinance: " + money(res.balance) + " at " + percent(res.currentRatePct, 2) + " with " +
      Math.round(res.oldMonths / 12) + " years left, against " + percent(res.newRatePct, 2) + " over " +
      Math.round(res.newMonths / 12) + " years");
    lines.push("Payments: " + money(res.oldPayment) + " -> " + money(res.newPayment) + " (" +
      money(res.monthlySaving) + " a month lower)");
    lines.push("Closing costs: " + money(res.closingCosts) + ", " +
      (res.financeClosingCosts ? "added to the new balance" : "paid in cash"));
    lines.push("Payback on payment alone: " + (res.naivePaybackMonths === null
      ? "none" : number(res.naivePaybackMonths, 1) + " months"));
    lines.push("True break-even: " + (res.trueBreakEvenMonth === null
      ? "none over the new term" : "month " + res.trueBreakEvenMonth));
    lines.push("After " + res.holdYears + " years: " + signedMoney(res.netAtHold) +
      " (interest saved " + money(res.interestSavedAtHold) + ")");
    lines.push("Full-term interest: " + money(res.oldTotalInterest) + " keep against " +
      money(res.newTotalInterest) + " refinance");
    lines.push("Rate that would break even over the hold: " + (res.breakEvenRatePct === null
      ? "none" : percent(res.breakEvenRatePct, 2)));
    lines.push("Estimate only - Refinance Math");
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
