#!/usr/bin/env python3
"""Draw the 1200x630 social card for one calculator, in the site's house style."""
import sys

from PIL import Image, ImageDraw, ImageFont

BOLD = "/workspace/.fonts/LiberationSans-Bold.ttf"
REG = "/workspace/.fonts/LiberationSans-Regular.ttf"

W, H = 1200, 630
BG_TOP = (10, 46, 42)
BG_BOT = (14, 106, 98)
ACCENT = (45, 212, 191)
CARD_INK = (255, 255, 255)
MINT = (140, 235, 220)
GRID = (24, 74, 68)


def draw_card(path, brand, lines, footer_left, footer_right):
    im = Image.new("RGB", (W, H), BG_TOP)
    d = ImageDraw.Draw(im)
    # vertical gradient
    for y in range(H):
        t = y / (H - 1)
        col = tuple(int(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
        d.line([(0, y), (W, y)], fill=col)
    # faint grid
    for x in range(0, W, 100):
        d.line([(x, 0), (x, H)], fill=GRID, width=1)
    for y in range(0, H, 100):
        d.line([(0, y), (W, y)], fill=GRID, width=1)
    # top accent bar
    d.rectangle([0, 0, W, 14], fill=ACCENT)

    brand_font = ImageFont.truetype(BOLD, 30)
    title_font = ImageFont.truetype(BOLD, 76)
    foot_font = ImageFont.truetype(REG, 30)
    foot_bold = ImageFont.truetype(BOLD, 30)

    d.text((74, 96), brand.upper(), font=brand_font, fill=MINT)
    y = 168
    for line in lines:
        d.text((74, y), line, font=title_font, fill=CARD_INK)
        y += 92

    d.line([(74, 480), (W - 74, 480)], fill=(230, 248, 246), width=3)
    d.text((74, 512), footer_left, font=foot_font, fill=(226, 244, 240))
    tw = d.textlength(footer_right, font=foot_bold)
    d.text((W - 74 - tw, 512), footer_right, font=foot_bold, fill=(240, 253, 250))

    im.save(path, "PNG")
    print("wrote", path, im.size)


if __name__ == "__main__":
    draw_card(
        sys.argv[1],
        sys.argv[2],
        sys.argv[3:5],
        "Free calculator · shows its arithmetic",
        "naekisa.github.io",
    )
