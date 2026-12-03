/*!
 * Home Equity Loan vs. HELOC — UI layer
 * Reads the form, calls EquityLineCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.EquityLineCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = { currency: D.currency };
  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };
  var NAME = { hel: "Home equity loan", heloc: "HELOC" };
  var PLAIN = { hel: "the fixed loan", heloc: "the line" };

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
    return number(value, digits === undefined ? 2 : digits) + "%";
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
      homeValue: num("homeValue"),
      mortgageBalance: num("mortgageBalance"),
      maxCltvPct: num("maxCltv"),
      amount: num("amount"),
      helRatePct: num("helRate"),
      helTermYears: num("helTerm"),
      helClosingPct: num("helClosing"),
      helFlatFee: num("helFlatFee"),
      helocRatePct: num("helocRate"),
      drawYears: num("drawYears"),
      repayYears: num("repayYears"),
      helocClosingFee: num("helocClosing"),
      helocAnnualFee: num("helocAnnual"),
      rateChangePts: num("rateChange"),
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

    /* ----- verdict ----- */
    if (res.cheaper === "tie") {
      $("verdictLabel").textContent = "Level after " + horizon + " years";
      $("verdictValue").textContent = "within " + money(res.margin);
      $("verdictSub").textContent = "Cost of credit " + money(res.netHel) + " against " +
        money(res.netHeloc) + " — at these numbers the two products cost the same.";
    } else {
      $("verdictLabel").textContent = "Cheaper after " + horizon + " years: " + PLAIN[res.cheaper];
      $("verdictValue").textContent = money(res.margin) + " less";
      $("verdictSub").textContent = "Cost of credit " + money(res.netHel) + " on the fixed loan against " +
        money(res.netHeloc) + " on the line" +
        (res.cheaper === "heloc"
          ? (res.breakEvenMonth !== null ? ", which turns dearer at " + duration(res.breakEvenMonth) + "." : ".")
          : (res.breakEvenMonth !== null
            ? ", which is the cheaper of the two only until " + duration(res.breakEvenMonth) + "."
            : "."));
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
    $("statRoom").textContent = money(res.equityAvailable);
    $("statRoomSub").textContent = percent(res.inputs.maxCltvPct, 0) + " of " + money(res.homeValue) +
      " is " + money(res.maxTotalDebt) + ", less the " + money(res.inputs.mortgageBalance) + " mortgage";

    $("statHelPay").textContent = money(res.hel.payment);
    $("statHelPaySub").textContent = "a month, fixed at " + percent(res.inputs.helRatePct) + " for " +
      res.inputs.helTermYears + " years";

    $("statLineNow").textContent = money(res.heloc.drawPayment);
    $("statLineNowSub").textContent = res.inputs.drawYears > 0
      ? "a month, interest only during the " + res.inputs.drawYears + "-year draw"
      : "the line has no draw period: it amortizes from month one";

    $("statLineAfter").textContent = money(res.heloc.repayPayment);
    $("statLineAfterSub").textContent = "a month for " + res.inputs.repayYears +
      " years once the draw ends, at " + percent(res.inputs.helocRatePct + res.inputs.rateChangePts);

    $("statHelInterest").textContent = money(res.hel.totalInterest);
    $("statHelInterestSub").textContent = "interest over " + res.inputs.helTermYears + " years, plus " +
      money(res.hel.fees) + " of closing costs";

    $("statLineInterest").textContent = money(res.heloc.totalInterest);
    $("statLineInterestSub").textContent = "interest over " + (res.inputs.drawYears + res.inputs.repayYears) +
      " years of draw and repayment, plus fees";

    $("statCheaper").textContent = money(res.margin);
    $("statCheaperSub").textContent = res.cheaper === "tie" ? "level at " + horizon + " years"
      : PLAIN[res.cheaper] + " costs less over " + horizon + " years";

    if (res.samePayment.months === null) {
      $("statSame").textContent = "over 40 years";
      $("statSameSub").textContent = "at " + money(res.hel.payment) + " a month the line does not clear inside 40 years";
    } else {
      $("statSame").textContent = duration(res.samePayment.months);
      $("statSameSub").textContent = "the line paid at the loan's " + money(res.hel.payment) + " a month, " +
        money(res.samePayment.interest) + " of interest";
    }

    /* ----- comparison table ----- */
    var rows = [
      {
        key: "hel",
        payNow: res.hel.payment,
        payAfter: res.hel.payment,
        cost: res.hel.costAtHorizon,
        note: "fixed, " + res.inputs.helTermYears + " years"
      },
      {
        key: "heloc",
        payNow: res.heloc.drawPayment,
        payAfter: res.heloc.repayPayment,
        cost: res.heloc.costAtHorizon,
        note: res.inputs.drawYears > 0
          ? "interest only, then " + res.inputs.repayYears + " years"
          : "amortizing from month one"
      }
    ];

    $("compareBody").innerHTML = rows.map(function (row) {
      var isBest = res.cheaper === row.key;
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        '<th scope="row">' + NAME[row.key] +
        (isBest ? ' <span class="best-tag">cheaper</span>' : "") +
        '<span class="opts__sub">' + row.note + "</span></th>" +
        "<td>" + money(row.payNow) + "</td>" +
        "<td>" + (row.payNow === row.payAfter ? "same" : money(row.payAfter)) + "</td>" +
        '<td><strong>' + money(row.cost) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailHouse").textContent = money(res.homeValue) + " · " + percent(res.ltvNow, 0) + " owed";
    $("detailBorrow").textContent = money(res.amount) + " · " + percent(res.cltvAfter, 0) + " combined LTV";
    $("detailHel").textContent = money(res.hel.payment) + " · " + percent(res.inputs.helRatePct) +
      " fixed · " + money(res.hel.fees) + " closing";
    $("detailHeloc").textContent = money(res.heloc.drawPayment) + " → " +
      money(res.heloc.repayPayment) + " · " + money(res.inputs.helocAnnualFee) + "/yr fee";
    $("detailBalance").textContent = money(res.hel.balanceAtHorizon) + " loan · " +
      money(res.heloc.balanceAtHorizon) + " line";
    $("detailCostHel").textContent = money(res.netHel) + " · " + money(res.hel.interestAtHorizon) + " interest";
    $("detailCostHeloc").textContent = money(res.netHeloc) + " · " + money(res.heloc.interestAtHorizon) + " interest";
    $("detailBreak").textContent = res.breakEvenMonth === null
      ? "the whole schedule"
      : duration(res.breakEvenMonth) + " (" + res.breakEvenMonth + " months)";
    $("detailSame").textContent = res.samePayment.months === null
      ? "not inside 40 years"
      : duration(res.samePayment.months) + " · " + money(res.samePayment.interest) + " interest";

    /* ----- break-even note ----- */
    var note = $("breakEvenNote");
    note.hidden = false;
    if (res.cheaper === "heloc") {
      note.textContent = "The line costs less than the fixed loan for the whole " + horizon +
        " years at these numbers. That changes if its rate rises: the rate-shock table below shows how quickly " +
        "the picture flips.";
    } else if (res.breakEvenMonth === null) {
      note.textContent = "The fixed loan is cheaper from the first month. The line's lower payment is cheaper only " +
        "in cash flow, not in cost.";
    } else {
      note.textContent = "The line's payment is " + money(res.hel.payment - res.heloc.drawPayment) +
        " a month lower during the draw, and for " + duration(res.breakEvenMonth) + " that is a real advantage: " +
        "it is cheaper to have borrowed at that point. After it, the payments have bought no principal and the " +
        "cost of credit is higher — " + money(res.margin) + " higher by year " + horizon + ".";
    }

    renderChart(res);
    renderHorizon(res);
    renderShock(res);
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

    var years = Math.round(res.chartMonths / 12);
    var data = [];
    for (var y = 0; y <= years; y++) {
      var idx = Math.min(y * 12, res.series.rows.length - 1);
      data.push({ year: y, hel: res.series.rows[idx].hel, heloc: res.series.rows[idx].heloc });
    }

    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 82 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [0];
    data.forEach(function (p) { values.push(p.hel, p.heloc); });
    var maxV = Math.max.apply(null, values) * 1.08;
    var minV = 0;
    var span = maxV - minV || 1;

    var step = niceStep(maxV, 5);
    var ticks = [];
    for (var t = 0; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(year) { return pad.l + (year / Math.max(years, 1)) * iw; }
    function yv(v) { return pad.t + ((maxV - v) / span) * ih; }

    function path(key) {
      return data.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.year).toFixed(1) + " " + yv(p[key]).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cost of credit over time: fixed loan ' +
      escapeHtml(money(res.netHel)) + " against the line " + escapeHtml(money(res.netHeloc)) + ' at year ' +
      res.horizonYears + '.">');

    ticks.forEach(function (v) {
      var yy = yv(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(v)) + "</text>");
    });

    ["hel", "heloc"].forEach(function (key) {
      svg.push('<path class="chart-line chart-line--' + key + '" d="' + path(key) + '"/>');
    });

    if (res.breakEvenMonth !== null && res.breakEvenMonth <= res.chartMonths) {
      var bx = x(res.breakEvenMonth / 12);
      svg.push('<line class="payback-marker" x1="' + bx.toFixed(1) + '" y1="' + pad.t + '" x2="' + bx.toFixed(1) +
        '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (bx + 5).toFixed(1) + '" y="' + (pad.t + 12) +
        '">line turns dearer</text>');
    }

    var hx = x(res.horizonYears);
    svg.push('<line class="payback-marker" x1="' + hx.toFixed(1) + '" y1="' + pad.t + '" x2="' + hx.toFixed(1) +
      '" y2="' + (pad.t + ih) + '"/>');
    svg.push('<text class="payback-label" x="' + (hx - 5).toFixed(1) + '" y="' + (pad.t + ih - 6) +
      '" text-anchor="end">your horizon</text>');

    var last = data[data.length - 1];
    ["hel", "heloc"].forEach(function (key) {
      svg.push('<circle class="chart-dot chart-dot--' + key + '" cx="' + x(last.year).toFixed(1) + '" cy="' +
        yv(last[key]).toFixed(1) + '" r="4"/>');
    });

    var xStep = years <= 5 ? 1 : (years <= 10 ? 2 : (years <= 20 ? 5 : 5));
    for (var yr = 0; yr <= years; yr += xStep) {
      var anchor = yr === 0 ? "start" : (yr + xStep > years ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + x(yr).toFixed(1) + '" y="' + (pad.t + ih + 24) +
        '" text-anchor="' + anchor + '">' + (yr === 0 ? "Now" : yr + " yr") + "</text>");
    }

    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var caption = $("chartNote");
    if (caption) {
      caption.textContent = "Both lines borrow " + money(res.amount) + ". The gap between them is what the " +
        "cheaper product saves you to that point — " + money(res.margin) + " at year " + res.horizonYears + ".";
    }
  }

  /* ------------------------------------------------------------------ */
  /* horizon table                                                       */
  /* ------------------------------------------------------------------ */

  function renderHorizon(res) {
    var body = $("horizonBody");
    if (!body) return;

    body.innerHTML = res.horizonTable.map(function (row) {
      var current = row.years === res.horizonYears;
      return "<tr" + (current ? ' class="is-current"' : "") + '><th scope="row">' + row.years +
        (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        "<td" + (row.cheaper === "hel" ? ' class="is-best-cell"' : "") + ">" +
        (row.cheaper === "hel" ? "<strong>" : "") + money(row.hel) + (row.cheaper === "hel" ? "</strong>" : "") + "</td>" +
        "<td" + (row.cheaper === "heloc" ? ' class="is-best-cell"' : "") + ">" +
        (row.cheaper === "heloc" ? "<strong>" : "") + money(row.heloc) + (row.cheaper === "heloc" ? "</strong>" : "") + "</td>" +
        "<td>" + (row.cheaper === "tie" ? "level" : PLAIN[row.cheaper] + " by " + money(Math.abs(row.difference))) +
        "</td></tr>";
    }).join("");

    var note = $("horizonNote");
    if (!note) return;
    var firstHel = res.horizonTable.filter(function (r) { return r.cheaper === "hel"; })[0];
    note.textContent = firstHel
      ? "The fixed loan is already ahead by year " + firstHel.years + ". The line only looks cheaper while its " +
        "payment is smaller than the interest the fixed loan charges."
      : "At these numbers the line stays cheaper at every horizon in the table.";
  }

  /* ------------------------------------------------------------------ */
  /* rate-shock table                                                    */
  /* ------------------------------------------------------------------ */

  function renderShock(res) {
    var body = $("shockBody");
    if (!body) return;

    body.innerHTML = res.rateShockTable.map(function (row) {
      var current = Math.abs(row.pts - res.inputs.rateChangePts) < 0.001;
      return "<tr" + (current ? ' class="is-current"' : "") + '><th scope="row">' +
        (row.pts === 0 ? "no change" : (row.pts > 0 ? "+" : "") + row.pts + " pts") +
        (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        "<td>" + money(row.repayPayment) + "</td>" +
        "<td>" + money(row.totalInterest) + "</td>" +
        "<td" + (row.difference <= 0 ? ' class="is-best-cell"' : "") + ">" +
        (row.difference <= 0 ? "the line by " + money(-row.difference) : "the loan by " + money(row.difference)) +
        "</td>" +
        "<td>" + (row.breakEvenMonth === null ? "never" : duration(row.breakEvenMonth)) + "</td></tr>";
    }).join("");

    var note = $("shockNote");
    if (!note) return;
    var worst = res.rateShockTable[res.rateShockTable.length - 1];
    note.textContent = "At " + (worst.pts > 0 ? "+" + worst.pts : worst.pts) + " points the line costs " +
      money(worst.totalInterest) + " of interest over " + (res.inputs.drawYears + res.inputs.repayYears) +
      " years and its repayment payment rises to " + money(worst.repayPayment) + " a month.";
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
    setValue("homeValue", D.homeValue);
    setValue("mortgageBalance", D.mortgageBalance);
    setValue("maxCltv", D.maxCltvPct);
    setValue("amount", D.amount);
    setValue("helRate", D.helRatePct);
    setValue("helTerm", D.helTermYears);
    setValue("helClosing", D.helClosingPct);
    setValue("helFlatFee", D.helFlatFee);
    setValue("helocRate", D.helocRatePct);
    setValue("drawYears", D.drawYears);
    setValue("repayYears", D.repayYears);
    setValue("helocClosing", D.helocClosingFee);
    setValue("helocAnnual", D.helocAnnualFee);
    setValue("rateChange", D.rateChangePts);
    setValue("horizonYears", String(D.horizonYears));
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
    lines.push("Home: " + money(res.homeValue) + ", " + money(res.inputs.mortgageBalance) + " owed, " +
      money(res.equityAvailable) + " borrowable at " + percent(res.inputs.maxCltvPct, 0) + " combined LTV");
    lines.push("Borrowing: " + money(res.amount) + " (" + percent(res.cltvAfter, 0) + " combined loan-to-value)");
    lines.push("Fixed loan: " + money(res.hel.payment) + " a month for " + res.inputs.helTermYears +
      " years, " + money(res.hel.totalInterest) + " of interest, " + money(res.hel.fees) + " closing");
    lines.push("HELOC: " + money(res.heloc.drawPayment) + " interest-only for " + res.inputs.drawYears +
      " years, then " + money(res.heloc.repayPayment) + " for " + res.inputs.repayYears + " years, " +
      money(res.heloc.totalInterest) + " of interest");
    lines.push("At " + res.horizonYears + " years: loan " + money(res.netHel) + ", line " +
      money(res.netHeloc) + " - " + (res.cheaper === "tie" ? "level" : PLAIN[res.cheaper] + " cheaper by " +
      money(res.margin)));
    lines.push("Estimate only - Equity Borrowing Math");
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
