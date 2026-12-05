/*!
 * Hot Tub Operating Cost — UI layer
 * Reads the form, calls TubCalc.compute(), and paints the estimate.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.TubCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var FT_TO_M = 0.3048;
  var SQFT_TO_SQM = 0.09290304;
  var GAL_TO_L = 3.785411784;

  var state = {
    currency: D.currency,
    units: "us",
    us: {
      volumeGal: D.volumeGal,
      lengthFt: D.lengthFt,
      widthFt: D.widthFt,
      setpointF: D.setpointF,
      ambientF: D.ambientF,
      fillTempF: D.fillTempF
    }
  };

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
    return number(value * 100, digits === undefined ? 0 : digits) + "%";
  }

  function temp(f) {
    return state.units === "metric"
      ? number((f - 32) * 5 / 9, 0) + " °C"
      : number(f, 0) + " °F";
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function compactMoney(value) {
    var abs = Math.abs(value);
    if (abs >= 1000) return money(abs / 1000, Math.abs(abs % 1000) < 1 ? 0 : 1) + "k";
    return money(abs, 0);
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
      volumeGal: state.us.volumeGal,
      lengthFt: state.us.lengthFt,
      widthFt: state.us.widthFt,
      setpointF: state.us.setpointF,
      ambientF: state.us.ambientF,
      fillTempF: state.us.fillTempF,
      cover: $("cover").value,
      shell: $("shell").value,
      openHoursPerWeek: num("openHours", D.openHoursPerWeek),
      pricePerKwh: num("price", D.pricePerKwh),
      heater: $("heater").value,
      heaterKw: num("heaterKw", D.heaterKw),
      hpCop: num("hpCop", D.hpCop),
      pumpWatts: num("pumpWatts", D.pumpWatts),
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

    /* ----- verdict ----- */
    $("verdictLabel").textContent = res.heater === "heatpump"
      ? "At a COP of " + number(res.cop, 1) + " the tub costs"
      : "At these settings the tub costs";
    $("verdictValue").textContent = money(res.monthlyCost) + " a month";
    $("verdictSub").textContent = money(res.annualCost) + " a year, " + money(res.dailyCost, 2) +
      " a day — " + number(res.monthlyKwh, 0) + " kWh a month at " + temp(res.ambientF) + " air and " +
      temp(res.setpointF) + " water.";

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
    $("statMonthly").textContent = money(res.monthlyCost);
    $("statMonthlySub").textContent = "heat " + money(res.heatMonthlyCost) + " + pump " + money(res.pumpMonthlyCost);
    $("statYearly").textContent = money(res.annualCost);
    $("statYearlySub").textContent = number(res.annualKwh, 0) + " kWh a year";
    $("statKwh").textContent = number(res.monthlyKwh, 0) + " kWh";
    $("statKwhSub").textContent = "at " + money(res.pricePerKwh, 2) + " a kWh";
    $("statDaily").textContent = money(res.dailyCost, 2);
    $("statDailySub").textContent = number(res.dailyKwh, 1) + " kWh a day";
    $("statCover").textContent = money(res.coverSaving) + " a year";
    $("statCoverSub").textContent = percent(res.coverSavingPct) + " of the heat bill, against no cover";
    $("statHeatUp").textContent = money(res.heatUpCost, 2);
    $("statHeatUpSub").textContent = number(res.heatUpKwh, 1) + " kWh, " + number(res.heatUpHours, 1) + " hours to heat";

    /* ----- cover table ----- */
    var SHORT = { foam: "Foam, 4 in", vinyl: "Thin vinyl", none: "No cover" };
    $("coverBody").innerHTML = res.coverRows.map(function (row) {
      return "<tr" + (row.isCurrent ? ' class="is-current"' : "") + ">" +
        "<th scope=\"row\">" + escapeHtml(SHORT[row.key] || row.label) + "</th>" +
        "<td>" + number(row.monthlyKwh, 0) + "</td>" +
        "<td>" + money(row.monthlyCost) + "</td>" +
        "<td>" + money(row.annualCost) + "</td></tr>";
    }).join("");

    /* ----- temperature table ----- */
    $("tempBody").innerHTML = res.ambientRows.map(function (row) {
      return "<tr" + (row.isCurrent ? ' class="is-current"' : "") + ">" +
        "<th scope=\"row\">" + temp(row.ambientF) + (row.isCurrent ? ' <span class="best-tag">yours</span>' : "") + "</th>" +
        "<td>" + number(row.deltaT, 0) + " °F</td>" +
        "<td>" + number(row.monthlyKwh, 0) + "</td>" +
        "<td>" + money(row.monthlyCost) + "</td></tr>";
    }).join("");

    /* ----- breakdown ----- */
    $("detailHeat").textContent = money(res.heatMonthlyCost) + " — " + number(res.heatMonthlyKwh, 0) +
      " kWh at COP " + number(res.cop, 1);
    $("detailPump").textContent = money(res.pumpMonthlyCost) + " — " + number(res.pumpMonthlyKwh, 0) +
      " kWh from " + number(res.pumpWatts, 0) + " W running all day";
    $("detailOpen").textContent = percent(res.openBtu / res.weeklyBtu) + " of the heat lost, over " +
      number(res.openHoursPerWeek, 0) + " hours a week with the lid off";
    $("detailHp").textContent = money(res.annualCostHeatPump) + " a year instead of " +
      money(res.annualCostResistance) + " — saves " + money(res.heatPumpSaving);
    $("detailHours").textContent = number(res.heatUpHours, 1) + " hours on " + number(res.heaterKw, 1) +
      " kW, then it is only holding the temperature";

    var note = $("noteBox");
    note.hidden = false;
    var coverShare = res.coverKey === "none" ? "There is no cover on this tub, so the moisture and the bill are both running."
      : "The cover is doing most of the work: without it the heat bill would be " + money(res.noCoverAnnualCost) + " a year.";
    note.textContent = coverShare + " After that, the two levers are the gap between water and air (" +
      number(res.deltaT, 0) + " °F here) and the heater's COP (" + number(res.cop, 1) + ").";

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* chart: monthly cost against outdoor temperature                     */
  /* ------------------------------------------------------------------ */

  function niceStep(range, targetTicks) {
    var raw = range / Math.max(1, targetTicks);
    var mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    var norm = raw / mag;
    var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  }

  function renderChart(res) {
    var host = $("costChart");
    if (!host) return;

    var base = readInputs();
    var temps = [];
    for (var t = 0; t <= 90; t += 5) temps.push(t);

    function series(heater) {
      return temps.map(function (amb) {
        var inputs = Object.assign({}, base, { ambientF: amb, heater: heater });
        return core.compute(inputs).monthlyCost;
      });
    }

    var current = series(base.heater);
    var resistance = series("resistance");

    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = current.concat(resistance);
    var maxV = Math.max.apply(null, values) * 1.12 || 1;

    function x(t) { return pad.l + (t / 90) * iw; }
    function yv(v) { return pad.t + ((maxV - v) / maxV) * ih; }

    function path(list) {
      return list.map(function (v, i) {
        return (i === 0 ? "M" : "L") + x(temps[i]).toFixed(1) + " " + yv(v).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Monthly cost of the tub at outdoor temperatures from 0 to 90 degrees Fahrenheit.">');

    var step = niceStep(maxV, 5);
    for (var tick = 0; tick <= maxV + 1e-9; tick += step) {
      var yy = yv(tick);
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(tick)) + "</text>");
    }

    /* the air temperature the user entered */
    var amb = Math.max(0, Math.min(90, res.ambientF));
    svg.push('<line class="chart-zero" x1="' + x(amb).toFixed(1) + '" y1="' + pad.t + '" x2="' + x(amb).toFixed(1) +
      '" y2="' + (pad.t + ih) + '"/>');
    svg.push('<text class="chart-end-label" x="' + x(amb).toFixed(1) + '" y="' + (pad.t - 8) +
      '" text-anchor="middle">your air</text>');

    var legend = $("legendResistance");
    if (legend) legend.hidden = base.heater === "resistance";
    if (base.heater !== "resistance") {
      svg.push('<path class="chart-line chart-line--resistance" d="' + path(resistance) + '"/>');
    }
    svg.push('<path class="chart-line chart-line--current" d="' + path(current) + '"/>');

    for (var tempTick = 0; tempTick <= 90; tempTick += 15) {
      var anchor = tempTick === 0 ? "start" : (tempTick >= 90 ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(tempTick).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + temp(tempTick) + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "At " + temp(res.ambientF) + " the tub costs " + money(res.monthlyCost) + " a month" +
        (base.heater === "resistance" ? "" : ", and a resistance element would cost " + money(resistance[Math.round(amb / 5)]) + " a month") +
        ". At 80 °F the same tub costs " + money(current[16]) + " a month; the pump's share does not change.";
    }
  }

  /* ------------------------------------------------------------------ */
  /* heater, units, presets, currency, reset, copy                       */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function round(value, digits) {
    var f = Math.pow(10, digits);
    return Math.round(value * f) / f;
  }

  function syncHeaterUI() {
    var heatpump = $("heater").value === "heatpump";
    $("fieldCop").hidden = !heatpump;
  }

  function syncUnitUI() {
    var metric = state.units === "metric";
    $("volumeUnit").textContent = metric ? "L" : "gal";
    $("lengthUnit").textContent = metric ? "m" : "ft";
    $("widthUnit").textContent = metric ? "m" : "ft";
    $("setpointUnit").textContent = metric ? "°C" : "°F";
    $("ambientUnit").textContent = metric ? "°C" : "°F";
    $("fillUnit").textContent = metric ? "°C" : "°F";

    document.querySelectorAll(".seg[data-units]").forEach(function (btn) {
      var active = btn.getAttribute("data-units") === state.units;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    var hint = $("volumeHint");
    if (hint) {
      hint.textContent = metric
        ? "The manufacturer's figure is usually on the spec sheet, or inside the equipment door."
        : "The manufacturer's figure is usually on the spec sheet, or inside the equipment door.";
    }
    updateAreaHint();
  }

  function updateAreaHint() {
    var hint = $("areaHint");
    if (!hint) return;
    var sqft = state.us.lengthFt * state.us.widthFt;
    hint.textContent = state.units === "metric"
      ? number(sqft * SQFT_TO_SQM, 1) + " m² of water surface — the area that loses the heat."
      : number(sqft, 0) + " sq ft of water surface — the area that loses the heat.";
  }

  function switchUnits(target) {
    if (target === state.units) return;
    state.units = target;
    if (target === "metric") {
      setValue("volume", round(state.us.volumeGal * GAL_TO_L, 0));
      setValue("length", round(state.us.lengthFt * FT_TO_M, 1));
      setValue("width", round(state.us.widthFt * FT_TO_M, 1));
      setValue("setpoint", Math.round((state.us.setpointF - 32) * 5 / 9));
      setValue("ambient", Math.round((state.us.ambientF - 32) * 5 / 9));
      setValue("fillTemp", Math.round((state.us.fillTempF - 32) * 5 / 9));
    } else {
      setValue("volume", Math.round(state.us.volumeGal));
      setValue("length", round(state.us.lengthFt, 1));
      setValue("width", round(state.us.widthFt, 1));
      setValue("setpoint", Math.round(state.us.setpointF));
      setValue("ambient", Math.round(state.us.ambientF));
      setValue("fillTemp", Math.round(state.us.fillTempF));
    }
    syncUnitUI();
    paint();
  }

  function captureUS() {
    if (state.units !== "us") return;
    state.us.volumeGal = Math.max(50, num("volume", D.volumeGal));
    state.us.lengthFt = Math.max(1, num("length", D.lengthFt));
    state.us.widthFt = Math.max(1, num("width", D.widthFt));
    state.us.setpointF = Math.min(110, Math.max(60, num("setpoint", D.setpointF)));
    state.us.ambientF = Math.min(100, Math.max(-20, num("ambient", D.ambientF)));
    state.us.fillTempF = Math.min(90, Math.max(33, num("fillTemp", D.fillTempF)));
  }

  function applyPreset(key) {
    var presets = {
      mid: { volumeGal: 350, lengthFt: 7, widthFt: 7 },
      large: { volumeGal: 500, lengthFt: 7, widthFt: 8 },
      small: { volumeGal: 250, lengthFt: 6, widthFt: 6 }
    };
    var p = presets[key];
    if (!p) return;
    state.us.volumeGal = p.volumeGal;
    state.us.lengthFt = p.lengthFt;
    state.us.widthFt = p.widthFt;
    if (state.units === "metric") {
      setValue("volume", round(p.volumeGal * GAL_TO_L, 0));
      setValue("length", round(p.lengthFt * FT_TO_M, 1));
      setValue("width", round(p.widthFt * FT_TO_M, 1));
    } else {
      setValue("volume", p.volumeGal);
      setValue("length", p.lengthFt);
      setValue("width", p.widthFt);
    }
    updateAreaHint();
    paint();
    var note = $("formNote");
    if (note) {
      note.textContent = "Loaded the " + p.volumeGal + "-gallon example — edit anything.";
      setTimeout(function () { note.textContent = ""; }, 3000);
    }
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
  }

  function resetAll() {
    state.currency = D.currency;
    state.units = "us";
    state.us = {
      volumeGal: D.volumeGal, lengthFt: D.lengthFt, widthFt: D.widthFt,
      setpointF: D.setpointF, ambientF: D.ambientF, fillTempF: D.fillTempF
    };

    setValue("volume", D.volumeGal);
    setValue("length", D.lengthFt);
    setValue("width", D.widthFt);
    setValue("setpoint", D.setpointF);
    setValue("ambient", D.ambientF);
    setValue("fillTemp", D.fillTempF);
    setValue("cover", D.cover);
    setValue("shell", D.shell);
    setValue("openHours", D.openHoursPerWeek);
    setValue("price", D.pricePerKwh);
    setValue("heater", D.heater);
    setValue("heaterKw", D.heaterKw);
    setValue("hpCop", D.hpCop);
    setValue("pumpWatts", D.pumpWatts);
    setValue("currency", D.currency);
    setValue("preset", "mid");

    syncUnitUI();
    syncHeaterUI();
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
    lines.push("Tub: " + number(res.volumeGal, 0) + " gal, " + number(res.areaSqft, 0) + " sq ft surface, " +
      number(res.setpointF, 0) + " °F water in " + number(res.ambientF, 0) + " °F air");
    lines.push("Cover: " + res.coverLabel + "; insulation: " + res.shellLabel + "; " +
      number(res.openHoursPerWeek, 0) + " hours a week open");
    lines.push("Heater: " + (res.heater === "heatpump" ? "heat pump at COP " + number(res.cop, 1) : "resistance element") +
      ", " + number(res.heaterKw, 1) + " kW; " + number(res.pumpWatts, 0) + " W circulation pump");
    lines.push("Monthly: " + number(res.monthlyKwh, 0) + " kWh, " + money(res.monthlyCost));
    lines.push("Yearly: " + number(res.annualKwh, 0) + " kWh, " + money(res.annualCost));
    lines.push("A cover is worth " + money(res.coverSaving) + " a year; a heat pump would save " +
      money(res.heatPumpSaving) + " on the heat");
    lines.push("Heat-up from cold: " + number(res.heatUpKwh, 1) + " kWh, " + money(res.heatUpCost) +
      ", " + number(res.heatUpHours, 1) + " hours");
    lines.push("Estimate only - Hot Tub Cost Math");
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
      var areaEl = document.createElement("textarea");
      areaEl.value = text;
      areaEl.setAttribute("readonly", "");
      areaEl.style.position = "fixed";
      areaEl.style.opacity = "0";
      document.body.appendChild(areaEl);
      areaEl.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(areaEl);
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

    syncUnitUI();
    syncHeaterUI();

    form.addEventListener("input", function () {
      captureUS();
      updateAreaHint();
      paint();
    });
    form.addEventListener("change", function (e) {
      if (e.target && e.target.id === "heater") syncHeaterUI();
      if (e.target && (e.target.id === "volume" || e.target.id === "length" || e.target.id === "width" ||
        e.target.id === "setpoint" || e.target.id === "ambient" || e.target.id === "fillTemp")) captureUS();
      updateAreaHint();
      paint();
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    document.querySelectorAll(".seg[data-units]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchUnits(btn.getAttribute("data-units")); });
    });
    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });
    $("preset").addEventListener("change", function () { applyPreset(this.value); });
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
