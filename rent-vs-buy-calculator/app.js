/*!
 * Rent vs. Buy — UI layer
 * Reads the form, calls RentBuyCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.RentBuyCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = { currency: D.currency };
  var CURRENCY_SYMBOL = {
    USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩", INR: "₹"
  };
  var NAME = { buy: "Buying", rent: "Renting" };
  var PLAIN = { buy: "buying", rent: "renting" };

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
      price: num("price"),
      downPct: num("downPct"),
      ratePct: num("rate"),
      termYears: num("termYears"),
      closingPct: num("closingPct"),
      taxPct: num("taxPct"),
      insurancePerYear: num("insurance"),
      hoaPerMonth: num("hoa"),
      maintPct: num("maintPct"),
      appreciationPct: num("appreciation"),
      sellPct: num("sellPct"),
      rentPerMonth: num("rent"),
      rentersInsurancePerMonth: num("rentersIns"),
      rentGrowthPct: num("rentGrowth"),
      investPct: num("investReturn"),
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
    var verdict = $("verdict");
    verdict.classList.remove("is-negative");
    if (res.better === "tie") {
      $("verdictLabel").textContent = "Level after " + horizon + " years";
      $("verdictValue").textContent = "within " + money(res.margin);
      $("verdictSub").textContent = "Buying " + money(res.buyerWealth) + " against renting " +
        money(res.renterWealth) + " — at these numbers the money does not decide it.";
    } else {
      $("verdictLabel").textContent = "Ahead after " + horizon + " years: " + PLAIN[res.better];
      $("verdictValue").textContent = money(res.margin) + " ahead";
      $("verdictSub").textContent = "Buying " + money(res.buyerWealth) + " against renting " +
        money(res.renterWealth) + " in wealth" +
        (res.better === "buy"
          ? (res.breakEvenMonth !== null ? ", crossing over in " + duration(res.breakEvenMonth) + "." : ".")
          : (res.breakEvenMonth !== null ? " · buying only pulls ahead in " + duration(res.breakEvenMonth) + "." : "."));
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
    $("statBuy").textContent = money(res.buyerWealth);
    $("statBuySub").textContent = "house worth " + money(res.homeValue) + ", " + money(res.saleNet) +
      " after selling costs and the loan";
    $("statRent").textContent = money(res.renterWealth);
    $("statRentSub").textContent = "the same starting cash, invested at " + percent(res.inputs.investPct);

    $("statGap").textContent = money(res.margin);
    $("statGapSub").textContent = PLAIN[res.better === "tie" ? "rent" : res.better] + " ahead over " + horizon +
      " years · " + money(res.margin / (horizon * 12)) + " a month";

    $("statMonthly").textContent = money(res.monthlyOwner);
    $("statMonthlySub").textContent = "rent " + money(res.monthlyRent) + " · " +
      (res.monthlyGap >= 0
        ? "owning costs " + money(res.monthlyGap) + " more a month"
        : "owning costs " + money(-res.monthlyGap) + " less a month");

    $("statCash").textContent = money(res.cashToClose);
    $("statCashSub").textContent = money(res.downPayment) + " down plus " + money(res.closingCosts) + " closing";

    $("statSale").textContent = money(res.saleNet);
    $("statSaleSub").textContent = "sale at " + money(res.homeValue) + " with " + money(res.balance) + " still owed";

    if (res.breakEvenMonth === null) {
      $("statBreakEven").textContent = "not within 30 years";
      $("statBreakEvenSub").textContent = "at these numbers buying never catches up";
    } else if (res.breakEvenWithinHorizon) {
      $("statBreakEven").textContent = duration(res.breakEvenMonth);
      $("statBreakEvenSub").textContent = "buying pulls ahead inside your " + horizon + " years";
    } else {
      $("statBreakEven").textContent = duration(res.breakEvenMonth);
      $("statBreakEvenSub").textContent = "after the " + horizon + " years you entered";
    }

    $("statInterest").textContent = money(res.interestTotal);
    $("statInterestSub").textContent = "mortgage interest over " + horizon + " years · " +
      money(res.principalTotal) + " of principal";

    /* ----- comparison table ----- */
    $("compareBody").innerHTML = ["buy", "rent"].map(function (key) {
      var isBest = res.better === key;
      var start = res.cashToClose;
      var paid = key === "buy" ? res.ownerOutTotal : res.renterOutTotal;
      var asset = key === "buy" ? res.homeValue : res.portfolio;
      var owed = key === "buy" ? res.balance : 0;
      var worth = key === "buy" ? res.saleNet : res.portfolio;
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        "<th scope=\"row\">" + NAME[key] +
        (isBest ? ' <span class="best-tag">ahead</span>' : "") + "</th>" +
        "<td>" + money(start) + "</td>" +
        "<td>" + money(paid) + "</td>" +
        "<td>" + money(asset) + "</td>" +
        "<td>" + (owed > 0 ? money(owed) : "—") + "</td>" +
        "<td><strong>" + money(worth) + "</strong></td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    $("detailCash").textContent = money(res.inputs.price) + " at " + percent(res.inputs.downPct, 0) + " down = " +
      money(res.downPayment) + " plus " + percent(res.inputs.closingPct) + " closing = " + money(res.cashToClose);
    $("detailPayments").textContent = "buying " + money(res.ownerOutTotal) + " over " + horizon +
      " years · renting " + money(res.renterOutTotal);
    $("detailLoan").textContent = money(res.loan) + " borrowed at " + percent(res.inputs.ratePct, 2) + " for " +
      res.inputs.termYears + " years = " + money(res.payment) + " a month; " + money(res.balance) + " left at the end";
    $("detailSale").textContent = "worth " + money(res.homeValue) + " · selling at " + percent(res.inputs.sellPct) +
      " costs " + money(res.homeValue - res.saleNet - res.balance) + " · net cash " + money(res.saleNet);
    $("detailBreakEven").textContent = res.breakEvenMonth === null
      ? "buying does not catch up within 30 years at these numbers"
      : "buying pulls ahead at " + duration(res.breakEvenMonth) + " (" + res.breakEvenMonth + " months)";

    /* ----- break-even note ----- */
    var note = $("breakEvenNote");
    note.hidden = false;
    if (res.breakEvenMonth === null) {
      note.textContent = "At these numbers renting stays ahead for thirty years. A longer holding period, faster " +
        "appreciation, cheaper borrowing or a higher rent would narrow the gap — the inputs are yours to change.";
    } else if (res.breakEvenWithinHorizon) {
      note.textContent = "Buying pulls ahead in " + duration(res.breakEvenMonth) + " and adds " + money(res.margin) +
        " by the end of your " + horizon + " years. Sell before " + duration(res.breakEvenMonth) +
        " and the closing, selling and ownership costs have not been repaid.";
    } else {
      note.textContent = "Buying only pulls ahead at " + duration(res.breakEvenMonth) + ", after the " + horizon +
        " years you entered. On a " + horizon + "-year stay, renting leaves you " + money(res.margin) + " ahead.";
    }

    renderChart(res);
    renderHolding(res);
  }

  function plural(count, word) {
    return number(count) + " " + word + (count === 1 ? "" : "s");
  }

  /* ------------------------------------------------------------------ */
  /* wealth chart                                                        */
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

  /** annual samples of the monthly series, plus the final month */
  function annualSamples(series, horizon) {
    var out = [];
    for (var y = 0; y <= horizon; y++) {
      var idx = Math.min(y * 12, series.length - 1);
      out.push({ year: y, buy: series[idx].buy, rent: series[idx].rent });
    }
    return out;
  }

  function renderChart(res) {
    var host = $("costChart");
    if (!host) return;

    var data = annualSamples(res.series, res.horizonYears);
    var years = res.horizonYears;
    var W = 720, H = 300;
    var pad = { t: 26, r: 26, b: 38, l: 82 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;

    var values = [0];
    data.forEach(function (p) { values.push(p.buy, p.rent); });
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV || 1;
    maxV += span * 0.1;
    minV -= span * 0.06;

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    function x(year) { return pad.l + (year / Math.max(years, 1)) * iw; }
    function y(v) { return pad.t + ((maxV - v) / (maxV - minV)) * ih; }

    function path(key) {
      return data.map(function (p, i) {
        return (i === 0 ? "M" : "L") + x(p.year).toFixed(1) + " " + y(p[key]).toFixed(1);
      }).join(" ");
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Wealth after ' + years +
      " years: buying " + escapeHtml(money(res.buyerWealth)) + ", renting " +
      escapeHtml(money(res.renterWealth)) + '.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) +
        '" text-anchor="end">' + escapeHtml(compactMoney(v)) + "</text>");
    });

    if (minV < 0 && maxV > 0) {
      svg.push('<line class="chart-zero" x1="' + pad.l + '" y1="' + y(0).toFixed(1) + '" x2="' + (pad.l + iw) +
        '" y2="' + y(0).toFixed(1) + '"/>');
    }

    ["buy", "rent"].forEach(function (key) {
      svg.push('<path class="chart-line chart-line--' + key + '" d="' + path(key) + '"/>');
    });

    if (res.breakEvenMonth !== null && res.breakEvenMonth <= years * 12) {
      var bx = x(res.breakEvenMonth / 12);
      svg.push('<line class="payback-marker" x1="' + bx.toFixed(1) + '" y1="' + pad.t + '" x2="' + bx.toFixed(1) +
        '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<text class="payback-label" x="' + (bx + 5).toFixed(1) + '" y="' + (pad.t + 12) + '">crossover</text>');
    }

    var last = data[data.length - 1];
    ["buy", "rent"].forEach(function (key) {
      svg.push('<circle class="chart-dot chart-dot--' + key + '" cx="' + x(last.year).toFixed(1) + '" cy="' +
        y(last[key]).toFixed(1) + '" r="4"/>');
    });

    var xStep = years <= 5 ? 1 : (years <= 10 ? 2 : (years <= 20 ? 5 : 5));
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

    var note = $("chartNote");
    if (note) {
      note.textContent = "After " + years + " years: buying leaves " + money(res.buyerWealth) + ", renting " +
        money(res.renterWealth) + ". " + (res.better === "tie"
          ? "The two are level at these numbers."
          : NAME[res.better] + " is " + money(res.margin) + " ahead.");
    }
  }

  /* ------------------------------------------------------------------ */
  /* holding-period table                                                */
  /* ------------------------------------------------------------------ */

  function renderHolding(res) {
    var body = $("holdingBody");
    if (!body) return;

    body.innerHTML = res.horizonsTable.map(function (row) {
      var current = row.years === res.horizonYears;
      function cell(key) {
        var isBest = row.better === key;
        return "<td" + (isBest ? ' class="is-best-cell"' : "") + ">" +
          (isBest ? "<strong>" : "") + money(row[key]) + (isBest ? "</strong>" : "") + "</td>";
      }
      return "<tr" + (current ? ' class="is-current"' : "") + '><th scope="row">' + row.years +
        (current ? ' <span class="best-tag">you</span>' : "") + "</th>" +
        cell("buy") + cell("rent") + "<td>" +
        (row.better === "tie" ? "level" : PLAIN[row.better]) + "</td></tr>";
    }).join("");

    var note = $("holdingNote");
    if (!note) return;
    var firstBuy = res.horizonsTable.filter(function (r) { return r.better === "buy"; })[0];
    note.textContent = res.better === "buy"
      ? "You picked " + res.horizonYears + " years, where buying is " + money(res.margin) + " ahead." +
        (firstBuy ? " Buying first wins at " + firstBuy.years + " years in this table." : "")
      : "You picked " + res.horizonYears + " years, where renting is " + money(res.margin) + " ahead." +
        (firstBuy ? " Buying only wins from " + firstBuy.years + " years in this table." : "");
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
    setValue("price", D.price);
    setValue("downPct", D.downPct);
    setValue("rate", D.ratePct);
    setValue("termYears", D.termYears);
    setValue("closingPct", D.closingPct);
    setValue("taxPct", D.taxPct);
    setValue("insurance", D.insurancePerYear);
    setValue("hoa", D.hoaPerMonth);
    setValue("maintPct", D.maintPct);
    setValue("appreciation", D.appreciationPct);
    setValue("sellPct", D.sellPct);
    setValue("rent", D.rentPerMonth);
    setValue("rentersIns", D.rentersInsurancePerMonth);
    setValue("rentGrowth", D.rentGrowthPct);
    setValue("investReturn", D.investPct);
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
    lines.push("Home: " + money(res.inputs.price) + ", " + percent(res.inputs.downPct, 0) + " down (" +
      money(res.downPayment) + "), " + money(res.cashToClose) + " cash to close, held " + res.horizonYears + " years");
    lines.push("Buying: payment " + money(res.payment) + " a month, all-in " + money(res.monthlyOwner) +
      " in month one; house worth " + money(res.homeValue) + ", loan " + money(res.balance) +
      " left, net " + money(res.saleNet) + " after selling");
    lines.push("Renting: rent " + money(res.monthlyRent) + " in month one, rising " +
      percent(res.inputs.rentGrowthPct) + " a year; portfolio " + money(res.portfolio));
    lines.push("Result: " + (res.better === "tie" ? "level" : PLAIN[res.better] + " ahead by " + money(res.margin)) +
      (res.breakEvenMonth === null ? "" : "; buying pulls ahead at " + duration(res.breakEvenMonth)));
    lines.push("Estimate only - Rent or Own Math");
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
