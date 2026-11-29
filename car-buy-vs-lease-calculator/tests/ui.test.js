/*
 * UI integration tests — app.js running against the DOM stub, starting from the
 * real default values in index.html. Checks formatting, the comparison table,
 * unit and currency switching, the lease buyout and the chart, then reset/copy.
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

  /* ---- initial render from the page's default values ---- */

  ok(text("statCash") === "$22,010", "default cash net cost, got " + text("statCash"));
  ok(text("statLoan") === "$24,735", "default loan net cost, got " + text("statLoan"));
  ok(text("statLease") === "$19,550", "default lease net cost, got " + text("statLease"));
  ok(text("verdictValue") === "$19,550", "default verdict value, got " + text("verdictValue"));
  ok(text("verdictLabel").indexOf("Lease") !== -1, "verdict names the cheapest option, got " + text("verdictLabel"));
  ok(text("verdictLabel").indexOf("36 months") !== -1, "verdict names the period, got " + text("verdictLabel"));
  ok(text("verdictSub").indexOf("$5,185") !== -1, "verdict gives the gap to the dearest, got " + text("verdictSub"));
  ok(text("statMonthly") === "$543", "cheapest per month, got " + text("statMonthly"));
  ok(text("statPerMile") === "$0.543/mi", "cheapest per mile, got " + text("statPerMile"));
  ok(text("statResale") === "$27,259", "car value at the end, got " + text("statResale"));
  ok(text("detailLoanPayment") === "$766.46 / month", "loan payment with cents, got " + text("detailLoanPayment"));
  ok(text("detailLoanAmount") === "$38,800 at 6.9%", "amount financed, got " + text("detailLoanAmount"));
  ok(text("detailLoanBalance") === "$17,136", "loan balance at the horizon, got " + text("detailLoanBalance"));
  ok(text("detailLeaseDue") === "$3,500 × 1 lease", "lease due at signing, got " + text("detailLeaseDue"));
  ok(text("detailResidual") === "$22,000 (55% of price)", "lease residual, got " + text("detailResidual"));
  ok(text("detailExcess").indexOf("36,000 mi") !== -1, "excess mileage detail, got " + text("detailExcess"));
  ok(text("leaseNote").indexOf("Returning the car") !== -1, "lease return note, got " + text("leaseNote"));

  /* the balance warning must be visible, because the loan outlives the horizon */
  ok(document.getElementById("warningBox").hidden === false, "loan-balance warning is shown");
  ok(html("warningBox").indexOf("remaining balance") !== -1, "warning explains the balance");

  /* comparison table */
  var table = html("compareBody");
  ok(table.indexOf("Pay cash") !== -1 && table.indexOf("Finance") !== -1 && table.indexOf("Lease") !== -1,
     "table lists all three options");
  ok(table.indexOf("is-best") !== -1, "table marks the cheapest row");
  ok(table.indexOf("$43,800") !== -1, "table shows what cash pays");
  ok(table.indexOf("$17,136") !== -1, "table shows the loan balance");
  ok(table.indexOf("NaN") === -1 && table.indexOf("undefined") === -1, "table has no NaN or undefined");

  /* chart */
  ok(html("costChart").indexOf("<svg") !== -1, "chart svg rendered");
  ok(html("costChart").indexOf("chart-line--cash") !== -1 &&
     html("costChart").indexOf("chart-line--loan") !== -1 &&
     html("costChart").indexOf("chart-line--lease") !== -1, "chart draws three lines");
  ok(text("chartNote").indexOf("4%") !== -1, "chart note names the return, got " + text("chartNote"));

  /* ---- changing the price updates everything ---- */

  set("price", "55000");
  fire("price");
  ok(text("statCash") !== "$22,010", "price change updates the cash figure");
  ok(text("detailTax").indexOf("3,575") !== -1, "tax follows the new price, got " + text("detailTax"));
  set("price", "40000");
  fire("price");

  /* ---- switching distance units keeps the physical distance ---- */

  set("distanceUnit", "km");
  fire("distanceUnit", "change");
  ok(String(document.getElementById("milesPerYear").value) === "19312", "12,000 miles becomes 19,312 km, got " +
     document.getElementById("milesPerYear").value);
  ok(text("statPerMile").slice(-3) === "/km", "per-mile label switches to km, got " + text("statPerMile"));
  ok(text("statPerMileSub").indexOf("km") !== -1, "per-mile subtitle switches, got " + text("statPerMileSub"));
  ok(document.getElementById("leaseMilesUnit").textContent === "km / year", "lease allowance label switches");
  set("distanceUnit", "mi");
  fire("distanceUnit", "change");
  ok(String(document.getElementById("milesPerYear").value) === "12000", "switching back restores 12,000");

  /* ---- currency ---- */

  set("currency", "KRW");
  fire("currency", "change");
  ok(text("statCash").slice(0, 1) === "₩", "KRW prefix is shown, got " + text("statCash"));
  ok(text("statCash").indexOf(".") === -1, "KRW shows whole units, got " + text("statCash"));
  ok(document.querySelectorAll(".prefix.currency")[0].textContent === "₩", "input prefixes switch too");
  set("currency", "USD");
  fire("currency", "change");

  /* ---- lease buyout ---- */

  set("leaseBuyout", true);
  document.getElementById("leaseBuyout").checked = true;
  fire("leaseBuyout", "change");
  ok(text("leaseNote").indexOf("Buying at lease end") !== -1, "buyout note, got " + text("leaseNote"));
  ok(text("detailLeaseDue").indexOf("1 lease") !== -1, "buyout does not add a lease cycle");
  var buyoutTotal = text("statLease");
  ok(buyoutTotal !== "$19,550", "buyout changes the lease cost, got " + buyoutTotal);
  document.getElementById("leaseBuyout").checked = false;
  fire("leaseBuyout", "change");
  ok(text("statLease") === "$19,550", "unchecking the buyout restores the lease cost");

  /* ---- horizon longer than the lease ---- */

  set("horizonMonths", "60");
  fire("horizonMonths", "change");
  ok(text("detailLeaseDue").indexOf("2 leases") !== -1, "two leases over 60 months, got " + text("detailLeaseDue"));
  ok(html("warningBox").indexOf("back-to-back leases") !== -1, "chained-lease warning shown");
  set("horizonMonths", "36");
  fire("horizonMonths", "change");

  /* ---- excess mileage ---- */

  set("milesPerYear", "18000");
  fire("milesPerYear");
  ok(text("detailExcess").indexOf("18,000") !== -1, "excess mileage is counted, got " + text("detailExcess"));
  set("milesPerYear", "12000");
  fire("milesPerYear");
  ok(text("detailExcess").indexOf("none") !== -1, "excess clears when driving returns to the allowance");

  /* ---- zero opportunity cost flips the ranking, which is the point ---- */

  set("investReturnPct", "0");
  fire("investReturnPct");
  ok(text("verdictLabel").indexOf("Pay cash") !== -1, "with no opportunity cost cash wins, got " + text("verdictLabel"));
  set("investReturnPct", "4");
  fire("investReturnPct");

  /* ---- reset ---- */

  document.getElementById("resetBtn").dispatch("click");
  ok(String(document.getElementById("price").value) === "40000", "reset restores the price");
  ok(String(document.getElementById("horizonMonths").value) === "36", "reset restores the horizon");
  ok(text("statLease") === "$19,550", "reset restores the results, got " + text("statLease"));

  /* ---- copy ---- */

  document.getElementById("copyBtn").dispatch("click");
  var copied = navigator.__lastCopied || "";
  ok(copied.indexOf("Cash:") !== -1 && copied.indexOf("Lease:") !== -1, "summary lists each option");
  ok(copied.indexOf("Cheapest: Lease") !== -1, "summary names the cheapest option");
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
