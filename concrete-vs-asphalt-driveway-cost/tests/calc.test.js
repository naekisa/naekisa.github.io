/*
 * Unit tests for calc.js, run under QuickJS.
 * Returns a JSON report: { passed, failed, failures }.
 */
(function () {
  "use strict";
  var C = DriveCalc;
  var passed = 0;
  var failures = [];

  function ok(name, condition, detail) {
    if (condition) { passed += 1; }
    else { failures.push(name + (detail === undefined ? "" : " — " + detail)); }
  }

  function near(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, d <= (tol === undefined ? 0.01 : tol), "got " + actual + ", expected " + expected);
  }

  /* ---------------- the calendar ---------------- */

  var every3 = C.cycleYears(3, 30);
  ok("calendar: sealcoat every 3 years inside 30", every3.length === 10, every3.join(","));
  ok("calendar: first sealcoat is year 3", every3[0] === 3);
  ok("calendar: last sealcoat is year 30", every3[every3.length - 1] === 30);
  ok("calendar: joints every 6 years", C.cycleYears(6, 30).length === 5);
  ok("calendar: a 10-year window holds three sealcoats", C.cycleYears(3, 10).length === 3);

  var life18 = C.installYears(18, 30);
  ok("calendar: 18-year asphalt is rebuilt once", life18.length === 2 && life18[1] === 18, life18.join(","));
  var life30 = C.installYears(30, 30);
  ok("calendar: a 30-year slab in a 30-year window is rebuilt at the end", life30.length === 2 && life30[1] === 30);
  ok("calendar: a 35-year slab has no rebuild", C.installYears(35, 30).length === 1);
  ok("calendar: a 15-year surface is rebuilt twice", C.installYears(15, 30).length === 3);

  /* ---------------- the default driveway ---------------- */

  var r = C.compute({});
  ok("default: area is 576 sq ft", r.areaSqft === 576, r.areaSqft);
  ok("default: thirty-year window", r.horizon === 30);

  var conc = r.concrete;
  var asph = r.asphalt;

  near("concrete: 7.1 cubic yards at 4 inches", conc.volumeCuYd, 192 / 27, 1e-9);
  near("concrete: installed at $9 a sq ft", conc.initial, 5184, 0.01);
  near("concrete: joint fill each time", conc.maintenanceEach, 172.8, 0.01);
  ok("concrete: five joint fills", conc.maintenanceCount === 5, conc.maintenanceCount);
  near("concrete: upkeep over 30 years", conc.maintenance, 864, 0.01);
  ok("concrete: never rebuilt at a 35-year life", conc.replacementCount === 0);
  near("concrete: thirty-year total", conc.total, 6048, 0.01);
  near("concrete: yearly equivalent", conc.annual, 201.6, 1e-9);

  near("asphalt: installed at $4 a sq ft", asph.initial, 2304, 0.01);
  near("asphalt: sealcoat each time", asph.maintenanceEach, 144, 0.01);
  ok("asphalt: ten sealcoats", asph.maintenanceCount === 10, asph.maintenanceCount);
  near("asphalt: upkeep over 30 years", asph.maintenance, 1440, 0.01);
  ok("asphalt: one overlay", asph.replacementCount === 1, asph.replacementCount);
  near("asphalt: overlay at 70% of new", asph.replacementTotal, 1612.8, 0.01);
  near("asphalt: thirty-year total", asph.total, 5356.8, 0.01);
  near("asphalt: yearly equivalent", asph.annual, 178.56, 1e-9);

  ok("default: asphalt is cheaper", r.cheaper === "asphalt", r.cheaper);
  near("default: by $691", r.difference, 691.2, 0.01);
  near("default: $23 a year", r.annualDifference, 691.2 / 30, 1e-9);

  /* ---------------- identities ---------------- */

  near("identity: total = install + upkeep + rebuilds",
    conc.total, conc.initial + conc.maintenance + conc.replacementTotal, 1e-9);
  near("identity: yearly = total ÷ window", conc.total / r.horizon, conc.annual, 1e-9);
  near("identity: upkeep = each × count", conc.maintenanceEach * conc.maintenanceCount, conc.maintenance, 1e-9);
  ok("identity: cheaper is the smaller total",
    (r.cheaper === "asphalt") === (asph.total < conc.total));

  /* ---------------- by year ---------------- */

  ok("table: six rows to thirty years", r.table.length === 6, r.table.length);
  near("table: year 10 concrete is the install plus one joint fill", r.table[1].concrete, 5184 + 172.8, 0.01);
  near("table: year 10 asphalt has three sealcoats", r.table[1].asphalt, 2304 + 3 * 144, 0.01);
  near("table: year 20 asphalt includes the overlay", r.table[3].asphalt, 2304 + 6 * 144 + 1612.8, 0.01);
  near("table: last row equals the total", r.table[5].concrete, conc.total, 0.01);
  ok("table: the last row's leader matches the verdict", r.table[5].cheaper === r.cheaper, r.table[5].cheaper);

  /* ---------------- priced by the cubic yard ---------------- */

  var cubic = C.compute({ concreteBasis: "cubic" });
  near("cubic: 7.1 yards at $185 plus $5.50 a sq ft", cubic.concrete.initial, (192 / 27) * 185 + 576 * 5.5, 0.01);
  ok("cubic: cheaper than the all-in rate here", cubic.concrete.initial < 5184, cubic.concrete.initial);
  ok("cubic: concrete now wins", cubic.cheaper === "concrete", cubic.cheaper);

  /* ---------------- life and climate ---------------- */

  var shortSlab = C.compute({ concreteLife: 30 });
  ok("life 30: one concrete rebuild", shortSlab.concrete.replacementCount === 1);
  near("life 30: rebuild at 85%", shortSlab.concrete.replacementTotal, 5184 * 0.85, 0.01);
  near("life 30: total", shortSlab.concrete.total, 5184 + 864 + 4406.4, 0.01);
  ok("life 30: asphalt wins by more", shortSlab.difference > r.difference, shortSlab.difference);

  var north = C.compute({ sealEvery: 2, jointEvery: 4 });
  ok("north: fifteen sealcoats", north.asphalt.maintenanceCount === 15, north.asphalt.maintenanceCount);
  ok("north: seven joint fills", north.concrete.maintenanceCount === 7, north.concrete.maintenanceCount);
  near("north: asphalt upkeep", north.asphalt.maintenance, 15 * 144, 0.01);
  near("north: concrete upkeep", north.concrete.maintenance, 7 * 172.8, 0.01);
  ok("north: the gap is smaller than in a mild climate", Math.abs(north.difference) < Math.abs(r.difference));

  var longLife = C.compute({ asphaltLife: 20 });
  ok("life 20: still one overlay", longLife.asphalt.replacementCount === 1, longLife.asphalt.replacementCount);

  var tenYear = C.compute({ horizon: 10 });
  ok("horizon 10: no rebuilds at all", tenYear.concrete.replacementCount === 0 && tenYear.asphalt.replacementCount === 0);
  ok("horizon 10: two table rows", tenYear.table.length === 2, tenYear.table.length);
  near("horizon 10: yearly equivalent divides by ten", tenYear.asphalt.annual, tenYear.asphalt.total / 10, 1e-9);

  /* ---------------- thickness and prices ---------------- */

  var thick = C.compute({ concreteThickness: 6 });
  near("6-inch concrete: 10.7 cubic yards", thick.concrete.volumeCuYd, 576 * 0.5 / 27, 1e-9);
  ok("6-inch concrete: the price per sq ft is unchanged when priced that way",
    Math.abs(thick.concrete.initial - 5184) < 0.001, thick.concrete.initial);

  var cheap = C.compute({ asphaltSqftRate: 3, concreteSqftRate: 12 });
  ok("prices: concrete at $12 loses by more", cheap.difference > r.difference);
  ok("prices: still asphalt", cheap.cheaper === "asphalt");

  /* ---------------- edge cases ---------------- */

  var strings = C.compute({
    lengthFt: "30",
    widthFt: "20",
    concreteSqftRate: "10",
    asphaltSqftRate: "5",
    sealEvery: "4",
    jointEvery: "5",
    horizon: "20"
  });
  ok("strings: parsed", strings.areaSqft === 600 && strings.horizon === 20, strings.areaSqft + "/" + strings.horizon);
  near("strings: concrete install", strings.concrete.initial, 6000, 0.01);

  var tiny = C.compute({ lengthFt: 8, widthFt: 10 });
  ok("tiny pad: warned about the minimum charge", tiny.warnings.some(function (w) { return /minimum job price/.test(w); }));

  var huge = C.compute({ lengthFt: 100, widthFt: 80 });
  ok("huge apron: warned about negotiated prices", huge.warnings.some(function (w) { return /6,000 sq ft/.test(w); }));

  var thin = C.compute({ concreteThickness: 3 });
  ok("3-inch slab: warned", thin.warnings.some(function (w) { return /thinner than 4 inches/.test(w); }));

  var zero = C.compute({ lengthFt: 0, widthFt: 0 });
  ok("no size: clamps to a small pad and still computes", isFinite(zero.areaSqft) && zero.areaSqft >= 1, zero.areaSqft);
  ok("no size: warned", zero.warnings.length > 0);

  var free = C.compute({ concreteSqftRate: 0, asphaltSqftRate: 0 });
  ok("free pavement: totals are only upkeep", free.concrete.total === free.concrete.maintenance, free.concrete.total);

  var noUpkeep = C.compute({ sealRate: 0, jointRate: 0, sealEvery: 99, jointEvery: 99 });
  ok("no upkeep inputs: clamps the cycle and keeps numbers finite",
    isFinite(noUpkeep.asphalt.total) && noUpkeep.asphalt.maintenance === 0, noUpkeep.asphalt.maintenance);

  var level = C.compute({
    concreteSqftRate: 4, sealRate: 0, jointRate: 0, sealEvery: 99, jointEvery: 99,
    asphaltSqftRate: 4, asphaltLife: 60
  });
  ok("equal prices and no upkeep: a tie is reported", level.cheaper === "tie", level.cheaper);

  return JSON.stringify({ passed: passed, failed: failures.length, failures: failures.slice(0, 12) });
})();
