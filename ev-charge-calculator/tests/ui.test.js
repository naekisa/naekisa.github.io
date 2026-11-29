/*
 * UI integration tests — app.js running against the DOM stub, starting from the
 * real default values in index.html. Checks formatting, unit switching,
 * TOU/public-charging inputs, the negative-savings state, reset and copy.
 */
function runUiTests() {
  var passed = 0;
  var failed = 0;
  var failures = [];

  function ok(cond, msg) {
    if (cond) { passed += 1; } else { failed += 1; failures.push(msg); }
  }

  function text(id) {
    var el = document.getElementById(id);
    return el ? String(el.textContent) : "<missing:" + id + ">";
  }

  function set(id, value) {
    var el = document.getElementById(id);
    el.value = value;
  }

  function fire(id, type) {
    var evt = type || "input";
    document.getElementById(id).dispatch(evt);
    // Real events bubble to the form, where app.js keeps its main listener.
    var form = document.getElementById("calcForm");
    if (form && form.id !== id) form.dispatch(evt);
  }

  /* ---- initial render from the page's default values ---- */
  ok(text("statEvMonth") === "$58.29", "default EV monthly cost, got " + text("statEvMonth"));
  ok(text("statGasMonth") === "$137.14", "default gas monthly cost, got " + text("statGasMonth"));
  ok(text("verdictValue") === "$78.86", "default verdict value, got " + text("verdictValue"));
  ok(text("verdictSub").indexOf("58%") !== -1, "verdict mentions the percentage saved, got " + text("verdictSub"));
  ok(text("statAnnual") === "$946", "default annual savings, got " + text("statAnnual"));
  ok(text("statFiveYear") === "$4,731", "default five-year savings, got " + text("statFiveYear"));
  ok(text("statCo2") === "3.0 t", "default CO2 avoided, got " + text("statCo2"));
  ok(text("statChargeTime") === "6 h 30 min", "default charge time, got " + text("statChargeTime"));
  ok(text("statChargeSub").indexOf("20→80%") !== -1, "charge sub-label, got " + text("statChargeSub"));
  ok(text("statEvPerMile") === "$0.049/mi", "default EV cost per mile, got " + text("statEvPerMile"));
  ok(text("statGasPerMile") === "$0.114/mi", "default gas cost per mile, got " + text("statGasPerMile"));
  ok(text("detailKwh") === "343 kWh / month", "default kWh detail, got " + text("detailKwh"));
  ok(text("detailGal") === "42.9 gal / month", "default gallon detail, got " + text("detailGal"));
  ok(text("detailRate") === "$0.170 / kWh", "default blended rate, got " + text("detailRate"));
  ok(text("detailRange") === "24 mi / hour", "default range per hour, got " + text("detailRange"));
  ok(text("detailSession") === "50.0 kWh from the wall", "default session energy, got " + text("detailSession"));
  ok(document.getElementById("payback").hidden === true, "payback hidden without a premium");
  ok(document.getElementById("warningBox").hidden === true, "no warnings for defaults");

  var barEv = document.getElementById("barEvFill").style.width;
  ok(typeof barEv === "string" && barEv.indexOf("42.") === 0, "EV bar width proportional, got " + barEv);

  var chart = document.getElementById("savingsChart").innerHTML;
  ok(chart.indexOf("<svg") === 0, "chart renders an svg");
  ok(chart.indexOf("chart-line") !== -1, "chart has a line path");
  ok(chart.indexOf("Start") !== -1 && chart.indexOf("5 yr") !== -1, "chart has x-axis labels");
  ok(text("chartNote").indexOf("saved") !== -1, "chart note reports savings, got " + text("chartNote"));

  /* ---- live change: half the distance ---- */
  set("distance", "600");
  fire("distance", "input");
  ok(text("statEvMonth") === "$29.14", "EV cost halves with distance, got " + text("statEvMonth"));
  ok(text("statGasMonth") === "$68.57", "gas cost halves with distance, got " + text("statGasMonth"));

  /* ---- currency switch ---- */
  set("currency", "EUR");
  fire("currency", "change");
  ok(text("statEvMonth") === "€29.14", "currency switch re-renders, got " + text("statEvMonth"));
  ok(document.getElementById("currencyPrefix").textContent === "€", "currency prefix updated");

  /* ---- unit system: US → metric ---- */
  __segButtons[1].dispatch("click");
  ok(document.getElementById("distanceUnit").textContent === "km", "distance unit label switches to km");
  ok(Number(document.getElementById("distance").value) === 966, "600 mi converts to 966 km, got " + document.getElementById("distance").value);
  ok(document.getElementById("evEfficiencyUnit").value === "kwh_per_100km", "EV unit switches to kWh/100km");
  ok(Number(document.getElementById("evEfficiency").value) === 17.8, "3.5 mi/kWh converts to 17.8 kWh/100km, got " + document.getElementById("evEfficiency").value);
  ok(document.getElementById("gasEfficiencyUnit").value === "l_per_100km", "gas efficiency unit switches");
  ok(Math.abs(Number(document.getElementById("gasEfficiency").value) - 8.4) < 0.05, "28 MPG converts to ~8.4 L/100km");
  ok(document.getElementById("gasPriceUnit").value === "per_liter", "gas price unit switches to per liter");
  ok(Math.abs(Number(document.getElementById("gasPrice").value) - 0.845) < 0.002, "3.20/gal converts to ~0.845/L");
  ok(text("detailGal").indexOf(" L / month") !== -1, "gallon detail becomes liters, got " + text("detailGal"));
  ok(text("statEvMonth") === "€29.23", "cost survives unit switch, got " + text("statEvMonth"));

  /* ---- back to US ---- */
  __segButtons[0].dispatch("click");
  ok(document.getElementById("distanceUnit").textContent === "mi", "distance unit returns to mi");
  ok(Number(document.getElementById("distance").value) === 600, "distance returns to 600, got " + document.getElementById("distance").value);

  /* ---- public charging share ---- */
  set("publicShare", "25");
  fire("publicShare", "input");
  ok(text("detailRate").indexOf("0.240") !== -1, "blended rate includes public charging, got " + text("detailRate"));
  ok(text("detailRate").indexOf("25% public") !== -1, "rate detail shows public share, got " + text("detailRate"));

  /* ---- time-of-use ---- */
  document.getElementById("touEnabled").checked = true;
  fire("touEnabled", "change");
  ok(document.getElementById("touFields").hidden === false, "TOU fields become visible");
  ok(text("detailRate").indexOf("0.229") !== -1, "TOU + public blend applied, got " + text("detailRate"));

  document.getElementById("offPeakShare").value = "50";
  document.getElementById("offPeakShare").dispatch("input");
  ok(document.getElementById("offPeakShareOut").textContent === "50%", "off-peak share readout updates");
  fire("offPeakShare", "input");
  ok(text("detailRate").indexOf("0.270") !== -1, "50/50 blend recalculates, got " + text("detailRate"));

  /* ---- negative savings state ---- */
  document.getElementById("touEnabled").checked = false;
  fire("touEnabled", "change");
  set("publicShare", "0");
  set("elecRate", "1.5");
  fire("elecRate", "input");
  ok(document.getElementById("verdict").classList.contains("is-negative"), "verdict turns negative when gas is cheaper");
  ok(text("verdictLabel") === "Gasoline is cheaper by", "negative verdict label, got " + text("verdictLabel"));
  ok(document.getElementById("savingsChart").innerHTML.indexOf("is-negative") !== -1, "chart draws a negative series");

  /* ---- invalid input is reported, not silently wrong ---- */
  document.getElementById("socEnd").value = "10";
  fire("socEnd", "input");
  ok(document.getElementById("warningBox").hidden === false, "reversed state of charge shows a warning");
  ok(document.getElementById("warningBox").innerHTML.indexOf("higher than") !== -1,
    "warning explains the charge target, got " + document.getElementById("warningBox").innerHTML);

  /* ---- reset ---- */
  document.getElementById("resetBtn").dispatch("click");
  ok(Number(document.getElementById("distance").value) === 1200, "reset restores distance");
  ok(Number(document.getElementById("elecRate").value) === 0.17, "reset restores electricity rate");
  ok(Number(document.getElementById("socEnd").value) === 80, "reset restores charge target");
  ok(document.getElementById("touEnabled").checked === false, "reset clears TOU");
  ok(text("verdictValue") === "$78.86", "reset restores the verdict in the default currency, got " + text("verdictValue"));
  ok(text("formNote").indexOf("Reset") !== -1, "reset confirmation shown");

  /* ---- copy summary ---- */
  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("EV vs. gasoline") === 0, "copy summary starts with the title");
  ok(copied.indexOf("Savings:") !== -1, "copy summary includes savings");
  ok(copied.indexOf("undefined") === -1 && copied.indexOf("NaN") === -1, "copy summary has no NaN/undefined");
  ok(text("formNote").indexOf("copied") !== -1, "copy confirmation shown");

  /* ---- nothing rendered contains NaN or undefined ---- */
  var ids = Object.keys(__byId);
  var bad = [];
  ids.forEach(function (id) {
    var el = __byId[id];
    [el.textContent, el.innerHTML].forEach(function (s) {
      if (typeof s === "string" && (s.indexOf("NaN") !== -1 || s.indexOf("undefined") !== -1)) {
        bad.push(id + ": " + s.slice(0, 80));
      }
    });
  });
  ok(bad.length === 0, "no NaN/undefined in rendered output: " + bad.join(" | "));

  return { passed: passed, failed: failed, failures: failures };
}

JSON.stringify(runUiTests());
