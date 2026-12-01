/*!
 * Metal vs. Asphalt Shingle Roof — UI layer
 * Reads the form, calls RoofCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.RoofCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = { currency: D.currency };
  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };
  var NAME = { shingle: "Asphalt shingle", metal: "Metal" };
  var PLAIN = { shingle: "the asphalt shingle roof", metal: "the metal roof" };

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
      areaSqFt: num("areaSqFt"),
      complexity: $("complexity") ? $("complexity").value : "standard",
      tearOffPerSquare: num("tearOff"),
      costInflationPct: num("costInflation"),
      annualEnergyBill: num("annualEnergyBill"),
      metalEnergySavingPct: num("metalSaving"),
      energyEscalationPct: num("energyEscalation"),
      horizonYears: parseInt($("horizonYears").value, 10) || 30,
      shingle: {
        costPerSquare: num("costShingle"),
        lifeYears: num("lifeShingle"),
        maintenancePerYear: num("maintShingle")
      },
      metal: {
        costPerSquare: num("costMetal"),
        lifeYears: num("lifeMetal"),
        maintenancePerYear: num("maintMetal")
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

    var sh = res.shingle;
    var me = res.metal;

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.cheaper === "tie") {
      $("verdictLabel").textContent = "Too close to call over " + res.horizonYears + " years";
      $("verdictValue").textContent = "within " + money(res.margin);
      $("verdictSub").textContent = "Shingle " + money(sh.total) + " against metal " + money(me.total) +
        " — at these prices the choice is not about money.";
    } else {
      $("verdictLabel").textContent = "Cheaper over " + res.horizonYears + " years: " + PLAIN[res.cheaper];
      $("verdictValue").textContent = money(res.margin) + " ahead";
      var firstGap = me.installDetail[0].cost - sh.installDetail[0].cost;
      $("verdictSub").textContent = "Shingle " + money(sh.total) + " against metal " + money(me.total) + " · " +
        (res.cheaper === "metal"
          ? "metal starts " + money(firstGap) + " behind and goes ahead"
          : "metal never repays its " + money(firstGap) + " premium") +
        (res.breakEvenYear !== null && res.cheaper === "metal"
          ? " in year " + res.breakEvenYear + "."
          : ".");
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
    $("statShingleTotal").textContent = money(sh.total);
    $("statShingleTotalSub").textContent = money(sh.perSquareFoot, 2) + " a sq ft · " + plural(sh.installs, "installation");
    $("statMetalTotal").textContent = money(me.total);
    $("statMetalTotalSub").textContent = money(me.perSquareFoot, 2) + " a sq ft · " + plural(me.installs, "installation");
    $("statShingleYear").textContent = money(sh.perYear);
    $("statShingleYearSub").textContent = "installs, repairs and no energy credit";
    $("statMetalYear").textContent = money(me.perYear);
    $("statMetalYearSub").textContent = "installs, repairs less " + money(me.energyYear1) + " of energy a year";

    if (res.breakEvenYear === null) {
      $("statBreakEven").textContent = "never, within 60 years";
      $("statBreakEvenSub").textContent = "at these prices the metal roof stays behind";
    } else if (res.breakEvenYear <= res.horizonYears) {
      $("statBreakEven").textContent = "year " + res.breakEvenYear;
      $("statBreakEvenSub").textContent = "inside your " + res.horizonYears + "-year horizon";
    } else {
      $("statBreakEven").textContent = "year " + res.breakEvenYear;
      $("statBreakEvenSub").textContent = "after the " + res.horizonYears + " years you entered";
    }

    $("statSquares").textContent = number(res.squares, 1) + " squares";
    $("statSquaresSub").textContent = number(res.effectiveArea) + " sq ft of surface, ×" +
      number(res.complexityFactor, 2) + " pitch factor";

    $("statInstalls").textContent = sh.installs + " vs " + me.installs;
    $("statInstallsSub").textContent = "shingle " + (sh.firstReplacementYear === null
      ? "once inside the period"
      : "again in year " + sh.firstReplacementYear) + " · metal " +
      (me.firstReplacementYear === null ? "once inside the period" : "again in year " + me.firstReplacementYear);

    $("statEnergy").textContent = money(me.energyYear1);
    $("statEnergySub").textContent = percent(res.metalEnergySavingPct) + " of " + money(res.annualEnergyBill) +
      " a year, rising " + percent(res.energyEscalationPct, 1);

    /* ----- comparison table ----- */
    $("compareBody").innerHTML = ["shingle", "metal"].map(function (key) {
      var v = res[key];
      var isBest = key === (res.cheaper === "tie" ? "" : res.cheaper);
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        "<th scope=\"row\">" + NAME[key] +
        (isBest ? ' <span class="best-tag">cheaper</span>' : "") + "</th>" +
        "<td>" + money(v.installTotal) + "</td>" +
        "<td>" + money(v.upkeepTotal) + "</td>" +
        "<td>" + (v.energyTotal > 0 ? "−" + money(v.energyTotal) : "—") + "</td>" +
        "<td><strong>" + money(v.total) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailRoof").textContent = number(res.areaSqFt) + " sq ft at ×" + number(res.complexityFactor, 2) +
      " = " + number(res.effectiveArea) + " sq ft · " + number(res.squares, 1) + " squares";
    $("detailPrices").textContent = "shingle " + money(sh.costPerSquare) + " and metal " +
      money(me.costPerSquare) + " a square, plus " + money(res.tearOffPerSquare) + " tear-off, rising " +
      percent(res.costInflationPct, 1) + " a year";
    $("detailSchedule").textContent = "shingle years " + sh.installYears.join(", ") +
      " · metal years " + me.installYears.join(", ");
    $("detailEnergy").textContent = me.energyYear1 > 0
      ? money(me.energyYear1) + " in year one, " + money(me.energyTotal) + " over " + res.horizonYears + " years"
      : "no energy credit entered";
    $("detailPerFoot").textContent = money(sh.perSquareFoot, 2) + " / " + money(me.perSquareFoot, 2);
    $("detailTotals").textContent = money(sh.total) + " / " + money(me.total);

    /* ----- break-even note ----- */
    var note = $("breakEvenNote");
    note.hidden = false;
    if (res.breakEvenYear === null) {
      note.textContent = "At these prices the metal roof is still behind after 60 years. Raise the metal roof's " +
        "life or the energy saving, lower its installed cost, or shorten the shingle roof's life to change that.";
    } else if (res.breakEvenYear <= res.horizonYears) {
      note.textContent = "The metal roof overtakes the shingle roof in year " + res.breakEvenYear + ". " +
        "If the shingle roof is replaced around then, this is the year the extra $16,000 or so of metal " +
        "stops being money owed and starts being money saved.";
    } else {
      note.textContent = "The metal roof would only pull ahead in year " + res.breakEvenYear + ", after the " +
        res.horizonYears + " years you entered — so on this holding period the shingle roof is the cheaper roof, " +
        "even though metal would win later.";
    }

    renderChart(res);
    renderHolding(res);
  }

  function plural(count, word) {
    return number(count) + " " + word + (count === 1 ? "" : "s");
  }

  /* ------------------------------------------------------------------ */
  /* cumulative cost chart                                               */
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
    var yearsTotal = res.horizonYears;
    var W = 720, H = 300;
    var pad = { t: 24, r: 22, b: 38, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [0];
    data.forEach(function (p) { values.push(p.shingle, p.metal); });
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV || 1;
    maxV += span * 0.08;
    minV = Math.max(0, minV - span * 0.05);

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(year) { return pad.l + (year / yearsTotal) * iw; }
    function y(v) { return pad.t + ((maxV - v) / (maxV - minV)) * ih; }

    function path(key) {
      return data.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.year).toFixed(1) + " " + y(p[key]).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cost after ' + yearsTotal +
      ' years: shingle ' + escapeHtml(money(res.shingle.total)) + ", metal " +
      escapeHtml(money(res.metal.total)) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(v, step)) + "</text>");
    });

    ["shingle", "metal"].forEach(function (key) {
      svg.push('<path class="chart-line chart-line--' + key + '" d="' + path(key) + '"/>');
    });

    if (res.breakEvenYear !== null && res.breakEvenYear <= yearsTotal) {
      var bx = x(res.breakEvenYear);
      svg.push('<line class="payback-marker" x1="' + bx.toFixed(1) + '" y1="' + pad.t + '" x2="' + bx.toFixed(1) +
        '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (bx + 5).toFixed(1) + '" y="' + (pad.t + 12) + '">' +
        "payback</text>");
    }

    var last = data[data.length - 1];
    ["shingle", "metal"].forEach(function (key) {
      svg.push('<circle class="chart-dot chart-dot--' + key + '" cx="' + x(last.year).toFixed(1) + '" cy="' +
        y(last[key]).toFixed(1) + '" r="4"/>');
    });

    var xStep = yearsTotal <= 10 ? 1 : (yearsTotal <= 20 ? 2 : (yearsTotal <= 30 ? 5 : 10));
    for (var yr = 0; yr <= yearsTotal; yr += xStep) {
      var anchor = yr === 0 ? "start" : (yr + xStep > yearsTotal ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (yr === 0 ? "Now" : yr + " yr") + "</text>");
    }
    if (yearsTotal % xStep !== 0) {
      svg.push('<text class="chart-axis-text" x="' + x(yearsTotal).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="end">' + yearsTotal + " yr</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "After " + yearsTotal + " years: shingle " + money(res.shingle.total) + ", metal " +
        money(res.metal.total) + ". " + (res.cheaper === "tie"
          ? "The two are level at these prices."
          : NAME[res.cheaper] + " is " + money(res.margin) + " ahead.");
    }
  }

  /* ------------------------------------------------------------------ */
  /* holding-period table                                                */
  /* ------------------------------------------------------------------ */

  function renderHolding(res) {
    var body = $("holdingBody");
    if (!body) return;

    body.innerHTML = res.horizonsTable.map(function (row) {
      var current = row.years === res.horizonYears;
      function cell(key) {
        var isBest = row.best === key;
        return "<td" + (isBest ? ' class="is-best-cell"' : "") + ">" +
          (isBest ? "<strong>" : "") + money(row[key]) + (isBest ? "</strong>" : "") + "</td>";
      }
      return "<tr" + (current ? ' class="is-current"' : "") + '><th scope="row">' + row.years +
        (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        cell("shingle") + cell("metal") + "<td>" +
        (row.best === "tie" ? "level" : NAME[row.best].toLowerCase()) + "</td></tr>";
    }).join("");

    var note = $("holdingNote");
    if (!note) return;
    var row = res.horizonsTable.filter(function (r) { return r.years === res.horizonYears; })[0];
    if (!row) { note.textContent = ""; return; }
    var firstMetal = res.horizonsTable.filter(function (r) { return r.best === "metal"; })[0];
    note.textContent = res.cheaper === "metal"
      ? "You picked " + res.horizonYears + " years, where metal is " + money(res.margin) + " ahead." +
        (firstMetal ? " The metal roof first wins at " + firstMetal.years + " years in this table." : "")
      : "You picked " + res.horizonYears + " years, where the shingle roof is " + money(res.margin) + " ahead." +
        (firstMetal ? " Metal only wins from " + firstMetal.years + " years in this table." : "");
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
    setValue("areaSqFt", D.areaSqFt);
    setValue("complexity", D.complexity);
    setValue("costShingle", D.shingle.costPerSquare);
    setValue("lifeShingle", D.shingle.lifeYears);
    setValue("maintShingle", D.shingle.maintenancePerYear);
    setValue("costMetal", D.metal.costPerSquare);
    setValue("lifeMetal", D.metal.lifeYears);
    setValue("maintMetal", D.metal.maintenancePerYear);
    setValue("tearOff", D.tearOffPerSquare);
    setValue("costInflation", D.costInflationPct);
    setValue("annualEnergyBill", D.annualEnergyBill);
    setValue("metalSaving", D.metalEnergySavingPct);
    setValue("energyEscalation", D.energyEscalationPct);
    setValue("horizonYears", String(D.horizonYears));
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
    lines.push("Roof: " + number(res.areaSqFt) + " sq ft at x" + number(res.complexityFactor, 2) + " = " +
      number(res.effectiveArea) + " sq ft (" + number(res.squares, 1) + " squares), held " +
      res.horizonYears + " years");
    lines.push("Asphalt shingle: " + money(res.shingle.total) + " total - installed " +
      money(res.shingle.installTotal) + ", upkeep " + money(res.shingle.upkeepTotal) + ", " +
      plural(res.shingle.installs, "installation"));
    lines.push("Metal: " + money(res.metal.total) + " total - installed " + money(res.metal.installTotal) +
      ", upkeep " + money(res.metal.upkeepTotal) + ", energy credit " + money(res.metal.energyTotal) + ", " +
      plural(res.metal.installs, "installation"));
    lines.push("Cheaper: " + (res.cheaper === "tie" ? "a tie" : PLAIN[res.cheaper]) + " by " + money(res.margin));
    lines.push("Break-even: " + (res.breakEvenYear === null
      ? "metal never gets ahead within 60 years"
      : "metal goes ahead in year " + res.breakEvenYear));
    lines.push("Cost per square foot: shingle " + money(res.shingle.perSquareFoot, 2) + ", metal " +
      money(res.metal.perSquareFoot, 2));
    lines.push("Estimate only - Roof Cost Math");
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
