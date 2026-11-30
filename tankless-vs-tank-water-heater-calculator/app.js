/*!
 * Tankless vs. Tank Water Heater — UI layer
 * Reads the form, calls HeaterCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.HeaterCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };

  /* Per-fuel defaults: the rate and the two efficiencies that go with it.
     Switching fuel restores these unless the user has changed the value. */
  var FUEL = {
    gas: { rate: D.gasRate, unit: "/ therm", label: "Gas price", hint: "All-in delivered gas price from a winter bill: supply plus delivery charges.", tank: D.tank.efficiency, tankless: D.tankless.efficiency },
    electric: { rate: D.elecRate, unit: "/ kWh", label: "Electricity price", hint: "Your all-in residential rate from a real bill.", tank: 0.95, tankless: 0.99 }
  };

  var state = { currency: D.currency, fuel: D.fuelType, rate: D.gasRate };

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
      horizonYears: parseInt($("horizonYears").value, 10) || 15,
      household: num("household"),
      gallonsPerDay: num("gallonsPerDay"),
      incomingTempF: num("incomingTemp"),
      targetTempF: num("targetTemp"),
      fuelType: state.fuel,
      energyRate: num("energyRate"),
      gasRate: state.fuel === "gas" ? num("energyRate") : D.gasRate,
      elecRate: state.fuel === "electric" ? num("energyRate") : D.elecRate,
      escalationPct: num("escalation"),
      tank: {
        price: num("tankPrice"),
        lifespan: num("tankLifespan"),
        efficiency: num("tankEfficiency"),
        maintenance: num("tankMaintenance")
      },
      tankless: {
        price: num("tanklessPrice"),
        lifespan: num("tanklessLifespan"),
        efficiency: num("tanklessEfficiency"),
        maintenance: num("tanklessMaintenance")
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function unitLabel(fuelType) {
    return fuelType === "electric" ? "kWh" : "therms";
  }

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    var tank = res.tank;
    var less = res.tankless;
    var units = unitLabel(res.fuelType);

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.cheaper === "tie") {
      $("verdictLabel").textContent = "A dead heat over " + res.horizonYears + " years";
      $("verdictValue").textContent = "same total";
      $("verdictSub").textContent = money(tank.total) + " either way at these prices.";
    } else {
      $("verdictLabel").textContent = "Cheaper over " + res.horizonYears + " years: " +
        (res.cheaper === "tank" ? "the storage tank" : "the tankless unit");
      $("verdictValue").textContent = money(Math.abs(res.difference)) + " less";
      $("verdictSub").textContent = "Tank " + money(tank.total) + " against tankless " + money(less.total) +
        " — energy of " + money(tank.energyYear1) + " and " + money(less.energyYear1) + " a year.";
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
    $("statTankTotal").textContent = money(tank.total);
    $("statTankTotalSub").textContent = money(tank.perYear) + " a year over " + res.horizonYears + " years";
    $("statTanklessTotal").textContent = money(less.total);
    $("statTanklessTotalSub").textContent = money(less.perYear) + " a year over " + res.horizonYears + " years";

    $("statSaving").textContent = money(res.annualEnergySaving);
    $("statSavingSub").textContent = number(tank.fuelPerYear, 0) + " → " + number(less.fuelPerYear, 0) + " " + units +
      " a year (before descaling)";

    if (res.paybackYears === null) {
      $("statPayback").textContent = "never";
      $("statPaybackSub").textContent = res.annualSaving <= 0
        ? "the tankless costs " + money(Math.abs(res.annualSaving)) + " a year more once upkeep is counted"
        : "the saving never repays the " + money(res.upfrontPremium) + " premium";
    } else if (res.paybackYears === 0) {
      $("statPayback").textContent = "nothing to pay back";
      $("statPaybackSub").textContent = "the tankless costs no more to install";
    } else {
      $("statPayback").textContent = number(res.paybackYears, 1) + " years";
      $("statPaybackSub").textContent = "to repay the " + money(res.upfrontPremium) + " tankless premium";
    }

    $("statTen").textContent = money(res.tenYear.tank) + " / " + money(res.tenYear.tankless);
    $("statTenSub").textContent = res.tenYear.cheaper === "tank" ? "the tank is ahead by " + money(Math.abs(res.tenYear.difference))
      : (res.tenYear.cheaper === "tankless" ? "the tankless is ahead by " + money(Math.abs(res.tenYear.difference))
        : "the same");
    $("statFifteen").textContent = money(res.fifteenYear.tank) + " / " + money(res.fifteenYear.tankless);
    $("statFifteenSub").textContent = res.fifteenYear.cheaper === "tank" ? "the tank is ahead by " + money(Math.abs(res.fifteenYear.difference))
      : (res.fifteenYear.cheaper === "tankless" ? "the tankless is ahead by " + money(Math.abs(res.fifteenYear.difference))
        : "the same");

    $("statEnergy").textContent = money(tank.energyYear1) + " / " + money(less.energyYear1);
    $("statEnergySub").textContent = number(tank.fuelPerYear, 0) + " / " + number(less.fuelPerYear, 0) + " " + units +
      " at " + money(res.energyRate, 2) + " per " + (res.fuelType === "electric" ? "kWh" : "therm");
    $("statGpm").textContent = number(res.peakGpm, 1) + " GPM";
    $("statGpmSub").textContent = number(Math.round(res.requiredBtuh)) + " BTU/h" +
      (res.fuelType === "electric" ? " · " + number(res.requiredKw, 1) + " kW" : " at the peak");

    /* ----- comparison table ----- */
    var rows = [
      { key: "tank", label: "Storage tank", o: tank },
      { key: "tankless", label: "Tankless", o: less }
    ];
    $("compareBody").innerHTML = rows.map(function (r) {
      var isBest = r.key === res.cheaper;
      var unitsNote = r.o.units > 1 ? r.o.units + " × " + money(r.o.price) : money(r.o.price);
      return "<tr class=\"" + (isBest ? "is-best" : "") + "\">" +
        "<th scope=\"row\">" + escapeHtml(r.label) +
        (isBest ? ' <span class="best-tag">cheaper</span>' : "") + "</th>" +
        "<td>" + unitsNote + "</td>" +
        "<td>" + money(r.o.energyYear1) + "</td>" +
        "<td>" + money(r.o.maintenancePerYear) + "</td>" +
        "<td><strong>" + money(r.o.total) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailDemand").textContent = number(res.gallonsPerDay, 0) + " gallons a day · " +
      number(res.annualMmbTU, 2) + " MMBtu a year";
    $("detailDelta").textContent = number(res.incomingTempF, 0) + " °F → " + number(res.targetTempF, 0) +
      " °F · ΔT " + number(res.deltaT, 0) + " °F · " + number(res.btuPerGallon, 0) + " BTU a gallon";
    $("detailFuel").textContent = number(tank.fuelPerYear, 0) + " / " + number(less.fuelPerYear, 0) + " " + units +
      " a year (tank / tankless)";
    $("detailEfficiency").textContent = "tank " + number(tank.efficiency, 2) + " · tankless " + number(less.efficiency, 2) + " UEF";
    $("detailLifespan").textContent = tank.lifespan + " yr → " + tank.units + " unit" + (tank.units === 1 ? "" : "s") +
      " · " + less.lifespan + " yr → " + less.units + " unit" + (less.units === 1 ? "" : "s");
    $("detailTotals").textContent = money(res.tenYear.tank) + " / " + money(res.tenYear.tankless) + " at 10 years · " +
      money(res.fifteenYear.tank) + " / " + money(res.fifteenYear.tankless) + " at 15";

    /* ----- payback note ----- */
    var note = $("paybackNote");
    note.hidden = false;
    if (res.paybackYears === null) {
      if (res.annualSaving <= 0) {
        note.textContent = "The tankless unit costs " + money(Math.abs(res.annualSaving)) +
          " a year more to run than the tank once its descaling is counted, so the " +
          money(Math.abs(res.upfrontPremium)) + " premium is never recovered. It would need to save " +
          money(Math.max(0, res.requiredSaving)) + " a year in energy to tie the " + res.horizonYears +
          "-year totals; the energy saving at these numbers is " + money(res.annualEnergySaving) + ".";
      } else {
        note.textContent = "The tankless unit saves " + money(res.annualSaving) + " a year, but that never " +
          "pays back the " + money(res.upfrontPremium) + " it costs more to install. It would need to save " +
          money(Math.max(0, res.requiredSaving)) + " a year to tie the " + res.horizonYears + "-year totals.";
      }
    } else if (res.paybackYears === 0) {
      note.textContent = "There is no tankless premium to repay here: it costs " + money(Math.abs(res.upfrontPremium)) +
        " less to install than the tank" + (res.upfrontPremium < 0 ? "" : "") + ". Whether it wins depends on " +
        "the running costs shown above.";
    } else {
      note.textContent = "The tankless unit repays its " + money(res.upfrontPremium) + " premium in about " +
        number(res.paybackYears, 1) + " years, and it is " + money(Math.abs(res.difference)) + " " +
        (res.difference < 0 ? "ahead" : "behind") + " over " + res.horizonYears + " years.";
    }

    /* ----- the sizing paragraph in the prose section ----- */
    var sizing = $("sizingNote");
    if (sizing) {
      sizing.textContent = "For your numbers: " + number(res.peakGpm, 1) + " GPM through a " + number(res.deltaT, 0) +
        " °F rise needs " + number(Math.round(res.requiredBtuh)) + " BTU/h, which is " + number(res.requiredKw, 1) +
        " kW of electricity. A typical 199,000 BTU/h gas tankless unit delivers about " + number(res.maxGpmGas, 1) +
        " GPM at this rise; a 24 kW electric unit about " + number(res.maxGpmElectric, 1) + " GPM.";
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

    var values = [];
    data.forEach(function (p) { values.push(p.tank, p.tankless); });
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV || 1;
    maxV += span * 0.08;
    minV = Math.max(0, minV - span * 0.08);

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
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cumulative cost over ' +
      yearsTotal + " years: storage tank " + escapeHtml(money(res.tank.total)) + ", tankless " +
      escapeHtml(money(res.tankless.total)) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + "</text>");
    });

    if (res.paybackYears !== null && res.paybackYears > 0 && res.paybackYears <= yearsTotal) {
      svg.push('<line class="payback-marker" x1="' + x(res.paybackYears).toFixed(1) + '" y1="' + (pad.t + 6) +
        '" x2="' + x(res.paybackYears).toFixed(1) + '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (x(res.paybackYears) + 6).toFixed(1) + '" y="' + (pad.t + 18) +
        '" text-anchor="start">payback</text>');
    }

    svg.push('<path class="chart-line chart-line--tank" d="' + path("tank") + '"/>');
    svg.push('<path class="chart-line chart-line--tankless" d="' + path("tankless") + '"/>');

    var last = data[data.length - 1];
    svg.push('<circle class="chart-dot chart-dot--tank" cx="' + x(last.year).toFixed(1) + '" cy="' + y(last.tank) + '" r="4"/>');
    svg.push('<circle class="chart-dot chart-dot--tankless" cx="' + x(last.year).toFixed(1) + '" cy="' + y(last.tankless) + '" r="4"/>');

    var xStep = yearsTotal <= 12 ? 2 : 5;
    for (var yr = 0; yr <= yearsTotal; yr += xStep) {
      var anchor = yr === 0 ? "start" : (yr + xStep > yearsTotal ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' +
        (yr === 0 ? "Install" : yr + " yr") + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "After " + yearsTotal + " years: storage tank " + money(res.tank.total) +
        ", tankless " + money(res.tankless.total) + " — " +
        (res.cheaper === "tank" ? "the tank is " + money(Math.abs(res.difference)) + " ahead."
          : res.cheaper === "tankless" ? "the tankless is " + money(Math.abs(res.difference)) + " ahead."
            : "the two are level.");
    }
  }

  /* ------------------------------------------------------------------ */
  /* fuel type, currency, reset, copy                                    */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function applyFuelLabels(fuelType) {
    var cfg = FUEL[fuelType];
    if ($("energyRateLabel")) $("energyRateLabel").textContent = cfg.label;
    if ($("energyUnit")) $("energyUnit").textContent = cfg.unit;
    if ($("energyHint")) $("energyHint").textContent = cfg.hint;
  }

  function switchFuel(next) {
    if (next !== "gas" && next !== "electric") return;
    var prev = state.fuel;
    if (next === prev) return;

    state.rate = num("energyRate", state.rate);
    var carried = num("energyRate", state.rate);
    var wasDefault = Math.abs(carried - FUEL[prev].rate) < 1e-9;

    state.fuel = next;
    applyFuelLabels(next);
    setValue("energyRate", wasDefault ? FUEL[next].rate : carried);

    // efficiencies follow the fuel unless the user has entered their own
    if (Math.abs(num("tankEfficiency") - FUEL[prev].tank) < 1e-9) setValue("tankEfficiency", FUEL[next].tank);
    if (Math.abs(num("tanklessEfficiency") - FUEL[prev].tankless) < 1e-9) setValue("tanklessEfficiency", FUEL[next].tankless);

    paint();
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
  }

  function resetAll() {
    state.currency = D.currency;
    state.fuel = D.fuelType;
    setValue("household", D.household);
    setValue("gallonsPerDay", D.gallonsPerDay);
    setValue("incomingTemp", D.incomingTempF);
    setValue("targetTemp", D.targetTempF);
    setValue("horizonYears", String(D.horizonYears));
    setValue("fuelType", D.fuelType);
    applyFuelLabels(D.fuelType);
    setValue("energyRate", D.gasRate);
    setValue("escalation", D.escalationPct);
    setValue("tankPrice", D.tank.price);
    setValue("tankLifespan", D.tank.lifespan);
    setValue("tankEfficiency", D.tank.efficiency);
    setValue("tankMaintenance", D.tank.maintenance);
    setValue("tanklessPrice", D.tankless.price);
    setValue("tanklessLifespan", D.tankless.lifespan);
    setValue("tanklessEfficiency", D.tankless.efficiency);
    setValue("tanklessMaintenance", D.tankless.maintenance);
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
    var units = unitLabel(res.fuelType);
    var lines = [];
    lines.push("Tankless vs tank water heater — " + number(res.gallonsPerDay, 0) + " gal/day, ΔT " +
      number(res.deltaT, 0) + " °F, " + res.fuelType);
    lines.push("Energy: " + number(res.annualMmbTU, 2) + " MMBtu a year");
    lines.push("Storage tank: " + money(res.tank.total) + " over " + res.horizonYears + " years — " +
      money(res.tank.price) + " installed, " + number(res.tank.fuelPerYear, 0) + " " + units + "/yr, " +
      money(res.tank.maintenancePerYear) + "/yr upkeep");
    lines.push("Tankless: " + money(res.tankless.total) + " over " + res.horizonYears + " years — " +
      money(res.tankless.price) + " installed, " + number(res.tankless.fuelPerYear, 0) + " " + units + "/yr, " +
      money(res.tankless.maintenancePerYear) + "/yr upkeep");
    lines.push("10-year: " + money(res.tenYear.tank) + " tank vs " + money(res.tenYear.tankless) + " tankless");
    lines.push("15-year: " + money(res.fifteenYear.tank) + " tank vs " + money(res.fifteenYear.tankless) + " tankless");
    lines.push("Payback: " + (res.paybackYears === null ? "never at these prices"
      : (res.paybackYears === 0 ? "nothing to pay back" : number(res.paybackYears, 1) + " years")));
    lines.push("Peak flow needed: " + number(res.peakGpm, 1) + " GPM (" + number(Math.round(res.requiredBtuh)) +
      " BTU/h, " + number(res.requiredKw, 1) + " kW)");
    lines.push("Estimate only — Water Heater Math");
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

    $("fuelType").addEventListener("change", function () { switchFuel(this.value); });
    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });
    $("resetBtn").addEventListener("click", resetAll);
    $("copyBtn").addEventListener("click", copySummary);

    state.fuel = $("fuelType").value === "electric" ? "electric" : "gas";
    applyFuelLabels(state.fuel);
    syncCurrency();
    paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
