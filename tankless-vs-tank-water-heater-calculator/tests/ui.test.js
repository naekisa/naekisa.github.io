/*
 * UI integration tests — app.js running against the DOM stub, starting from the
 * real default values in index.html. Checks the verdict, the KPI cards, the
 * comparison table, the chart, fuel switching, reset and copy.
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

  ok(text("verdictLabel") === "Cheaper over 15 years: the storage tank", "verdict, got " + text("verdictLabel"));
  ok(text("verdictValue") === "$401 less", "verdict margin, got " + text("verdictValue"));
  ok(text("verdictSub").indexOf("$7,753") !== -1 && text("verdictSub").indexOf("$8,154") !== -1,
     "both totals in the verdict, got " + text("verdictSub"));
  ok(text("statTankTotal") === "$7,753", "tank total, got " + text("statTankTotal"));
  ok(text("statTanklessTotal") === "$8,154", "tankless total, got " + text("statTanklessTotal"));
  ok(text("statSaving") === "$61", "energy saving a year, got " + text("statSaving"));
  ok(text("statSavingSub").indexOf("177 → 126 therms") !== -1, "fuel used before and after, got " + text("statSavingSub"));
  ok(text("statPayback") === "never", "payback card, got " + text("statPayback"));
  ok(text("statPaybackSub").indexOf("$39") !== -1, "payback explains the annual gap, got " + text("statPaybackSub"));
  ok(text("statTen") === "$4,476 / $6,390", "ten-year pair, got " + text("statTen"));
  ok(text("statFifteen") === "$7,753 / $8,154", "fifteen-year pair, got " + text("statFifteen"));
  ok(text("statEnergy") === "$212 / $151", "energy pair, got " + text("statEnergy"));
  ok(text("statGpm") === "2.1 GPM", "peak flow, got " + text("statGpm"));
  ok(text("statGpmSub").indexOf("65,100 BTU/h") !== -1, "required input, got " + text("statGpmSub"));
  ok(text("detailDemand").indexOf("11.31 MMBtu") !== -1, "demand detail, got " + text("detailDemand"));
  ok(text("detailDelta").indexOf("ΔT 62") !== -1, "temperature rise detail, got " + text("detailDelta"));
  ok(text("detailLifespan") === "10 yr → 2 units · 20 yr → 1 unit", "lifespan detail, got " + text("detailLifespan"));
  ok(text("detailTotals").indexOf("$4,476") !== -1 && text("detailTotals").indexOf("$8,154") !== -1,
     "totals at ten and fifteen years, got " + text("detailTotals"));
  ok(document.getElementById("warningBox").hidden === false, "the replacement warning shows on the defaults");
  ok(document.getElementById("warningBox").innerHTML.indexOf("replaced inside the horizon") !== -1,
     "and it is the replacement warning");
  ok(text("paybackNote").indexOf("$84") !== -1, "payback note gives the saving needed, got " + text("paybackNote"));
  ok(text("sizingNote").indexOf("2.1 GPM") !== -1, "the prose sizing note follows the inputs, got " + text("sizingNote"));

  /* ---- table and chart ---- */

  var table = html("compareBody");
  ok(table.indexOf("Storage tank") !== -1 && table.indexOf("Tankless") !== -1, "table lists both heaters");
  ok(table.indexOf("is-best") !== -1 && table.indexOf("cheaper") !== -1, "table marks the cheaper heater");
  ok(table.indexOf("2 × $1,600") !== -1, "the tank shows both units bought");
  ok(table.indexOf("$3,200") !== -1, "the tankless shows a single unit price");
  ok(table.indexOf("NaN") === -1 && table.indexOf("undefined") === -1, "table has no NaN or undefined");

  ok(html("costChart").indexOf("<svg") !== -1, "chart svg rendered");
  ok(html("costChart").indexOf("chart-line--tank") !== -1 && html("costChart").indexOf("chart-line--tankless") !== -1,
     "chart draws both lines");
  ok(text("chartNote").indexOf("$401") !== -1, "chart note gives the gap, got " + text("chartNote"));

  /* ---- a household where the tankless pays back ---- */

  set("gallonsPerDay", "100");
  set("energyRate", "1.60");
  set("tankPrice", "1800");
  set("tankEfficiency", "0.60");
  set("tanklessPrice", "2600");
  set("tanklessEfficiency", "0.96");
  set("tanklessMaintenance", "60");
  fire("gallonsPerDay");
  ok(text("verdictLabel").indexOf("tankless") !== -1, "a bigger household flips the verdict, got " + text("verdictLabel"));
  ok(text("statPayback").indexOf("years") !== -1, "and gives a payback, got " + text("statPayback"));
  ok(text("paybackNote").indexOf("repays its") !== -1, "the note describes the repayment, got " + text("paybackNote"));
  ok(html("costChart").indexOf("payback-marker") !== -1, "the chart marks the payback year");

  document.getElementById("resetBtn").dispatch("click");
  ok(String(document.getElementById("gallonsPerDay").value) === "60", "reset restores the gallons");
  ok(text("verdictValue") === "$401 less", "reset restores the verdict, got " + text("verdictValue"));
  ok(text("statGpm") === "2.1 GPM", "reset restores the flow estimate");

  /* ---- fuel switching ---- */

  set("fuelType", "electric");
  fire("fuelType", "change");
  ok(text("energyRateLabel") === "Electricity price", "the rate label follows the fuel, got " + text("energyRateLabel"));
  ok(text("energyUnit") === "/ kWh", "the unit follows the fuel, got " + text("energyUnit"));
  ok(String(document.getElementById("energyRate").value) === "0.17", "the electric default rate is filled in, got " +
     document.getElementById("energyRate").value);
  ok(String(document.getElementById("tankEfficiency").value) === "0.95", "the tank efficiency becomes an electric one, got " +
     document.getElementById("tankEfficiency").value);
  ok(String(document.getElementById("tanklessEfficiency").value) === "0.99", "and the tankless efficiency too");
  ok(text("statEnergySub").indexOf("kWh") !== -1, "results switch to kWh, got " + text("statEnergySub"));
  ok(text("detailFuel").indexOf("kWh") !== -1, "detail switches to kWh, got " + text("detailFuel"));

  set("fuelType", "gas");
  fire("fuelType", "change");
  ok(text("energyRateLabel") === "Gas price", "switching back restores the gas label, got " + text("energyRateLabel"));
  ok(String(document.getElementById("energyRate").value) === "1.2", "and the gas price, got " + document.getElementById("energyRate").value);
  ok(String(document.getElementById("tankEfficiency").value) === "0.64", "and the gas efficiencies");

  document.getElementById("resetBtn").dispatch("click");
  ok(text("statSaving") === "$61", "reset after fuel switching restores the gas results, got " + text("statSaving"));

  /* ---- temperature and volume effects ---- */

  set("incomingTemp", "40");
  fire("incomingTemp");
  ok(text("detailDelta").indexOf("ΔT 80") !== -1, "colder water raises ΔT, got " + text("detailDelta"));
  ok(text("statGpm") === "2.1 GPM", "flow does not depend on temperature");
  set("incomingTemp", "58");
  fire("incomingTemp");
  ok(text("detailDelta").indexOf("ΔT 62") !== -1, "restoring the temperature restores ΔT");

  /* ---- horizon ---- */

  set("horizonYears", "10");
  fire("horizonYears", "change");
  ok(text("statTankTotal") === "$4,476", "a ten-year horizon gives the ten-year tank total, got " + text("statTankTotal"));
  ok(text("detailLifespan") === "10 yr → 1 unit · 20 yr → 1 unit", "and no replacement, got " + text("detailLifespan"));
  ok(document.getElementById("warningBox").hidden === true, "so the replacement warning clears");
  set("horizonYears", "15");
  fire("horizonYears", "change");
  ok(text("statTankTotal") === "$7,753", "the fifteen-year total comes back");

  /* ---- zero water warns instead of breaking ---- */

  set("gallonsPerDay", "0");
  fire("gallonsPerDay");
  ok(document.getElementById("warningBox").hidden === false, "zero gallons raises a warning");
  ok(text("statSaving") === "$0", "and no saving is claimed, got " + text("statSaving"));
  set("gallonsPerDay", "60");
  fire("gallonsPerDay");
  ok(text("statSaving") === "$61", "restoring the gallons restores the saving");

  /* ---- currency ---- */

  set("currency", "EUR");
  fire("currency", "change");
  ok(text("statTankTotal").slice(0, 1) === "€", "euro prefix, got " + text("statTankTotal"));
  ok(document.querySelectorAll(".prefix.currency")[0].textContent === "€", "input prefixes switch");
  set("currency", "USD");
  fire("currency", "change");

  /* ---- copy ---- */

  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("Storage tank:") !== -1 && copied.indexOf("Tankless:") !== -1, "summary lists both heaters");
  ok(copied.indexOf("10-year:") !== -1 && copied.indexOf("15-year:") !== -1, "summary carries both horizons");
  ok(copied.indexOf("Peak flow") !== -1, "summary carries the flow requirement");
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
