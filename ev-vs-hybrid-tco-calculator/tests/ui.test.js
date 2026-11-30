/*
 * UI integration tests — app.js running against the DOM stub, starting from the
 * real default values in index.html. Checks the verdict, the KPI cards, the
 * comparison table, the mileage table, chart, currency, reset and copy.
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

  function html(id) {
    var el = document.getElementById(id);
    return el ? String(el.innerHTML) : "<missing:" + id + ">";
  }

  function set(id, value) {
    var el = document.getElementById(id);
    if (!el) { failed += 1; failures.push("missing input: " + id); return; }
    el.value = value;
  }

  function fire(id, type) {
    var evt = type || "input";
    var el = document.getElementById(id);
    if (el) el.dispatch(evt);
    var form = document.getElementById("calcForm");
    if (form && form.id !== id) form.dispatch(evt);
  }

  /* ---- default render ---- */

  ok(text("verdictLabel") === "Cheapest over 5 years: gas car", "verdict names the cheapest car, got " + text("verdictLabel"));
  ok(text("verdictValue") === "$142 ahead", "verdict margin, got " + text("verdictValue"));
  ok(text("verdictSub").indexOf("$31,043") !== -1 && text("verdictSub").indexOf("$27,743") !== -1,
     "verdict gives all three totals, got " + text("verdictSub"));
  ok(text("statEvTotal") === "$31,043", "EV total, got " + text("statEvTotal"));
  ok(text("statEvTotalSub").indexOf("5.4¢") !== -1, "EV cost per mile, got " + text("statEvTotalSub"));
  ok(text("statHyTotal") === "$27,884", "hybrid total, got " + text("statHyTotal"));
  ok(text("statHyTotalSub").indexOf("6.8¢") !== -1, "hybrid cost per mile, got " + text("statHyTotalSub"));
  ok(text("statGasTotal") === "$27,743", "gas total, got " + text("statGasTotal"));
  ok(text("statGasTotalSub").indexOf("10.6¢") !== -1, "gas cost per mile, got " + text("statGasTotalSub"));
  ok(text("statBest") === "gas car", "cheapest card, got " + text("statBest"));
  ok(text("statPerMile").indexOf("46.2¢") !== -1, "all-in cost per mile of the winner, got " + text("statPerMile"));
  ok(text("statBreakeven") === "23,770 mi / yr", "break-even mileage, got " + text("statBreakeven"));
  ok(text("statEnergy") === "$1,275 / $816 / $648", "year-one energy in gas/hybrid/EV order, got " + text("statEnergy"));
  ok(text("statResale") === "$16,861", "EV resale value, got " + text("statResale"));
  ok(text("statResaleSub").indexOf("44%") !== -1, "resale share of price, got " + text("statResaleSub"));
  ok(text("detailDriving").indexOf("60,000 miles") !== -1, "driving detail, got " + text("detailDriving"));
  ok(text("detailTotals") === "$31,043 / $27,884 / $27,743", "totals detail, got " + text("detailTotals"));
  ok(text("detailCostPerMile").indexOf("10.6¢") !== -1, "per-mile detail, got " + text("detailCostPerMile"));
  ok(text("breakEvenNote").indexOf("23,770") !== -1, "break-even note, got " + text("breakEvenNote"));
  ok(document.getElementById("warningBox").hidden === true, "no warnings on the defaults");

  /* ---- tables ---- */

  var table = html("compareBody");
  ok(table.indexOf("Electric car") !== -1 && table.indexOf("Hybrid") !== -1 && table.indexOf("Gas car") !== -1,
     "table lists all three cars");
  ok(table.indexOf("is-best") !== -1 && table.indexOf("cheapest") !== -1, "table marks the cheapest car");
  ok(table.indexOf("$21,139") !== -1 && table.indexOf("$13,224") !== -1, "table carries the value lost by each car");

  var mileage = html("mileageBody");
  ok(mileage.indexOf("5,000") !== -1 && mileage.indexOf("30,000") !== -1, "mileage table spans the range");
  ok(mileage.indexOf("is-best-cell") !== -1, "mileage table marks the winner of each row");
  ok(mileage.indexOf("is-current") !== -1 && mileage.indexOf("you") !== -1, "mileage table marks the entered mileage");
  ok(text("mileageNote").indexOf("23,770") !== -1, "mileage note names the break-even, got " + text("mileageNote"));

  /* ---- chart ---- */

  ok(html("costChart").indexOf("<svg") !== -1, "chart svg rendered");
  ok(html("costChart").indexOf("chart-line--ev") !== -1 && html("costChart").indexOf("chart-line--hybrid") !== -1 &&
     html("costChart").indexOf("chart-line--gas") !== -1, "chart draws three lines");
  ok(text("chartNote").indexOf("gas car") !== -1, "chart note names the winner, got " + text("chartNote"));

  /* ---- a cheaper EV flips the verdict and needs no break-even ---- */

  set("evPrice", "20000");
  fire("evPrice");
  ok(text("verdictLabel").indexOf("electric car") !== -1, "a cheaper EV wins, got " + text("verdictLabel"));
  ok(text("statBreakeven") === "already cheaper", "and needs no break-even mileage, got " + text("statBreakeven"));
  ok(text("breakEvenNote").indexOf("before a single mile") !== -1, "and the note says so, got " + text("breakEvenNote"));
  set("evPrice", "38000");
  fire("evPrice");
  ok(text("verdictValue") === "$142 ahead", "restoring the price restores the verdict, got " + text("verdictValue"));

  /* ---- an EV with dearer miles never breaks even ---- */

  set("evEfficiency", "1.5");
  set("elecRate", "0.40");
  fire("elecRate");
  ok(text("statBreakeven") === "none at any mileage", "no break-even at expensive electric miles, got " + text("statBreakeven"));
  set("evEfficiency", "3.5");
  set("elecRate", "0.17");
  fire("elecRate");

  /* ---- mileage changes the winner ---- */

  set("annualMiles", "25000");
  fire("annualMiles");
  ok(text("verdictLabel").indexOf("hybrid") !== -1, "at 25,000 miles the hybrid wins, got " + text("verdictLabel"));
  ok(text("statBreakevenSub").indexOf("you entered 25,000") !== -1, "the break-even card quotes the entered mileage, got " + text("statBreakevenSub"));
  set("annualMiles", "12000");
  fire("annualMiles");

  /* ---- horizon ---- */

  set("horizonYears", "10");
  fire("horizonYears", "change");
  ok(text("detailDriving").indexOf("10 years") !== -1, "horizon follows the select, got " + text("detailDriving"));
  ok(text("statResaleSub").indexOf("10 years") !== -1, "resale is quoted at the new horizon, got " + text("statResaleSub"));
  set("horizonYears", "5");
  fire("horizonYears", "change");

  /* ---- depreciation ---- */

  set("evDepreciation", "8");
  fire("evDepreciation");
  ok(text("statResale") !== "$16,861", "a slower depreciation rate changes the resale value, got " + text("statResale"));
  set("evDepreciation", "15");
  fire("evDepreciation");
  ok(text("statResale") === "$16,861", "restoring the rate restores the resale value");

  /* ---- zero mileage warns instead of breaking ---- */

  set("annualMiles", "0");
  fire("annualMiles");
  ok(document.getElementById("warningBox").hidden === false, "zero mileage raises a warning");
  ok(document.getElementById("warningBox").innerHTML.indexOf("miles") !== -1, "the warning mentions mileage");
  set("annualMiles", "12000");
  fire("annualMiles");
  ok(document.getElementById("warningBox").hidden === true, "clearing the input clears the warning");

  /* ---- currency ---- */

  set("currency", "GBP");
  fire("currency", "change");
  ok(text("statEvTotal").slice(0, 1) === "£", "pound prefix on the totals, got " + text("statEvTotal"));
  ok(document.querySelectorAll(".prefix.currency")[0].textContent === "£", "input prefixes switch");
  set("currency", "USD");
  fire("currency", "change");

  /* ---- reset and copy ---- */

  document.getElementById("resetBtn").dispatch("click");
  ok(String(document.getElementById("annualMiles").value) === "12000", "reset restores the mileage");
  ok(text("verdictValue") === "$142 ahead", "reset restores the verdict, got " + text("verdictValue"));

  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("Electric:") !== -1 && copied.indexOf("Hybrid:") !== -1 && copied.indexOf("Gas:") !== -1,
     "summary lists all three cars");
  ok(copied.indexOf("Break-even") !== -1, "summary carries the break-even mileage");
  ok(copied.indexOf("NaN") === -1 && copied.indexOf("undefined") === -1, "summary has no NaN or undefined");
  ok(text("formNote").indexOf("copied") !== -1, "copy confirmation shown");

  /* ---- nothing rendered contains NaN or undefined ---- */

  var bad = [];
  Object.keys(__byId).forEach(function (id) {
    var el = __byId[id];
    [el.textContent, el.innerHTML].forEach(function (s) {
      if (typeof s === "string" && (s.indexOf("NaN") !== -1 || s.indexOf("undefined") !== -1)) {
        bad.push(id + ": " + s.slice(0, 60));
      }
    });
  });
  ok(bad.length === 0, "no NaN/undefined in rendered output: " + bad.join(" | "));

  return { passed: passed, failed: failed, failures: failures };
}

JSON.stringify(runUiTests());
