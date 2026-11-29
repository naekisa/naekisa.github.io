/*!
 * Solar + Home Battery Payback — UI layer
 * Reads the form, calls SolarCalc.compute(), and paints the estimate.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.SolarCalc;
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
    return number(value, digits === undefined ? 1 : digits) + "%";
  }

  function years(value) {
    if (value === null || value === undefined || !isFinite(value)) return "not within the horizon";
    if (value > 40) return "beyond 40 years";
    return number(value, 1) + " years";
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
      systemKw: num("systemKw"),
      yieldPerKw: num("yieldPerKw", 1400),
      degradationPct: num("degradationPct"),
      installCost: num("installCost"),
      incentivePct: num("incentivePct"),
      monthlyBill: num("monthlyBill"),
      monthlyKwh: num("monthlyKwh"),
      escalationPct: num("escalationPct"),
      selfConsumptionPct: num("selfConsumptionPct", 60),
      exportRate: num("exportRate"),
      maintenancePerYear: num("maintenance"),
      horizonYears: parseInt($("horizonYears").value, 10) || 25,
      battery: {
        enabled: $("batteryEnabled").checked,
        cost: num("batteryCost"),
        capacityKwh: num("batteryCapacity"),
        efficiencyPct: num("batteryEfficiency", 90),
        selfConsumptionPct: num("batterySelf", 85)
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

    var solar = res.solarOnly;
    var battery = res.withBattery;
    var shown = battery.enabled ? battery : solar;
    var typed = battery.enabled ? battery.year1 : solar.year1;

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.monthlyKwh <= 0 || res.systemKw <= 0) {
      $("verdictLabel").textContent = "Payback";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "Enter your system size and electricity use to see the payback.";
    } else {
      $("verdictLabel").textContent = battery.enabled
        ? "Payback with solar + battery"
        : "Payback with solar only";
      $("verdictValue").textContent = shown.paybackYears === null
        ? "over " + res.horizonYears + " yrs"
        : years(shown.paybackYears);
      $("verdictSub").textContent =
        money(shown.netCost) + " net cost after incentives, saving " + money(typed.savings) +
        " in year one — about " + percent(typed.offsetPct) + " of your electricity bill.";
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
    $("statNetCost").textContent = money(shown.netCost);
    $("statNetCostSub").textContent = battery.enabled
      ? money(solar.netCost) + " system + " + money(battery.batteryNetCost) + " battery"
      : money(res.installCost) + " less " + percent(res.incentivePct, 0) + " incentive";
    $("statYear1").textContent = money(typed.savings);
    $("statYear1Sub").textContent = "year one, at " + money(res.rate0, 2) + "/kWh";
    $("statBill").textContent = money(typed.billWith);
    $("statBillSub").textContent = "from " + money(typed.billWithout) + " a year";
    $("statOffset").textContent = percent(typed.offsetPct);
    $("statOffsetSub").textContent = "of the annual electricity bill";
    $("statPayback").textContent = solar.paybackYears === null ? "> " + res.horizonYears + " yr" : years(solar.paybackYears);
    $("statPaybackSub").textContent = "solar only, " + money(solar.netCost) + " net";
    $("statLifetime").textContent = money(shown.lifetimeNet);
    $("statLifetimeSub").textContent = "over " + res.horizonYears + " years, after maintenance";
    $("statBatteryExtra").textContent = battery.enabled ? money(battery.extraSavingsPerYear) : "—";
    $("statBatteryExtraSub").textContent = battery.enabled
      ? "extra saving a year for " + money(battery.batteryNetCost)
      : "battery not included";
    $("statBatteryPayback").textContent = battery.enabled && battery.batteryPaybackYears
      ? years(battery.batteryPaybackYears) : "—";
    $("statBatteryPaybackSub").textContent = battery.enabled
      ? "payback on the battery alone"
      : "tick the battery box to compare";

    /* ----- comparison table ----- */
    var rows = [
      { key: "solar", label: "Solar only", o: solar },
      { key: "battery", label: "Solar + battery", o: battery, off: !battery.enabled }
    ];
    var best = res.betterOption;
    $("compareBody").innerHTML = rows.map(function (r) {
      var isBest = r.key === best && (!r.off);
      return '<tr class="' + (isBest ? "is-best" : "") + (r.off ? " is-off" : "") + '">' +
        '<th scope="row">' + escapeHtml(r.label) +
        (isBest ? ' <span class="best-tag">best</span>' : "") + "</th>" +
        "<td>" + money(r.o.netCost) +
        "<span class=\"opts__sub\">" + money(r.o.year1.savings) + " yr 1</span></td>" +
        "<td>" + (r.o.paybackYears === null ? "—" : years(r.o.paybackYears)) + "</td>" +
        "<td><strong>" + money(r.o.lifetimeNet) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailRate").textContent = money(res.rate0, 3) + " / kWh";
    $("detailProduction").textContent = number(res.annualProduction, 0) + " kWh / year";
    $("detailRatio").textContent = percent(res.productionToUseRatio * 100, 0) + " of annual use";
    $("detailSelf").textContent = number(typed.selfKwh, 0) + " kWh (" + percent(shown.selfSharePct, 0) + ")";
    $("detailExport").textContent = number(typed.exportKwh, 0) + " kWh at " + money(res.exportRate, 2);
    $("detailYear25").textContent = "year 1: " + money(typed.savings) + " → year " + res.horizonYears +
      ": " + money(shown.rows[shown.rows.length - 1].savings);
    $("detailMaintenance").textContent = money(res.maintenancePerYear) + " a year";
    $("detailBattery").textContent = battery.enabled
      ? number(battery.batteryCapacityKwh, 1) + " kWh, " + number(battery.batteryEfficiencyPct, 0) + "% round trip, " +
        number(battery.cyclesPerYear, 0) + " cycles a year"
      : "not included";

    var note = $("batteryNote");
    if (battery.enabled) {
      note.hidden = false;
      note.textContent = res.betterOption === "battery"
        ? "Over " + res.horizonYears + " years the battery pays for itself: it leaves you " +
          money(Math.abs(res.lifetimeDifference)) + " ahead of solar alone, though the battery alone needs " +
          years(battery.batteryPaybackYears) + " to pay back."
        : "Over " + res.horizonYears + " years the battery costs " + money(Math.abs(res.lifetimeDifference)) +
          " more than it saves. It may still be worth it for backup power, which this calculator does not price.";
    } else {
      note.hidden = false;
      note.textContent = "Tick “home battery” to see whether storing the surplus pays back at your export rate.";
    }

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* cumulative cash chart                                               */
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
    var host = $("cashChart");
    if (!host) return;

    var solar = res.solarOnly.series;
    var battery = res.withBattery.series;
    var yearsTotal = res.horizonYears;
    var W = 720, H = 300;
    var pad = { t: 22, r: 22, b: 38, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [0];
    solar.forEach(function (p) { values.push(p.cumulative); });
    battery.forEach(function (p) { values.push(p.cumulative); });
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV || 1;
    maxV += span * 0.08;
    minV -= span * 0.08;

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(year) { return pad.l + (year / yearsTotal) * iw; }
    function y(v) { return pad.t + ((maxV - v) / (maxV - minV)) * ih; }

    function path(series) {
      return series.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.year).toFixed(1) + " " + y(p.cumulative).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cumulative savings net of cost over ' +
      yearsTotal + " years: solar only " + escapeHtml(money(res.solarOnly.lifetimeNet)) +
      (res.withBattery.enabled ? ", with battery " + escapeHtml(money(res.withBattery.lifetimeNet)) : "") + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + "</text>");
    });

    var zeroY = y(0);
    svg.push('<line class="chart-zero" x1="' + pad.l + '" y1="' + zeroY.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + zeroY.toFixed(1) + '"/>');

    svg.push('<path class="chart-line chart-line--solar" d="' + path(solar) + '"/>');
    if (res.withBattery.enabled) {
      svg.push('<path class="chart-line chart-line--battery" d="' + path(battery) + '"/>');
    }

    // payback markers
    var marks = [{ y: res.solarOnly.paybackYears, label: "solar pays back", cls: "solar" }];
    if (res.withBattery.enabled) marks.push({ y: res.withBattery.paybackYears, label: "with battery", cls: "battery" });
    marks.forEach(function (m) {
      if (m.y === null || m.y > yearsTotal) return;
      svg.push('<line class="payback-marker" x1="' + x(m.y).toFixed(1) + '" y1="' + zeroY.toFixed(1) +
        '" x2="' + x(m.y).toFixed(1) + '" y2="' + (pad.t + 6) + '"/>');
    });

    var last = solar[solar.length - 1];
    svg.push('<circle class="chart-dot chart-dot--solar" cx="' + x(last.year).toFixed(1) + '" cy="' + y(last.cumulative).toFixed(1) + '" r="4"/>');
    if (res.withBattery.enabled) {
      var lb = battery[battery.length - 1];
      svg.push('<circle class="chart-dot chart-dot--battery" cx="' + x(lb.year).toFixed(1) + '" cy="' + y(lb.cumulative).toFixed(1) + '" r="4"/>');
    }

    var xStep = yearsTotal <= 12 ? 2 : yearsTotal <= 20 ? 4 : 5;
    for (var yr = 0; yr <= yearsTotal; yr += xStep) {
      var anchor = yr === 0 ? "start" : (yr + xStep > yearsTotal ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' +
        (yr === 0 ? "Start" : yr + " yr") + "</text>");
    }

    svg.push('<text class="chart-end-label" x="' + (pad.l + 6) + '" y="' + (pad.t + 14) + '" text-anchor="start">' +
      escapeHtml(compactMoney(res.solarOnly.lifetimeNet, step)) + "</text>");

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Cumulative savings minus cost and maintenance, starting at minus the net system cost. " +
        "The dashed verticals mark the payback years: " + years(res.solarOnly.paybackYears) +
        (res.withBattery.enabled ? " for solar alone and " + years(res.withBattery.paybackYears) + " with the battery." : ".");
    }
  }

  /* ------------------------------------------------------------------ */
  /* currency, battery panel, reset, copy                                 */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
    var perKwh = document.querySelectorAll(".currency-per-kwh");
    perKwh.forEach(function (el) { el.textContent = symbol; });
  }

  function syncShares() {
    var self = $("selfOut");
    if (self) self.textContent = num("selfConsumptionPct", 60) + "%";
    var bat = $("batterySelfOut");
    if (bat) bat.textContent = num("batterySelf", 85) + "%";
  }

  function syncBattery() {
    var on = $("batteryEnabled").checked;
    var fields = $("batteryFields");
    if (fields) fields.hidden = !on;
  }

  function resetAll() {
    state.currency = D.currency;
    setValue("systemKw", D.systemKw);
    setValue("yieldPerKw", D.yieldPerKw);
    setValue("degradationPct", D.degradationPct);
    setValue("installCost", D.installCost);
    setValue("incentivePct", D.incentivePct);
    setValue("monthlyBill", D.monthlyBill);
    setValue("monthlyKwh", D.monthlyKwh);
    setValue("escalationPct", D.escalationPct);
    setValue("selfConsumptionPct", D.selfConsumptionPct);
    setValue("exportRate", D.exportRate);
    setValue("maintenance", D.maintenancePerYear);
    setValue("horizonYears", String(D.horizonYears));
    setValue("batteryCost", D.battery.cost);
    setValue("batteryCapacity", D.battery.capacityKwh);
    setValue("batteryEfficiency", D.battery.efficiencyPct);
    setValue("batterySelf", D.battery.selfConsumptionPct);
    $("batteryEnabled").checked = D.battery.enabled;
    setValue("currency", D.currency);
    syncCurrency();
    syncShares();
    syncBattery();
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
    var shown = res.withBattery.enabled ? res.withBattery : res.solarOnly;
    var typed = res.withBattery.enabled ? res.withBattery.year1 : res.solarOnly.year1;
    var lines = [];
    lines.push("Solar payback — " + res.systemKw + " kW system, " + money(res.installCost) + " before incentives");
    lines.push("Electricity: " + money(res.rate0, 3) + "/kWh, " + number(res.annualKwh, 0) + " kWh a year");
    lines.push("Production: " + number(res.annualProduction, 0) + " kWh a year");
    lines.push("Net cost after incentives: " + money(shown.netCost) + (res.withBattery.enabled ? " (with battery)" : ""));
    lines.push("Year-one saving: " + money(typed.savings) + ", " + percent(typed.offsetPct) + " of the bill");
    lines.push("Payback: " + years(shown.paybackYears));
    lines.push("Net over " + res.horizonYears + " years: " + money(shown.lifetimeNet));
    lines.push("Estimates only — Solar Payback Math");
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

    $("batteryEnabled").addEventListener("change", function () { syncBattery(); paint(); });
    $("selfConsumptionPct").addEventListener("input", syncShares);
    $("batterySelf").addEventListener("input", syncShares);
    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });
    $("resetBtn").addEventListener("click", resetAll);
    $("copyBtn").addEventListener("click", copySummary);

    syncCurrency();
    syncShares();
    syncBattery();
    paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
