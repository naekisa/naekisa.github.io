#!/usr/bin/env python3
"""Copy the shared contact/privacy pages from an existing app and re-brand them."""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "debt-avalanche-vs-snowball-calculator")

BRAND = "Mortgage Term Math"
SLUG = "15-vs-30-year-mortgage-calculator"
TAGLINE = "Fifteen years or thirty, priced on the same loan and the same monthly cash."

for page in ("contact.html", "privacy.html"):
    with open(os.path.join(SRC, page), encoding="utf-8") as f:
        html = f.read()
    html = html.replace("debt-avalanche-vs-snowball-calculator", SLUG)
    html = html.replace("Debt Payoff Math", BRAND)
    html = html.replace(
        "Which debt to pay first, and what the order is worth. Free, no account, no tracking of your inputs.",
        TAGLINE + " Free, no account, no tracking of your inputs.")
    with open(os.path.join(ROOT, SLUG, page), "w", encoding="utf-8") as f:
        f.write(html)
    print("wrote", os.path.join(SLUG, page))
