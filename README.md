# EV Charge Math — EV charging cost & gas vs. electric savings calculator

A static, dependency-free English calculator for the cost of driving electric versus gasoline.
No build step, no backend, no external CDN, no tracking of user inputs. It runs entirely in the
browser and is served by GitHub Pages.

Live: https://naekisa.github.io/ev-charge-calculator/

## What it calculates

- Monthly electricity cost from miles/km, EV efficiency (mi/kWh, kWh/100 mi, kWh/100 km) and price per kWh
- Monthly gasoline cost from MPG or L/100 km and price per gallon or liter
- Savings per month, per year and over five years, plus cost per mile and per 100 miles
- Time-of-use blend (off-peak / on-peak price and off-peak share)
- Home vs. public/fast charging mix
- Level 1, Level 2 and DC fast charging time for a chosen battery size and state-of-charge window
- CO₂ avoided per month and per year
- Optional EV price-premium payback period

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Calculator, results, five-year chart, explanation, formulas, FAQ, JSON-LD |
| `styles.css` | All styling, responsive layout, dark mode, print styles |
| `calc.js` | Pure calculation core (no DOM). Also loaded by the tests |
| `app.js` | Form reading, formatting, rendering, SVG chart, unit switching |
| `about.html`, `privacy.html`, `contact.html` | AdSense-required policy and information pages |
| `robots.txt`, `sitemap.xml` | Crawling and indexing |
| `tests/` | QuickJS + DOM-stub test suite and static validators |

## Run locally

```bash
cd projects/ev-charge-calc
python3 -m http.server 8000
# open http://localhost:8000/
```

Stop the server with Ctrl+C when finished.

## Run the tests

```bash
pip install --user quickjs esprima    # one-time
python3 tests/run_tests.py
```

The suite covers unit conversions, the cost model, TOU blending, charging time, CO₂, payback,
250 randomised scenarios checked against an independent Python implementation, an end-to-end
DOM-stub run of the UI (defaults, unit switching, currency, warnings, reset, copy), and static
checks on every page (ids, labels, links, meta tags, JSON-LD, sitemap, class coverage).

## Before publishing changes

1. `contact.html` still uses the placeholder address `hello@example.com`. Replace it with a real
   inbox — AdSense reviewers and privacy requests need a working contact route.
2. The AdSense slot on `index.html` is an empty, labelled placeholder. Paste the ad unit code
   inside the `.ad-slot` block after approval; do not change the calculator markup around it.
3. Update `lastmod` in `sitemap.xml` when page content changes.
4. If the repository is renamed or moved to a custom domain, update the canonical and `og:url`
   tags in all four HTML pages, the `Sitemap:` line in `robots.txt`, and every `<loc>` in
   `sitemap.xml`.

## Deploying

The site is plain static files. GitHub Pages serves the repository root from the `main` branch:

```bash
git add .
git commit -m "Update calculator"
git push origin main
```

Pages rebuilds automatically within a minute or two.

## Editing defaults

Default inputs live in two places and should stay in sync:

- `calc.js` → `DEFAULTS` (used by tests and the reset button)
- `index.html` → the `value` attributes and `selected` options of the form

## Attribution and sources

- Gasoline CO₂: 8.887 kg per gallon, U.S. EPA greenhouse gas equivalencies
- Grid intensity default: 0.386 kg CO₂/kWh (U.S. average starting point, editable)
- Charging efficiency: 90% wall-to-battery

Estimates only; no warranty. Not financial or purchasing advice.
