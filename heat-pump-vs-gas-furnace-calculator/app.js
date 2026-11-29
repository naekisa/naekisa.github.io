/*!
 * Heat Pump vs. Gas Furnace — UI layer
 * Reads the form, calls HeatCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.HeatCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = { currency: D.currency, sizeUnit: D.sizeUnit };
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
      homeSize: num("homeSize"),
      sizeUnit: state.sizeUnit,
      climate: $("climate").value,
      horizonYears: parseInt($("horizonYears").value, 10) || 15,
      gas: {
        pricePerTherm: num("gasPrice"),
        afue: num("gasAfue"),
        installCost: num("gasInstall"),
        incentivePct: num("gasIncentive"),
        escalationPct: num("gasEscalation")
      },
      heatPump: {
        hspf2: num("hpHspf2"),
        electricRate: num("elecRate"),
        installCost: num("hpInstall"),
        incentivePct: num("hpIncentive"),
        escalationPct: num("elecEscalation")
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

    var g = res.gas;
    var h = res.heatPump;

    /* ----- verdict ----- */
    var verdict = $("verdict");
    if (res.demandBtu <= 0 || res.cop <= 0) {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "Cheaper to run and own";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "Enter the floor area and equipment ratings to compare the two systems.";
    }

    if (res.cheaper === "gas") {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "Cheaper over " + res.horizonYears + " years: gas furnace";
      $("verdictValue").textContent = money(Math.abs(res.difference)) + " less";
      $("verdictSub").textContent = money(g.year1) + " a year to run against " + money(h.year1) +
        " for the heat pump, with " + money(g.netInstall) + " and " + money(h.netInstall) +
        " installed after incentives.";
    } else if (res.cheaper === "heatPump") {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "Cheaper over " + res.horizonYears + " years: heat pump";
      $("verdictValue").textContent = money(Math.abs(res.difference)) + " less";
      $("verdictSub").textContent = money(h.year1) + " a year to run against " + money(g.year1) +
        " for the furnace, with " + money(h.netInstall) + " and " + money(g.netInstall) +
        " installed after incentives.";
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
    $("statGasYear").textContent = money(g.year1);
    $("statGasYearSub").textContent = number(g.thermsPerYear, 0) + " therms at " + money(g.pricePerTherm, 2);
    $("statHpYear").textContent = money(h.year1);
    $("statHpYearSub").textContent = number(h.kwhPerYear, 0) + " kWh at " + money(h.electricRate, 2);
    $("statDiff").textContent = money(Math.abs(g.year1 - h.year1));
    $("statDiffSub").textContent = (h.year1 > g.year1 ? "heat pump costs more" : "heat pump saves") + " each year";
    $("statGasInstall").textContent = money(g.netInstall);
    $("statGasInstallSub").textContent = g.incentivePct > 0
      ? money(g.installCost) + " less " + percent(g.incentivePct) + " incentive"
      : money(g.installCost) + " before any incentive";
    $("statHpInstall").textContent = money(h.netInstall);
    $("statHpInstallSub").textContent = h.incentivePct > 0
      ? money(h.installCost) + " less " + percent(h.incentivePct) + " incentive"
      : money(h.installCost) + " before any incentive";
    $("statPayback").textContent = res.paybackYears === null
      ? "never at these prices"
      : (res.paybackYears === 0 ? "immediate" : number(res.paybackYears, 1) + " years");
    $("statPaybackSub").textContent = res.paybackYears === null
      ? "the extra cost is never recovered"
      : "for the heat pump's extra installed cost";
    $("statBreakeven").textContent = res.breakevenElecRate === null ? "—" : money(res.breakevenElecRate, 3);
    $("statBreakevenSub").textContent = "price per kWh at which the heat pump matches this furnace";
    $("statPerMmb").textContent = money(g.perMmbTU, 2) + " / " + money(h.perMmbTU, 2);
    $("statPerMmbSub").textContent = "per MMBtu of heat delivered: furnace / heat pump";

    /* ----- comparison table ----- */
    var rows = [
      { key: "gas", label: "Gas furnace", o: g },
      { key: "heatPump", label: "Heat pump", o: h }
    ];
    $("compareBody").innerHTML = rows.map(function (r) {
      var isBest = r.key === res.cheaper;
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        '<th scope="row">' + escapeHtml(r.label) +
        (isBest ? ' <span class="best-tag">cheaper</span>' : "") + "</th>" +
        "<td>" + money(r.o.netInstall) + "</td>" +
        "<td>" + money(r.o.year1) + "</td>" +
        "<td>" + money(r.o.perMmbTU, 2) + "</td>" +
        "<td><strong>" + money(r.o.total) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailDemand").textContent = number(res.demandMmbTU, 1) + " MMBtu a year";
    $("detailClimate").textContent = res.climateLabel + " · " + number(res.squareFeet, 0) + " sq ft";
    $("detailCop").textContent = "HSPF2 " + number(res.hspf2, 1) + " → seasonal COP " + number(res.cop, 2);
    $("detailAfue").textContent = percent(res.afuePct);
    $("detailEscalation").textContent = "gas " + percent(g.escalationPct, 1) + " · electricity " + percent(h.escalationPct, 1);
    $("detailTotals").textContent = money(g.total) + " vs " + money(h.total);

    var note = $("breakevenNote");
    note.hidden = false;
    if (res.breakevenElecRate === null) {
      note.textContent = "Enter a gas price to calculate the break-even electricity price.";
    } else if (h.electricRate <= res.breakevenElecRate) {
      note.textContent = "At " + money(h.electricRate, 3) + " per kWh the heat pump is already below its break-even price of " +
        money(res.breakevenElecRate, 3) + " per kWh, so it runs cheaper than this furnace.";
    } else {
      note.textContent = "The heat pump's running cost matches this furnace at " + money(res.breakevenElecRate, 3) +
        " per kWh; you entered " + money(h.electricRate, 3) + ". A cheaper tariff, a higher HSPF2 or a colder " +
        "market where gas costs more than " + money(res.breakevenGasPrice, 2) + " a therm would flip the result.";
    }

    renderChart(res);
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
    data.forEach(function (p) { values.push(p.gas, p.heatPump); });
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
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Total cost of ownership over ' +
      yearsTotal + " years: gas furnace " + escapeHtml(money(res.gas.total)) + ", heat pump " +
      escapeHtml(money(res.heatPump.total)) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + "</text>");
    });

    // the moment the two cumulative lines meet is the payback of the extra cost
    if (res.paybackYears !== null && res.paybackYears > 0 && res.paybackYears <= yearsTotal) {
      svg.push('<line class="payback-marker" x1="' + x(res.paybackYears).toFixed(1) + '" y1="' + (pad.t + 6) +
        '" x2="' + x(res.paybackYears).toFixed(1) + '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (x(res.paybackYears) + 6).toFixed(1) + '" y="' + (pad.t + 18) +
        '" text-anchor="start">payback</text>');
    }

    svg.push('<path class="chart-line chart-line--furnace" d="' + path("gas") + '"/>');
    svg.push('<path class="chart-line chart-line--heatpump" d="' + path("heatPump") + '"/>');

    var last = data[data.length - 1];
    svg.push('<circle class="chart-dot chart-dot--furnace" cx="' + x(last.year).toFixed(1) + '" cy="' + y(last.gas).toFixed(1) + '" r="4"/>');
    svg.push('<circle class="chart-dot chart-dot--heatpump" cx="' + x(last.year).toFixed(1) + '" cy="' + y(last.heatPump).toFixed(1) + '" r="4"/>');

    var xStep = yearsTotal <= 12 ? 2 : yearsTotal <= 20 ? 5 : 5;
    for (var yr = 0; yr <= yearsTotal; yr += xStep) {
      var anchor = yr === 0 ? "start" : (yr + xStep > yearsTotal ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' +
        (yr === 0 ? "Install" : yr + " yr") + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Installed cost at year zero, then running cost added each year. After " + yearsTotal +
        " years: furnace " + money(res.gas.total) + ", heat pump " + money(res.heatPump.total) +
        (res.paybackYears === null
          ? " — the heat pump never catches up at these prices."
          : " — the heat pump catches up in " + number(res.paybackYears, 1) + " years.");
    }
  }

  /* ------------------------------------------------------------------ */
  /* units, currency, reset, copy                                        */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function round(value, digits) {
    var f = Math.pow(10, digits || 0);
    return Math.round(value * f) / f;
  }

  function switchSizeUnit(next) {
    if (next === state.sizeUnit) return;
    var value = num("homeSize");
    var converted = next === "sqm" ? value / core.SQFT_PER_SQM : value * core.SQFT_PER_SQM;
    state.sizeUnit = next;
    setValue("homeSize", round(converted, next === "sqm" ? 1 : 0));
    paint();
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
  }

  function resetAll() {
    state.currency = D.currency;
    state.sizeUnit = D.sizeUnit;
    setValue("homeSize", D.homeSize);
    setValue("sizeUnitValue", D.sizeUnit);
    setValue("climate", D.climate);
    setValue("horizonYears", String(D.horizonYears));
    setValue("gasPrice", D.gas.pricePerTherm);
    setValue("gasAfue", D.gas.afue);
    setValue("gasInstall", D.gas.installCost);
    setValue("gasIncentive", D.gas.incentivePct);
    setValue("gasEscalation", D.gas.escalationPct);
    setValue("hpHspf2", D.heatPump.hspf2);
    setValue("elecRate", D.heatPump.electricRate);
    setValue("hpInstall", D.heatPump.installCost);
    setValue("hpIncentive", D.heatPump.incentivePct);
    setValue("elecEscalation", D.heatPump.escalationPct);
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
    lines.push("Heat pump vs gas furnace — " + number(res.demandMmbTU, 1) + " MMBtu of heat a year");
    lines.push("Gas furnace: " + money(res.gas.year1) + "/year (" + number(res.gas.thermsPerYear, 0) +
      " therms), installed " + money(res.gas.netInstall));
    lines.push("Heat pump: " + money(res.heatPump.year1) + "/year (" + number(res.heatPump.kwhPerYear, 0) +
      " kWh, COP " + number(res.cop, 2) + "), installed " + money(res.heatPump.netInstall));
    lines.push("Cheaper over " + res.horizonYears + " years: " + (res.cheaper === "gas" ? "gas furnace" : "heat pump") +
      " by " + money(Math.abs(res.difference)));
    lines.push("Break-even electricity price: " + (res.breakevenElecRate === null ? "—" : money(res.breakevenElecRate, 3)) + "/kWh");
    lines.push("Estimates only — Heat Cost Math");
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

    $("sizeUnitValue").addEventListener("change", function () { switchSizeUnit(this.value); });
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
