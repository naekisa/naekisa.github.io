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

  ok(text("verdictLabel") === "Pays for itself in month 35 — before you sell",
     "verdict names the break-even month, got " + text("verdictLabel"));
  ok(text("verdictValue") === "month 35", "verdict value, got " + text("verdictValue"));
  has("verdictSub", "+$4,138", "verdict gives the net result");
  has("verdictSub", "5 years", "verdict names the holding period");

  ok(text("statPayment") === "$1,919", "new payment, got " + text("statPayment"));
  has("statPaymentSub", "$292 lower", "payment card gives the difference");
  has("statPaymentSub", "$2,211", "payment card gives the old payment");
  ok(text("statBreakEven") === "month 35", "break-even card, got " + text("statBreakEven"));
  has("statBreakEvenSub", "balance still owed", "break-even card explains what is counted");
  ok(text("statNet") === "+$4,138", "net result card, got " + text("statNet"));
  has("statNetSub", "$6,400", "net card names the closing costs");
  ok(text("statInterestSaved") === "$10,538", "interest saved card, got " + text("statInterestSaved"));
  has("statInterestSavedSub", "month 60", "interest card names the measurement month");
  ok(text("statClosing") === "$6,400", "closing costs card, got " + text("statClosing"));
  has("statClosingSub", "1.0% points", "closing card breaks out the points");
  has("statClosingSub", "paid in cash", "closing card says how they are paid");
  ok(text("statNaive") === "21.9 months", "simple payback card, got " + text("statNaive"));
  has("statNaiveSub", "$292 monthly saving", "simple payback card shows its arithmetic");
  ok(text("statLifetime") === "$370,682", "full-term interest card, got " + text("statLifetime"));
  has("statLifetimeSub", "$27,407 more", "full-term card shows the cost of the term");
  ok(text("statRate") === "6.26%", "break-even rate card, got " + text("statRate"));
  has("statRateSub", "5 years", "rate card names the holding period");
  ok(document.getElementById("warningBox").hidden === true, "no warnings on the defaults");

  /* ---- details ---- */

  has("detailOld", "6.75%", "old loan detail carries the rate");
  has("detailOld", "300 months", "old loan detail carries the remaining term");
  has("detailNew", "6.00%", "new loan detail carries the new rate");
  has("detailNew", "360 months", "new loan detail carries the new term");
  has("detailClosing", "$6,400", "closing detail carries the total");
  has("detailPayment", "$2,211", "payment detail carries the old payment");
  has("detailLifetime", "$343,275", "lifetime detail carries the old interest");
  has("detailHold", "$423,426", "hold detail carries the cost of keeping");
  has("detailHold", "$419,288", "hold detail carries the cost of refinancing");
  has("breakEvenNote", "month 35", "break-even note names the month");
  has("breakEvenNote", "months before the end", "break-even note relates it to the hold");

  /* ---- tables ---- */

  var table = html("compareBody");
  ok(table.indexOf("Keep the loan") !== -1 && table.indexOf("Refinance") !== -1, "table lists both paths");
  ok(table.indexOf("is-best") !== -1 && table.indexOf("cheaper") !== -1, "table marks the better path");
  ok(table.indexOf("$423,426") !== -1 && table.indexOf("$419,288") !== -1, "table carries both totals");
  ok(table.indexOf("$290,771") !== -1 && table.indexOf("$297,774") !== -1, "table carries both balances");

  var holding = html("holdingBody");
  ok(holding.indexOf("is-current") !== -1 && holding.indexOf("you") !== -1, "holding table marks the chosen period");
  ok(holding.indexOf("is-best-cell") !== -1, "holding table marks the better path");
  ok(holding.indexOf("refinance") !== -1 && holding.indexOf("keep") !== -1, "holding table names a winner");
  has("holdingNote", "5 years", "holding note quotes the chosen period");

  /* ---- chart ---- */

  ok(html("costChart").indexOf("<svg") !== -1, "chart svg rendered");
  ok(html("costChart").indexOf("chart-line--net") !== -1, "chart draws the net difference");
  ok(html("costChart").indexOf("chart-zero") !== -1, "chart has a zero line");
  ok(html("costChart").indexOf("payback-marker") !== -1, "chart marks the break-even month");
  ok(html("costChart").indexOf("hold-marker") !== -1, "chart marks the month you sell");
  has("chartNote", "+$4,138", "chart note carries the net result");
  has("chartNote", "month 35", "chart note names the crossing");

  /* ---- a short hold turns the verdict negative ---- */

  set("holdYears", "2");
  fire("holdYears", "change");
  ok(text("verdictLabel").indexOf("after your 2 years") !== -1, "a two-year hold misses the break-even, got " + text("verdictLabel"));
  ok(text("statNet").slice(0, 1) === "−", "and the net result is a loss, got " + text("statNet"));
  ok(document.getElementById("verdict").classList.contains("is-negative"), "the verdict is marked as a loss");
  has("breakEvenNote", "after you plan to sell", "the note explains the miss");
  set("holdYears", "5");
  fire("holdYears", "change");
  ok(text("verdictValue") === "month 35", "restoring the hold restores the verdict, got " + text("verdictValue"));

  /* ---- financing the closing costs ---- */

  document.getElementById("financeCosts").checked = true;
  fire("financeCosts", "change");
  has("statClosingSub", "added to the balance", "the closing card follows the checkbox");
  has("detailNew", "closing costs financed", "the new loan detail follows the checkbox");
  ok(text("statPayment") !== "$1,919", "financing the costs changes the payment, got " + text("statPayment"));
  document.getElementById("financeCosts").checked = false;
  fire("financeCosts", "change");
  ok(text("statPayment") === "$1,919", "clearing the checkbox restores the payment");

  /* ---- a longer term is the expensive part ---- */

  set("newTermYears", "15");
  fire("newTermYears", "change");
  ok(text("statLifetimeSub").indexOf("less") !== -1, "a 15-year term saves interest in total, got " + text("statLifetimeSub"));
  ok(text("statPayment").indexOf("$") !== -1, "and the payment is quoted");
  set("newTermYears", "30");
  fire("newTermYears", "change");
  has("statLifetimeSub", "more", "the 30-year term costs more interest again");

  /* ---- no rate cut warns instead of flattering ---- */

  set("newRate", "7.25");
  fire("newRate");
  ok(document.getElementById("warningBox").hidden === false, "a higher rate raises a warning");
  ok(html("warningBox").indexOf("new rate") !== -1, "the warning mentions the rate");
  set("newRate", "6");
  fire("newRate");
  ok(document.getElementById("warningBox").hidden === true, "restoring the rate clears the warning");

  /* ---- zero balance warns instead of breaking ---- */

  set("balance", "0");
  fire("balance");
  ok(document.getElementById("warningBox").hidden === false, "zero balance raises a warning");
  ok(html("warningBox").indexOf("balance") !== -1, "the warning mentions the balance");
  set("balance", "320000");
  fire("balance");
  ok(document.getElementById("warningBox").hidden === true, "restoring the balance clears the warning");

  /* ---- currency ---- */

  set("currency", "EUR");
  fire("currency", "change");
  ok(text("statPayment").slice(0, 1) === "€", "euro prefix on the payment, got " + text("statPayment"));
  ok(document.querySelectorAll(".prefix.currency")[0].textContent === "€", "input prefixes switch");
  set("currency", "USD");
  fire("currency", "change");

  /* ---- reset and copy ---- */

  set("holdYears", "10");
  fire("holdYears", "change");
  document.getElementById("resetBtn").dispatch("click");
  ok(String(document.getElementById("holdYears").value) === "5", "reset restores the holding period");
  ok(text("verdictValue") === "month 35", "reset restores the verdict, got " + text("verdictValue"));

  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("True break-even") !== -1, "summary carries the break-even");
  ok(copied.indexOf("Closing costs:") !== -1, "summary carries the closing costs");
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
