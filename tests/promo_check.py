# -*- coding: utf-8 -*-
"""Local render check of the two edited pages: overflow at 1440 and 390, plus a
picture of the new promo block."""
import sys

from playwright.sync_api import sync_playwright

BASE = "file:///workspace/work/naekisa.github.io/"


def check(page, name, out):
    page.wait_for_timeout(600)
    data = page.evaluate("""() => {
        const de = document.documentElement;
        const promo = document.querySelector('.toolkit-promo');
        const box = promo ? promo.getBoundingClientRect() : null;
        const links = Array.from(document.querySelectorAll('a[href*="brixsheets"]')).map(a => a.href);
        return {
            overflow: de.scrollWidth - de.clientWidth,
            promo: box ? {w: Math.round(box.width), h: Math.round(box.height), left: Math.round(box.left), right: Math.round(box.right)} : null,
            links: links,
            viewport: de.clientWidth
        };
    }""")
    print(name, data)
    if data["promo"]:
        el = page.query_selector(".toolkit-promo")
        el.screenshot(path=out)
        print("  wrote", out)
    return data


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ok = True
        for width, tag in ((1440, "pc"), (390, "m")):
            ctx = b.new_context(viewport={"width": width, "height": 900})
            pg = ctx.new_page()
            pg.goto(BASE + "debt-avalanche-vs-snowball-calculator/index.html", wait_until="load", timeout=60000)
            d = check(pg, "debt-page %s" % tag, "/workspace/work/naekisa.github.io/tests/promo-debt-%s.png" % tag)
            ok &= d["overflow"] <= 0 and d["promo"] is not None and len(d["links"]) >= 2
            pg.screenshot(path="/workspace/work/naekisa.github.io/tests/full-debt-%s.png" % tag, full_page=False)
            ctx.close()

            ctx2 = b.new_context(viewport={"width": width, "height": 900})
            pg2 = ctx2.new_page()
            pg2.goto(BASE + "index.html", wait_until="load", timeout=60000)
            d2 = check(pg2, "hub %s" % tag, "/workspace/work/naekisa.github.io/tests/promo-hub-%s.png" % tag)
            ok &= d2["overflow"] <= 0 and d2["promo"] is not None and len(d2["links"]) >= 1
            ctx2.close()
        b.close()
        print("RESULT:", "ok" if ok else "PROBLEM")
        return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
