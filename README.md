# naekisa.github.io — Naekisa Tools

The GitHub Pages user site: a small hub of free, independent calculators, plus each calculator in
its own folder so more can be added without touching the others.

- Hub: https://naekisa.github.io/
- First app: https://naekisa.github.io/ev-charge-calculator/

Everything is plain static HTML/CSS/JS. No build step, no backend, no CDN, no analytics, no
tracking of calculator inputs.

## Structure

```
/
├── index.html                 hub page (tool cards)
├── styles.css                 hub styles
├── robots.txt                 allow all + both sitemaps
├── sitemap.xml                hub and app URLs
├── ev-charge-calculator/      app 1 — EV charging cost & gas savings
│   ├── index.html             calculator, results, five-year chart, formulas, FAQ, JSON-LD
│   ├── styles.css
│   ├── calc.js                pure calculation core (no DOM)
│   ├── app.js                 form parsing, formatting, rendering, SVG chart
│   ├── about.html
│   ├── privacy.html
│   ├── contact.html
│   ├── sitemap.xml            the app's own sitemap
│   └── tests/                 QuickJS unit tests, DOM-stub UI tests, render checks
└── tests/
    ├── site_check.py          static checks for the hub and cross-page links
    └── hub_render.py          Playwright render check + screenshots for the hub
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

# app: unit + model + UI + static checks
(cd ev-charge-calculator && python3 tests/run_tests.py)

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
2. Add a card to the `cards` grid in the root `index.html`, and an `ItemList` entry to its JSON-LD.
3. Add the URLs to the root `sitemap.xml`, and the app's sitemap to the `Sitemap:` lines in
   `robots.txt`.
4. Give every page an absolute canonical URL `https://naekisa.github.io/<slug>/…`.

## Before publishing changes

1. `ev-charge-calculator/contact.html` still uses the placeholder address `hello@example.com`.
   Replace it with a real inbox — AdSense reviewers and privacy requests need a working contact
   route. No personal address is published until the owner chooses one.
2. The AdSense blocks in the hub and the calculator are labelled empty placeholders. Paste the ad
   unit code inside `.ad-slot` after approval; keep the surrounding markup unchanged.
3. Update `lastmod` in both sitemaps when content changes.
4. Assets are requested with a version query (`styles.css?v=2`, `calc.js?v=2`, `app.js?v=2`).
   Bump that number on the pages you changed; GitHub Pages caches files for 10 minutes and a
   returning visitor would otherwise keep the old script.

## Sources behind the EV calculator

- Gasoline CO₂: 8.887 kg per gallon, U.S. EPA greenhouse gas equivalencies
- Grid intensity default: 0.386 kg CO₂/kWh (U.S. average starting point, editable)
- Charging efficiency: 90% wall-to-battery

Estimates only; no warranty. Not financial or purchasing advice.
