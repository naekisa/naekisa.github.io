/*!
 * Commute vs. Remote Work — UI layer
 * Reads the form, calls CommuteCalc.compute(), and paints the comparison.
 * No network requests, no storage, no third-party scripts.
 */
(function () {
  "use strict";

  var core = window.CommuteCalc;
  var D = core.DEFAULTS;
  var $ = function (id) { return document.getElementById(id); };

  var state = {
    currency: D.currency,
    distanceUnit: D.distanceUnit
  };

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
        style: "currency",
        currency: state.currency,
        minimumFractionDigits: d,
        maximumFractionDigits: d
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
        style: "currency",
        currency: state.currency,
        minimumFractionDigits: d,
        maximumFractionDigits: d
      }).format(value);
    } catch (err) {
      return (CURRENCY_SYMBOL[state.currency] || "") + number(value, d);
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

  function distance(value) {
    return number(value, 0) + " " + (state.distanceUnit === "km" ? "km" : "mi");
  }

  function signedMoney(value) {
    if (value === null || !isFinite(value)) return "—";
    var s = money(Math.abs(value));
    return (value < 0 ? "−" : "") + s;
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
      distanceUnit: state.distanceUnit,
      oneWayDistance: num("oneWay"),
      daysPerWeek: parseInt($("daysPerWeek").value, 10) || 5,
      weeksPerYear: num("weeksPerYear"),
      remoteDaysPerWeek: parseInt($("remoteDays").value, 10) || 0,
      minutesEachWay: num("minutesEachWay"),
      mpg: num("mpg"),
      fuelPricePerGal: num("fuelPrice"),
      wearPerDistance: num("wearPerDistance"),
      parkingPerDay: num("parkingPerDay"),
      tollsPerDay: num("tollsPerDay"),
      homeOfficePerDay: num("homeOfficePerDay"),
      timeValuePerHour: num("timeValuePerHour")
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
    if (res.savingsCash >= 0) {
      verdict.classList.remove("is-negative");
      if (res.remoteDaysPerWeek > 0) {
        $("verdictLabel").textContent = "Working " + res.remoteDaysPerWeek +
          (res.remoteDaysPerWeek === 1 ? " day" : " days") + " from home saves";
        $("verdictValue").textContent = money(res.savingsCash) + " a year";
        $("verdictSub").textContent =
          "That is " + money(res.perRemoteDay) + " per remote day and " + number(res.savingsHours, 0) +
          " hours a year not spent travelling" +
          (res.effectiveHourly !== null && res.effectiveHourly > 0
            ? " — about " + moneyExact(res.effectiveHourly) + " for every hour of commute given up."
            : ".");
      } else {
        $("verdictLabel").textContent = "Commuting every working day costs";
        $("verdictValue").textContent = money(res.current.totalCash) + " a year";
        $("verdictSub").textContent =
          res.current.commuteDaysPerYear + " commute days, " + distance(res.current.miles) +
          " driven and " + number(res.current.hours, 0) + " hours in the car. Change the remote days to see what each one is worth.";
      }
    } else {
      verdict.classList.add("is-negative");
      $("verdictLabel").textContent = "Remote days cost you money here";
      $("verdictValue").textContent = money(Math.abs(res.savingsCash)) + " more a year";
      $("verdictSub").textContent =
        "Your home-office cost per remote day (" + moneyExact(res.homeOfficePerDay) +
        ") is higher than the driving cost of the commute it replaces (" + moneyExact(res.costPerCommuteDay || 0) + " a day).";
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
    $("statNow").textContent = money(res.current.totalCash);
    $("statNowSub").textContent = res.current.commuteDaysPerYear + " commute days a year";
    $("statEveryDay").textContent = money(res.everyDay.totalCash);
    $("statEveryDaySub").textContent = "with no remote days";
    $("statSaved").textContent = signedMoney(res.savingsCash);
    $("statSavedSub").textContent = "per year, cash only";
    $("statHours").textContent = number(res.savingsHours, 0) + " h";
    $("statHoursSub").textContent = "a year not commuting";
    $("statPerDay").textContent = res.costPerCommuteDay === null ? "—" : moneyExact(res.costPerCommuteDay);
    $("statPerDaySub").textContent = "cash cost of one commute day";
    $("statHourly").textContent = res.effectiveHourly === null ? "—" : moneyExact(res.effectiveHourly);
    $("statHourlySub").textContent = "saved per hour not driven";
    $("statMiles").textContent = distance(res.milesAvoided);
    $("statMilesSub").textContent = "not driven this year";
    $("statFullyRemote").textContent = signedMoney(res.fullyRemoteCash);
    $("statFullyRemoteSub").textContent = "a year against the drive";

    /* ----- comparison table ----- */
    var rows = [
      { key: "everyDay", label: "Commute every day", o: res.everyDay, remote: 0 },
      { key: "current", label: "Your schedule", o: res.current, remote: res.remoteDaysPerWeek },
      { key: "fullyRemote", label: "Fully remote", o: res.fullyRemote, remote: res.daysPerWeek }
    ];
    var cheapest = Math.min.apply(null, rows.map(function (r) { return r.o.totalCash; }));
    $("compareBody").innerHTML = rows.map(function (r) {
      var isBest = Math.abs(r.o.totalCash - cheapest) < 1e-9;
      var isMine = r.key === "current";
      return '<tr class="' + (isBest ? "is-best" : "") + '">' +
        '<th scope="row">' + escapeHtml(r.label) +
        (r.remote > 0 ? ' <span class="opts__sub">' + r.remote + " remote day" + (r.remote === 1 ? "" : "s") + "</span>" : "") +
        (isMine ? ' <span class="best-tag">yours</span>' : "") + "</th>" +
        "<td>" + r.o.commuteDaysPerYear + "</td>" +
        "<td>" + distance(r.o.miles) + "</td>" +
        "<td><strong>" + money(r.o.totalCash) + "</strong>" +
        '<span class="opts__sub">' + money(r.o.homeOfficeCost) + " home office</span></td>" +
        "<td>" + number(r.o.hours, 0) + " h</td>" +
        "</tr>";
    }).join("");

    /* ----- details ----- */
    var c = res.current;
    $("detailFuel").textContent = money(c.fuelCost) + " for " + distance(c.miles);
    $("detailWear").textContent = money(c.wearCost) + " at " + moneyExact(res.wearPerDistance) +
      "/" + (state.distanceUnit === "km" ? "km" : "mi");
    $("detailParking").textContent = money(c.parkingCost) + " parking + " + money(c.tollsCost) + " tolls";
    $("detailHome").textContent = res.remoteDaysPerYear > 0
      ? money(c.homeOfficeCost) + " over " + res.remoteDaysPerYear + " remote days"
      : "none — no remote days";
    $("detailHours").textContent = number(c.hours, 1) + " h a year (" + number(c.hours * 60, 0) + " minutes)";
    $("detailTimeValue").textContent = res.timeValuePerHour > 0
      ? money(c.timeValue) + " at " + moneyExact(res.timeValuePerHour) + "/hour"
      : "off — time is not priced";
    $("detailEveryDay").textContent = money(res.everyDay.totalCash) + " a year";
    $("detailWithTime").textContent = money(res.current.totalWithTime) + " a year including time";

    renderChart(res);
  }

  /* ------------------------------------------------------------------ */
  /* chart: annual cost by number of remote days                         */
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
    data.forEach(function (d) { values.push(d.cash, d.withTime); });
    values.push(0);
    var maxV = Math.max.apply(null, values);
    var minV = Math.min.apply(null, values);
    var span = maxV - minV;
    if (span < 1) { maxV += 1; minV -= 1; span = 2; }
    maxV += span * 0.10;
    minV = Math.min(0, minV - span * 0.04);

    var step = niceStep(maxV - minV, 5);
    var ticks = [];
    for (var t = Math.ceil(minV / step) * step; t <= maxV + 1e-9; t += step) ticks.push(t);

    var lastDay = res.daysPerWeek;
    function x(days) { return pad.l + (lastDay === 0 ? 0.5 : days / lastDay) * iw; }
    function y(value) { return pad.t + ((maxV - value) / (maxV - minV)) * ih; }

    var lineFor = function (key) {
      return data.map(function (d, i) {
        return (i === 0 ? "M" : "L") + x(d.remoteDaysPerWeek).toFixed(1) + " " + y(d[key]).toFixed(1);
      }).join(" ");
    };

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Annual cost with 0 to ' +
      lastDay + " remote days a week. With " + res.remoteDaysPerWeek + " remote days: " +
      escapeHtml(money(res.current.totalCash)) + " in cash, or " + escapeHtml(money(res.current.totalWithTime)) +
      " if the travelling time is valued at " + escapeHtml(moneyExact(res.timeValuePerHour)) + ' an hour.">');

    ticks.forEach(function (v) {
      var yy = y(v);
      if (yy < pad.t - 1 || yy > pad.t + ih + 1) return;
      svg.push('<line class="chart-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (pad.l + iw) + '" y2="' + yy.toFixed(1) + '"/>');
      svg.push('<text class="chart-axis-text" x="' + (pad.l - 10) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' +
        escapeHtml(compactMoney(v, step)) + "</text>");
    });

    svg.push('<path class="chart-line chart-line--main" d="' + lineFor("withTime") + '"/>');
    svg.push('<path class="chart-line chart-line--alt" d="' + lineFor("cash") + '"/>');

    var chosen = data[res.remoteDaysPerWeek];
    if (chosen) {
      svg.push('<line class="payback-marker" x1="' + x(chosen.remoteDaysPerWeek).toFixed(1) + '" y1="' + pad.t +
        '" x2="' + x(chosen.remoteDaysPerWeek).toFixed(1) + '" y2="' + (pad.t + ih) + '"/>');
      svg.push('<circle class="chart-dot chart-dot--alt" cx="' + x(chosen.remoteDaysPerWeek).toFixed(1) +
        '" cy="' + y(chosen.cash).toFixed(1) + '" r="4.5"/>');
      svg.push('<circle class="chart-dot chart-dot--main" cx="' + x(chosen.remoteDaysPerWeek).toFixed(1) +
        '" cy="' + y(chosen.withTime).toFixed(1) + '" r="4.5"/>');
    }

    data.forEach(function (d) {
      var xx = x(d.remoteDaysPerWeek);
      var label = d.remoteDaysPerWeek === 0 ? "None" : String(d.remoteDaysPerWeek);
      var anchor = d.remoteDaysPerWeek === 0 ? "start" : (d.remoteDaysPerWeek === lastDay ? "end" : "middle");
      svg.push('<text class="chart-axis-text" x="' + xx.toFixed(1) + '" y="' + (pad.t + ih + 24) + '" text-anchor="' + anchor + '">' + label + "</text>");
    });
    svg.push("</svg>");
    host.innerHTML = svg.join("");

    var note = $("chartNote");
    if (note) {
      note.textContent = "Each point is one full year at that many remote days a week: the lower line is cash out of " +
        "pocket, the upper line adds the travelling time valued at " + moneyExact(res.timeValuePerHour) +
        " an hour. The dashed line marks your schedule.";
    }
  }

  /* ------------------------------------------------------------------ */
  /* unit and currency switching                                         */
  /* ------------------------------------------------------------------ */

  function setValue(id, value) {
    var el = $(id);
    if (el) el.value = value;
  }

  function round(value, digits) {
    var f = Math.pow(10, digits || 0);
    return Math.round(value * f) / f;
  }

  function switchDistanceUnit(next) {
    if (next === state.distanceUnit) return;
    var convert = next === "km" ? core.KM_PER_MILE : core.MILES_PER_KM;
    var oneWay = num("oneWay");
    var wear = num("wearPerDistance");
    state.distanceUnit = next;
    setValue("oneWay", round(oneWay * convert, 0));
    setValue("wearPerDistance", round(wear / convert, 3));
    var wearUnit = $("wearUnit");
    if (wearUnit) wearUnit.textContent = "/ " + (next === "km" ? "km" : "mi");
    paint();
  }

  function syncCurrency() {
    var symbol = CURRENCY_SYMBOL[state.currency] || "";
    document.querySelectorAll(".prefix.currency").forEach(function (el) {
      el.textContent = symbol;
    });
  }

  /* ------------------------------------------------------------------ */
  /* reset + copy                                                        */
  /* ------------------------------------------------------------------ */

  function resetAll() {
    state.currency = D.currency;
    state.distanceUnit = D.distanceUnit;
    setValue("oneWay", D.oneWayDistance);
    setValue("daysPerWeek", String(D.daysPerWeek));
    setValue("weeksPerYear", D.weeksPerYear);
    setValue("remoteDays", String(D.remoteDaysPerWeek));
    setValue("minutesEachWay", D.minutesEachWay);
    setValue("mpg", D.mpg);
    setValue("fuelPrice", D.fuelPricePerGal);
    setValue("wearPerDistance", D.wearPerDistance);
    setValue("parkingPerDay", D.parkingPerDay);
    setValue("tollsPerDay", D.tollsPerDay);
    setValue("homeOfficePerDay", D.homeOfficePerDay);
    setValue("timeValuePerHour", D.timeValuePerHour);
    setValue("currency", D.currency);
    setValue("distanceUnit", D.distanceUnit);
    var wearUnit = $("wearUnit");
    if (wearUnit) wearUnit.textContent = "/ mi";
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
    lines.push("Commute cost over a year — " + res.remoteDaysPerWeek + " remote days a week");
    lines.push("Commute: " + distance(res.commuteDistancePerDay) + " a day, " + res.daysPerWeek +
      " days a week, " + res.weeksPerYear + " weeks a year");
    lines.push("Every working day in the office: " + money(res.everyDay.totalCash) + " a year, " +
      number(res.everyDay.hours, 0) + " hours");
    lines.push("Your schedule: " + money(res.current.totalCash) + " a year, " +
      number(res.current.hours, 0) + " hours");
    lines.push("Saved by remote days: " + money(res.savingsCash) + " and " +
      number(res.savingsHours, 0) + " hours a year");
    lines.push("Fully remote: " + money(res.fullyRemote.totalCash) + " a year");
    lines.push("Estimates only — excludes insurance, depreciation beyond the wear rate you enter, and any employer rules.");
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

    form.addEventListener("input", paint);
    form.addEventListener("change", paint);
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    $("distanceUnit").addEventListener("change", function () { switchDistanceUnit(this.value); });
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
