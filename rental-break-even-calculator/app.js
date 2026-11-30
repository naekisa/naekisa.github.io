/*!
 * Short-Term Rental Break-Even — UI layer
 * Reads the form, calls RentalCalc.compute(), paints the break-even and the simulator.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.RentalCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = { currency: D.currency };

  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "A$", AUD: "A$", NZD: "NZ$", KRW: "₩", INR: "₹"
  };

  /* ------------------------------------------------------------------ */
  /* formatting                                                          */
  /* ------------------------------------------------------------------ */

  function money(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    if (Math.abs(value) < 1e-9) value = 0;
    var d = digits === undefined ? (state.currency === "KRW" ? 0 : 0) : digits;
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency", currency: state.currency,
        minimumFractionDigits: d, maximumFractionDigits: d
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
    return new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(value);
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
      mortgage: num("mortgage"),
      propertyTax: num("propertyTax"),
      insurance: num("insurance"),
      hoa: num("hoa"),
      utilities: num("utilities"),
      software: num("software"),
      supplies: num("supplies"),
      nightlyRate: num("nightlyRate"),
      avgStayNights: num("avgStayNights"),
      cleaningFee: num("cleaningFee"),
      cleaningCost: num("cleaningCost"),
      platformFeePct: num("platformFeePct"),
      processingPct: num("processingPct"),
      perNightVariable: num("perNightVariable"),
      availableNights: num("availableNights"),
      occupancyPct: num("occupancyPct"),
      ltrRent: num("ltrRent"),
      ltrVacancyPct: num("ltrVacancyPct")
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
    var ch = res.chosen;

    if (ch.net >= 0) {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = ch.net > 0 ? "Net income at " + number(ch.occupancyPct, 0) + "% occupancy" : "Break-even at " + number(ch.occupancyPct, 0) + "% occupancy";
      $("verdictValue").textContent = money(ch.net) + " a month";
      $("verdictSub").textContent = ch.nights > 0
        ? number(ch.nights, 1) + " nights rented, " + money(ch.gross) + " of bookings, " + money(res.fixedMonthly) +
          " of fixed costs. Break-even is at " + number(res.breakEvenNights, 1) + " nights (" +
          number(res.breakEvenOccupancyPct, 1) + "% occupancy)."
        : "No nights rented, so the month is the fixed costs.";
    } else {
      verdict.classList.add("is-negative");
      $("verdictLabel").textContent = "Short by " + money(Math.abs(ch.net)) + " a month";
      $("verdictValue").textContent = number(ch.occupancyPct, 0) + "% occupancy";
      $("verdictSub").textContent = res.breakEvenOccupancyPct === null
        ? "Each occupied night contributes nothing after fees and costs, so no occupancy covers the fixed costs."
        : "You need " + number(res.breakEvenNights, 1) + " occupied nights a month — " +
          number(res.breakEvenOccupancyPct, 1) + "% of " + number(res.availableNights, 0) +
          " available nights — to cover " + money(res.fixedMonthly) + " of fixed costs.";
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
    $("statBreakEven").textContent = res.breakEvenOccupancyPct === null ? "—" : number(res.breakEvenOccupancyPct, 1) + "%";
    $("statBreakEvenSub").textContent = "occupancy needed to break even";
    $("statNights").textContent = res.breakEvenNights === null ? "—" : number(res.breakEvenNights, 1) + " nights";
    $("statNightsSub").textContent = "of " + number(res.availableNights, 0) + " available a month";
    $("statNetMonth").textContent = money(ch.net);
    $("statNetMonthSub").textContent = "at " + number(ch.occupancyPct, 0) + "% occupancy";
    $("statNetYear").textContent = money(res.strNetYear);
    $("statNetYearSub").textContent = "if every month looks like this";
    $("statPerNight").textContent = ch.perNight === null ? "—" : moneyExact(ch.perNight);
    $("statPerNightSub").textContent = "profit per occupied night, all costs in";
    $("statLtr").textContent = money(res.ltr.netYear);
    $("statLtrSub").textContent = "after owner costs, " + number(res.ltr.vacancyPct, 0) + "% vacancy";

    /* ----- scenario table ----- */
    var nearest = null;
    var nearestGap = Infinity;
    res.scenarios.forEach(function (s) {
      var gap = Math.abs(s.occupancyPct - ch.occupancyPct);
      if (gap < nearestGap) { nearestGap = gap; nearest = s; }
    });
    $("compareBody").innerHTML = res.scenarios.map(function (s) {
      var isNearest = nearest && s.occupancyPct === nearest.occupancyPct;
      return '<tr class="' + (isNearest ? "is-best" : "") + '">' +
        '<th scope="row">' + number(s.occupancyPct, 0) + "%" +
        (isNearest ? ' <span class="best-tag">closest to yours</span>' : "") + "</th>" +
        "<td>" + number(s.nights, 1) + "</td>" +
        "<td>" + money(s.gross) + "</td>" +
        "<td>" + money(s.beforeFixed) + "</td>" +
        "<td><strong>" + money(s.net) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailContribution").textContent = moneyExact(res.contributionPerNight) + " per occupied night";
    $("detailNetRate").textContent = moneyExact(res.netRatePerNight) + " after " +
      number(res.feeRate * 100, 0) + "% fees and " + moneyExact(res.perNight) + " costs";
    $("detailCleaning").textContent = moneyExact(res.cleaningNetPerBooking) + " per turnover, " +
      moneyExact(res.cleaningPerNight) + " a night at " + number(res.avgStayNights, 1) + "-night stays";
    $("detailFixed").textContent = money(res.fixedMonthly) + " — owner " + money(res.ownerMonthly) +
      ", operations " + money(res.strMonthly);
    $("detailFees").textContent = money(ch.fees) + " on " + money(ch.gross) + " of bookings";
    $("detailRevPAR").textContent = moneyExact(ch.revPAR) + " a night per available night";
    $("detailTurnovers").textContent = number(ch.turnovers, 1) + " a month at this occupancy";

    var note = $("paybackNote");
    note.textContent = "Against a long-term let: " + money(res.ltr.grossYear) + " a year of rent at " +
      number(res.ltr.vacancyPct, 0) + "% vacancy leaves " + money(res.ltr.netYear) +
      " after the owner costs, so short-term lets are " + (res.advantage >= 0 ? "ahead by " : "behind by ") +
      money(Math.abs(res.advantage)) + " a year here.";

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* chart: monthly net against occupancy                                */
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
    var pad = { t: 22, r: 24, b: 40, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = data.map(function (d) { return d.net; });
    values.push(0);
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV;
    if (span < 1) { maxV += 1; minV -= 1; span = 2; }
    maxV += span * 0.08;
    minV -= span * 0.08;

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(p) { return pad.l + (p / 100) * iw; }
    function y(v) { return pad.t + ((maxV - v) / (maxV - minV)) * ih; }

    var path = data.map(function (d, i) {
      return (i === 0 ? "M" : "L") + x(d.occupancyPct).toFixed(1) + " " + y(d.net).toFixed(1);
    }).join(" ");

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Monthly net income at 0 to 100% occupancy. At ' +
      number(res.occupancyPct, 0) + "% occupancy the month is " + escapeHtml(money(res.chosen.net)) +
      "; break-even is at " + (res.breakEvenOccupancyPct === null ? "no occupancy" : escapeHtml(number(res.breakEvenOccupancyPct, 1)) + "%") + '.">');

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

    svg.push('<path class="chart-line chart-line--str" d="' + path + '"/>');

    if (res.breakEvenOccupancyPct !== null && res.breakEvenOccupancyPct <= 100 && res.breakEvenOccupancyPct >= 0) {
      var bx = x(res.breakEvenOccupancyPct);
      svg.push('<line class="payback-marker" x1="' + bx.toFixed(1) + '" y1="' + pad.t + '" x2="' + bx.toFixed(1) + '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (bx + 6).toFixed(1) + '" y="' + (pad.t + 14) + '">break-even</text>');
    }

    var cx = x(res.occupancyPct);
    svg.push('<circle class="chart-dot chart-dot--str" cx="' + cx.toFixed(1) + '" cy="' + y(res.chosen.net).toFixed(1) + '" r="4.5"/>');

    for (var p = 0; p <= 100; p += 20) {
      var xx = x(p);
      var anchor = p === 0 ? "start" : (p === 100 ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + xx.toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' + p + "%</text>");
    }
    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Monthly net income after every fee and cost, across occupancy from 0% to 100% of " +
        number(res.availableNights, 0) + " available nights. The dashed line is break-even and the dot is your " +
        number(res.occupancyPct, 0) + "%.";
    }
  }

  /* ------------------------------------------------------------------ */
  /* reset + copy                                                        */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function resetAll() {
    state.currency = D.currency;
    ["mortgage", "propertyTax", "insurance", "hoa", "utilities", "software", "supplies",
      "nightlyRate", "avgStayNights", "cleaningFee", "cleaningCost", "platformFeePct",
      "processingPct", "perNightVariable", "availableNights", "occupancyPct",
      "ltrRent", "ltrVacancyPct"].forEach(function (id) {
      setValue(id, D[id]);
    });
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
    var ch = res.chosen;
    var lines = [];
    lines.push("Short-term rental break-even");
    lines.push("Fixed costs: " + money(res.fixedMonthly) + " a month (" + money(res.ownerMonthly) + " owner, " +
      money(res.strMonthly) + " operations)");
    lines.push("Contribution: " + moneyExact(res.contributionPerNight) + " per occupied night");
    lines.push("Break-even: " + (res.breakEvenNights === null ? "not reachable" : number(res.breakEvenNights, 1) +
      " nights a month, " + number(res.breakEvenOccupancyPct, 1) + "% occupancy"));
    lines.push("At " + number(ch.occupancyPct, 0) + "%: " + number(ch.nights, 1) + " nights, gross " +
      money(ch.gross) + ", net " + money(ch.net) + " a month, " + money(res.strNetYear) + " a year");
    lines.push("Long-term let: " + money(res.ltr.netYear) + " a year after owner costs");
    lines.push("Estimates only — excludes income tax and any lodging tax, which is collected from guests and passed on.");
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

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) {
      el.textContent = symbol;
    });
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
