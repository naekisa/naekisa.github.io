/*!
 * EV vs. Hybrid vs. Gas — UI layer
 * Reads the form, calls TcoCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.TcoCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = { currency: D.currency };
  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };
  var LABELS = { ev: "the electric car", hybrid: "the hybrid", gas: "the gas car" };
  var SHORT = { ev: "Electric car", hybrid: "Hybrid", gas: "Gas car" };
  var PLAIN = { ev: "electric car", hybrid: "hybrid", gas: "gas car" };
  var KEYS = ["ev", "hybrid", "gas"];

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

  function cents(value) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    return number(value * 100, 1) + "¢";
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
      annualMiles: num("annualMiles"),
      horizonYears: parseInt($("horizonYears").value, 10) || 5,
      electricityRate: num("elecRate"),
      gasPrice: num("gasPrice"),
      elecEscalationPct: num("elecEscalation"),
      gasEscalationPct: num("gasEscalation"),
      ev: {
        price: num("evPrice"),
        efficiency: num("evEfficiency"),
        chargingLossPct: num("evLoss"),
        ownership: num("evOwnership"),
        depreciationPct: num("evDepreciation")
      },
      hybrid: {
        price: num("hyPrice"),
        mpg: num("hyMpg"),
        ownership: num("hyOwnership"),
        depreciationPct: num("hyDepreciation")
      },
      gas: {
        price: num("gaPrice"),
        mpg: num("gaMpg"),
        ownership: num("gaOwnership"),
        depreciationPct: num("gaDepreciation")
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

    var ev = res.ev;
    var hy = res.hybrid;
    var ga = res.gas;

    /* ----- verdict ----- */
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.cheapest === "tie") {
      $("verdictLabel").textContent = "A dead heat over " + res.horizonYears + " years";
      $("verdictValue").textContent = "within " + money(res.margin);
      $("verdictSub").textContent = "Totals: electric " + money(ev.total) + ", hybrid " +
        money(hy.total) + ", gas " + money(ga.total) + " — too close to call at these prices.";
    } else {
      $("verdictLabel").textContent = "Cheapest over " + res.horizonYears + " years: " +
        PLAIN[res.cheapest];
      $("verdictValue").textContent = money(res.margin) + " ahead";
      $("verdictSub").textContent = "Totals: electric " + money(ev.total) + ", hybrid " +
        money(hy.total) + ", gas " + money(ga.total) + " — the runner-up is " + money(res.margin) + " behind.";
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
    $("statEvTotal").textContent = money(ev.total);
    $("statEvTotalSub").textContent = money(ev.perYear) + " a year, " + cents(ev.costPerMile) + " a mile to run";
    $("statHyTotal").textContent = money(hy.total);
    $("statHyTotalSub").textContent = money(hy.perYear) + " a year, " + cents(hy.costPerMile) + " a mile to run";
    $("statGasTotal").textContent = money(ga.total);
    $("statGasTotalSub").textContent = money(ga.perYear) + " a year, " + cents(ga.costPerMile) + " a mile to run";

    var bestKey = res.cheapest === "tie" ? "ev" : res.cheapest;
    var best = res[bestKey];
    $("statBest").textContent = res.cheapest === "tie" ? "too close" : PLAIN[res.cheapest];
    $("statBestSub").textContent = res.cheapest === "tie"
      ? "within " + money(res.margin) + " of each other"
      : money(res.margin) + " ahead of the next cheapest";
    $("statPerMile").textContent = cents(best.perMile) + " / mi";
    $("statPerMileSub").textContent = "all in, over " + number(res.totalMiles) + " miles";

    if (res.breakEvenGas === null) {
      $("statBreakeven").textContent = "none at any mileage";
      $("statBreakevenSub").textContent = "the EV's energy is not cheaper per mile than the gas car's";
    } else if (res.breakEvenGas.annualMiles <= 0) {
      $("statBreakeven").textContent = "already cheaper";
      $("statBreakevenSub").textContent = "the EV costs no more even before any miles are driven";
    } else {
      $("statBreakeven").textContent = number(res.breakEvenGas.annualMiles) + " mi / yr";
      $("statBreakevenSub").textContent = "above this the EV beats the gas car; you entered " +
        number(res.annualMiles) + " mi / yr";
    }

    $("statEnergy").textContent = money(ga.energyYear1) + " / " + money(hy.energyYear1) + " / " + money(ev.energyYear1);
    $("statEnergySub").textContent = "year one, at " + number(res.annualMiles) + " miles";
    $("statResale").textContent = money(ev.resaleValue);
    $("statResaleSub").textContent = percent(ev.resalePct, 0) + " of " + money(ev.price) + " after " +
      res.horizonYears + " years";

    /* ----- comparison table ----- */
    $("compareBody").innerHTML = KEYS.map(function (key) {
      var v = res[key];
      var isBest = key === bestKey && res.cheapest !== "tie";
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        "<th scope=\"row\">" + SHORT[key] +
        (isBest ? ' <span class="best-tag">cheapest</span>' : "") + "</th>" +
        "<td>" + money(v.depreciationCost) + "</td>" +
        "<td>" + money(v.energyTotal) + "</td>" +
        "<td>" + money(v.ownershipPerYear) + "</td>" +
        "<td><strong>" + money(v.total) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailDriving").textContent = number(res.annualMiles) + " miles a year for " + res.horizonYears +
      " years · " + number(res.totalMiles) + " miles in total";
    $("detailPrices").textContent = money(res.electricityRate, 2) + " /kWh and " + money(res.gasPrice, 2) +
      " /gal, rising " + percent(res.elecEscalationPct, 1) + " and " + percent(res.gasEscalationPct, 1) + " a year";
    $("detailCostPerMile").textContent = "electric " + cents(ev.costPerMile) + " · hybrid " + cents(hy.costPerMile) +
      " · gas " + cents(ga.costPerMile);
    $("detailResale").textContent = money(ev.resaleValue) + " / " + money(hy.resaleValue) + " / " + money(ga.resaleValue);
    $("detailFixed").textContent = money(ev.fixedTotal) + " / " + money(hy.fixedTotal) + " / " + money(ga.fixedTotal);
    $("detailTotals").textContent = money(ev.total) + " / " + money(hy.total) + " / " + money(ga.total);

    /* ----- break-even note ----- */
    var note = $("breakEvenNote");
    note.hidden = false;
    if (res.breakEvenGas === null) {
      note.textContent = "The electric car's energy is not cheaper per mile than the gas car's, so it never " +
        "catches up however far you drive. Raise the gas price, lower the electricity price, or improve the " +
        "EV's mi/kWh to change that.";
    } else if (res.breakEvenGas.annualMiles <= 0) {
      note.textContent = "The electric car is cheaper before a single mile is driven: its value lost plus upkeep " +
        "is already below the gas car's, and every mile widens the gap.";
    } else {
      note.textContent = "The electric car overtakes the gas car at about " + number(res.breakEvenGas.annualMiles) +
        " miles a year (" + number(res.breakEvenGas.totalMiles) + " over " + res.horizonYears + " years). " +
        (res.breakEvenHybrid === null
          ? "It never overtakes the hybrid at these prices."
          : "It overtakes the hybrid at about " + number(res.breakEvenHybrid.annualMiles) + " miles a year.");
    }

    renderChart(res);
    renderMileage(res);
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
    data.forEach(function (p) { values.push(p.ev, p.hybrid, p.gas); });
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
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cost incurred after ' +
      yearsTotal + ' years: electric ' + escapeHtml(money(res.ev.total)) + ", hybrid " +
      escapeHtml(money(res.hybrid.total)) + ", gas " + escapeHtml(money(res.gas.total)) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + "</text>");
    });

    KEYS.forEach(function (key) {
      svg.push('<path class="chart-line chart-line--' + key + '" d="' + path(key) + '"/>');
    });

    var last = data[data.length - 1];
    KEYS.forEach(function (key) {
      svg.push('<circle class="chart-dot chart-dot--' + key + '" cx="' + x(last.year).toFixed(1) +
        '" cy="' + y(last[key]).toFixed(1) + '" r="4"/>');
    });

    var xStep = yearsTotal <= 5 ? 1 : (yearsTotal <= 7 ? 1 : 2);
    for (var yr = 0; yr <= yearsTotal; yr += xStep) {
      var anchor = yr === 0 ? "start" : (yr + xStep > yearsTotal ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (yr === 0 ? "Buy" : yr + " yr") + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "After " + yearsTotal + " years: electric " + money(res.ev.total) + ", hybrid " +
        money(res.hybrid.total) + ", gas " + money(res.gas.total) + ". The cheapest is " +
        LABELS[res.cheapest === "tie" ? "ev" : res.cheapest] +
        (res.cheapest === "tie" ? ", by a margin too small to call." : ", " + money(res.margin) + " ahead.");
    }
  }

  /* ------------------------------------------------------------------ */
  /* mileage sensitivity table                                           */
  /* ------------------------------------------------------------------ */

  function renderMileage(res) {
    var body = $("mileageBody");
    if (!body) return;

    body.innerHTML = res.mileageTable.map(function (row) {
      function cell(key) {
        var isBest = row.best === key;
        return "<td" + (isBest ? ' class="is-best-cell"' : "") + ">" +
          (isBest ? "<strong>" : "") + money(row[key]) + (isBest ? "</strong>" : "") + "</td>";
      }
      var isCurrent = Math.abs(row.annualMiles - res.annualMiles) < 1;
      return "<tr" + (isCurrent ? ' class="is-current"' : "") + '><th scope="row">' + number(row.annualMiles) +
        (isCurrent ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        cell("ev") + cell("hybrid") + cell("gas") + "</tr>";
    }).join("");

    var note = $("mileageNote");
    if (note) {
      if (res.breakEvenGas === null) {
        note.textContent = "At every mileage here the electric car stays behind the gas car, because its energy " +
          "is not cheaper per mile at these prices.";
      } else if (res.breakEvenGas.annualMiles <= 0) {
        note.textContent = "The electric car is cheapest at every mileage in the table.";
      } else {
        note.textContent = "The electric car takes the lead at about " + number(res.breakEvenGas.annualMiles) +
          " miles a year against the gas car. You entered " + number(res.annualMiles) + ".";
      }
    }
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
    setValue("annualMiles", D.annualMiles);
    setValue("horizonYears", String(D.horizonYears));
    setValue("elecRate", D.electricityRate);
    setValue("gasPrice", D.gasPrice);
    setValue("elecEscalation", D.elecEscalationPct);
    setValue("gasEscalation", D.gasEscalationPct);
    setValue("evPrice", D.ev.price);
    setValue("evEfficiency", D.ev.efficiency);
    setValue("evLoss", D.ev.chargingLossPct);
    setValue("evOwnership", D.ev.ownership);
    setValue("evDepreciation", D.ev.depreciationPct);
    setValue("hyPrice", D.hybrid.price);
    setValue("hyMpg", D.hybrid.mpg);
    setValue("hyOwnership", D.hybrid.ownership);
    setValue("hyDepreciation", D.hybrid.depreciationPct);
    setValue("gaPrice", D.gas.price);
    setValue("gaMpg", D.gas.mpg);
    setValue("gaOwnership", D.gas.ownership);
    setValue("gaDepreciation", D.gas.depreciationPct);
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
    lines.push("Three cars, " + number(res.annualMiles) + " miles a year for " + res.horizonYears +
      " years (" + number(res.totalMiles) + " miles)");
    lines.push("Electric: " + money(res.ev.total) + " total — value lost " + money(res.ev.depreciationCost) +
      ", energy " + money(res.ev.energyTotal) + ", upkeep " + money(res.ev.ownershipTotal));
    lines.push("Hybrid: " + money(res.hybrid.total) + " total — value lost " + money(res.hybrid.depreciationCost) +
      ", fuel " + money(res.hybrid.energyTotal) + ", upkeep " + money(res.hybrid.ownershipTotal));
    lines.push("Gas: " + money(res.gas.total) + " total — value lost " + money(res.gas.depreciationCost) +
      ", fuel " + money(res.gas.energyTotal) + ", upkeep " + money(res.gas.ownershipTotal));
    lines.push("Cheapest: " + (res.cheapest === "tie" ? "a tie" : LABELS[res.cheapest]) +
      " by " + money(res.margin));
    lines.push("Energy per mile: electric " + cents(res.ev.costPerMile) + ", hybrid " + cents(res.hybrid.costPerMile) +
      ", gas " + cents(res.gas.costPerMile));
    lines.push("Break-even mileage, EV vs gas: " + (res.breakEvenGas === null
      ? "none at these prices"
      : number(res.breakEvenGas.annualMiles) + " miles a year"));
    lines.push("Estimate only — Car TCO Math");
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
