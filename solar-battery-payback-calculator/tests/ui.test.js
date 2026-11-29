/*
 * UI integration tests — app.js running against the DOM stub, starting from the
 * real default values in index.html. Checks the payback verdict, the two-row
 * comparison, the battery switch, currency, reset and copy.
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

  ok(text("verdictValue") === "10.9 years", "default payback with battery, got " + text("verdictValue"));
  ok(text("verdictLabel").indexOf("solar + battery") !== -1, "verdict names the configuration, got " + text("verdictLabel"));
  ok(text("verdictSub").indexOf("$23,100") !== -1, "verdict gives the net cost, got " + text("verdictSub"));
  ok(text("verdictSub").indexOf("91.5%") !== -1, "verdict gives the bill offset, got " + text("verdictSub"));
  ok(text("statNetCost") === "$23,100", "net cost card, got " + text("statNetCost"));
  ok(text("statNetCostSub").indexOf("$16,800") !== -1, "net cost breaks out the system, got " + text("statNetCostSub"));
  ok(text("statYear1") === "$1,976", "year-one saving, got " + text("statYear1"));
  ok(text("statBill") === "$184", "electricity left per year, got " + text("statBill"));
  ok(text("statBillSub").indexOf("$2,160") !== -1, "the bill before solar, got " + text("statBillSub"));
  ok(text("statOffset") === "91.5%", "bill offset, got " + text("statOffset"));
  ok(text("statPayback") === "9.7 years", "solar-only payback, got " + text("statPayback"));
  ok(text("statLifetime") === "$43,312", "lifetime net, got " + text("statLifetime"));
  ok(text("statBatteryExtra") === "$513", "battery extra saving, got " + text("statBatteryExtra"));
  ok(text("statBatteryPayback") === "12.3 years", "battery payback, got " + text("statBatteryPayback"));
  ok(text("detailRate") === "$0.200 / kWh", "average price detail, got " + text("detailRate"));
  ok(text("detailProduction") === "11,200 kWh / year", "production detail, got " + text("detailProduction"));
  ok(text("detailRatio") === "104% of annual use", "production against use, got " + text("detailRatio"));
  ok(text("detailExport").indexOf("at $0.08") !== -1, "export detail carries the rate, got " + text("detailExport"));
  ok(text("detailBattery").indexOf("90% round trip") !== -1, "battery detail, got " + text("detailBattery"));
  ok(document.getElementById("warningBox").hidden === true, "no warnings on the defaults");
  ok(text("batteryNote").indexOf("pays for itself") !== -1, "battery note explains the verdict, got " + text("batteryNote"));

  /* table */
  var table = html("compareBody");
  ok(table.indexOf("Solar only") !== -1 && table.indexOf("Solar + battery") !== -1, "table lists both configurations");
  ok(table.indexOf("is-best") !== -1, "table marks the better configuration");
  ok(table.indexOf("$36,781") !== -1, "table shows solar-only lifetime, got " + table.slice(0, 120));
  ok(table.indexOf("NaN") === -1 && table.indexOf("undefined") === -1, "table has no NaN or undefined");

  /* chart */
  ok(html("cashChart").indexOf("<svg") !== -1, "chart svg rendered");
  ok(html("cashChart").indexOf("chart-line--solar") !== -1 && html("cashChart").indexOf("chart-line--battery") !== -1,
     "chart draws both lines");
  ok(html("cashChart").indexOf("payback-marker") !== -1, "chart marks the payback year");
  ok(text("chartNote").indexOf("9.7 years") !== -1, "chart note names the payback, got " + text("chartNote"));

  /* ---- switching the battery off ---- */

  document.getElementById("batteryEnabled").checked = false;
  fire("batteryEnabled", "change");
  ok(document.getElementById("batteryFields").hidden === true, "battery fields hide when switched off");
  ok(text("verdictLabel").indexOf("solar only") !== -1, "verdict changes to solar only, got " + text("verdictLabel"));
  ok(text("statNetCost") === "$16,800", "net cost drops the battery, got " + text("statNetCost"));
  ok(text("statBatteryExtra") === "—", "battery card empties, got " + text("statBatteryExtra"));
  ok(html("cashChart").indexOf("chart-line--battery") === -1, "chart drops the battery line");
  ok(text("batteryNote").indexOf("Tick") !== -1, "note invites the battery comparison, got " + text("batteryNote"));
  document.getElementById("batteryEnabled").checked = true;
  fire("batteryEnabled", "change");
  ok(text("statNetCost") === "$23,100", "switching the battery back restores the total");

  /* ---- bill and usage drive the price ---- */

  set("monthlyBill", "360");
  fire("monthlyBill");
  ok(text("detailRate") === "$0.400 / kWh", "double the bill doubles the price, got " + text("detailRate"));
  ok(text("statPayback") !== "9.7 years", "payback moves with the price");
  set("monthlyBill", "180");
  fire("monthlyBill");

  /* ---- no usage shows a warning instead of a price ---- */

  set("monthlyKwh", "0");
  fire("monthlyKwh");
  ok(document.getElementById("warningBox").hidden === false, "zero usage raises a warning");
  ok(html("warningBox").indexOf("kWh") !== -1, "warning explains the missing usage");
  set("monthlyKwh", "900");
  fire("monthlyKwh");

  /* ---- incentive ---- */

  set("incentivePct", "0");
  fire("incentivePct");
  ok(text("statNetCostSub").indexOf("$0%") === -1, "incentive text stays readable, got " + text("statNetCostSub"));
  ok(text("statNetCost") === "$33,000", "no incentive means full price, got " + text("statNetCost"));
  set("incentivePct", "30");
  fire("incentivePct");

  /* ---- range outputs ---- */

  set("selfConsumptionPct", "40");
  document.getElementById("selfConsumptionPct").dispatch("input");
  ok(text("selfOut") === "40%", "self-consumption readout, got " + text("selfOut"));
  document.getElementById("calcForm").dispatch("input");
  ok(text("statYear1") !== "$1,976", "lower self-consumption lowers the saving, got " + text("statYear1"));
  set("selfConsumptionPct", "60");
  document.getElementById("selfConsumptionPct").dispatch("input");
  document.getElementById("calcForm").dispatch("input");

  /* ---- currency ---- */

  set("currency", "EUR");
  fire("currency", "change");
  ok(text("statNetCost").slice(0, 1) === "€", "euro prefix, got " + text("statNetCost"));
  ok(document.querySelectorAll(".prefix.currency")[0].textContent === "€", "input prefixes switch");
  set("currency", "USD");
  fire("currency", "change");

  /* ---- horizon ---- */

  set("horizonYears", "15");
  fire("horizonYears", "change");
  ok(text("statLifetimeSub").indexOf("15 years") !== -1, "lifetime card follows the horizon, got " + text("statLifetimeSub"));
  ok(text("chartNote").indexOf("years") !== -1, "chart note still reads");
  set("horizonYears", "25");
  fire("horizonYears", "change");

  /* ---- reset and copy ---- */

  document.getElementById("resetBtn").dispatch("click");
  ok(String(document.getElementById("systemKw").value) === "8", "reset restores the system size");
  ok(text("verdictValue") === "10.9 years", "reset restores the verdict, got " + text("verdictValue"));

  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("Net cost") !== -1 && copied.indexOf("Payback") !== -1, "summary carries the key lines");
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
