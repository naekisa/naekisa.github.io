/*!
 * Home Battery Backup vs. Gas Generator — UI layer
 * Reads the appliance list and the form, calls BackupCalc.compute(), paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.BackupCalc;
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
  /* appliances                                                          */
  /* ------------------------------------------------------------------ */

  function applianceRows() {
    var rows = [];
    document.querySelectorAll("#loads .load-row").forEach(function (row) {
      var box = row.querySelector('input[type="checkbox"]');
      var watts = row.querySelector('input[type="number"]');
      var name = row.querySelector(".check span");
      if (!box || !watts) return;
      rows.push({
        on: box.checked,
        watts: parseFloat(watts.value) || 0,
        name: name ? name.textContent.trim() : ""
      });
    });
    return rows;
  }

  function selectedLoad() {
    var rows = applianceRows();
    var total = 0;
    var count = 0;
    rows.forEach(function (r) {
      if (r.on) { total += r.watts; count++; }
    });
    return { watts: total, count: count };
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
      runningWatts: selectedLoad().watts,
      extraWatts: num("extraWatts"),
      surgePct: num("surgePct"),
      hoursPerOutage: num("hoursPerOutage"),
      outagesPerYear: num("outagesPerYear"),
      dodPct: num("dodPct"),
      efficiencyPct: num("efficiencyPct"),
      batteryCostPerKWh: num("batteryCostPerKWh"),
      batteryCycles: num("batteryCycles"),
      electricityPrice: num("electricityPrice"),
      genPrice: num("genPrice"),
      genInstall: num("genInstall"),
      galPerHour: num("galPerHour"),
      fuelPrice: num("fuelPrice"),
      maintPerYear: num("maintPerYear"),
      genLifeHours: num("genLifeHours"),
      genRatedKW: num("genRatedKW")
    };
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    var load = selectedLoad();
    $("loadSum").textContent = load.count === 0
      ? "No appliances selected — nothing to back up."
      : "Selected: " + load.count + (load.count === 1 ? " appliance" : " appliances") + ", " +
        number(res.runningW, 0) + " W running and about " + number(res.surgeW, 0) + " W to start.";

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.runningW <= 0 || res.outagesPerYear <= 0) {
      $("verdictLabel").textContent = "Cheaper in a year";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "Add at least one appliance and one outage a year to compare the two.";
    } else {
      var battery = res.battery;
      var gen = res.generator;
      var cheaperIsBattery = res.cheaper === "battery";
      $("verdictLabel").textContent = (cheaperIsBattery ? "Battery" : "Gas generator") + " is cheaper in a year";
      $("verdictValue").textContent = money(res.annualGap) + " a year";
      $("verdictSub").textContent =
        "At " + number(res.annualHours, 0) + " outage hours a year: " + money(battery.annualCost) +
        " for the battery against " + money(gen.annualCost) + " for the generator" +
        (res.breakEvenHours
          ? ". The battery wins once you expect more than about " + number(res.breakEvenHours, 0) + " outage hours a year."
          : ". On these numbers the two lines do not cross within 400 outage hours a year.");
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
    $("statLoad").textContent = number(res.runningW, 0) + " W";
    $("statLoadSub").textContent = "surge to " + number(res.surgeW, 0) + " W";
    $("statBattery").textContent = number(res.battery.installedKWh, 1) + " kWh";
    $("statBatterySub").textContent = number(res.energyPerOutageKWh, 1) + " kWh used per outage";
    $("statBatteryYear").textContent = money(res.battery.annualCost);
    $("statBatteryYearSub").textContent = money(res.battery.capital) + " installed";
    $("statGenYear").textContent = money(res.generator.annualCost);
    $("statGenYearSub").textContent = money(res.generator.capital) + " installed";
    $("statPerHour").textContent = res.annualHours > 0
      ? moneyExact(res.battery.perHour) + " / " + moneyExact(res.generator.perHour)
      : "—";
    $("statPerHourSub").textContent = "battery / generator";
    $("statBreakeven").textContent = res.breakEvenHours
      ? number(res.breakEvenHours, 0) + " h a year"
      : "none";
    $("statBreakevenSub").textContent = "where the battery overtakes";

    /* ----- comparison table ----- */
    var rows = [
      {
        label: "Battery",
        isBest: res.cheaper === "battery",
        upfront: res.battery.capital,
        life: number(res.battery.lifeYears, 1) + " yr",
        year: res.battery.annualCost,
        ten: res.battery.tenYearCost,
        hour: res.battery.perHour
      },
      {
        label: "Gas generator",
        isBest: res.cheaper === "generator",
        upfront: res.generator.capital,
        life: number(res.generator.lifeYears, 1) + " yr",
        year: res.generator.annualCost,
        ten: res.generator.tenYearCost,
        hour: res.generator.perHour
      }
    ];
    $("compareBody").innerHTML = rows.map(function (r) {
      return '<tr class="' + (r.isBest ? "is-best" : "") + '">' +
        '<th scope="row">' + escapeHtml(r.label) + (r.isBest ? ' <span class="best-tag">cheaper</span>' : "") + "</th>" +
        "<td>" + money(r.upfront) + "</td>" +
        "<td>" + r.life + "</td>" +
        "<td><strong>" + money(r.year) + "</strong></td>" +
        "<td>" + money(r.ten) + "</td>" +
        "<td>" + (r.hour === null ? "—" : moneyExact(r.hour)) + "</td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailEnergy").textContent = number(res.energyPerOutageKWh, 2) + " kWh at " +
      number(res.runningW, 0) + " W for " + number(res.hoursPerOutage, 1) + " h";
    $("detailInstalled").textContent = number(res.battery.installedKWh, 2) + " kWh at " +
      number(res.dodPct, 0) + "% depth and " + number(res.efficiencyPct, 0) + "% efficiency";
    $("detailRecharge").textContent = money(res.battery.rechargeYear) + " over " +
      number(res.outagesPerYear, 0) + " outages";
    $("detailBatteryLife").textContent = number(res.battery.cyclesPerYear, 2) +
      " cycles a year, replaced at " + number(res.battery.lifeYears, 1) + " years" +
      (res.battery.lifeYears >= core.MAX_YEARS - 0.01 ? " (calendar-life cap, not cycles)" : "");
    $("detailFuel").textContent = money(res.generator.fuelYear) + " at " +
      number(res.hoursPerOutage * res.outagesPerYear, 0) + " h";
    $("detailRunHours").textContent = number(res.generator.hoursPerYear, 0) + " h, engine life " +
      number(res.generator.lifeYears, 1) + " years";
    $("detailCostKWh").textContent = moneyExact(res.battery.perKWh) + " battery / " +
      moneyExact(res.generator.perKWh) + " generator";

    var note = $("sizeNote");
    note.textContent = "Sizing check: the essentials need " + number(res.continuousKW, 2) +
      " kW continuous, " + number(res.recommendedKW, 2) + " kW with 25% headroom, and about " +
      number(res.surgeKW, 2) + " kW to start motors" +
      (res.generator.ratedKW > 0
        ? ". A " + number(res.generator.ratedKW, 1) + " kW generator is " +
          (res.generator.ratedKW >= res.surgeKW ? "large enough for that surge" : "smaller than the surge") + "."
        : ".");

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* chart: annual cost by outage hours a year                           */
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
    var pad = { t: 22, r: 22, b: 40, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [];
    data.forEach(function (d) { values.push(d.battery, d.generator); });
    values.push(0);
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV;
    if (span < 1) { maxV += 1; minV -= 1; span = 2; }
    maxV += span * 0.10;
    minV = Math.min(0, minV);

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    var maxHours = data[data.length - 1].hours;
    function x(h) { return pad.l + (h / maxHours) * iw; }
    function y(v) { return pad.t + ((maxV - v) / (maxV - minV)) * ih; }

    var lineFor = function (key) {
      return data.map(function (d, i) {
        return (i === 0 ? "M" : "L") + x(d.hours).toFixed(1) + " " + y(d[key]).toFixed(1);
      }).join(" ");
    };

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Annual cost with 0 to ' + maxHours +
      " outage hours a year. At " + number(res.annualHours, 0) + " hours: " + escapeHtml(money(res.battery.annualCost)) +
      " for the battery and " + escapeHtml(money(res.generator.annualCost)) + ' for the generator.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + "</text>");
    });

    svg.push('<path class="chart-line chart-line--batt" d="' + lineFor("battery") + '"/>');
    svg.push('<path class="chart-line chart-line--gen" d="' + lineFor("generator") + '"/>');

    if (res.breakEvenHours && res.breakEvenHours <= maxHours) {
      var bx = x(res.breakEvenHours);
      svg.push('<line class="payback-marker" x1="' + bx.toFixed(1) + '" y1="' + pad.t + '" x2="' + bx.toFixed(1) + '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (bx + 6).toFixed(1) + '" y="' + (pad.t + 14) + '">break-even</text>');
    }

    if (res.annualHours > 0 && res.annualHours <= maxHours) {
      var cx = x(res.annualHours);
      svg.push('<line class="chart-zero" x1="' + cx.toFixed(1) + '" y1="' + pad.t + '" x2="' + cx.toFixed(1) + '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<circle class="chart-dot chart-dot--batt" cx="' + cx.toFixed(1) + '" cy="' + y(res.battery.annualCost).toFixed(1) + '" r="4.5"/>');
      svg.push('<circle class="chart-dot chart-dot--gen" cx="' + cx.toFixed(1) + '" cy="' + y(res.generator.annualCost).toFixed(1) + '" r="4.5"/>');
    }

    for (var m = 0; m <= maxHours; m += 12) {
      var xx = x(m);
      var anchor = m === 0 ? "start" : (m + 12 > maxHours ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + xx.toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' + (m === 0 ? "0" : m + " h") + "</text>");
    }
    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Annual cost at your appliance load, battery size and generator, across 0 to " + maxHours +
        " outage hours a year. The vertical line marks your " + number(res.annualHours, 0) +
        " hours; the dashed line is where the battery becomes the cheaper option.";
    }
  }

  /* ------------------------------------------------------------------ */
  /* reset + copy                                                        */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  var APPLIANCE_DEFAULTS = {
    "ap-fridge": [true, 150], "ap-furnace": [true, 400], "ap-lights": [true, 90],
    "ap-network": [true, 20], "ap-devices": [true, 60], "ap-sump": [false, 800],
    "ap-well": [false, 1000], "ap-medical": [false, 250], "ap-garage": [false, 400],
    "ap-microwave": [false, 1000], "ap-coffee": [false, 900], "ap-tv": [false, 120],
    "ap-washer": [false, 500], "ap-heater": [false, 1500], "ap-ac": [false, 1200],
    "ap-ev": [false, 7200]
  };

  function resetAll() {
    state.currency = D.currency;
    Object.keys(APPLIANCE_DEFAULTS).forEach(function (id) {
      var box = $(id);
      var watts = $(id + "-w");
      if (box) box.checked = APPLIANCE_DEFAULTS[id][0];
      if (watts) watts.value = APPLIANCE_DEFAULTS[id][1];
    });
    setValue("extraWatts", D.extraWatts);
    setValue("surgePct", D.surgePct);
    setValue("hoursPerOutage", D.hoursPerOutage);
    setValue("outagesPerYear", D.outagesPerYear);
    setValue("dodPct", D.dodPct);
    setValue("efficiencyPct", D.efficiencyPct);
    setValue("batteryCostPerKWh", D.batteryCostPerKWh);
    setValue("batteryCycles", D.batteryCycles);
    setValue("electricityPrice", D.electricityPrice);
    setValue("genPrice", D.genPrice);
    setValue("genInstall", D.genInstall);
    setValue("galPerHour", D.galPerHour);
    setValue("fuelPrice", D.fuelPrice);
    setValue("maintPerYear", D.maintPerYear);
    setValue("genLifeHours", D.genLifeHours);
    setValue("genRatedKW", D.genRatedKW);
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
    lines.push("Backup power — battery vs gas generator");
    lines.push("Essentials: " + number(res.runningW, 0) + " W running, " + number(res.surgeW, 0) + " W surge");
    lines.push("Outages: " + number(res.hoursPerOutage, 1) + " h each, " + number(res.outagesPerYear, 0) +
      " a year = " + number(res.annualHours, 0) + " hours");
    lines.push("Battery: " + number(res.battery.installedKWh, 1) + " kWh installed, " +
      money(res.battery.capital) + ", " + money(res.battery.annualCost) + " a year");
    lines.push("Generator: " + money(res.generator.capital) + " installed, " +
      money(res.generator.annualCost) + " a year");
    lines.push("Cheaper: " + (res.cheaper === "battery" ? "battery" : "gas generator") + " by " +
      money(res.annualGap) + " a year");
    if (res.breakEvenHours) lines.push("Break-even at about " + res.breakEvenHours + " outage hours a year");
    lines.push("Estimates only — not electrical or safety advice.");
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
