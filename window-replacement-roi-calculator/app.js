/*!
 * Window Replacement Payback — UI layer
 * Reads the form, calls WindowRoiCalc.compute(), and paints the result.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.WindowRoiCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var SQFT_TO_SQM = 0.09290304;
  var DD_F_TO_C = 5 / 9;
  var BTUSQFT_TO_KWHM2 = 0.00315459;

  var state = {
    currency: D.currency,
    units: "us",
    afue: D.afue,
    hspf2: D.hspf2,
    /* the US-unit figures behind the display, so a switch to metric and back
       returns the same numbers instead of a rounded copy of a rounded copy */
    us: {
      areaPerWindow: D.areaPerWindow,
      hdd: D.hdd,
      cdd: D.cdd,
      solarFactor: D.solarFactor
    }
  };

  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };

  var GLAZING_OLD = {
    single_clear: { u: 1.10, shgc: 0.76 },
    single_storm: { u: 0.50, shgc: 0.70 },
    double_alu: { u: 0.49, shgc: 0.60 },
    double_wood: { u: 0.45, shgc: 0.55 },
    double_lowe: { u: 0.35, shgc: 0.30 }
  };

  var GLAZING_NEW = {
    double_lowe_argon: { u: 0.28, shgc: 0.25 },
    double_lowe_krypton: { u: 0.22, shgc: 0.24 },
    triple_argon: { u: 0.18, shgc: 0.22 },
    triple_krypton: { u: 0.15, shgc: 0.20 }
  };

  var CLIMATES = {
    cold: { hdd: 7900, cdd: 800 },
    mixed: { hdd: 5700, cdd: 1050 },
    marine: { hdd: 4800, cdd: 300 },
    hot: { hdd: 1400, cdd: 4700 },
    mild: { hdd: 2500, cdd: 2200 }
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

  function duration(months) {
    if (months === null || months === undefined || !isFinite(months)) return "—";
    var whole = Math.round(months);
    var years = Math.floor(whole / 12);
    var rest = whole % 12;
    if (years === 0) return rest + (rest === 1 ? " month" : " months");
    if (rest === 0) return years + (years === 1 ? " year" : " years");
    return years + " yr " + rest + " mo";
  }

  function energyUnits(value, unit) {
    if (value === null || !isFinite(value)) return "—";
    return number(value, value < 10 ? 1 : 0) + " " + unit;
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

  function toCanonicalArea(value) {
    return state.units === "metric" ? value / SQFT_TO_SQM : value;
  }

  function toCanonicalDd(value) {
    return state.units === "metric" ? value / DD_F_TO_C : value;
  }

  function toCanonicalSolar(value) {
    return state.units === "metric" ? value / BTUSQFT_TO_KWHM2 : value;
  }

  function parsed(id) {
    var v = parseFloat($(id).value);
    return isFinite(v) ? v : null;
  }

  /* the display carries rounded metric figures; the calculation always uses
     the exact US-unit values the user typed, so switching units cannot move
     the answer by a rounding step */
  function captureField(id) {
    var v = parsed(id);
    if (v === null) return;
    if (id === "areaPerWindow") state.us.areaPerWindow = toCanonicalArea(v);
    else if (id === "hdd") state.us.hdd = toCanonicalDd(v);
    else if (id === "cdd") state.us.cdd = toCanonicalDd(v);
    else if (id === "solarFactor") state.us.solarFactor = toCanonicalSolar(v);
  }

  function readInputs() {
    return {
      windowCount: num("windowCount"),
      areaPerWindow: state.us.areaPerWindow,
      oldU: num("oldU"),
      oldShgc: num("oldShgc"),
      newU: num("newU"),
      newShgc: num("newShgc"),
      hdd: state.us.hdd,
      cdd: state.us.cdd,
      solarFactor: state.us.solarFactor,
      heatFuel: $("heatFuel").value,
      afue: state.afue,
      hspf2: state.hspf2,
      gasPrice: num("gasPrice"),
      propanePrice: num("propanePrice"),
      electricityPrice: num("electricity"),
      seer: num("seer"),
      escalationPct: num("escalation"),
      costPerWindow: num("costPerWindow"),
      basicCostPerWindow: num("basicCost"),
      incentivePct: num("incentivePct"),
      incentiveCap: num("incentiveCap"),
      horizonYears: parseInt($("horizonYears").value, 10) || D.horizonYears
    };
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    var horizon = res.horizonYears;
    var fuel = res.fuel;

    /* ----- verdict ----- */
    var verdictSub;
    if (res.annualSavings <= 0) {
      $("verdictLabel").textContent = "No energy saving to pay anything back";
      $("verdictValue").textContent = "nothing saved";
      verdictSub = "The new glass is not better than the old in the entries above, so there is nothing for the price to earn back.";
    } else if (res.paybackFullMonths === null) {
      $("verdictLabel").textContent = "Energy savings against the full price";
      $("verdictValue").textContent = "beyond 40 years";
      verdictSub = "Spend " + money(res.netCost) + ", save " + money(res.annualSavings) + " a year" +
        (res.paybackPremiumMonths === null ? "." : "; the upgrade premium pays back in " +
          duration(res.paybackPremiumMonths) + ".");
    } else {
      $("verdictLabel").textContent = "Energy savings against the full price";
      $("verdictValue").textContent = duration(res.paybackFullMonths);
      verdictSub = "Spend " + money(res.netCost) + ", save " + money(res.annualSavings) + " a year" +
        (res.paybackPremiumMonths === null
          ? "; the upgrade premium does not pay back inside 40 years."
          : "; replacing windows you would buy anyway, the " + money(res.premiumCost) +
            " premium pays back in " + duration(res.paybackPremiumMonths) + ".");
    }
    $("verdictSub").textContent = verdictSub;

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
    $("statSaving").textContent = money(res.annualSavings);
    $("statSavingSub").textContent = "a year: " + money(res.heatingSaved) + " of heat and " +
      money(res.coolingSaved) + " of cooling";

    $("statCost").textContent = money(res.netCost);
    $("statCostSub").textContent = res.credit > 0
      ? money(res.grossCost) + " installed, less " + money(res.credit) + " of rebate and credit"
      : money(res.grossCost) + " installed, with no rebate or credit applied";

    $("statPayback").textContent = res.paybackFullMonths === null ? "over 40 years" : duration(res.paybackFullMonths);
    $("statPaybackSub").textContent = res.annualSavings > 0
      ? "on the full " + money(res.netCost) + ", with energy prices rising " + percent(res.inputs.escalationPct) + " a year"
      : "no saving to pay it back with";

    $("statPaybackPremium").textContent = res.paybackPremiumMonths === null
      ? "over 40 years" : duration(res.paybackPremiumMonths);
    $("statPaybackPremiumSub").textContent = "on the " + money(res.premiumCost) +
      " upgrade over standard replacement windows";

    $("statNet").textContent = money(res.netAtHorizonFull);
    $("statNetSub").textContent = "savings of " + money(res.savedAtHorizon) + " over " + horizon +
      " years, less the " + money(res.netCost);

    $("statNetPremium").textContent = money(res.netAtHorizonPremium);
    $("statNetPremiumSub").textContent = "the same savings against the " + money(res.premiumCost) + " premium";

    $("statEnergy").textContent = percent(res.annualSavingsPct, 0);
    $("statEnergySub").textContent = "of what the windows cost to heat and cool now — " +
      energyUnits(res.before.heatUnits - res.after.heatUnits, fuel.unitPlural) + " and " +
      energyUnits(res.before.coolKwh - res.after.coolKwh, "kWh") + " a year";

    $("statCo2").textContent = number(res.co2LbPerYear, 0) + " lb";
    $("statCo2Sub").textContent = "CO₂ a year, or " + number(res.co2LbAtHorizon / 2204.62, 1) +
      " tonnes over " + horizon + " years";

    /* ----- annual energy table ----- */
    var rows = [
      {
        label: "Heating energy",
        now: energyUnits(res.before.heatUnits, fuel.unitPlural),
        next: energyUnits(res.after.heatUnits, fuel.unitPlural),
        saved: energyUnits(res.before.heatUnits - res.after.heatUnits, fuel.unitPlural)
      },
      {
        label: "Heating bill",
        now: money(res.before.heatCost),
        next: money(res.after.heatCost),
        saved: money(res.heatingSaved)
      },
      {
        label: "Cooling electricity",
        now: energyUnits(res.before.coolKwh, "kWh"),
        next: energyUnits(res.after.coolKwh, "kWh"),
        saved: energyUnits(res.before.coolKwh - res.after.coolKwh, "kWh")
      },
      {
        label: "Cooling bill",
        now: money(res.before.coolCost),
        next: money(res.after.coolCost),
        saved: money(res.coolingSaved)
      }
    ];

    $("energyBody").innerHTML = rows.map(function (row) {
      return '<tr><th scope="row">' + row.label + "</th><td>" + row.now + "</td><td>" + row.next +
        '</td><td class="is-best-cell"><strong>' + row.saved + "</strong></td></tr>";
    }).join("") +
      '<tr class="is-best"><th scope="row">Total a year</th><td>' + money(res.before.totalCost) + "</td><td>" +
      money(res.after.totalCost) + '</td><td class="is-best-cell"><strong>' + money(res.annualSavings) +
      "</strong></td></tr>";

    /* ----- breakdown ----- */
    $("detailArea").textContent = number(res.areaTotal, 0) + " sq ft · " + res.inputs.windowCount + " windows";
    $("detailOld").textContent = "U " + res.inputs.oldU.toFixed(2) + " · SHGC " + res.inputs.oldShgc.toFixed(2);
    $("detailNew").textContent = "U " + res.inputs.newU.toFixed(2) + " · SHGC " + res.inputs.newShgc.toFixed(2);
    $("detailHeatEff").textContent = fuel.effLabel;
    $("detailSeer").textContent = "SEER " + res.inputs.seer;
    $("detailPrice").textContent = money(fuel.price, 2) + " / " + fuel.priceUnit + " · " +
      money(res.inputs.electricityPrice, 2) + " / kWh";
    $("detailCost").textContent = money(res.grossCost) + " − " + money(res.credit) + " = " + money(res.netCost);
    $("detailPremium").textContent = money(res.premiumCost) + " over " + money(res.inputs.basicCostPerWindow) +
      " units";

    /* ----- payback note ----- */
    var note = $("breakEvenNote");
    note.hidden = false;
    if (res.annualSavings <= 0) {
      note.textContent = "With these entries the new windows do not save energy. Check the U-factors and the solar " +
        "heat gain coefficients: the new glass has to be better than the old for any of this to work.";
    } else if (res.paybackFullMonths === null) {
      note.textContent = "At " + money(res.annualSavings) + " a year, the full " + money(res.netCost) +
        " is still not repaid after forty years. Windows pay back on energy slowly; the number that usually " +
        "matters is the premium over standard units, which is " + money(res.premiumCost) + " here.";
    } else if (res.oldU < 0.35) {
      note.textContent = "The old windows are already high-performance units at U " + res.inputs.oldU.toFixed(2) +
        ". Most of what a replacement buys at this point is comfort, noise and appearance, not energy.";
    } else {
      note.textContent = "The full " + money(res.netCost) + " is repaid in " + duration(res.paybackFullMonths) +
        ", and the " + money(res.premiumCost) + " premium over standard units in " +
        (res.paybackPremiumMonths === null ? "more than forty years" : duration(res.paybackPremiumMonths)) + ".";
    }

    renderChart(res);
    renderTable(res);
    renderWhatIf(res);
  }

  /* ------------------------------------------------------------------ */
  /* chart                                                               */
  /* ------------------------------------------------------------------ */

  function niceStep(range, targetTicks) {
    var raw = range / Math.max(1, targetTicks);
    var mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    var norm = raw / mag;
    var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  }

  function compactMoney(value) {
    var abs = Math.abs(value);
    var sign = value < 0 ? "−" : "";
    if (abs >= 1000000) return sign + money(abs / 1000000, 1) + "M";
    if (abs >= 1000) return sign + money(abs / 1000, Math.abs(abs % 1000) < 1 ? 0 : 1) + "k";
    return money(value, 0);
  }

  function renderChart(res) {
    var host = $("costChart");
    if (!host) return;

    var years = res.horizonYears;
    var data = [];
    for (var y = 0; y <= years; y++) {
      data.push({ year: y, saved: core.cumulativeSavings(res.annualSavings, y, res.inputs.escalationPct) });
    }

    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 82 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [res.netCost, res.premiumCost, 0];
    data.forEach(function (p) { values.push(p.saved); });
    var maxV = Math.max.apply(null, values) * 1.08;
    var minV = Math.min(0, Math.min.apply(null, values));

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(year) { return pad.l + (year / Math.max(years, 1)) * iw; }
    function yv(v) { return pad.t + ((maxV - v) / (maxV - minV)) * ih; }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cumulative savings over ' + years +
      " years against the windows' price: " + escapeHtml(money(res.savedAtHorizon)) + ' saved, ' +
      escapeHtml(money(res.netCost)) + ' of full cost.">');

    ticks.forEach(function (v) {
      var yy = yv(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(v)) + "</text>");
    });

    if (minV < 0 && maxV > 0) {
      svg.push('<line class="chart-zero" x1="' + pad.l + '" y1="' + yv(0).toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yv(0).toFixed(1) + '"/>');
    }

    /* the two prices, drawn flat */
    [["full", res.netCost], ["premium", res.premiumCost]].forEach(function (pair) {
      var yy = yv(pair[1]);
      svg.push('<line class="chart-line chart-line--' + pair[0] + '" x1="' + pad.l + '" y1="' + yy.toFixed(1) +
        '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-end-label" x="' + (pad.l + 6) + '" y="' + (yy - 7).toFixed(1) +
        '" text-anchor="start">' + escapeHtml(pair[0] === "full" ? "full price" : "upgrade premium") + "</text>");
    });

    var path = data.map(function (p, idx) {
      return (idx === 0 ? "M" : "L") + x(p.year).toFixed(1) + " " + yv(p.saved).toFixed(1);
    }).join(" ");
    svg.push('<path class="chart-line chart-line--saved" d="' + path + '"/>');

    [["full", res.paybackFullMonths], ["premium", res.paybackPremiumMonths]].forEach(function (pair) {
      var months = pair[1];
      if (months === null || months / 12 > years) return;
      var bx = x(months / 12);
      svg.push('<line class="payback-marker" x1="' + bx.toFixed(1) + '" y1="' + pad.t + '" x2="' + bx.toFixed(1) +
        '" y2="' + (pad.t + ih) + '"/>');
      var anchor = months / 12 > years * 0.75 ? "end" : "start";
      svg.push('<text class="payback-label" x="' + (bx + (anchor === "end" ? -5 : 5)).toFixed(1) + '" y="' +
        (pad.t + (pair[0] === "full" ? 12 : 28)) + '" text-anchor="' + anchor + '">' +
        (pair[0] === "full" ? "pays back" : "premium repaid") + "</text>");
    });

    var last = data[data.length - 1];
    svg.push('<circle class="chart-dot chart-dot--saved" cx="' + x(last.year).toFixed(1) + '" cy="' +
      yv(last.saved).toFixed(1) + '" r="4"/>');

    var xStep = years <= 5 ? 1 : (years <= 10 ? 2 : 5);
    for (var yr = 0; yr <= years; yr += xStep) {
      var anchor = yr === 0 ? "start" : (yr + xStep > years ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (yr === 0 ? "Now" : yr + " yr") + "</text>");
    }
    if (years % xStep !== 0) {
      svg.push('<text class="chart-axis-text" x="' + x(years).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="end">' + years + " yr</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var caption = $("chartNote");
    if (caption) {
      caption.textContent = "The rising line is the money the windows save, accumulated at " +
        percent(res.inputs.escalationPct) + " a year of energy-price growth. It crosses the full price at " +
        (res.paybackFullMonths === null ? "no point inside forty years"
          : duration(res.paybackFullMonths)) + " and the upgrade premium at " +
        (res.paybackPremiumMonths === null ? "no point inside forty years"
          : duration(res.paybackPremiumMonths)) + ".";
    }
  }

  /* ------------------------------------------------------------------ */
  /* cumulative table                                                    */
  /* ------------------------------------------------------------------ */

  function renderTable(res) {
    var body = $("yearBody");
    if (!body) return;

    body.innerHTML = res.table.map(function (row) {
      var current = row.years === res.horizonYears;
      function cell(value) {
        return "<td" + (value >= 0 ? ' class="is-best-cell"' : "") + ">" +
          (value >= 0 ? "<strong>" : "") + money(value) + (value >= 0 ? "</strong>" : "") + "</td>";
      }
      return "<tr" + (current ? ' class="is-current"' : "") + '><th scope="row">' + row.years +
        (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        "<td>" + money(row.saved) + "</td>" + cell(row.full) + cell(row.premium) + "</tr>";
    }).join("");

    var note = $("yearNote");
    if (!note) return;
    var breakEven = res.table.filter(function (r) { return r.full >= 0; })[0];
    var breakPremium = res.table.filter(function (r) { return r.premium >= 0; })[0];
    note.textContent = "The full price turns positive " +
      (breakEven ? "by year " + breakEven.years : "after the longest row here") +
      "; the upgrade premium " + (breakPremium ? "by year " + breakPremium.years : "not at all") + ".";
  }

  /* ------------------------------------------------------------------ */
  /* what-if table                                                       */
  /* ------------------------------------------------------------------ */

  function renderWhatIf(res) {
    var body = $("whatIfBody");
    if (!body) return;

    body.innerHTML = res.whatIf.map(function (row) {
      return "<tr" + (row.current ? ' class="is-current"' : "") + "><th scope=\"row\">U " +
        row.u.toFixed(2) + (row.current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        "<td>" + money(row.savings) + "</td>" +
        "<td>" + (row.payBackFull === null ? "over 40 yr" : duration(row.payBackFull)) + "</td>" +
        "<td>" + (row.payBackPremium === null ? "over 40 yr" : duration(row.payBackPremium)) + "</td></tr>";
    }).join("");

    var note = $("whatIfNote");
    if (!note) return;
    var cheapest = res.whatIf[res.whatIf.length - 1];
    var current = res.whatIf.filter(function (r) { return r.current; })[0];
    note.textContent = current
      ? "Going from your U " + current.u.toFixed(2) + " to U " + cheapest.u.toFixed(2) +
        " adds " + money(cheapest.savings - current.savings) + " a year of savings — which is the whole " +
        "argument for triple glazing, and usually a poor one against its price."
      : "The best glass in the table saves " + money(cheapest.savings) + " a year.";
  }

  /* ------------------------------------------------------------------ */
  /* glazing presets                                                     */
  /* ------------------------------------------------------------------ */

  function applyOldPreset(key) {
    var preset = GLAZING_OLD[key];
    if (!preset) return;
    $("oldU").value = preset.u.toFixed(2);
    $("oldShgc").value = preset.shgc.toFixed(2);
    paint();
  }

  function applyNewPreset(key) {
    var preset = GLAZING_NEW[key];
    if (!preset) return;
    $("newU").value = preset.u.toFixed(2);
    $("newShgc").value = preset.shgc.toFixed(2);
    paint();
  }

  function applyClimate(key) {
    var preset = CLIMATES[key];
    if (!preset) return;
    state.us.hdd = preset.hdd;
    state.us.cdd = preset.cdd;
    $("hdd").value = state.units === "metric"
      ? Math.round(preset.hdd * DD_F_TO_C) : preset.hdd;
    $("cdd").value = state.units === "metric"
      ? Math.round(preset.cdd * DD_F_TO_C) : preset.cdd;
    paint();
  }

  /* ------------------------------------------------------------------ */
  /* fuel switching                                                      */
  /* ------------------------------------------------------------------ */

  function syncFuelUI() {
    var fuel = $("heatFuel").value;
    var gasField = $("fieldGasPrice");
    var propaneField = $("fieldPropanePrice");
    var effLabel = $("heatEffLabel");
    var effUnit = $("heatEffUnit");

    gasField.hidden = fuel !== "gas";
    propaneField.hidden = fuel !== "propane";

    if (fuel === "gas" || fuel === "propane") {
      effLabel.textContent = "Furnace efficiency";
      effUnit.textContent = "% AFUE";
      $("heatEff").value = state.afue;
      $("heatEff").min = "50";
      $("heatEff").max = "100";
      $("heatEff").step = "1";
    } else if (fuel === "heatpump") {
      effLabel.textContent = "Heat pump efficiency";
      effUnit.textContent = "HSPF2";
      $("heatEff").value = state.hspf2;
      $("heatEff").min = "5";
      $("heatEff").max = "14";
      $("heatEff").step = "0.1";
    } else {
      effLabel.textContent = "Efficiency (resistance heat)";
      effUnit.textContent = "%";
      $("heatEff").value = state.afue;
      $("heatEff").min = "50";
      $("heatEff").max = "100";
      $("heatEff").step = "1";
    }
  }

  function onHeatEffChange() {
    var fuel = $("heatFuel").value;
    if (fuel === "heatpump") state.hspf2 = num("heatEff", D.hspf2);
    else state.afue = num("heatEff", D.afue);
    paint();
  }

  /* ------------------------------------------------------------------ */
  /* units                                                               */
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
    $("areaUnit").textContent = metric ? "m²" : "sq ft";
    $("ddUnitH").textContent = metric ? "°C-day" : "°F-day";
    $("ddUnitC").textContent = metric ? "°C-day" : "°F-day";
    $("solarUnit").textContent = metric ? "kWh/m²" : "Btu/ft²";

    var areaHint = $("areaHint");
    if (areaHint) {
      areaHint.textContent = metric
        ? "Glass area, not the rough opening: a 1.5 m × 1.2 m window is about 1.8 m² of glass."
        : "Glass area, not the rough opening: a 5 ft × 3.6 ft window is about 18 sq ft of glass.";
    }

    document.querySelectorAll(".seg[data-units]").forEach(function (btn) {
      var active = btn.getAttribute("data-units") === state.units;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function switchUnits(target) {
    if (target === state.units) return;

    /* every edit was already captured in US units by the field listeners, so
       the switch only changes how the same numbers are displayed */
    state.units = target;

    if (target === "metric") {
      setValue("areaPerWindow", round(state.us.areaPerWindow * SQFT_TO_SQM, 3));
      setValue("hdd", Math.round(state.us.hdd * DD_F_TO_C));
      setValue("cdd", Math.round(state.us.cdd * DD_F_TO_C));
      setValue("solarFactor", round(state.us.solarFactor * BTUSQFT_TO_KWHM2, 1));
    } else {
      setValue("areaPerWindow", round(state.us.areaPerWindow, 1));
      setValue("hdd", Math.round(state.us.hdd));
      setValue("cdd", Math.round(state.us.cdd));
      setValue("solarFactor", Math.round(state.us.solarFactor));
    }

    syncUnitUI();
    paint();
  }

  /* ------------------------------------------------------------------ */
  /* currency, reset, copy                                               */
  /* ------------------------------------------------------------------ */

  function resetAll() {
    state.currency = D.currency;
    state.units = "us";
    state.afue = D.afue;
    state.hspf2 = D.hspf2;

    setValue("windowCount", D.windowCount);
    setValue("areaPerWindow", D.areaPerWindow);
    setValue("oldU", D.oldU.toFixed(2));
    setValue("oldShgc", D.oldShgc.toFixed(2));
    setValue("newU", D.newU.toFixed(2));
    setValue("newShgc", D.newShgc.toFixed(2));
    setValue("hdd", D.hdd);
    setValue("cdd", D.cdd);
    setValue("solarFactor", D.solarFactor);
    setValue("heatFuel", D.heatFuel);
    setValue("gasPrice", D.gasPrice);
    setValue("propanePrice", D.propanePrice);
    setValue("electricity", D.electricityPrice);
    setValue("seer", D.seer);
    setValue("escalation", D.escalationPct);
    setValue("costPerWindow", D.costPerWindow);
    setValue("basicCost", D.basicCostPerWindow);
    setValue("incentivePct", D.incentivePct);
    setValue("incentiveCap", D.incentiveCap);
    setValue("horizonYears", String(D.horizonYears));
    state.us = {
      areaPerWindow: D.areaPerWindow,
      hdd: D.hdd,
      cdd: D.cdd,
      solarFactor: D.solarFactor
    };
    setValue("oldGlazing", "single_clear");
    setValue("newGlazing", "double_lowe_argon");
    setValue("climate", "mixed");
    setValue("currency", D.currency);

    syncUnitUI();
    syncFuelUI();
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
    lines.push("Windows: " + res.inputs.windowCount + " units, " + number(res.areaTotal, 0) + " sq ft of glass, replaced at " +
      money(res.netCost) + " net of rebates");
    lines.push("Glass: U " + res.inputs.oldU.toFixed(2) + " → " + res.inputs.newU.toFixed(2) +
      ", SHGC " + res.inputs.oldShgc.toFixed(2) + " → " + res.inputs.newShgc.toFixed(2));
    lines.push("Saving: " + money(res.annualSavings) + " a year (" + money(res.heatingSaved) + " heat, " +
      money(res.coolingSaved) + " cooling)");
    lines.push("Payback: " + (res.paybackFullMonths === null ? "over 40 years" : duration(res.paybackFullMonths)) +
      " on the full price, " +
      (res.paybackPremiumMonths === null ? "over 40 years" : duration(res.paybackPremiumMonths)) +
      " on the " + money(res.premiumCost) + " upgrade premium");
    lines.push("Estimate only - Window Payback Math");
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
  /* init                                                                */
  /* ------------------------------------------------------------------ */

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) { el.textContent = symbol; });
  }

  function init() {
    var form = $("calcForm");
    if (!form) return;
    var year = $("footerYear");
    if (year) year.textContent = new Date().getFullYear();

    form.addEventListener("input", paint);
    form.addEventListener("change", paint);
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    document.querySelectorAll(".seg[data-units]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchUnits(btn.getAttribute("data-units")); });
    });

    $("oldGlazing").addEventListener("change", function () {
      $("oldGlazing").setAttribute("data-mixed", "1");
      applyOldPreset(this.value);
    });
    $("newGlazing").addEventListener("change", function () {
      $("newGlazing").setAttribute("data-mixed", "1");
      applyNewPreset(this.value);
    });
    $("climate").addEventListener("change", function () { applyClimate(this.value); });
    $("heatFuel").addEventListener("change", function () { syncFuelUI(); paint(); });
    $("heatEff").addEventListener("input", onHeatEffChange);

    /* editing a U-factor or SHGC by hand moves the preset to Custom */
    ["oldU", "oldShgc"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        if ($("oldGlazing").value !== "custom") $("oldGlazing").value = "custom";
      });
    });
    ["newU", "newShgc"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        if ($("newGlazing").value !== "custom") $("newGlazing").value = "custom";
      });
    });
    ["hdd", "cdd"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        if ($("climate").value !== "custom") $("climate").value = "custom";
        captureField(id);
      });
    });
    ["areaPerWindow", "solarFactor"].forEach(function (id) {
      $(id).addEventListener("input", function () { captureField(id); });
    });

    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });
    $("resetBtn").addEventListener("click", resetAll);
    $("copyBtn").addEventListener("click", copySummary);

    syncCurrency();
    syncUnitUI();
    syncFuelUI();
    paint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
