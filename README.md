# naekisa.github.io — Naekisa Tools

The GitHub Pages user site: a small hub of free, independent calculators, plus each calculator in
its own folder so more can be added without touching the others.

- Hub: https://naekisa.github.io/
- EV charging cost: https://naekisa.github.io/ev-charge-calculator/
- Car buy vs lease vs cash: https://naekisa.github.io/car-buy-vs-lease-calculator/
- Solar + battery payback: https://naekisa.github.io/solar-battery-payback-calculator/
- Heat pump vs gas furnace: https://naekisa.github.io/heat-pump-vs-gas-furnace-calculator/
- Commute vs remote work: https://naekisa.github.io/commute-cost-calculator/
- Battery backup vs gas generator: https://naekisa.github.io/home-backup-power-calculator/
- Short-term rental break-even: https://naekisa.github.io/rental-break-even-calculator/
- EV vs hybrid vs gas TCO: https://naekisa.github.io/ev-vs-hybrid-tco-calculator/
- Tankless vs tank water heater: https://naekisa.github.io/tankless-vs-tank-water-heater-calculator/
- Metal vs asphalt shingle roof: https://naekisa.github.io/metal-vs-shingle-roof-calculator/
- Mortgage refinance break-even: https://naekisa.github.io/refinance-break-even-calculator/
- Rent vs buy: https://naekisa.github.io/rent-vs-buy-calculator/
- Debt avalanche vs snowball: https://naekisa.github.io/debt-avalanche-vs-snowball-calculator/
- Home equity loan vs HELOC: https://naekisa.github.io/home-equity-loan-vs-heloc-calculator/
- Window replacement ROI: https://naekisa.github.io/window-replacement-roi-calculator/

Everything is plain static HTML/CSS/JS. No build step, no backend and no CDN. The only third-party
script is the Google Analytics 4 tag (`G-G8QQCY7FJ4`) present on every page; calculator inputs are
never sent anywhere and nothing is stored about them.

## Structure

```
/
├── index.html                 hub page (tool cards in four categories)
├── styles.css                 hub styles
├── robots.txt                 allow all (search + AI crawlers) + every sitemap
├── sitemap.xml                hub and the fifteen app URLs
├── llms.txt                   plain-text summary for AI answer engines
├── assets/og/                 1200x630 Open Graph card per page (og:image, twitter:image)
├── ev-charge-calculator/      app 1 — EV charging cost & gas savings
├── car-buy-vs-lease-calculator/    app 2 — cash vs loan vs lease true cost
├── solar-battery-payback-calculator/ app 3 — solar + battery payback
├── heat-pump-vs-gas-furnace-calculator/ app 4 — heat pump vs gas furnace
├── commute-cost-calculator/   app 5 — commute vs remote work cost & time
├── home-backup-power-calculator/  app 6 — battery backup vs gas generator
├── rental-break-even-calculator/  app 7 — short-term rental break-even
├── ev-vs-hybrid-tco-calculator/   app 8 — EV vs hybrid vs gas 5-year total cost
├── tankless-vs-tank-water-heater-calculator/  app 9 — tankless vs tank water heater
├── metal-vs-shingle-roof-calculator/  app 10 — metal vs asphalt shingle roof
├── refinance-break-even-calculator/   app 11 — mortgage refinance break-even
├── rent-vs-buy-calculator/       app 12 — rent or buy wealth after N years
├── debt-avalanche-vs-snowball-calculator/  app 13 — debt payoff order
├── home-equity-loan-vs-heloc-calculator/  app 14 — home equity loan vs HELOC
├── window-replacement-roi-calculator/  app 15 — window replacement ROI
│   ├── index.html             calculator, results, chart, formulas, worked example, FAQ, related links, JSON-LD
│   ├── styles.css
│   ├── calc.js                pure calculation core (no DOM)
│   ├── app.js                 form parsing, formatting, rendering, SVG chart
│   ├── about.html
│   ├── privacy.html
│   ├── contact.html
│   ├── sitemap.xml            the app's own sitemap
│   └── tests/                 QuickJS unit tests, Python parity model, render checks
└── tests/
    ├── site_check.py          static checks for the hub and cross-page links
    ├── hub_render.py          Playwright render check + screenshots for the hub
    ├── check_2026_12_03.py    static + Playwright checks for apps 12 and 13
    ├── check_2026_12_04.py    static + Playwright checks for apps 14 and 15
    ├── check_2026_12_04_links.py  hub categories, related links, 1440/390 layout, overflow
    └── calc_parity.py         independent Python models vs calc.js (apps 5–11)

Each app 12/13 folder also carries `tests/calc.test.js` (QuickJS) and `tests/parity.py`
(independent Python model, randomised).
```

