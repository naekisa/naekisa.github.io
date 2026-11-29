/*!
 * Buy vs. Lease vs. Cash — UI layer
 * Reads the form, calls CarCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.CarCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = {
    currency: D.currency,
    distanceUnit: D.distanceUnit
  };

  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };

  /* ------------------------------------------------------------------ */
  /* formatting                                                          */
  /* ------------------------------------------------------------------ */

  function currencyDigits() {
    return state.currency === "KRW" ? 0 : 0;
  }

  function money(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    if (Math.abs(value) < 1e-9) value = 0;
    var d = digits === undefined ? currencyDigits() : digits;
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: state.currency,
        minimumFractionDigits: d,
        maximumFractionDigits: d
      }).format(value);
    } catch (err) {
      return (CURRENCY_SYMBOL[state.currency] || "") + number(value, d);
    }
  }

  function moneyExact(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    var d = digits === undefined ? (state.currency === "KRW" ? 0 : 2) : digits;
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: state.currency,
        minimumFractionDigits: d,
        maximumFractionDigits: d
      }).format(value);
    } catch (err) {
      return (CURRENCY_SYMBOL[state.currency] || "") + number(value, d);
    }
  }

  function number(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    var d = digits === undefined ? 0 : digits;
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    }).format(value);
  }

  function perDistance(value) {
    if (value === null || !isFinite(value)) return "—";
    var v = value;
    if (state.distanceUnit === "km") v = value * core.KM_PER_MILE;
    var digits = state.currency === "KRW" ? (Math.abs(v) < 10 ? 1 : 0) : 3;
    return money(v, digits) + "/" + (state.distanceUnit === "km" ? "km" : "mi");
  }

  function distanceLabel() {
    return state.distanceUnit === "km" ? "km" : "mi";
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
      price: num("price"),
      salesTaxPct: num("salesTaxPct"),
      fees: num("fees"),
      horizonMonths: parseInt($("horizonMonths").value, 10) || 36,
      milesPerYear: num("milesPerYear"),
      distanceUnit: state.distanceUnit,
      investReturnPct: num("investReturnPct"),
      depreciationPct: num("depreciationPct"),
      loan: {
        downPayment: num("loanDown"),
        aprPct: num("loanApr"),
        termMonths: parseInt($("loanTerm").value, 10) || 60
      },
      lease: {
        dueAtSigning: num("leaseDue"),
        monthly: num("leaseMonthly"),
        termMonths: parseInt($("leaseTerm").value, 10) || 36,
        milesPerYear: num("leaseMiles"),
        excessPenalty: num("leasePenalty"),
        dispositionFee: num("leaseDisposition"),
        buyout: $("leaseBuyout").checked,
        residualPct: num("leaseResidual")
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    /* ----- verdict ----- */
    var verdict = $("verdict");
    var worst = res.ranked[res.ranked.length - 1];
    if (res.price <= 0) {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "Cheapest way to pay";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "Enter the vehicle price to compare cash, a loan and a lease.";
    } else {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "Cheapest over " + res.horizonMonths + " months: " + res.cheapestLabel;
      $("verdictValue").textContent = money(res.cheapestNet);
      var gap = worst.net - res.cheapestNet;
      $("verdictSub").textContent =
        "About " + money(res.cheapestMonthly) + " a month. The most expensive option, " +
        worst.label.toLowerCase() + ", costs " + money(gap) + " more over the same period.";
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
    $("statCash").textContent = money(res.cash.netCost);
    $("statCashSub").textContent = money(res.cash.perMonth) + " / month";
    $("statLoan").textContent = money(res.loan.netCost);
    $("statLoanSub").textContent = money(res.loan.monthlyPayment) + " × " + res.loan.paymentsMade + " payments";
    $("statLease").textContent = money(res.lease.netCost);
    $("statLeaseSub").textContent = money(res.lease.monthly) + " / month + " + money(res.lease.dueAtSigning) + " at signing";
    $("statMonthly").textContent = money(res.cheapestMonthly);
    $("statMonthlySub").textContent = res.cheapestLabel;
    $("statPerMile").textContent = perDistance(res.cheapestPerMile);
    $("statPerMileSub").textContent = "over " + number(res.miles, 0) + " " + distanceLabel();
    $("statResale").textContent = money(res.valueAtHorizon);
    $("statResaleSub").textContent = res.depreciationPct + "% a year on " + money(res.price);
    $("statSpread").textContent = money(res.spread);
    $("statSpreadSub").textContent = "between cheapest and dearest";

    /* ----- comparison table ----- */
    var rows = [
      { key: "cash", label: "Pay cash", o: res.cash },
      { key: "loan", label: "Finance", o: res.loan },
      { key: "lease", label: "Lease", o: res.lease }
    ];
    var tbody = $("compareBody");
    tbody.innerHTML = rows.map(function (r) {
      var isBest = r.key === res.cheapestKey;
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        "<th scope=\"row\">" + escapeHtml(r.label) +
        (isBest ? ' <span class="best-tag">lowest</span>' : "") + "</th>" +
        "<td>" + money(r.o.totalPaid) + "</td>" +
        "<td>" + (r.key === "loan" ? money(r.o.balanceAtHorizon) : "—") + "</td>" +
        "<td>" + money(r.o.terminalValue) + "</td>" +
        "<td>" + money(r.o.opportunityCost) + "</td>" +
        "<td><strong>" + money(r.o.netCost) + "</strong>" +
        "<span class=\"opts__sub\">" + money(r.o.perMonth) + " / mo</span></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailLoanPayment").textContent = moneyExact(res.loan.monthlyPayment) + " / month";
    $("detailLoanAmount").textContent = money(res.loan.amountFinanced) + " at " + res.loan.aprPct + "%";
    $("detailLoanBalance").textContent = money(res.loan.balanceAtHorizon);
    $("detailLeaseDue").textContent = money(res.lease.dueAtSigning) + " × " + res.lease.cycles +
      (res.lease.cycles === 1 ? " lease" : " leases");
    $("detailExcess").textContent = res.lease.excessMiles > 0
      ? number(res.lease.excessMiles, 0) + " " + distanceLabel() + " over = " + money(res.lease.excessCost)
      : "none at " + number(res.lease.allowedMiles, 0) + " " + distanceLabel() + " allowed";
    $("detailResidual").textContent = money(res.lease.residualValue) + " (" + Math.round(res.lease.residualValue / (res.price || 1) * 100) + "% of price)";
    $("detailTax").textContent = money(res.taxAmount) + " + " + money(res.fees) + " fees";

    var note = $("leaseNote");
    if (res.lease.buyout) {
      note.hidden = false;
      note.textContent = "Buying at lease end: you pay the " + money(res.lease.residualValue) +
        " residual and keep a car worth about " + money(res.valueAtHorizon) + " at that point.";
    } else {
      note.hidden = false;
      note.textContent = "Returning the car: the " + money(res.lease.dispositionFee) +
        " end-of-lease fee is included and nothing is left in your hands at the end.";
    }

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* cumulative net-cost chart                                           */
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
    var digits = step && step < 1 ? 2 : 0;
    return money(value, digits);
  }

  function renderChart(res) {
    var host = $("costChart");
    if (!host) return;

    var data = res.series;
    var W = 720, H = 300;
    var pad = { t: 22, r: 22, b: 38, l: 70 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [];
    data.forEach(function (d) { values.push(d.cash, d.loan, d.lease); });
    values.push(0);
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV;
    if (span < 1) { maxV += 1; minV -= 1; span = 2; }
    maxV += span * 0.08;
    minV = Math.min(0, minV - span * 0.04);

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    var horizon = res.horizonMonths;
    function x(month) { return pad.l + (month / horizon) * iw; }
    function y(value) { return pad.t + ((maxV - value) / (maxV - minV)) * ih; }

    var lineFor = function (key, cls) {
      return data.map(function (d, i) {
        return (i === 0 ? "M" : "L") + x(d.month).toFixed(1) + " " + y(d[key]).toFixed(1);
      }).join(" ");
    };

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Net cost to date for cash, loan and lease at month ' +
      horizon + ": " + escapeHtml(money(res.cash.netCost)) + ", " + escapeHtml(money(res.loan.netCost)) + " and " +
      escapeHtml(money(res.lease.netCost)) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + "</text>");
    });

    var zeroY = y(0);
    if (minV < 0 && maxV > 0) {
      svg.push('<line class="chart-zero" x1="' + pad.l + '" y1="' + zeroY.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + zeroY.toFixed(1) + '"/>');
    }

    svg.push('<path class="chart-line chart-line--cash" d="' + lineFor("cash") + '"/>');
    svg.push('<path class="chart-line chart-line--loan" d="' + lineFor("loan") + '"/>');
    svg.push('<path class="chart-line chart-line--lease" d="' + lineFor("lease") + '"/>');

    ["cash", "loan", "lease"].forEach(function (key) {
      var last = data[data.length - 1];
      svg.push('<circle class="chart-dot chart-dot--' + key + '" cx="' + x(last.month).toFixed(1) +
        '" cy="' + y(last[key]).toFixed(1) + '" r="4"/>');
    });

    var years = Math.round(horizon / 12);
    var xTicks = years <= 2 ? 12 : years <= 5 ? 12 : 24;
    for (var m = 0; m <= horizon; m += xTicks) {
      var xx = x(m);
      var label = m === 0 ? "Start" : (m % 12 === 0 ? (m / 12) + " yr" : m + " mo");
      var anchor = m === 0 ? "start" : (m + xTicks > horizon ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + xx.toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' + label + "</text>");
    }

    if (horizon % xTicks !== 0) {
      svg.push('<text class="chart-axis-text" x="' + x(horizon).toFixed(1) + '" y="' + (pad.t + ih + 38) + '" text-anchor="end">' +
        horizon + " mo</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var chartNote = $("chartNote");
    if (chartNote) {
      chartNote.textContent = "Each line is the net cost to date: money paid so far, plus what it would have earned " +
        "if invested at " + res.investReturnPct + "% a year, minus what the car is worth at that point. " +
        "The lines end at the month-" + horizon + " totals above.";
    }
  }

  /* ------------------------------------------------------------------ */
  /* unit and currency switching                                         */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function round(value, digits) {
    var f = Math.pow(10, digits || 0);
    return Math.round(value * f) / f;
  }

  function syncDistanceLabels() {
    var label = distanceLabel();
    var leaseUnit = $("leaseMilesUnit");
    if (leaseUnit) leaseUnit.textContent = label + " / year";
    var perMileSub = $("statPerMileSub");
    if (perMileSub) perMileSub.textContent = "over " + number(lastResult ? lastResult.miles : 0, 0) + " " + label;
  }

  function switchDistanceUnit(next) {
    if (next === state.distanceUnit) return;
    var miles = num("milesPerYear");
    var leaseMiles = num("leaseMiles");
    var convert = next === "km" ? core.KM_PER_MILE : core.MILES_PER_KM;
    var digits = next === "km" ? 0 : 0;
    state.distanceUnit = next;
    setValue("milesPerYear", round(miles * convert, digits));
    setValue("leaseMiles", round(leaseMiles * convert, digits));
    syncDistanceLabels();
    paint();
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) {
      el.textContent = symbol;
    });
  }

  /* ------------------------------------------------------------------ */
  /* reset + copy                                                        */
  /* ------------------------------------------------------------------ */

  function resetAll() {
    state.currency = D.currency;
    state.distanceUnit = D.distanceUnit;
    setValue("price", D.price);
    setValue("salesTaxPct", D.salesTaxPct);
    setValue("fees", D.fees);
    setValue("horizonMonths", String(D.horizonMonths));
    setValue("milesPerYear", D.milesPerYear);
    setValue("investReturnPct", D.investReturnPct);
    setValue("depreciationPct", D.depreciationPct);
    setValue("loanDown", D.loan.downPayment);
    setValue("loanApr", D.loan.aprPct);
    setValue("loanTerm", String(D.loan.termMonths));
    setValue("leaseDue", D.lease.dueAtSigning);
    setValue("leaseMonthly", D.lease.monthly);
    setValue("leaseTerm", String(D.lease.termMonths));
    setValue("leaseMiles", D.lease.milesPerYear);
    setValue("leasePenalty", D.lease.excessPenalty);
    setValue("leaseDisposition", D.lease.dispositionFee);
    setValue("leaseResidual", D.lease.residualPct);
    $("leaseBuyout").checked = D.lease.buyout;
    setValue("currency", D.currency);
    syncCurrency();
    syncDistanceLabels();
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
    lines.push("Car cost over " + res.horizonMonths + " months — cash vs loan vs lease");
    lines.push("Vehicle: " + money(res.price) + ", " + number(res.miles, 0) + " " + distanceLabel() + " driven");
    lines.push("Cash: " + money(res.cash.netCost) + " net (" + money(res.cash.perMonth) + "/month)");
    lines.push("Loan: " + money(res.loan.netCost) + " net (" + moneyExact(res.loan.monthlyPayment) +
      "/month for " + res.loan.paymentsMade + " months)");
    lines.push("Lease: " + money(res.lease.netCost) + " net (" + money(res.lease.monthly) + "/month + " +
      money(res.lease.dueAtSigning) + " at signing)");
    lines.push("Cheapest: " + res.cheapestLabel + " at " + money(res.cheapestNet) +
      " (" + perDistance(res.cheapestPerMile) + ")");
    lines.push("Estimates only — does not include insurance, maintenance, fuel or registration.");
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

  /* ------------------------------------------------------------------ */
  /* wiring                                                              */
  /* ------------------------------------------------------------------ */

  function init() {
    var form = $("calcForm");
    if (!form) return;

    var year = $("footerYear");
    if (year) year.textContent = new Date().getFullYear();

    form.addEventListener("input", paint);
    form.addEventListener("change", paint);
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    $("distanceUnit").addEventListener("change", function () { switchDistanceUnit(this.value); });
    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });
    $("resetBtn").addEventListener("click", resetAll);
    $("copyBtn").addEventListener("click", copySummary);

    syncCurrency();
    syncDistanceLabels();
    paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
