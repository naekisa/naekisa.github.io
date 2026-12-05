/*!
 * Concrete vs. Asphalt Driveway — UI layer
 * Reads the form, calls DriveCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.DriveCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };
  var FT_TO_M = 0.3048;
  var SQFT_TO_SQM = 0.09290304;

  var state = { currency: D.currency, units: "us", us: { lengthFt: D.lengthFt, widthFt: D.widthFt } };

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

  function area(value) {
    if (state.units === "metric") {
      return number(value * SQFT_TO_SQM, 0) + " m²";
    }
    return number(value, 0) + " sq ft";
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
      lengthFt: state.us.lengthFt,
      widthFt: state.us.widthFt,
      concreteThickness: num("concThick", D.concreteThickness),
      asphaltThickness: num("asphThick", D.asphaltThickness),
      concreteBasis: $("concBasis").value,
      concreteSqftRate: num("concRate", D.concreteSqftRate),
      concreteYdRate: num("concYd", D.concreteYdRate),
      concreteLaborRate: num("concLabor", D.concreteLaborRate),
      asphaltSqftRate: num("asphRate", D.asphaltSqftRate),
      concreteLife: num("concLife", D.concreteLife),
      asphaltLife: num("asphLife", D.asphaltLife),
      concreteReplacementPct: num("concReplace", D.concreteReplacementPct),
      asphaltReplacementPct: num("asphReplace", D.asphaltReplacementPct),
      sealEvery: num("sealEvery", D.sealEvery),
      sealRate: num("sealRate", D.sealRate),
      jointEvery: num("jointEvery", D.jointEvery),
      jointRate: num("jointRate", D.jointRate),
      horizon: D.horizon,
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

    var conc = res.concrete;
    var asph = res.asphalt;

    /* ----- verdict ----- */
    if (res.cheaper === "tie") {
      $("verdictLabel").textContent = "Over " + res.horizon + " years the two come out level";
      $("verdictValue").textContent = money(conc.total);
      $("verdictSub").textContent = "Both materials spend the same on this driveway, down to the dollar.";
    } else {
      var winner = res.cheaper === "asphalt" ? asph : conc;
      var loser = res.cheaper === "asphalt" ? conc : asph;
      $("verdictLabel").textContent = "Over " + res.horizon + " years, " + res.cheaper + " is cheaper by";
      $("verdictValue").textContent = money(Math.abs(res.difference));
      $("verdictSub").textContent = (res.cheaper === "asphalt" ? "Concrete " : "Asphalt ") + money(loser.total) +
        " against " + (res.cheaper === "asphalt" ? "asphalt " : "concrete ") + money(winner.total) + " — " +
        money(res.annualDifference) + " a year.";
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
    $("statArea").textContent = area(res.areaSqft);
    $("statAreaSub").textContent = conc.thickness + " in concrete, " + asph.thickness + " in asphalt";
    $("statConcInstall").textContent = money(conc.initial);
    $("statConcInstallSub").textContent = money(conc.initialPerSqft, 2) + " a sq ft";
    $("statAsphInstall").textContent = money(asph.initial);
    $("statAsphInstallSub").textContent = money(asph.initialPerSqft, 2) + " a sq ft";
    $("statConcTotal").textContent = money(conc.total);
    $("statConcTotalSub").textContent = money(conc.annual) + " a year, " +
      (conc.replacementCount === 0 ? "no rebuild" : conc.replacementCount + (conc.replacementCount === 1 ? " rebuild" : " rebuilds"));
    $("statAsphTotal").textContent = money(asph.total);
    $("statAsphTotalSub").textContent = money(asph.annual) + " a year, " +
      (asph.replacementCount === 0 ? "no rebuild" : asph.replacementCount + (asph.replacementCount === 1 ? " rebuild" : " rebuilds"));
    $("statDiff").textContent = money(Math.abs(res.difference));
    $("statDiffSub").textContent = res.cheaper === "tie"
      ? "level over " + res.horizon + " years"
      : res.cheaper + " cheaper — " + money(res.annualDifference) + " a year";

    /* ----- by year ----- */
    $("yearBody").innerHTML = res.table.map(function (row) {
      return "<tr>" +
        "<th scope=\"row\">" + row.year + " yr</th>" +
        "<td>" + money(row.concrete) + "</td>" +
        "<td>" + money(row.asphalt) + "</td>" +
        "<td>" + (row.cheaper === "tie" ? "level" : row.cheaper) + "</td></tr>";
    }).join("");

    /* ----- breakdown ----- */
    $("detailUpkeepConc").textContent = conc.maintenanceCount === 0
      ? "no joint filling scheduled"
      : money(conc.maintenanceEach) + " × " + conc.maintenanceCount + " joint fills = " + money(conc.maintenance);
    $("detailUpkeepAsph").textContent = asph.maintenanceCount === 0
      ? "no sealcoating scheduled"
      : money(asph.maintenanceEach) + " × " + asph.maintenanceCount + " sealcoats = " + money(asph.maintenance);
    $("detailRebuildConc").textContent = conc.replacementCount === 0
      ? "none inside " + res.horizon + " years"
      : conc.replacements.map(function (r) { return "year " + r.year + " — " + money(r.cost); }).join(", ");
    $("detailRebuildAsph").textContent = asph.replacementCount === 0
      ? "none inside " + res.horizon + " years"
      : asph.replacements.map(function (r) { return "year " + r.year + " — " + money(r.cost); }).join(", ");
    $("detailPerSqft").textContent = "concrete " + money(conc.total / res.areaSqft, 2) +
      ", asphalt " + money(asph.total / res.areaSqft, 2);

    var note = $("noteBox");
    note.hidden = false;
    if (res.cheaper === "tie") {
      note.textContent = "The totals are level, which usually means a price or a life is worth a second look.";
    } else {
      var margin = Math.abs(res.difference) / Math.max(conc.total, asph.total);
      note.textContent = "The gap is " + number(margin * 100, 0) + "% of the dearer total. " +
        "It turns on the rated lives and the upkeep cycle far more than on the installation price: " +
        "a rebuild moved by five years, or a sealcoat added every second year, can wipe it out.";
    }

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* chart: cumulative spend, year by year                                */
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

    var span = res.horizon;
    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [];
    res.curve.forEach(function (p) { values.push(p.concrete, p.asphalt); });
    var maxV = Math.max.apply(null, values) * 1.12 || 1;

    function x(y) { return pad.l + (y / span) * iw; }
    function yv(v) { return pad.t + ((maxV - v) / maxV) * ih; }

    function path(key) {
      return res.curve.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.year).toFixed(1) + " " + yv(p[key]).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cumulative cost of a concrete and an asphalt driveway over ' +
      span + ' years.">');

    var step = niceStep(maxV, 5);
    for (var t = 0; t <= maxV + 1e-9; t += step) {
      var yy = yv(t);
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(t)) + "</text>");
    }

    svg.push('<path class="chart-line chart-line--concrete" d="' + path("concrete") + '"/>');
    svg.push('<path class="chart-line chart-line--asphalt" d="' + path("asphalt") + '"/>');

    var yrStep = span <= 12 ? 2 : 5;
    for (var yr = 0; yr <= span; yr += yrStep) {
      var anchor = yr === 0 ? "start" : (yr + yrStep > span ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (yr === 0 ? "Now" : yr + " yr") + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      var conc = res.concrete;
      var asph = res.asphalt;
      note.textContent = "Asphalt jumps at each sealcoat (" + asph.maintenanceCount + " of them, " +
        money(asph.maintenanceEach) + " each) and at its rebuild" +
        (asph.replacementCount ? " in year " + asph.replacements[0].year + " (" + money(asph.replacements[0].cost) + ")" : "") +
        ". Concrete jumps only at its joint fills (" + conc.maintenanceCount + " at " + money(conc.maintenanceEach) + ")" +
        (conc.replacementCount ? " and its rebuild in year " + conc.replacements[0].year : " and is never rebuilt inside the window") + ".";
    }
  }

  /* ------------------------------------------------------------------ */
  /* units, basis, climate, presets, currency, reset, copy               */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function round(value, digits) {
    var f = Math.pow(10, digits);
    return Math.round(value * f) / f;
  }

  function syncUnitUI() {
    var metric = state.units === "metric";
    $("lengthUnit").textContent = metric ? "m" : "ft";
    $("widthUnit").textContent = metric ? "m" : "ft";
    document.querySelectorAll(".seg[data-units]").forEach(function (btn) {
      var active = btn.getAttribute("data-units") === state.units;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function updateAreaHint() {
    var hint = $("areaHint");
    if (!hint) return;
    var sqft = state.us.lengthFt * state.us.widthFt;
    if (state.units === "metric") {
      var m2 = sqft * SQFT_TO_SQM;
      hint.textContent = number(m2, 0) + " m² (" + number(sqft, 0) + " sq ft) — prices stay per square foot.";
    } else {
      hint.textContent = number(sqft, 0) + " sq ft — a two-car driveway with room to open the doors.";
    }
  }

  function switchUnits(target) {
    if (target === state.units) return;
    state.units = target;
    if (target === "metric") {
      setValue("length", round(state.us.lengthFt * FT_TO_M, 1));
      setValue("width", round(state.us.widthFt * FT_TO_M, 1));
    } else {
      setValue("length", round(state.us.lengthFt, 1));
      setValue("width", round(state.us.widthFt, 1));
    }
    syncUnitUI();
    updateAreaHint();
    paint();
  }

  function captureUS() {
    if (state.units !== "us") return;
    var l = num("length", D.lengthFt);
    var w = num("width", D.widthFt);
    state.us.lengthFt = l > 0 ? l : D.lengthFt;
    state.us.widthFt = w > 0 ? w : D.widthFt;
  }

  function syncBasisUI() {
    var cubic = $("concBasis").value === "cubic";
    $("fieldConcSqft").hidden = cubic;
    $("fieldConcCubic").hidden = !cubic;
    var hint = $("cubicHint");
    if (hint) hint.hidden = !cubic;
  }

  function applyClimate() {
    var preset = core.CLIMATES[$("climate").value];
    if (!preset) return;
    setValue("sealEvery", preset.sealEvery);
    setValue("jointEvery", preset.jointEvery);
    paint();
  }

  function applyPreset(key) {
    var preset = core.PRESETS[key];
    if (!preset) return;
    state.us.lengthFt = preset.lengthFt;
    state.us.widthFt = preset.widthFt;
    if (state.units === "metric") {
      setValue("length", round(preset.lengthFt * FT_TO_M, 1));
      setValue("width", round(preset.widthFt * FT_TO_M, 1));
    } else {
      setValue("length", preset.lengthFt);
      setValue("width", preset.widthFt);
    }
    updateAreaHint();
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
    state.units = "us";
    state.us.lengthFt = D.lengthFt;
    state.us.widthFt = D.widthFt;

    setValue("length", D.lengthFt);
    setValue("width", D.widthFt);
    setValue("concThick", D.concreteThickness);
    setValue("asphThick", D.asphaltThickness);
    setValue("concBasis", D.concreteBasis);
    setValue("concRate", D.concreteSqftRate);
    setValue("concYd", D.concreteYdRate);
    setValue("concLabor", D.concreteLaborRate);
    setValue("asphRate", D.asphaltSqftRate);
    setValue("concLife", D.concreteLife);
    setValue("asphLife", D.asphaltLife);
    setValue("concReplace", D.concreteReplacementPct);
    setValue("asphReplace", D.asphaltReplacementPct);
    setValue("climate", D.climate);
    setValue("sealEvery", D.sealEvery);
    setValue("sealRate", D.sealRate);
    setValue("jointEvery", D.jointEvery);
    setValue("jointRate", D.jointRate);
    setValue("currency", D.currency);
    setValue("preset", "twocar");

    syncUnitUI();
    syncBasisUI();
    syncCurrency();
    updateAreaHint();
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
    var conc = res.concrete;
    var asph = res.asphalt;
    lines.push("Driveway: " + number(res.lengthFt, 0) + " × " + number(res.widthFt, 0) + " ft, " + number(res.areaSqft, 0) + " sq ft");
    lines.push("Concrete " + conc.thickness + " in: " + money(conc.initial) + " installed, " + money(conc.total) +
      " over " + res.horizon + " years (" + money(conc.annual) + " a year)");
    lines.push("Asphalt " + asph.thickness + " in: " + money(asph.initial) + " installed, " + money(asph.total) +
      " over " + res.horizon + " years (" + money(asph.annual) + " a year)");
    lines.push("Upkeep: concrete " + money(conc.maintenance) + ", asphalt " + money(asph.maintenance) +
      "; rebuilds: concrete " + money(conc.replacementTotal) + ", asphalt " + money(asph.replacementTotal));
    lines.push((res.cheaper === "tie" ? "The two are level" : res.cheaper.charAt(0).toUpperCase() + res.cheaper.slice(1) + " is cheaper") +
      " by " + money(Math.abs(res.difference)) + " over " + res.horizon + " years");
    lines.push("Estimate only - Driveway Cost Math");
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
    syncBasisUI();
    updateAreaHint();

    form.addEventListener("input", function (e) {
      captureUS();
      updateAreaHint();
      paint();
    });
    form.addEventListener("change", function (e) {
      if (e.target && e.target.id === "concBasis") syncBasisUI();
      if (e.target && e.target.id === "climate") { applyClimate(); return; }
      if (e.target && (e.target.id === "length" || e.target.id === "width")) captureUS();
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
