/*
 * UI integration tests — app.js running against the DOM stub, starting from the
 * real default values in index.html. Checks the verdict, the KPI cards, the
 * comparison table, the holding table, the chart, currency, reset and copy.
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

  function has(id, needle, msg) {
    ok(text(id).indexOf(needle) !== -1, msg + ", got " + text(id));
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

  ok(text("verdictLabel") === "Cheaper over 30 years: the metal roof",
     "verdict names metal, got " + text("verdictLabel"));
  ok(text("verdictValue") === "$34,657 ahead", "verdict margin, got " + text("verdictValue"));
  has("verdictSub", "$61,678", "verdict gives the shingle total");
  has("verdictSub", "$27,022", "verdict gives the metal total");
  has("verdictSub", "year 22", "verdict gives the break-even year");

  ok(text("statShingleTotal") === "$61,678", "shingle total, got " + text("statShingleTotal"));
  has("statShingleTotalSub", "$26.82", "shingle cost per square foot");
  has("statShingleTotalSub", "2 installations", "shingle installation count");
  ok(text("statMetalTotal") === "$27,022", "metal total, got " + text("statMetalTotal"));
  has("statMetalTotalSub", "$11.75", "metal cost per square foot");
  has("statMetalTotalSub", "1 installation", "metal installation count");
  ok(text("statShingleYear") === "$2,056", "shingle cost per year, got " + text("statShingleYear"));
  ok(text("statMetalYear") === "$901", "metal cost per year, got " + text("statMetalYear"));
  has("statMetalYearSub", "$192", "metal annual energy saving");
  ok(text("statBreakEven") === "year 22", "break-even card, got " + text("statBreakEven"));
  has("statBreakEvenSub", "30-year horizon", "break-even card names the horizon");
  ok(text("statSquares") === "23.0 squares", "squares card, got " + text("statSquares"));
  has("statSquaresSub", "2,300 sq ft", "effective area in the squares card");
  ok(text("statInstalls") === "2 vs 1", "installation count card, got " + text("statInstalls"));
  has("statInstallsSub", "year 22", "installation card names the replacement year");
  ok(text("statEnergy") === "$192", "energy credit card, got " + text("statEnergy"));
  has("statEnergySub", "8%", "energy card quotes the saving");
  ok(document.getElementById("warningBox").hidden === true, "no warnings on the defaults");

  /* ---- details ---- */

  has("detailRoof", "23.0 squares", "roof detail gives the squares");
  has("detailPrices", "$550", "price detail carries the shingle square");
  has("detailPrices", "$1,250", "price detail carries the metal square");
  has("detailSchedule", "0, 22", "schedule detail lists the shingle replacement");
  has("detailEnergy", "$9,134", "energy detail carries the 30-year credit");
  ok(text("detailPerFoot") === "$26.82 / $11.75", "cost per square foot detail, got " + text("detailPerFoot"));
  ok(text("detailTotals") === "$61,678 / $27,022", "totals detail, got " + text("detailTotals"));
  has("breakEvenNote", "year 22", "break-even note names the year");

  /* ---- tables ---- */

  var table = html("compareBody");
  ok(table.indexOf("Asphalt shingle") !== -1 && table.indexOf("Metal") !== -1, "table lists both materials");
  ok(table.indexOf("is-best") !== -1 && table.indexOf("cheaper") !== -1, "table marks the cheaper material");
  ok(table.indexOf("$48,257") !== -1 && table.indexOf("$31,510") !== -1, "table carries both installation totals");
  ok(table.indexOf("−$9,134") !== -1, "table shows the energy credit as a subtraction");

  var holding = html("holdingBody");
  ok(holding.indexOf("10") !== -1 && holding.indexOf("50") !== -1, "holding table spans ten to fifty years");
  ok(holding.indexOf("is-current") !== -1 && holding.indexOf("you") !== -1, "holding table marks the chosen period");
  ok(holding.indexOf("is-best-cell") !== -1, "holding table marks the winner of each row");
  has("holdingNote", "30 years", "holding note quotes the chosen period");

  /* ---- chart ---- */

  ok(html("costChart").indexOf("<svg") !== -1, "chart svg rendered");
  ok(html("costChart").indexOf("chart-line--shingle") !== -1 && html("costChart").indexOf("chart-line--metal") !== -1,
     "chart draws both materials");
  ok(html("costChart").indexOf("payback-marker") !== -1, "chart marks the break-even year");
  has("chartNote", "$61,678", "chart note carries the shingle total");
  has("chartNote", "$34,657", "chart note carries the margin");

  /* ---- a shorter holding period flips the verdict ---- */

  set("horizonYears", "10");
  fire("horizonYears", "change");
  ok(text("verdictLabel").indexOf("asphalt shingle") !== -1, "over ten years shingles win, got " + text("verdictLabel"));
  has("statBreakEvenSub", "after the 10 years", "the break-even card says it is outside the horizon");
  has("breakEvenNote", "after the 10 years", "and the note explains it");
  set("horizonYears", "30");
  fire("horizonYears", "change");
  ok(text("verdictValue") === "$34,657 ahead", "restoring the horizon restores the verdict, got " + text("verdictValue"));

  /* ---- a longer roof life moves the second installation ---- */

  set("lifeShingle", "30");
  fire("lifeShingle");
  has("detailSchedule", "shingle years 0 ·", "a 30-year shingle roof is installed once in thirty years");
  ok(text("statShingleTotal") !== "$61,678", "and the total changes, got " + text("statShingleTotal"));
  set("lifeShingle", "22");
  fire("lifeShingle");

  /* ---- no energy saving still favours metal over thirty years ---- */

  set("metalSaving", "0");
  fire("metalSaving");
  ok(text("statEnergy") === "$0", "zero saving shows a zero credit, got " + text("statEnergy"));
  ok(text("verdictLabel").indexOf("metal") !== -1, "metal still wins without the energy credit, got " + text("verdictLabel"));
  set("metalSaving", "8");
  fire("metalSaving");

  /* ---- a cheap metal roof pays back early ---- */

  set("costMetal", "700");
  fire("costMetal");
  ok(text("statBreakEven").indexOf("year") !== -1, "a cheap metal roof still reports a break-even, got " + text("statBreakEven"));
  ok(parseInt(text("statBreakEven").replace(/[^0-9]/g, ""), 10) < 22,
     "and earlier than year 22, got " + text("statBreakEven"));
  set("costMetal", "1250");
  fire("costMetal");
  ok(text("statBreakEven") === "year 22", "restoring the price restores the break-even");

  /* ---- zero area warns instead of breaking ---- */

  set("areaSqFt", "0");
  fire("areaSqFt");
  ok(document.getElementById("warningBox").hidden === false, "zero area raises a warning");
  ok(html("warningBox").indexOf("roof area") !== -1, "the warning mentions the roof area, got " + html("warningBox"));
  set("areaSqFt", "2000");
  fire("areaSqFt");
  ok(document.getElementById("warningBox").hidden === true, "restoring the area clears the warning");

  /* ---- currency ---- */

  set("currency", "GBP");
  fire("currency", "change");
  ok(text("statShingleTotal").slice(0, 1) === "£", "pound prefix on the totals, got " + text("statShingleTotal"));
  ok(document.querySelectorAll(".prefix.currency")[0].textContent === "£", "input prefixes switch");
  set("currency", "USD");
  fire("currency", "change");

  /* ---- reset and copy ---- */

  set("areaSqFt", "3000");
  fire("areaSqFt");
  document.getElementById("resetBtn").dispatch("click");
  ok(String(document.getElementById("areaSqFt").value) === "2000", "reset restores the area");
  ok(text("verdictValue") === "$34,657 ahead", "reset restores the verdict, got " + text("verdictValue"));

  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("Asphalt shingle:") !== -1 && copied.indexOf("Metal:") !== -1, "summary lists both materials");
  ok(copied.indexOf("Break-even") !== -1, "summary carries the break-even year");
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
