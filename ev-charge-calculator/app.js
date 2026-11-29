/*!
 * EV Charge Math — UI layer
 * Reads the form, calls EVCalc.compute(), and paints the results.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.EVCalc;
  var D = core.DEFAULTS;

  var $ = function (id) { return document.getElementById(id); };

  var state = {
    units: D.units,               // "us" | "metric"
    currency: D.currency,
    evUnit: D.evEfficiency.unit,
    gasEffUnit: D.gasEfficiency.unit,
    gasPriceUnit: D.gasPrice.unit
  };

  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩"
  };

  var KM_PER_MILE = 1.609344;
  var L_PER_GAL = 3.785411784;

  /* ------------------------------------------------------------------ */
  /* formatting                                                          */
  /* ------------------------------------------------------------------ */

  function currencyDigits() {
    return state.currency === "KRW" ? 0 : 2;
  }

  function money(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    if (Math.abs(value) < 1e-9) value = 0; // avoid "-$0" on chart ticks
    var d = digits === undefined ? currencyDigits() : digits;
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: state.currency,
        minimumFractionDigits: d,
        maximumFractionDigits: d
      }).format(value);
    } catch (err) {
      return CURRENCY_SYMBOL[state.currency] + number(value, d);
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

  function round(value, digits) {
    var f = Math.pow(10, digits || 0);
    return Math.round(value * f) / f;
  }

  function duration(hours) {
    if (hours === null || hours === undefined || !isFinite(hours) || hours <= 0) return "—";
    if (hours < 1) return Math.max(1, Math.round(hours * 60)) + " min";
    var h = Math.floor(hours);
    var m = Math.round((hours - h) * 60);
    if (m === 60) { h += 1; m = 0; }
    return h + " h" + (m ? " " + m + " min" : "");
  }

  function distanceLabel() { return state.units === "metric" ? "km" : "mi"; }

  function perMile(value) {
    if (value === null || !isFinite(value)) return "—";
    // Three decimals for cent-based currencies: a cent-level difference per mile
    // is exactly what a fuel-cost comparison is about.
    var digits = state.currency === "KRW" ? (value < 10 ? 1 : 0) : 3;
    return money(value, digits) + "/" + distanceLabel();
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
      distance: { value: num("distance"), unit: state.units === "metric" ? "km" : "mi" },
      evEfficiency: { value: num("evEfficiency"), unit: state.evUnit },
      gasEfficiency: { value: num("gasEfficiency"), unit: state.gasEffUnit },
      gasPrice: { value: num("gasPrice"), unit: state.gasPriceUnit },
      electricity: {
        flatRate: num("elecRate"),
        touEnabled: $("touEnabled").checked,
        offPeakRate: num("offPeakRate"),
        peakRate: num("peakRate"),
        offPeakShare: num("offPeakShare", 75),
        publicShare: num("publicShare"),
        publicRate: num("publicRate")
      },
      battery: {
        sizeKwh: num("battery"),
        startSoc: num("socStart"),
        endSoc: num("socEnd")
      },
      charging: {
        powerKw: parseFloat($("charger").value) || 0,
        efficiency: 0.9
      },
      co2: { gridKgPerKwh: num("gridIntensity", 0.386) },
      vehiclePremium: num("pricePremium")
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
    if (res.monthlyMiles <= 0 || res.evCostPerMile === null) {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "Estimated monthly savings";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "Enter the distance you drive in a month to see the comparison.";
    } else if (res.monthlySavings > 0.005) {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "Estimated monthly savings";
      $("verdictValue").textContent = money(res.monthlySavings);
      $("verdictSub").textContent =
        "Driving electric costs " + Math.round(res.savingsRatio * 100) + "% less — " +
        money(res.evMonthlyCost) + " of electricity instead of " + money(res.gasMonthlyCost) +
        " of gasoline.";
    } else if (res.monthlySavings < -0.005) {
      verdict.classList.add("is-negative");
      $("verdictLabel").textContent = "Gasoline is cheaper by";
      $("verdictValue").textContent = money(Math.abs(res.monthlySavings));
      $("verdictSub").textContent =
        "At these prices the EV costs " + money(res.evMonthlyCost) + " a month against " +
        money(res.gasMonthlyCost) + " for gasoline. Try your off-peak rate or a lower public-charging share.";
    } else {
      verdict.classList.remove("is-negative");
      $("verdictLabel").textContent = "About the same";
      $("verdictValue").textContent = money(0);
      $("verdictSub").textContent = "Electricity and gasoline cost almost the same for the distance you entered.";
    }

    /* ----- warnings ----- */
    var warningBox = $("warningBox");
    var hardWarnings = res.warnings.filter(function (w) {
      return w.indexOf("Enter the distance") === -1;
    });
    if (hardWarnings.length) {
      warningBox.hidden = false;
      warningBox.innerHTML = hardWarnings.map(escapeHtml).join("<br>");
    } else {
      warningBox.hidden = true;
      warningBox.textContent = "";
    }

    /* ----- KPI cards ----- */
    $("statEvMonth").textContent = money(res.evMonthlyCost);
    $("statGasMonth").textContent = money(res.gasMonthlyCost);
    $("statEvPerMile").textContent = perMile(res.evCostPerMile);
    $("statGasPerMile").textContent = perMile(res.gasCostPerMile);
    $("statAnnual").textContent = money(res.annualSavings, 0);
    $("statFiveYear").textContent = money(res.fiveYearSavings, 0);

    var co2 = res.co2SavedAnnual;
    $("statCo2").textContent = Math.abs(co2) >= 1000
      ? number(co2 / 1000, 1) + " t"
      : number(co2, 0) + " kg";

    $("statChargeTime").textContent = duration(res.chargeHours);
    $("statChargeSub").textContent = res.chargeHours && res.socDelta > 0
      ? res.startSoc + "→" + res.endSoc + "% · " + number(res.chargerKw, res.chargerKw < 10 ? 1 : 0) + " kW"
      : "battery and charger needed";

    /* ----- bars ----- */
    var maxCost = Math.max(res.evMonthlyCost, res.gasMonthlyCost, 0.0001);
    $("barEvFill").style.width = clampPct(res.evMonthlyCost / maxCost * 100);
    $("barGasFill").style.width = clampPct(res.gasMonthlyCost / maxCost * 100);
    $("barEvAmount").textContent = money(res.evMonthlyCost);
    $("barGasAmount").textContent = money(res.gasMonthlyCost);

    /* ----- breakdown ----- */
    $("detailKwh").textContent = number(res.monthlyKwh, 0) + " kWh / month";
    $("detailRate").textContent = money(res.effectiveEvRate, 3) + " / kWh"
      + (res.publicSharePct > 0 ? " (" + number(res.publicSharePct, 3).replace(/\.?0+$/, "") + "% public)" : "");
    $("detailGal").textContent = state.units === "metric"
      ? number(res.gallonsPerMonth * L_PER_GAL, 0) + " L / month"
      : number(res.gallonsPerMonth, 1) + " gal / month";
    $("detailSession").textContent = res.wallEnergyKwh > 0
      ? number(res.wallEnergyKwh, 1) + " kWh from the wall"
      : "—";
    $("detailRange").textContent = res.milesPerHour
      ? number(state.units === "metric" ? res.milesPerHour * KM_PER_MILE : res.milesPerHour, 0) + " " + distanceLabel() + " / hour"
      : "—";
    $("detailCo2").textContent = number(res.co2EvMonthly, 0) + " / " + number(res.co2GasMonthly, 0) + " kg";

    /* ----- payback ----- */
    var payback = $("payback");
    if (res.paybackMonths && isFinite(res.paybackMonths)) {
      payback.hidden = false;
      payback.textContent =
        "A " + money(res.vehiclePremium, 0) + " price premium is paid back after about " +
        Math.ceil(res.paybackMonths) + " months of driving (" + number(res.paybackMonths / 12, 1) + " years), " +
        "before incentives, maintenance or resale value.";
    } else {
      payback.hidden = true;
      payback.textContent = "";
    }

    /* ----- chart ----- */
    renderChart(res);
  }

  function clampPct(v) {
    if (!isFinite(v)) return "0%";
    return Math.max(0, Math.min(100, v)).toFixed(1) + "%";
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ------------------------------------------------------------------ */
  /* five-year SVG chart                                                 */
  /* ------------------------------------------------------------------ */

  function niceStep(range, targetTicks) {
    var raw = range / Math.max(1, targetTicks);
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  }

  function compactMoney(value, step) {
    var abs = Math.abs(value);
    if (abs >= 1000000) return money(value / 1000000, 1) + "M";
    if (abs >= 1000) return money(value / 1000, abs % 1000 === 0 ? 0 : 1) + "k";
    var digits = step && step < 1 ? 2 : 0;
    if (state.currency === "KRW" && abs >= 1000) return money(value / 1000, 0) + "k";
    return money(value, digits);
  }

  function renderChart(res) {
    var host = $("savingsChart");
    if (!host) return;

    var data = res.cumulative;
    var W = 720, H = 280;
    var pad = { t: 20, r: 18, b: 36, l: 66 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = data.map(function (d) { return d.savings; });
    var maxV = Math.max.apply(null, values.concat([0]));
    var minV = Math.min.apply(null, values.concat([0]));
    var span = maxV - minV;
    if (span < 1) { maxV += 1; minV -= 1; span = 2; }
    maxV += span * 0.10;
    minV -= span * 0.10;

    var step = niceStep(maxV - minV, 4);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) {
      ticks.push(t);
    }

    function x(month) { return pad.l + (month / 60) * iw; }
    function y(value) { return pad.t + ((maxV - value) / (maxV - minV)) * ih; }

    var negative = res.fiveYearSavings < 0;
    var lineClass = "chart-line" + (negative ? " is-negative" : "");
    var areaClass = "chart-area" + (negative ? " is-negative" : "");
    var dotClass = "chart-dot" + (negative ? " is-negative" : "");

    var linePath = data.map(function (d, i) {
      return (i === 0 ? "M" : "L") + x(d.month).toFixed(1) + " " + y(d.savings).toFixed(1);
    }).join(" ");

    var zeroY = y(0);
    var areaPath = linePath +
      " L" + x(60).toFixed(1) + " " + zeroY.toFixed(1) +
      " L" + x(0).toFixed(1) + " " + zeroY.toFixed(1) + " Z";

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Cumulative savings over five years: ' +
      escapeHtml(money(res.fiveYearSavings, 0)) + '">');

    /* horizontal grid + y labels */
    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + '</text>');
    });

    /* zero baseline */
    if (minV < 0 && maxV > 0) {
      svg.push('<line class="chart-zero" x1="' + pad.l + '" y1="' + zeroY.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + zeroY.toFixed(1) + '"/>');
    }

    /* area + line */
    svg.push('<path class="' + areaClass + '" d="' + areaPath + '"/>');
    svg.push('<path class="' + lineClass + '" d="' + linePath + '"/>');

    /* end marker */
    var endX = x(60), endY = y(res.fiveYearSavings);
    svg.push('<circle class="' + dotClass + '" cx="' + endX.toFixed(1) + '" cy="' + endY.toFixed(1) + '" r="4.5"/>');

    /* x labels */
    for (var yr = 0; yr <= 5; yr++) {
      var xx = x(yr * 12);
      var label = yr === 0 ? "Start" : yr + " yr";
      var anchor = yr === 0 ? "start" : (yr === 5 ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + xx.toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' + label + '</text>');
    }

    /* end label, nudged inside the frame */
    var endLabel = compactMoney(res.fiveYearSavings, step);
    var labelX = endX;
    var anchorEnd = "end";
    svg.push('<text class="chart-end-label" x="' + labelX.toFixed(1) + '" y="' + (endY - 12).toFixed(1) + '" text-anchor="' + anchorEnd + '">' + escapeHtml(endLabel) + '</text>');

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = res.fiveYearSavings >= 0
        ? "Five-year total at these prices: " + money(res.fiveYearSavings, 0) + " saved — about " +
          money(res.fiveYearSavings / 60, 0) + " a month."
        : "Five-year total at these prices: " + money(Math.abs(res.fiveYearSavings), 0) +
          " more than gasoline — about " + money(Math.abs(res.fiveYearSavings) / 60, 0) + " a month.";
    }
  }

  /* ------------------------------------------------------------------ */
  /* unit switching                                                      */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function syncUnitUI() {
    $("distanceUnit").textContent = state.units === "metric" ? "km" : "mi";
    $("evEfficiencyUnit").value = state.evUnit;
    $("gasEfficiencyUnit").value = state.gasEffUnit;
    $("gasPriceUnit").value = state.gasPriceUnit;

    var distanceHint = $("distanceHint");
    if (distanceHint) {
      distanceHint.textContent = state.units === "metric"
        ? "The average driver covers about 1,800–2,000 km a month."
        : "The average U.S. driver covers about 1,100–1,200 miles a month.";
    }

    document.querySelectorAll(".seg[data-units]").forEach(function (btn) {
      var active = btn.getAttribute("data-units") === state.units;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function switchUnits(target) {
    if (target === state.units) return;

    var distance = num("distance");
    var evValue = num("evEfficiency");
    var gasValue = num("gasEfficiency");
    var gasPriceValue = num("gasPrice");

    var evFrom = state.evUnit;
    var gasFrom = state.gasEffUnit;
    var priceFrom = state.gasPriceUnit;

    if (target === "metric") {
      state.units = "metric";
      state.evUnit = "kwh_per_100km";
      state.gasEffUnit = "l_per_100km";
      state.gasPriceUnit = "per_liter";

      setValue("distance", Math.round(distance * KM_PER_MILE));
      setValue("evEfficiency", round(core.convert("evEfficiency", evValue, evFrom, "kwh_per_100km"), 1));
      setValue("gasEfficiency", round(core.convert("gasEfficiency", gasValue, gasFrom, "l_per_100km"), 1));
      setValue("gasPrice", round(core.convert("gasPrice", gasPriceValue, priceFrom, "per_liter"), 3));
    } else {
      state.units = "us";
      state.evUnit = "mi_per_kwh";
      state.gasEffUnit = "mpg";
      state.gasPriceUnit = "per_gallon";

      setValue("distance", Math.round(distance / KM_PER_MILE));
      setValue("evEfficiency", round(core.convert("evEfficiency", evValue, evFrom, "mi_per_kwh"), 2));
      setValue("gasEfficiency", round(core.convert("gasEfficiency", gasValue, gasFrom, "mpg"), 1));
      setValue("gasPrice", round(core.convert("gasPrice", gasPriceValue, priceFrom, "per_gallon"), 2));
    }

    syncUnitUI();
    paint();
  }

  /* ------------------------------------------------------------------ */
  /* currency                                                            */
  /* ------------------------------------------------------------------ */

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    var prefix = $("currencyPrefix");
    var prefixGas = $("currencyPrefixGas");
    if (prefix) prefix.textContent = symbol;
    if (prefixGas) prefixGas.textContent = symbol;
    document.querySelectorAll(".prefix.currency").forEach(function (el) {
      el.textContent = symbol;
    });
  }

  /* ------------------------------------------------------------------ */
  /* TOU panel                                                           */
  /* ------------------------------------------------------------------ */

  function syncTou() {
    var on = $("touEnabled").checked;
    $("touFields").hidden = !on;
    $("touShareField").hidden = !on;
  }

  function syncShareOutput() {
    var out = $("offPeakShareOut");
    if (out) out.textContent = num("offPeakShare", 75) + "%";
  }

  /* ------------------------------------------------------------------ */
  /* reset + copy                                                        */
  /* ------------------------------------------------------------------ */

  function resetAll() {
    state.units = D.units;
    state.currency = D.currency;
    state.evUnit = D.evEfficiency.unit;
    state.gasEffUnit = D.gasEfficiency.unit;
    state.gasPriceUnit = D.gasPrice.unit;

    setValue("distance", D.distance.value);
    setValue("evEfficiency", D.evEfficiency.value);
    setValue("gasEfficiency", D.gasEfficiency.value);
    setValue("gasPrice", D.gasPrice.value);
    setValue("elecRate", D.electricity.flatRate);
    setValue("currency", D.currency);
    setValue("battery", D.battery.sizeKwh);
    setValue("charger", String(D.charging.powerKw));
    setValue("socStart", D.battery.startSoc);
    setValue("socEnd", D.battery.endSoc);
    setValue("touEnabled", D.electricity.touEnabled);
    $("touEnabled").checked = D.electricity.touEnabled;
    setValue("offPeakRate", D.electricity.offPeakRate);
    setValue("peakRate", D.electricity.peakRate);
    setValue("offPeakShare", D.electricity.offPeakShare);
    setValue("publicShare", D.electricity.publicShare);
    setValue("publicRate", D.electricity.publicRate);
    setValue("gridIntensity", D.co2.gridKgPerKwh);
    setValue("pricePremium", D.vehiclePremium);

    syncUnitUI();
    syncCurrency();
    syncTou();
    syncShareOutput();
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
    lines.push("EV vs. gasoline — monthly running cost");
    lines.push("Distance: " + number(res.monthlyMiles, 0) + " mi/month");
    lines.push("Electric: " + money(res.evMonthlyCost) + "/month (" + perMile(res.evCostPerMile) + ", " +
      number(res.monthlyKwh, 0) + " kWh at " + money(res.effectiveEvRate, 3) + "/kWh)");
    lines.push("Gasoline: " + money(res.gasMonthlyCost) + "/month (" + perMile(res.gasCostPerMile) + ", " +
      number(res.gallonsPerMonth, 1) + " gal at " + money(res.gasPerGallon, 3) + "/gal)");
    lines.push("Savings: " + money(res.monthlySavings) + "/month, " + money(res.annualSavings, 0) +
      "/year, " + money(res.fiveYearSavings, 0) + " over 5 years");
    lines.push("CO2 avoided: " + number(res.co2SavedAnnual, 0) + " kg/year");
    if (res.chargeHours) {
      lines.push("Charge time " + res.startSoc + "–" + res.endSoc + "% at " + number(res.chargerKw, 1) +
        " kW: " + duration(res.chargeHours));
    }
    lines.push("Estimates only — EV Charge Math");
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

    form.addEventListener("input", function () { paint(); });
    form.addEventListener("change", function () { paint(); });

    form.addEventListener("submit", function (e) { e.preventDefault(); });

    document.querySelectorAll(".seg[data-units]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchUnits(btn.getAttribute("data-units")); });
    });

    $("evEfficiencyUnit").addEventListener("change", function () {
      var next = this.value;
      var value = num("evEfficiency");
      var converted = core.convert("evEfficiency", value, state.evUnit, next);
      state.evUnit = next;
      setValue("evEfficiency", round(converted, next === "mi_per_kwh" ? 2 : 1));
      paint();
    });

    $("gasEfficiencyUnit").addEventListener("change", function () {
      var next = this.value;
      var value = num("gasEfficiency");
      var converted = core.convert("gasEfficiency", value, state.gasEffUnit, next);
      state.gasEffUnit = next;
      setValue("gasEfficiency", round(converted, 1));
      paint();
    });

    $("gasPriceUnit").addEventListener("change", function () {
      var next = this.value;
      var value = num("gasPrice");
      var converted = core.convert("gasPrice", value, state.gasPriceUnit, next);
      state.gasPriceUnit = next;
      setValue("gasPrice", round(converted, next === "per_liter" ? 3 : 2));
      paint();
    });

    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });

    $("touEnabled").addEventListener("change", function () {
      syncTou();
      paint();
    });

    $("offPeakShare").addEventListener("input", syncShareOutput);

    $("resetBtn").addEventListener("click", resetAll);
    $("copyBtn").addEventListener("click", copySummary);

    syncUnitUI();
    syncCurrency();
    syncTou();
    syncShareOutput();
    paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
