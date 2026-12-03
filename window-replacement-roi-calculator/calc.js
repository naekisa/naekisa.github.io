/*!
 * Window Replacement Payback — energy model core
 * Pure functions only: no DOM, no network, no dependencies.
 * Usable from the browser (window.WindowRoiCalc) and from tests (module.exports).
 *
 * Framework
 *  - Heat moves through glass two ways: by conduction, proportional to the
 *    window's U-factor and the outdoor-indoor temperature difference, and by
 *    radiation, proportional to its solar heat gain coefficient. Both are
 *    priced here with degree days, the standard planning method:
 *
 *      conduction Btu/yr = U × area × degree-days × 24
 *      solar Btu/yr      = SHGC × area × sun on the glass
 *
 *  - Heating side: the Btu that no longer escapes are Btu the furnace no
 *    longer has to make, divided by its seasonal efficiency (AFUE for gas and
 *    propane, HSPF2 ÷ 3.412 as an average COP for a heat pump, 100% for
 *    resistance heat).
 *  - Cooling side: the Btu that no longer come in are Btu the air conditioner
 *    no longer has to remove, divided by its SEER (Btu per Wh, so ÷ 1000 for kWh). Winter solar gain lost by a
 *    lower SHGC is not credited as a penalty, which makes the estimate a little
 *    conservative in heating-dominated climates.
 *  - The cost compared is the money: the windows' net price (after any rebate
 *    or tax credit), against the energy saved each year, escalated. Two prices
 *    are reported, because they answer two different questions — the full
 *    installed price, and the premium over standard replacement windows you
 *    would be buying anyway.
 *  - No comfort, resale, noise, condensation or UV benefit is valued in
 *    dollars: those are real and unquantified here, and the page says so.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WindowRoiCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULTS = {
    currency: "USD",
    windowCount: 12,
    areaPerWindow: 18,      /* sq ft of glass */
    oldU: 1.10,             /* Btu / (h · sq ft · °F) */
    oldShgc: 0.76,
    newU: 0.28,
    newShgc: 0.25,
    hdd: 5000,              /* heating degree days, °F-day */
    cdd: 1300,              /* cooling degree days, °F-day */
    solarFactor: 65000,     /* Btu of sun per sq ft of glass per year */
    heatFuel: "gas",
    afue: 92,               /* % for gas and propane */
    hspf2: 8.5,             /* heat pump seasonal efficiency, Btu/Wh */
    gasPrice: 1.30,         /* per therm */
    propanePrice: 2.60,     /* per gallon */
    electricityPrice: 0.17, /* per kWh */
    seer: 14.3,
    escalationPct: 2.5,
    costPerWindow: 1150,
    basicCostPerWindow: 850,
    incentivePct: 0,
    incentiveCap: 0,
    horizonYears: 25
  };

  var TABLE_YEARS = [1, 3, 5, 10, 15, 20, 25];
  var WHAT_IF_U = [0.45, 0.35, 0.30, 0.25, 0.20, 0.15];

  var BTU_PER_THERM = 100000;
  var BTU_PER_GALLON_PROPANE = 91500;
  var BTU_PER_KWH = 3412;
  var LB_CO2_PER_KWH = 0.855;
  var LB_CO2_PER_THERM = 11.7;
  var LB_CO2_PER_GALLON_PROPANE = 12.7;

  function toNumber(value, fallback) {
    var n = typeof value === "number" ? value : parseFloat(value);
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** Fuel-specific conversion: how much heat one unit holds, what it costs, how efficiently it is delivered. */
  function fuelConfig(cfg) {
    if (cfg.heatFuel === "propane") {
      return {
        key: "propane",
        unit: "gal",
        unitPlural: "gallons",
        btuPerUnit: BTU_PER_GALLON_PROPANE,
        price: cfg.propanePrice,
        priceUnit: "gal",
        eff: clamp(cfg.afue, 50, 100) / 100,
        effLabel: "AFUE " + cfg.afue + "%",
        co2PerUnit: LB_CO2_PER_GALLON_PROPANE
      };
    }
    if (cfg.heatFuel === "heatpump") {
      var cop = clamp(cfg.hspf2, 5, 14) / 3.412;
      return {
        key: "heatpump",
        unit: "kWh",
        unitPlural: "kWh",
        btuPerUnit: BTU_PER_KWH,
        price: cfg.electricityPrice,
        priceUnit: "kWh",
        eff: cop,
        effLabel: "HSPF2 " + cfg.hspf2 + " (COP " + cop.toFixed(2) + ")",
        co2PerUnit: LB_CO2_PER_KWH
      };
    }
    if (cfg.heatFuel === "electric") {
      return {
        key: "electric",
        unit: "kWh",
        unitPlural: "kWh",
        btuPerUnit: BTU_PER_KWH,
        price: cfg.electricityPrice,
        priceUnit: "kWh",
        eff: 1,
        effLabel: "resistance heat, 100%",
        co2PerUnit: LB_CO2_PER_KWH
      };
    }
    return {
      key: "gas",
      unit: "therm",
      unitPlural: "therms",
      btuPerUnit: BTU_PER_THERM,
      price: cfg.gasPrice,
      priceUnit: "therm",
      eff: clamp(cfg.afue, 50, 100) / 100,
      effLabel: "AFUE " + cfg.afue + "%",
      co2PerUnit: LB_CO2_PER_THERM
    };
  }

  function energyModel(cfg, uValue, shgc) {
    var area = cfg.windowCount * cfg.areaPerWindow;
    var fuel = fuelConfig(cfg);

    /* heating: conduction only — solar gain in winter is not credited either way */
    var heatLossBtu = uValue * area * cfg.hdd * 24;
    var heatInputBtu = heatLossBtu / fuel.eff;
    var heatUnits = heatInputBtu / fuel.btuPerUnit;
    var heatCost = heatUnits * fuel.price;

    /* cooling: conduction plus the sun that the glass lets through */
    var conductGainBtu = uValue * area * cfg.cdd * 24;
    var solarGainBtu = shgc * area * cfg.solarFactor;
    var coolBtu = conductGainBtu + solarGainBtu;
    /* SEER is Btu per watt-hour, so Btu ÷ SEER ÷ 1000 is kWh */
    var coolKwh = coolBtu / cfg.seer / 1000;
    var coolCost = coolKwh * cfg.electricityPrice;

    return {
      area: area,
      fuel: fuel,
      heatLossBtu: heatLossBtu,
      heatInputBtu: heatInputBtu,
      heatUnits: heatUnits,
      heatCost: heatCost,
      conductGainBtu: conductGainBtu,
      solarGainBtu: solarGainBtu,
      coolBtu: coolBtu,
      coolKwh: coolKwh,
      coolCost: coolCost,
      totalCost: heatCost + coolCost,
      co2Lb: heatUnits * fuel.co2PerUnit + coolKwh * LB_CO2_PER_KWH
    };
  }

  /** Cumulative savings after `years`, with the energy price rising every year. */
  function cumulativeSavings(annual, years, escalationPct) {
    var g = escalationPct / 100;
    if (annual <= 0) return 0;
    if (Math.abs(g) < 1e-9) return annual * years;
    return annual * (Math.pow(1 + g, years) - 1) / g;
  }

  /** Months until cumulative savings reach `cost`; null when they never do within the cap. */
  function paybackMonths(cost, annual, escalationPct, capMonths) {
    if (!(cost > 0)) return 0;
    if (!(annual > 0)) return null;
    var g = escalationPct / 100;
    var rm = g === 0 ? 0 : Math.pow(1 + g, 1 / 12) - 1;
    var perMonth = annual / 12;
    var months = rm === 0 ? cost / perMonth : Math.log(1 + cost * rm / perMonth) / Math.log(1 + rm);
    if (!isFinite(months) || months < 0) return null;
    if (capMonths && months > capMonths) return null;
    return months;
  }

  function compute(input) {
    var i = input || {};
    var d = DEFAULTS;
    var warnings = [];

    var cfg = {
      windowCount: Math.round(clamp(toNumber(i.windowCount, d.windowCount), 0, 200)),
      areaPerWindow: Math.max(0, toNumber(i.areaPerWindow, d.areaPerWindow)),
      oldU: clamp(toNumber(i.oldU, d.oldU), 0.05, 2.5),
      oldShgc: clamp(toNumber(i.oldShgc, d.oldShgc), 0, 1),
      newU: clamp(toNumber(i.newU, d.newU), 0.05, 2.5),
      newShgc: clamp(toNumber(i.newShgc, d.newShgc), 0, 1),
      hdd: clamp(toNumber(i.hdd, d.hdd), 0, 20000),
      cdd: clamp(toNumber(i.cdd, d.cdd), 0, 12000),
      solarFactor: clamp(toNumber(i.solarFactor, d.solarFactor), 0, 250000),
      heatFuel: ["gas", "propane", "heatpump", "electric"].indexOf(i.heatFuel) >= 0
        ? i.heatFuel : d.heatFuel,
      afue: clamp(toNumber(i.afue, d.afue), 50, 100),
      hspf2: clamp(toNumber(i.hspf2, d.hspf2), 5, 14),
      gasPrice: Math.max(0, toNumber(i.gasPrice, d.gasPrice)),
      propanePrice: Math.max(0, toNumber(i.propanePrice, d.propanePrice)),
      electricityPrice: Math.max(0, toNumber(i.electricityPrice, d.electricityPrice)),
      seer: clamp(toNumber(i.seer, d.seer), 6, 40),
      escalationPct: clamp(toNumber(i.escalationPct, d.escalationPct), -2, 12),
      costPerWindow: Math.max(0, toNumber(i.costPerWindow, d.costPerWindow)),
      basicCostPerWindow: Math.max(0, toNumber(i.basicCostPerWindow, d.basicCostPerWindow)),
      incentivePct: clamp(toNumber(i.incentivePct, d.incentivePct), 0, 100),
      incentiveCap: Math.max(0, toNumber(i.incentiveCap, d.incentiveCap)),
      horizonYears: Math.round(clamp(toNumber(i.horizonYears, d.horizonYears), 1, 40))
    };

    var oldModel = energyModel(cfg, cfg.oldU, cfg.oldShgc);
    var newModel = energyModel(cfg, cfg.newU, cfg.newShgc);
    var area = oldModel.area;

    var heatingSaved = oldModel.heatCost - newModel.heatCost;
    var coolingSaved = oldModel.coolCost - newModel.coolCost;
    var annualSavings = heatingSaved + coolingSaved;

    var grossCost = cfg.windowCount * cfg.costPerWindow;
    var credit = Math.min(cfg.incentiveCap, grossCost * cfg.incentivePct / 100);
    var netCost = Math.max(0, grossCost - credit);
    var premiumCost = Math.max(0, cfg.windowCount * (cfg.costPerWindow - cfg.basicCostPerWindow));

    var payFull = paybackMonths(netCost, annualSavings, cfg.escalationPct, 40 * 12);
    var payPremium = paybackMonths(premiumCost, annualSavings, cfg.escalationPct, 40 * 12);

    var tableYears = TABLE_YEARS.filter(function (y) { return y <= Math.max(cfg.horizonYears, 1); });
    if (tableYears.indexOf(cfg.horizonYears) < 0) tableYears.push(cfg.horizonYears);
    tableYears.sort(function (a, b) { return a - b; });

    var table = tableYears.map(function (years) {
      var saved = cumulativeSavings(annualSavings, years, cfg.escalationPct);
      return {
        years: years,
        saved: saved,
        full: saved - netCost,
        premium: saved - premiumCost
      };
    });

    var whatIfList = WHAT_IF_U.slice();
    if (!whatIfList.some(function (u) { return Math.abs(u - cfg.newU) < 0.005; })) {
      whatIfList.push(cfg.newU);
      whatIfList.sort(function (a, b) { return b - a; });
    }

    var whatIf = whatIfList.map(function (u) {
      var model = energyModel(cfg, u, cfg.newShgc);
      var savings = (oldModel.heatCost - model.heatCost) + (oldModel.coolCost - model.coolCost);
      var full = paybackMonths(netCost, savings, cfg.escalationPct, 40 * 12);
      var prem = paybackMonths(premiumCost, savings, cfg.escalationPct, 40 * 12);
      return {
        u: u,
        savings: savings,
        payBackFull: full,
        payBackPremium: prem,
        current: Math.abs(u - cfg.newU) < 0.005
      };
    });

    var horizon = cfg.horizonYears;
    var savedAtHorizon = cumulativeSavings(annualSavings, horizon, cfg.escalationPct);

    if (cfg.windowCount <= 0 || cfg.areaPerWindow <= 0) {
      warnings.push("Enter at least one window and its glass area — with no glass there is nothing to save.");
    }
    if (cfg.newU >= cfg.oldU) {
      warnings.push("The new windows' U-factor is not lower than the old ones'. A higher U-factor loses more heat, so the energy case disappears.");
    }
    if (cfg.newShgc > cfg.oldShgc + 0.001) {
      warnings.push("The new glass has a higher solar heat gain coefficient than the old, which adds cooling load in summer — check the specification.");
    }
    if (cfg.oldU < 0.35) {
      warnings.push("Old windows at U " + cfg.oldU.toFixed(2) + " are already high-performance units; replacing them with U " +
        cfg.newU.toFixed(2) + " saves little.");
    }
    if (cfg.hdd + cfg.cdd < 1500) {
      warnings.push("Very few degree days entered. In a mild climate windows hardly affect the energy bill either way.");
    }
    if (cfg.hdd === 0) {
      warnings.push("Zero heating degree days: no heating energy is being counted at all.");
    }
    if (cfg.seer < 10) warnings.push("A SEER of " + cfg.seer + " is below anything sold in the US since 2006 — check the figure.");
    if (cfg.heatFuel === "gas" && cfg.gasPrice === 0) warnings.push("Gas at $0 a therm leaves the heating side of the saving at nothing.");
    if (cfg.heatFuel === "gas" && cfg.gasPrice > 4) warnings.push("Gas above $4 a therm is more than double the US residential average — check the figure.");
    if (cfg.electricityPrice > 0.60) warnings.push("Electricity above $0.60 a kWh is far above the US residential average — check the figure.");
    if (cfg.oldShgc > 0.9) warnings.push("A solar heat gain coefficient above 0.9 is higher than clear glass allows — check the specification.");

    return {
      inputs: cfg,
      areaTotal: area,
      fuel: oldModel.fuel,
      before: oldModel,
      after: newModel,
      heatingSaved: heatingSaved,
      coolingSaved: coolingSaved,
      annualSavings: annualSavings,
      annualSavingsPct: oldModel.totalCost > 0 ? annualSavings / oldModel.totalCost * 100 : 0,
      grossCost: grossCost,
      credit: credit,
      netCost: netCost,
      premiumCost: premiumCost,
      paybackFullMonths: payFull,
      paybackPremiumMonths: payPremium,
      horizonYears: horizon,
      savedAtHorizon: savedAtHorizon,
      netAtHorizonFull: savedAtHorizon - netCost,
      netAtHorizonPremium: savedAtHorizon - premiumCost,
      table: table,
      whatIf: whatIf,
      energySavedBtu: oldModel.heatLossBtu - newModel.heatLossBtu +
        (oldModel.coolBtu - newModel.coolBtu),
      co2LbPerYear: oldModel.co2Lb - newModel.co2Lb,
      co2LbAtHorizon: (oldModel.co2Lb - newModel.co2Lb) * horizon,
      warnings: warnings
    };
  }

  return {
    compute: compute,
    energyModel: energyModel,
    fuelConfig: fuelConfig,
    cumulativeSavings: cumulativeSavings,
    paybackMonths: paybackMonths,
    DEFAULTS: DEFAULTS,
    TABLE_YEARS: TABLE_YEARS,
    WHAT_IF_U: WHAT_IF_U
  };
});
