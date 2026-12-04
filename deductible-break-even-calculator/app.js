/*!
 * Auto Insurance Deductible Break-Even — UI layer
 * Reads the form, calls DeductCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.DeductCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };
  var ROWS = 4;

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
    return number(value * 100, digits === undefined ? 0 : digits) + "%";
  }

  function years(value) {
    if (value === null || value === undefined) return "never";
    var whole = Math.round(value * 10) / 10;
    if (whole <= 0) return "immediately";
    return number(whole, whole % 1 === 0 ? 0 : 1) + (whole === 1 ? " year" : " years");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function freqLabel(freq) {
    if (freq === 0) return "No claims";
    if (freq === 0.25) return "1 in 40 years";
    if (freq === 0.5) return "1 in 20 years";
    if (freq === 1) return "1 in 10 years";
    if (freq === 2) return "1 in 5 years";
    if (freq === 3) return "3 in 10 years";
    if (freq === 5) return "1 in 2 years";
    return number(freq, 2) + " in 10 years";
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

  function readTiers() {
    var out = [];
    for (var k = 0; k < ROWS; k++) {
      out.push({ deductible: num("ded" + k), premium: num("prem" + k) });
    }
    return out;
  }

  function readInputs() {
    return {
      tiers: readTiers(),
      baseline: num("baseline"),
      claimsPer10: num("claimsPer10"),
      horizon: num("horizon"),
      currency: state.currency
    };
  }

  /* ------------------------------------------------------------------ */
  /* baseline select                                                     */
  /* ------------------------------------------------------------------ */

  function syncBaselineOptions() {
    var select = $("baseline");
    if (!select) return;
    var ts = readTiers();
    var current = parseInt(select.value, 10);
    select.innerHTML = ts.map(function (t, k) {
      return '<option value="' + k + '">' + money(t.deductible) + " deductible</option>";
    }).join("");
    select.value = String(isFinite(current) && current < ROWS ? current : 1);
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  var lastResult = null;

  function paint() {
    var res = core.compute(readInputs());
    lastResult = res;

    var raise = res.raise;
    var best = res.comparisons[res.bestIndex];

    /* ----- verdict ----- */
    if (!raise) {
      $("verdictLabel").textContent = "Enter two deductible options";
      $("verdictValue").textContent = "—";
      $("verdictSub").textContent = "The comparison needs a second rung on the ladder.";
    } else if (raise.saving <= 0) {
      $("verdictLabel").textContent = "Raising the deductible does not save premium here";
      $("verdictValue").textContent = "no break-even";
      $("verdictSub").textContent = "At these premiums the higher deductible costs the same or more each year, so there is nothing to break even.";
    } else {
      $("verdictLabel").textContent = "Raising " + money(res.base.deductible) + " → " + money(raise.deductible) + " pays for itself in";
      $("verdictValue").textContent = years(raise.breakEven) + " without a claim";
      $("verdictSub").textContent = "It saves " + money(raise.saving) + " a year and costs " + money(raise.extra) +
        " more when you claim. At " + freqLabel(res.claimsPer10).toLowerCase() + ", the chance of being ahead after " +
        res.horizon + " years is " + percent(raise.chanceAhead, 0) + ".";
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
    $("statBaseDed").textContent = money(res.base.deductible);
    $("statBasePrem").textContent = money(res.base.premium) + " a year";
    $("statRaiseDed").textContent = raise ? money(raise.deductible) : "—";
    $("statRaiseSub").textContent = raise ? "saves " + money(raise.saving) + " a year" : "—";
    $("statBreakEven").textContent = raise && raise.breakEven ? years(raise.breakEven) : "—";
    $("statBreakEvenSub").textContent = raise && raise.breakEven
      ? "claim-free years before the change has paid for itself"
      : "no break-even at these premiums";
    $("statExpected").textContent = raise ? money(raise.expectedAnnual) : "—";
    $("statExpectedSub").textContent = raise
      ? (raise.expectedSaving >= 0
        ? money(raise.expectedSaving) + " a year better in expectation"
        : money(-raise.expectedSaving) + " a year worse in expectation")
      : "—";
    $("statChance").textContent = raise ? percent(raise.chanceAhead, 0) : "—";
    $("statChanceSub").textContent = "chance of being ahead after " + res.horizon + " years";
    $("statCash").textContent = raise ? money(raise.extra) : "—";
    $("statCashSub").textContent = "extra cash needed when a claim is filed";
    $("statBest").textContent = money(best.deductible);
    $("statBestSub").textContent = "cheapest in expectation at " + number(res.claimsPer10, 2) + " claims per 10 years";

    /* ----- the ladder ----- */
    $("ladderBody").innerHTML = res.comparisons.map(function (c) {
      var isBase = c.isBaseline;
      var isBest = c.index === res.bestIndex;
      var cls = [isBase ? "is-current" : "", isBest ? "is-best-row" : ""].filter(Boolean).join(" ");
      return "<tr" + (cls ? ' class="' + cls + '"' : "") + ">" +
        "<th scope=\"row\">" + money(c.deductible) +
        (isBase ? ' <span class="best-tag">you</span>' : "") +
        (isBest && !isBase ? ' <span class="best-tag">cheapest</span>' : "") + "</th>" +
        "<td>" + money(c.premium) + "</td>" +
        "<td>" + (isBase ? "—" : money(c.saving)) + "</td>" +
        "<td>" + (isBase ? "—" : (c.extra > 0 ? money(c.extra) : "−" + money(-c.extra))) + "</td>" +
        "<td>" + (isBase ? "—" : (c.extra > 0 ? (c.breakEven ? years(c.breakEven) : "never") : "—")) + "</td></tr>";
    }).join("");

    /* ----- claim frequency ----- */
    $("freqHead").innerHTML = "<tr><th scope=\"col\">Claims</th>" +
      res.tiers.map(function (t) { return "<th scope=\"col\">" + money(t.deductible) + "</th>"; }).join("") +
      "<th scope=\"col\">Cheapest</th></tr>";

    $("freqBody").innerHTML = res.frequencyRows.map(function (row) {
      var current = Math.abs(row.claimsPer10 - res.claimsPer10) < 0.001;
      return "<tr" + (current ? ' class="is-current"' : "") + ">" +
        "<th scope=\"row\">" + freqLabel(row.claimsPer10) + (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        row.costs.map(function (c) {
          return "<td" + (c.index === row.cheapest ? ' class="is-best-cell"' : "") + ">" + money(c.cost) + "</td>";
        }).join("") +
        "<td>" + money(row.costs[row.cheapest].deductible) + "</td></tr>";
    }).join("");

    /* ----- breakdown ----- */
    $("detailSaving").textContent = raise
      ? money(raise.premium) + " against " + money(res.base.premium) + " — " + money(raise.saving) + " a year for the insurer's share of the risk"
      : "—";
    $("detailBreakEven").textContent = raise && raise.breakEven
      ? money(raise.extra) + " ÷ " + money(raise.saving) + " = " + years(raise.breakEven) + " of claim-free driving"
      : "no premium saving, so nothing to recover";
    $("detailExpected").textContent = raise
      ? money(raise.premium) + " premium + " + number(res.claimsPer10, 2) + "/10 × " + money(raise.deductible) +
        " expected deductible = " + money(raise.expectedAnnual) + " a year"
      : "—";
    $("detailChance").textContent = raise
      ? percent(raise.chanceAhead, 0) + " over " + res.horizon + " years at " + freqLabel(res.claimsPer10).toLowerCase()
      : "—";
    $("detailRisk").textContent = raise
      ? "one claim in the first year leaves you " + money(raise.extra - raise.saving) + " behind; two claims leave you " +
        money(2 * raise.extra - raise.saving) + " behind"
      : "—";

    var note = $("noteBox");
    note.hidden = false;
    if (!raise) {
      note.textContent = "Enter a premium for each deductible from your own quote — the insurer will usually print a table of them.";
    } else if (raise.expectedSaving > 0) {
      note.textContent = "In expectation the raise is worth " + money(raise.expectedSaving) +
        " a year, which is small next to the " + money(raise.extra) + " you would hand over at the counter. That is what a deductible is: " +
        "a small certain saving traded for a large unlikely cost, and it only works if the cash is there when the claim happens.";
    } else {
      note.textContent = "In expectation the raise costs " + money(-raise.expectedSaving) +
        " a year, even though most years it saves money. The " + percent(raise.chanceAhead, 0) +
        " figure is the other side of the same coin: you are usually ahead and occasionally a long way behind.";
    }

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* chart: cumulative net saving of the raise, under claim scenarios     */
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
    if (abs >= 1000) return sign + money(abs / 1000, Math.abs(abs % 1000) < 1 ? 0 : 1) + "k";
    return sign + money(abs, 0);
  }

  function renderChart(res) {
    var host = $("costChart");
    if (!host) return;

    var raise = res.raise;
    var span = 10;
    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 74 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    if (!raise) {
      host.innerHTML = "";
      return;
    }

    var saving = raise.saving;
    var extra = raise.extra;

    /* three claim histories: none, one in year 3, two in years 2 and 6 */
    var scenarios = [
      { key: "zero", label: "No claims", claims: [] },
      { key: "one", label: "One claim, year 3", claims: [3] },
      { key: "two", label: "Two claims, years 2 and 6", claims: [2, 6] }
    ];

    var data = [];
    for (var y = 0; y <= span; y++) {
      var point = { year: y };
      scenarios.forEach(function (s) {
        var paid = s.claims.filter(function (c) { return c <= y; }).length;
        point[s.key] = saving * y - extra * paid;
      });
      data.push(point);
    }

    var values = [];
    data.forEach(function (p) { scenarios.forEach(function (s) { values.push(p[s.key]); }); });
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    maxV = Math.max(maxV, 0) * 1.12 || 1;
    minV = Math.min(minV, 0) * 1.12;
    if (maxV === 0) maxV = 1;
    var range = maxV - minV;

    function x(y) { return pad.l + (y / span) * iw; }
    function yv(v) { return pad.t + ((maxV - v) / range) * ih; }

    function path(key) {
      return data.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.year).toFixed(1) + " " + yv(p[key]).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cumulative saving from raising the deductible to ' +
      escapeHtml(money(raise.deductible)) + ' over ten years, with no claims, one claim and two claims.">');

    var step = niceStep(range, 5);
    var start = Math.ceil(minV / step) * step;
    for (var t = start; t <= maxV + 1e-9; t += step) {
      var yy = yv(t);
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(t)) + "</text>");
    }

    /* the break-even line at zero */
    svg.push('<line class="chart-zero" x1="' + pad.l + '" y1="' + yv(0).toFixed(1) + '" x2="' + (pad.l + iw) +
      '" y2="' + yv(0).toFixed(1) + '"/>');

    scenarios.forEach(function (s) {
      svg.push('<path class="chart-line chart-line--' + s.key + '" d="' + path(s.key) + '"/>');
    });

    for (var yr = 0; yr <= span; yr += 1) {
      var anchor = yr === 0 ? "start" : (yr === span ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (yr === 0 ? "Now" : yr + " yr") + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Raising " + money(res.base.deductible) + " → " + money(raise.deductible) + ": " +
        money(raise.saving) + " a year saved, " + money(raise.extra) + " paid at each claim. The straight line is the " +
        "saving accumulating and each step down is a deductible paid. Where a line is above zero the higher deductible " +
        "has already paid for itself — at " + years(raise.breakEven) + " with no claims, or later once a claim lands.";
    }
  }

  /* ------------------------------------------------------------------ */
  /* presets, currency, reset, copy                                      */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function fillTiers(tiers, baseline) {
    for (var k = 0; k < ROWS; k++) {
      var t = tiers[k];
      setValue("ded" + k, t ? t.deductible : 0);
      setValue("prem" + k, t ? t.premium : 0);
    }
    syncBaselineOptions();
    if (baseline !== undefined) setValue("baseline", baseline);
  }

  function applyPreset(key) {
    var preset = core.PRESETS[key];
    if (!preset) return;
    fillTiers(preset.tiers, 1);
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
    fillTiers(D.tiers, D.baseline);
    setValue("claimsPer10", D.claimsPer10);
    setValue("horizon", D.horizon);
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
    if (!res || !res.raise) return "";
    var r = res.raise;
    var lines = [];
    lines.push("Current: " + money(res.base.deductible) + " deductible at " + money(res.base.premium) + " a year");
    lines.push("Raise to: " + money(r.deductible) + " deductible at " + money(r.premium) + " a year");
    lines.push("Saves: " + money(r.saving) + " a year, costs " + money(r.extra) + " extra per claim");
    lines.push("Claim-free break-even: " + years(r.breakEven));
    lines.push("Claims: " + number(res.claimsPer10, 2) + " per 10 years · expected cost " + money(r.expectedAnnual) + " a year");
    lines.push("Chance of being ahead after " + res.horizon + " years: " + percent(r.chanceAhead, 0));
    lines.push("Cheapest in expectation: " + money(res.comparisons[res.bestIndex].deductible) + " deductible");
    lines.push("Estimate only - Deductible Math");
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

    syncBaselineOptions();

    form.addEventListener("input", function (e) {
      if (e.target && /^ded[0-9]$/.test(e.target.id || "")) syncBaselineOptions();
      paint();
    });
    form.addEventListener("change", paint);
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    $("currency").addEventListener("change", function () {
      state.currency = this.value;
      syncCurrency();
      paint();
    });
    $("preset").addEventListener("change", function () {
      applyPreset(this.value);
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
