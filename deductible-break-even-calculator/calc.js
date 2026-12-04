/*!
 * Auto Insurance Deductible Break-Even — core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.DeductCalc) and from tests (module.exports).
 *
 * Framework
 *  - A policy is a ladder of deductible/premium pairs. One rung is the status
 *    quo; every other rung is priced against it.
 *  - Raising the deductible saves premium every year and costs the extra
 *    deductible each time a covered claim is filed. Two claims in one year
 *    means paying it twice, and the model charges it per claim, not per year.
 *  - The claim-free break-even is extra deductible ÷ annual premium saved: how
 *    long you must go without a claim before the change has paid for itself.
 *  - The expected annual cost of a rung is premium + λ × deductible, with λ the
 *    claim rate per year. This is the arithmetic of a lottery with a small
 *    number of tickets, not a prediction of your driving.
 *  - The chance of being ahead after N years uses a Poisson claim count, which
 *    is the standard model when claims are rare and independent.
 *  - No surcharge for filing a claim, no claims-free discount loss, no total
 *    loss, no liability limit change, no uninsured-motorist rules, no state
 *    insurance regulation, and no advice about which policy to buy.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DeductCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    baseline: 1,
    claimsPer10: 1,
    horizon: 5,
    tiers: [
      { deductible: 250, premium: 1330 },
      { deductible: 500, premium: 1260 },
      { deductible: 1000, premium: 1195 },
      { deductible: 2000, premium: 1115 }
    ]
  };

  var PRESETS = {
    typical: {
      label: "Typical full coverage",
      tiers: DEFAULTS.tiers
    },
    cheapcar: {
      label: "Older car, lower premiums",
      tiers: [
        { deductible: 250, premium: 880 },
        { deductible: 500, premium: 830 },
        { deductible: 1000, premium: 780 },
        { deductible: 2000, premium: 720 }
      ]
    },
    highpremium: {
      label: "New car, high premiums",
      tiers: [
        { deductible: 500, premium: 2140 },
        { deductible: 1000, premium: 1950 },
        { deductible: 2000, premium: 1740 },
        { deductible: 3000, premium: 1590 }
      ]
    }
  };

  var FREQUENCIES = [0, 0.25, 0.5, 1, 2, 3, 5];

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function cleanTiers(list) {
    var out = [];
    (list || []).forEach(function (t, index) {
      var deductible = Math.max(0, toNumber(t && t.deductible));
      var premium = Math.max(0, toNumber(t && t.premium));
      out.push({ index: index, deductible: deductible, premium: premium });
    });
    return out;
  }

  /* Poisson probability of exactly k claims with mean mu. */
  function poissonPmf(k, mu) {
    if (mu <= 0) return k === 0 ? 1 : 0;
    var logp = -mu + k * Math.log(mu);
    for (var i = 2; i <= k; i++) logp -= Math.log(i);
    return Math.exp(logp);
  }

  function poissonCdf(k, mu) {
    if (k < 0) return 0;
    var total = 0;
    for (var i = 0; i <= k; i++) total += poissonPmf(i, mu);
    return clamp(total, 0, 1);
  }

  /*
   * Chance of coming out ahead after `years` at claim rate `lambda` per year,
   * having saved `saving` a year and risking `extra` per claim.
   */
  function chanceAhead(saving, extra, lambda, years) {
    if (extra <= 0) return 1;
    if (saving <= 0) return 0;
    var allowed = Math.floor((saving * years) / extra + 1e-9);
    if (allowed < 0) return 0;
    return poissonCdf(allowed, lambda * years);
  }

  function compute(input) {
    var i = input || {};
    var warnings = [];

    var tiers = cleanTiers(i.tiers && i.tiers.length ? i.tiers : DEFAULTS.tiers);
    var baseline = clamp(Math.round(toNumber(i.baseline, DEFAULTS.baseline)), 0, tiers.length - 1);
    var claimsPer10 = clamp(toNumber(i.claimsPer10, DEFAULTS.claimsPer10), 0, 20);
    var horizon = clamp(Math.round(toNumber(i.horizon, DEFAULTS.horizon)), 1, 15);
    var lambda = claimsPer10 / 10;

    var base = tiers[baseline] || { deductible: 0, premium: 0, index: 0 };

    var expected = tiers.map(function (t) {
      return t.premium + lambda * t.deductible;
    });

    var comparisons = tiers.map(function (t, index) {
      var extra = t.deductible - base.deductible;
      var saving = base.premium - t.premium;
      var breakEven = saving > 0 && extra > 0 ? extra / saving : (extra <= 0 ? 0 : null);
      var expectedSaving = expected[baseline] - expected[index];
      return {
        index: index,
        deductible: t.deductible,
        premium: t.premium,
        extra: extra,
        saving: saving,
        breakEven: breakEven,
        expectedAnnual: expected[index],
        expectedSaving: expectedSaving,
        horizonCost: horizon * expected[index],
        chanceAhead: extra > 0 ? chanceAhead(saving, extra, lambda, horizon) : (extra === 0 ? 1 : 0),
        isBaseline: index === baseline
      };
    });

    var bestIndex = 0;
    for (var k = 1; k < tiers.length; k++) {
      if (expected[k] < expected[bestIndex]) bestIndex = k;
    }

    /* the raise the page compares against the baseline */
    var raise = null;
    if (tiers.length > 1) {
      var candidates = comparisons.filter(function (c) { return !c.isBaseline && c.deductible > base.deductible; });
      if (!candidates.length) {
        candidates = comparisons.filter(function (c) { return !c.isBaseline && c.deductible < base.deductible; });
      }
      raise = candidates.filter(function (c) { return c.index === bestIndex; })[0] || candidates[0] || null;
      if (raise && raise.index !== bestIndex) {
        /* prefer the raise with the biggest premium saving when the best rung is the baseline */
        candidates.forEach(function (c) {
          if (c.saving > raise.saving) raise = c;
        });
      }
    }

    /* expected annual cost at each claim frequency */
    var frequencyRows = FREQUENCIES.map(function (freq) {
      var l = freq / 10;
      var costs = tiers.map(function (t) {
        return { index: t.index, deductible: t.deductible, premium: t.premium, cost: t.premium + l * t.deductible };
      });
      var cheapest = 0;
      costs.forEach(function (c, index) { if (c.cost < costs[cheapest].cost) cheapest = index; });
      return {
        claimsPer10: freq,
        costs: costs,
        cheapest: cheapest,
        baselineCost: costs[baseline].cost
      };
    });

    /* ---------------- diagnostics ---------------- */

    if (tiers.length < 2) warnings.push("Enter at least two deductible options — the comparison needs something to compare against.");
    for (var t = 1; t < tiers.length; t++) {
      if (tiers[t].deductible <= tiers[t - 1].deductible) {
        warnings.push("The deductibles are not in increasing order, so the ladder is hard to read. Enter them smallest first.");
        break;
      }
      if (tiers[t].deductible > tiers[t - 1].deductible && tiers[t].premium > tiers[t - 1].premium) {
        warnings.push("The premium is higher at a higher deductible, which no insurer quotes. Check the " + moneyish(tiers[t].deductible) + " row.");
        break;
      }
    }
    if (base.premium <= 0) warnings.push("Enter the annual premium you actually pay at your current deductible.");
    if (claimsPer10 === 0) warnings.push("A claim rate of zero makes any deductible increase look free. One claim every ten years is a more realistic starting point for most drivers.");
    if (claimsPer10 >= 4) warnings.push("Four or more claims every ten years is an unusual record; at that rate the insurer may non-renew the policy rather than price it.");
    if (horizon < 3) warnings.push("A horizon under three years is short for a deductible decision — one claim decides the whole answer.");
    if (bestIndex === baseline) warnings.push("Your current deductible is already the cheapest in expectation at this claim rate, so the saving is in the risk, not the average.");

    return {
      tiers: tiers,
      baseline: baseline,
      base: base,
      claimsPer10: claimsPer10,
      lambda: lambda,
      horizon: horizon,
      expected: expected,
      comparisons: comparisons,
      bestIndex: bestIndex,
      bestExpected: expected[bestIndex],
      raise: raise,
      frequencyRows: frequencyRows,
      warnings: warnings
    };
  }

  function moneyish(value) {
    return "$" + Math.round(value).toLocaleString("en-US");
  }

  return {
    compute: compute,
    poissonPmf: poissonPmf,
    poissonCdf: poissonCdf,
    chanceAhead: chanceAhead,
    cleanTiers: cleanTiers,
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    FREQUENCIES: FREQUENCIES,
    moneyish: moneyish
  };
});
