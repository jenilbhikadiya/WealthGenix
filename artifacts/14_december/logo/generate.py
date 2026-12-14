#!/usr/bin/env python3
"""Builds the NJ WealthGenix logo family as SVG (text outlined to paths).

Style follows the NJ logo family: red banner, white keylines, the blue/black/red
"Nj" mark in a white box, product name in bold white caps.

    pip install fonttools
    python3 artifacts/14_december/logo/generate.py
Writes the SVGs next to this script, then copies the ones the website uses into
web/assets/brand/. rasterize.js then makes the PNGs (favicons, app icons, splash).
"""
from pathlib import Path
import shutil
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"  # Arial-metric bold, like the NJ family

RED = "#D7182F"       # NJ crimson (web --primary, light theme)
RED_DARK = "#FF4B5C"  # web --primary, dark theme
BLUE = "#2E86DE"
BLACK = "#111111"
NAVY = "#101B3D"      # web --ink, light theme
WHITE = "#FFFFFF"

font = TTFont(FONT)
gs = font.getGlyphSet()
cmap = font.getBestCmap()
UPM = font["head"].unitsPerEm
CAP = font["OS/2"].sCapHeight or 1409


def text_path(text, x, baseline, cap_h, tracking=0.0):
    """Outline `text` so its cap height is cap_h; returns (d, width)."""
    k = cap_h / CAP
    pen = SVGPathPen(gs)
    cx = 0.0
    for i, ch in enumerate(text):
        g = cmap[ord(ch)]
        tp = TransformPen(pen, (k, 0, 0, -k, x + cx, baseline))
        gs[g].draw(tp)
        cx += gs[g].width * k
        if i < len(text) - 1:
            cx += tracking
    return pen.getCommands(), cx


def text_width(text, cap_h, tracking=0.0):
    """Ink width (first glyph left edge to last glyph right edge)."""
    return text_path(text, 0, 0, cap_h, tracking)[1]


def mark(x, y, s, frame=WHITE):
    """The Nj mark on a 100-unit grid: white box, blue N, black wedge, red j panel."""
    t = f'translate({x:g} {y:g}) scale({s / 100:g})'
    return f'''<g transform="{t}">
    <rect width="100" height="100" fill="{frame}"/>
    <path fill="{BLUE}" d="M7 7H27L61 93H41L21 43V93H7Z"/>
    <path fill="{BLACK}" d="M35 7H62V77Z"/>
    <rect x="65" y="7" width="28" height="86" fill="{RED}"/>
    <circle cx="79.5" cy="21" r="6.5" fill="{WHITE}"/>
    <path fill="none" stroke="{WHITE}" stroke-width="9" d="M79.5 33V71Q79.5 86.5 68 86.5"/>
  </g>'''


def svg(w, h, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" '
            f'width="{w:g}" height="{h:g}" role="img" aria-label="{title}">\n'
            f'  <title>{title}</title>\n  {body}\n</svg>\n')


NAME = "WEALTHGENIX"
TAG = "CLEAR THE PATH TO YOUR GOALS"
TITLE = "NJ WealthGenix"


def banner(tagline=False):
    pad, ms, cap = 26, 72, 46
    word_w = text_width(NAME, cap, 1.5)
    x_word = pad + ms + 18
    w = x_word + word_w + pad
    h = 124 + (44 if tagline else 0)
    word_d, _ = text_path(NAME, x_word, pad + ms / 2 + cap / 2, cap, 1.5)
    parts = [f'<rect width="{w:g}" height="{h:g}" fill="{RED}"/>',
             f'<path stroke="{WHITE}" stroke-width="3" d="M12 13.5H{w - 12:g}M12 {124 - 13.5:g}H{w - 12:g}"/>',
             mark(pad, pad, ms), f'<path fill="{WHITE}" d="{word_d}"/>']
    if tagline:
        tcap = 15
        base_w = text_width(TAG, tcap)
        span = w - 2 * pad
        track = (span - base_w) / (len(TAG) - 1)
        d, _ = text_path(TAG, pad, 124 + 19 + tcap / 2, tcap, track)
        parts.append(f'<path fill="{WHITE}" d="{d}"/>')
    return svg(w, h, "\n  ".join(parts), TITLE + (", clear the path to your goals" if tagline else ""))


def plain(dark):
    """No banner: red-framed mark + wordmark for light or dark backgrounds."""
    ms, cap, gap = 80, 46, 18
    wealth_d, ww = text_path("WEALTH", ms + gap, ms / 2 + cap / 2, cap, 1.5)
    genix_d, gw = text_path("GENIX", ms + gap + ww + 1.5, ms / 2 + cap / 2, cap, 1.5)
    w = ms + gap + ww + 1.5 + gw + 2
    ink = WHITE if dark else NAVY
    accent = RED_DARK if dark else RED
    body = "\n  ".join([f'<rect width="{ms}" height="{ms}" fill="{RED}"/>', mark(5, 5, ms - 10),
                        f'<path fill="{ink}" d="{wealth_d}"/>', f'<path fill="{accent}" d="{genix_d}"/>'])
    return svg(w, ms, body, TITLE)


def icon(rounded=True, keyline=True):
    """Square app icon: red tile, white keyline frame, Nj mark."""
    rx = 22 if rounded else 0
    parts = [f'<rect width="100" height="100" rx="{rx}" fill="{RED}"/>']
    if keyline:
        parts.append(f'<rect x="9" y="9" width="82" height="82" rx="{max(rx - 9, 0)}" fill="none" stroke="{WHITE}" stroke-width="2.5"/>')
        parts.append(mark(18, 18, 64))
    else:
        parts.append(mark(11, 11, 78))
    return svg(100, 100, "\n  ".join(parts), TITLE)


def favicon():
    return icon(rounded=True, keyline=False)


FILES = {
    "logo-banner.svg": banner(False),
    "logo-banner-tagline.svg": banner(True),
    "logo-light.svg": plain(False),
    "logo-dark.svg": plain(True),
    "icon.svg": icon(),
    "icon-square.svg": icon(rounded=False),
    "favicon.svg": favicon(),
    "mark.svg": svg(100, 100, mark(0, 0, 100), TITLE),
}

if __name__ == "__main__":
    for name, body in FILES.items():
        (HERE / name).write_text(body)
    for dest in (REPO / "web/assets/brand",):
        dest.mkdir(parents=True, exist_ok=True)
        for name in ("logo-banner.svg", "logo-banner-tagline.svg", "favicon.svg"):
            shutil.copy(HERE / name, dest / name)
    print("wrote", ", ".join(FILES))