## Run locally

Serve the repository root (not the app folder) so both the hub and `/ev-charge-calculator/`
resolve:

```bash
python3 -m http.server 8000
# http://localhost:8000/            → hub
# http://localhost:8000/ev-charge-calculator/  → calculator
```

Stop the server with Ctrl+C when finished.

## Tests

```bash
pip install --user quickjs esprima playwright   # one-time
python3 -m playwright install chromium

# every app: unit + model + UI + static checks
for app in ev-charge-calculator car-buy-vs-lease-calculator \
           solar-battery-payback-calculator heat-pump-vs-gas-furnace-calculator \
           commute-cost-calculator home-backup-power-calculator \
           rental-break-even-calculator ev-vs-hybrid-tco-calculator \
           tankless-vs-tank-water-heater-calculator; do
  (cd "$app" && python3 tests/run_tests.py)
done

# hub and cross-links
python3 tests/site_check.py

# rendering (start the local server first)
python3 tests/hub_render.py http://127.0.0.1:8000/
python3 ev-charge-calculator/tests/render_check.py http://127.0.0.1:8000/ev-charge-calculator/
```

The app suite covers unit conversions, the cost model, TOU blending, charging time, CO₂, payback,
250 randomised scenarios compared with an independent Python implementation, an end-to-end
DOM-stub run of the UI, and static checks on every page. The render checks load the real pages in
headless Chromium at 1440px and 390px, exercise the calculator, and save screenshots to
`screenshots/` (git-ignored).

## Adding another calculator

1. Create `/<slug>/` with its own `index.html`, assets, policy pages if it needs them, and
   `sitemap.xml`.
2. Add a card to the matching category's `cards` grid in the root `index.html` (cars, home energy,
   homes, or borrowing), bump the category count in `.cat-nav`, and add an `ItemList` entry to the
   hub's JSON-LD.
3. Add the URLs to the root `sitemap.xml`, and the app's sitemap to the `Sitemap:` lines in
   `robots.txt`.
4. Give every page an absolute canonical URL `https://naekisa.github.io/<slug>/…`.
5. Add a `#related` section with three sibling calculators and a link back to the hub, and add the
   new app to three existing apps' related lists so no page is orphaned.

## Before publishing changes

1. The site contact address is `naekisa@gmail.com` (`ev-charge-calculator/contact.html`). Change it
   there if the inbox moves — AdSense reviewers and privacy requests need a working contact route.
2. The AdSense blocks in the hub and the calculator are labelled empty placeholders. Paste the ad
   unit code inside `.ad-slot` after approval; keep the surrounding markup unchanged.
3. Update `lastmod` in both sitemaps when content changes.
4. Assets are requested with a version query (`styles.css?v=2`, `calc.js?v=2`, `app.js?v=2`).
   Bump that number on the pages you changed; GitHub Pages caches files for 10 minutes and a
   returning visitor would otherwise keep the old script.

## Sources behind the new calculators

- Car: standard monthly amortisation, sales tax on the purchase price, 12%/yr depreciation default,
  4%/yr opportunity cost, 25 cents/mile excess lease mileage.
- Solar: 1,400 kWh per kW per year, 0.5%/yr degradation, 3.5%/yr electricity escalation,
  $0.08/kWh export credit, 90% battery round trip.
- Heating: 3,412.14 BTU per kWh, 100,000 BTU per therm, seasonal COP = HSPF2 ÷ 3.412, climate
  presets from 18,000 to 48,000 BTU per sq ft a year.
- Car TCO: declining-balance depreciation (price × (1 − rate)^years), energy per mile from mi/kWh
  with charging losses or from MPG, break-even mileage solved in closed form.
- Hot water: 8.33 lb per gallon, 1 BTU per lb per °F, 1 kWh = 3,412.14 BTU, 1 therm = 100,000 BTU,
  UEF applied to the heat delivered, flow sized as GPM = BTU/h ÷ (500 × ΔT).

## Sources behind the EV calculator

- Gasoline CO₂: 8.887 kg per gallon, U.S. EPA greenhouse gas equivalencies
- Grid intensity default: 0.386 kg CO₂/kWh (U.S. average starting point, editable)
- Charging efficiency: 90% wall-to-battery

Estimates only; no warranty. Not financial or purchasing advice.
