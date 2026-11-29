/*
 * UI integration tests — app.js running against the DOM stub, starting from the
 * real default values in index.html. Checks the verdict, the comparison table,
 * area units, efficiency changes, currency, reset and copy.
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

  ok(text("verdictLabel").indexOf("gas furnace") !== -1, "verdict names the cheaper system, got " + text("verdictLabel"));
  ok(text("verdictValue") === "$8,360 less", "verdict value, got " + text("verdictValue"));
  ok(text("verdictSub").indexOf("$650") !== -1 && text("verdictSub").indexOf("$1,040") !== -1,
     "verdict gives both running costs, got " + text("verdictSub"));
  ok(text("statGasYear") === "$650", "furnace running cost, got " + text("statGasYear"));
  ok(text("statGasYearSub").indexOf("542 therms") !== -1, "therms, got " + text("statGasYearSub"));
  ok(text("statHpYear") === "$1,040", "heat pump running cost, got " + text("statHpYear"));
  ok(text("statHpYearSub").indexOf("6,118 kWh") !== -1, "kWh, got " + text("statHpYearSub"));
  ok(text("statDiff") === "$390", "annual difference, got " + text("statDiff"));
  ok(text("statDiffSub").indexOf("costs more") !== -1, "difference direction, got " + text("statDiffSub"));
  ok(text("statGasInstall") === "$8,000", "furnace install, got " + text("statGasInstall"));
  ok(text("statGasInstallSub").indexOf("before any incentive") !== -1, "no-incentive wording, got " + text("statGasInstallSub"));
  ok(text("statHpInstall") === "$9,800", "heat pump install after incentive, got " + text("statHpInstall"));
  ok(text("statPayback") === "never at these prices", "payback card, got " + text("statPayback"));
  ok(text("statBreakeven") === "$0.106", "break-even electricity price, got " + text("statBreakeven"));
  ok(text("statPerMmb") === "$12.50 / $20.00", "cost per MMBtu pair, got " + text("statPerMmb"));
  ok(text("detailDemand") === "52.0 MMBtu a year", "demand detail, got " + text("detailDemand"));
  ok(text("detailCop").indexOf("2.49") !== -1, "seasonal COP, got " + text("detailCop"));
  ok(text("detailTotals") === "$20,089 vs $28,449", "totals detail, got " + text("detailTotals"));
  ok(document.getElementById("warningBox").hidden === true, "no warnings on the defaults");
  ok(text("breakevenNote").indexOf("$0.170") !== -1, "break-even note names the entered price, got " + text("breakevenNote"));

  /* table */
  var table = html("compareBody");
  ok(table.indexOf("Gas furnace") !== -1 && table.indexOf("Heat pump") !== -1, "table lists both systems");
  ok(table.indexOf("is-best") !== -1 && table.indexOf("cheaper") !== -1, "table marks the cheaper system");
  ok(table.indexOf("$20,089") !== -1, "table carries the furnace total");
  ok(table.indexOf("NaN") === -1 && table.indexOf("undefined") === -1, "table has no NaN or undefined");

  /* chart */
  ok(html("costChart").indexOf("<svg") !== -1, "chart svg rendered");
  ok(html("costChart").indexOf("chart-line--furnace") !== -1 && html("costChart").indexOf("chart-line--heatpump") !== -1,
     "chart draws both lines");
  ok(text("chartNote").indexOf("never catches up") !== -1, "chart note explains the result, got " + text("chartNote"));

  /* ---- cheap electricity flips the verdict ---- */

  set("elecRate", "0.07");
  fire("elecRate");
  ok(text("verdictLabel").indexOf("heat pump") !== -1, "cheap electricity makes the heat pump win, got " + text("verdictLabel"));
  ok(text("statPayback") !== "never at these prices", "and produces a payback, got " + text("statPayback"));
  ok(html("costChart").indexOf("payback-marker") !== -1, "the chart marks the payback");
  set("elecRate", "0.17");
  fire("elecRate");
  ok(text("verdictValue") === "$8,360 less", "restoring the price restores the verdict");

  /* ---- efficiency ---- */

  set("hpHspf2", "10");
  fire("hpHspf2");
  ok(text("detailCop").indexOf("2.93") !== -1, "a 10 HSPF2 unit is a COP of 2.93, got " + text("detailCop"));
  ok(text("statHpYear") !== "$1,040", "better efficiency lowers the running cost");
  set("hpHspf2", "8.5");
  fire("hpHspf2");

  /* ---- house size and climate ---- */

  set("homeSize", "3000");
  fire("homeSize");
  ok(text("detailDemand") === "78.0 MMBtu a year", "bigger house, more heat, got " + text("detailDemand"));
  set("homeSize", "2000");
  fire("homeSize");

  set("climate", "cold");
  fire("climate", "change");
  ok(text("detailClimate").indexOf("Cold") !== -1, "climate detail follows the preset, got " + text("detailClimate"));
  ok(text("statGasYear") !== "$650", "a colder climate costs more");
  set("climate", "mixed");
  fire("climate", "change");

  /* ---- metric area ---- */

  set("sizeUnitValue", "sqm");
  fire("sizeUnitValue", "change");
  ok(String(document.getElementById("homeSize").value) === "185.8", "2,000 sq ft becomes 185.8 m², got " +
     document.getElementById("homeSize").value);
  ok(String(document.getElementById("sizeUnitValue").value) === "sqm", "the unit select follows the switch");
  ok(text("detailDemand") === "52.0 MMBtu a year", "the demand is unchanged by the unit switch, got " + text("detailDemand"));
  set("sizeUnitValue", "sqft");
  fire("sizeUnitValue", "change");
  ok(String(document.getElementById("homeSize").value) === "2000", "switching back restores 2,000 sq ft");

  /* ---- currency ---- */

  set("currency", "GBP");
  fire("currency", "change");
  ok(text("statGasYear").slice(0, 1) === "£", "pound prefix, got " + text("statGasYear"));
  ok(document.querySelectorAll(".prefix.currency")[0].textContent === "£", "input prefixes switch");
  set("currency", "USD");
  fire("currency", "change");

  /* ---- no gas price leaves the break-even blank, not broken ---- */

  set("gasPrice", "0");
  fire("gasPrice");
  ok(text("statBreakeven") === "$0.000", "zero gas price gives a zero break-even, got " + text("statBreakeven"));
  ok(text("statGasYear") === "$0", "and a zero running cost, got " + text("statGasYear"));
  set("gasPrice", "1.20");
  fire("gasPrice");

  /* ---- reset and copy ---- */

  document.getElementById("resetBtn").dispatch("click");
  ok(String(document.getElementById("homeSize").value) === "2000", "reset restores the area");
  ok(text("verdictValue") === "$8,360 less", "reset restores the verdict, got " + text("verdictValue"));

  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("Gas furnace") !== -1 && copied.indexOf("Heat pump") !== -1, "summary lists both systems");
  ok(copied.indexOf("Break-even") !== -1, "summary carries the break-even price");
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
