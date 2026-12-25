"""Draws the game's typeface, logo and icons. Everything is made here from lines and curves, no other font is used.

Needs Python with `pip install -r requirements.txt`. Writes
  src/ui/brand/headings.woff2, logo.svg    used by the game
  public/icon.svg, icon-180.png, -512.png  icon for tabs, bookmarks and home screens
  docs/images/logo-on-dark.svg, logo-on-light.svg

A letter is a set of strokes on a body of H units. Uprights are V wide and bars B thick.
Where a bar meets an upright there is a gap, like a breaker that has opened.
"""
import math
from pathlib import Path

from fontTools.agl import UV2AGL
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image, ImageDraw
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
H, V, B = 700, 98, 94
W, GAP = 600, 36
BIG, SMALL = 190, 126  # radius of outer corners and of the bends in the middle
HOOK = 140             # how far an open end comes back, as in C and S
SIDE, ROUND = 62, 50   # space beside straight and round letters
TOP, LOW, MID, LEFT = H - B / 2, B / 2, H / 2, V / 2

INK, PAPER, TILE = '#131416', '#f4f4f1', '#1b1d20'
RED, DEEP_RED = '#ff5d4d', '#b3261a'  # on dark and on pale ground


# --- strokes ---------------------------------------------------------------

def bend(points, closed=False, steps=14, k=0.60):
    """Rounds the corners of a line. k is 0.55 for a circle; a little more is squarer."""
    p = [(q[0], q[1], q[2] if len(q) > 2 else 0) for q in points]
    out, last = [], len(p) - 1
    for i, (x, y, r) in enumerate(p):
        if r <= 0 or (not closed and i in (0, last)):
            out.append((x, y))
            continue
        ends = []
        for (nx, ny, nr), at_end in ((p[i - 1], i == 1), (p[(i + 1) % len(p)], i == last - 1)):
            side = math.hypot(nx - x, ny - y)
            # Two bends share the side between them. An open end keeps a straight piece.
            room = side / 2 if nr > 0 else side * 0.8 if at_end and not closed else side
            ends.append(((nx - x) / side, (ny - y) / side, room))
        (ax, ay, ra), (bx, by, rb) = ends
        r = min(r, ra, rb)
        a, b = (x + ax * r, y + ay * r), (x + bx * r, y + by * r)
        c, d = (a[0] - ax * r * k, a[1] - ay * r * k), (b[0] - bx * r * k, b[1] - by * r * k)
        for n in range(steps + 1):
            t, s = n / steps, 1 - n / steps
            out.append(tuple(s**3 * a[j] + 3 * s * s * t * c[j] + 3 * s * t * t * d[j] + t**3 * b[j] for j in (0, 1)))
    return out + out[:1] if closed else out


def line(*points, closed=False):
    f = V / B  # drawn stretched, so that uprights come out wider than bars
    path = LineString([(x, y * f) for x, y in bend(points, closed)])
    if closed: path = Polygon(path).exterior
    return affinity.scale(path.buffer(V / 2, cap_style='flat', join_style='mitre'), 1, 1 / f, origin=(0, 0))


def bar(x0, x1, y): return box(x0, y - B / 2, x1, y + B / 2)
def stem(x, y0=0, y1=H): return box(x - V / 2, y0, x + V / 2, y1)
def clip(shape, x0, x1, y0=0, y1=H): return shape.intersection(box(x0, y0, x1, y1))


def slope(x0, y0, x1, y1, width=V):
    """A slanted stroke with level ends."""
    half = width / 2 * math.hypot(x1 - x0, y1 - y0) / abs(y1 - y0)
    return Polygon([(x0 - half, y0), (x0 + half, y0), (x1 + half, y1), (x1 - half, y1)])


# --- letters ---------------------------------------------------------------

glyphs = {}  # character: (shape, width, space on the left, space on the right)


def add(char, width, *parts, left=SIDE, right=SIDE): glyphs[char] = (unary_union(parts), width, left, right)


def letters():
    R, joint = W - LEFT, V + GAP  # a bar starts at `joint`, a gap away from the upright on the left
    both = dict(left=ROUND, right=ROUND)
    ring = [(LEFT, LOW, BIG), (LEFT, TOP, BIG), (R, TOP, BIG), (R, LOW, BIG)]
    foot = W * 0.82
    add('A', W, line((LEFT, 0), (LEFT, TOP, BIG), (R, TOP, BIG), (R, 0)), bar(joint, R, 250))
    add('B', W, stem(LEFT), line((LEFT, TOP), (R, TOP, BIG), (R, MID, SMALL), (joint, MID)), line((joint, MID), (R, MID, SMALL), (R, LOW, BIG), (LEFT, LOW)), right=ROUND)
    add('C', W, line((R, TOP - HOOK), (R, TOP, BIG), (LEFT, TOP, BIG), (LEFT, LOW, BIG), (R, LOW, BIG), (R, LOW + HOOK)), **both)
    add('D', W, stem(LEFT), line((LEFT, TOP), (R, TOP, BIG), (R, LOW, BIG), (LEFT, LOW)), right=ROUND)
    add('E', foot, stem(LEFT), bar(LEFT, foot, TOP), bar(joint, foot, MID), bar(LEFT, foot, LOW), right=SIDE * 0.55)
    add('F', foot, stem(LEFT), bar(LEFT, foot, TOP), bar(joint, foot, MID - 10), right=SIDE * 0.4)
    add('G', W, line((R, TOP - HOOK), (R, TOP, BIG), (LEFT, TOP, BIG), (LEFT, LOW, BIG), (R, LOW, BIG), (R, MID - 20 + B / 2)), bar(W * 0.5, W - joint, MID - 20), left=ROUND)
    add('H', W, stem(LEFT), stem(R), bar(joint, R, MID))
    add('I', V, stem(LEFT))
    j = W * 0.86
    add('J', j, line((j - LEFT, H), (j - LEFT, LOW, BIG), (LEFT, LOW, BIG), (LEFT, LOW + HOOK)), left=ROUND * 0.7)
    arms = unary_union([slope(joint + V * 0.35, MID - 10, W * 1.02 - V * 0.63, H), slope(W * 1.02 - V * 0.61, 0, joint + V * 0.55, MID + 45), bar(joint, joint + V * 0.8, MID + 15)])
    add('K', W * 1.02, stem(LEFT), clip(arms, joint, W * 1.1), right=8)
    add('L', foot * 0.97, stem(LEFT), bar(LEFT, foot * 0.97, LOW), right=SIDE * 0.3)
    m = W * 1.24
    add('M', m, stem(LEFT), stem(m - LEFT), clip(slope(m / 2, 190, V * 0.52, H, V * 0.92), 0, m), clip(slope(m / 2, 190, m - V * 0.52, H, V * 0.92), 0, m))
    n = W * 1.03
    add('N', n, stem(LEFT), stem(n - LEFT), clip(slope(n - V * 0.62, 0, V * 0.62, H, V * 0.98), 0, n))
    add('O', W, line(*ring, closed=True), **both)
    add('P', W * 0.97, stem(LEFT), line((LEFT, TOP), (R - 18, TOP, BIG), (R - 18, MID - 10, BIG), (joint, MID - 10)), right=ROUND * 0.8)
    add('Q', W, line(*ring, closed=True), slope(W * 0.86 + V * 0.25, -B * 0.85, W * 0.6, B * 1.5, V * 0.92), **both)
    add('R', W, stem(LEFT), line((LEFT, TOP), (R - 12, TOP, BIG), (R - 12, MID - 5, BIG), (joint, MID - 5)), line((R - W * 0.3, MID - 5), (R, MID - 5, SMALL), (R, 0)), right=SIDE * 0.8)
    add('S', W, line((R, TOP - HOOK), (R, TOP, BIG), (LEFT, TOP, BIG), (LEFT, MID, SMALL), (R, MID, SMALL), (R, LOW, BIG), (LEFT, LOW, BIG), (LEFT, LOW + HOOK)), **both)
    t = W * 0.98
    add('T', t, bar(0, t, TOP), stem(t / 2, 0, H - B - GAP), left=12, right=12)
    add('U', W, line((LEFT, H), (LEFT, LOW, BIG), (R, LOW, BIG), (R, H)))
    v, tip = W * 1.1, V / 2 + 8
    add('V', v, slope(v / 2 - V * 0.12, 0, tip, H), slope(v / 2 + V * 0.12, 0, v - tip, H), left=8, right=8)
    w = W * 1.62
    add('W', w, *(slope(x, 0, x1, y1, V * 0.95) for x, x1, y1 in ((w * 0.29, tip, H), (w * 0.29, w / 2, H * 0.82), (w * 0.71, w / 2, H * 0.82), (w * 0.71, w - tip, H))), left=8, right=8)
    x = W * 1.06
    add('X', x, slope(tip, 0, x - tip, H), slope(x - tip, 0, tip, H), left=8, right=8)
    add('Y', v, stem(v / 2, 0, MID), slope(v / 2, MID - 60, tip, H), slope(v / 2, MID - 60, v - tip, H), left=6, right=6)
    z = W * 0.96
    add('Z', z, bar(0, z, TOP), bar(0, z, LOW), clip(slope(V * 0.62, B * 0.6, z - V * 0.62, H - B * 0.6), 0, z), left=SIDE * 0.6, right=SIDE * 0.6)


def digits():
    """All equally wide, so that a running number does not jump."""
    n = W * 0.9
    R, joint, hook = n - LEFT, V + GAP, HOOK * 0.8

    def digit(char, width, *parts):
        side = (n + 2 * ROUND - width) / 2
        add(char, width, *parts, left=side, right=side)

    digit('0', n, line((LEFT, LOW, BIG), (LEFT, TOP, BIG), (R, TOP, BIG), (R, LOW, BIG), closed=True))
    one = V + W * 0.24
    digit('1', one, stem(one - LEFT), Polygon([(one - LEFT, H), (one - V, H), (0, H - W * 0.2), (0, H - W * 0.2 - B * 1.05), (one - LEFT, H - B * 0.9)]))
    y, x = B * 0.6, LEFT + V * 0.12
    past = 0.35  # the slope runs on below the bar and is cut there
    digit('2', n, clip(line((LEFT, TOP - HOOK), (LEFT, TOP, BIG), (R, TOP, BIG), (R, MID + 50, BIG * 0.8), (x - (R - LEFT) * past, y - (MID + 50 - y) * past)), 0, n, B * 0.4), bar(0, n, LOW))
    neck = n * 0.32 + GAP / 2
    digit('3', n, line((LEFT, TOP - hook), (LEFT, TOP, BIG), (R, TOP, BIG), (R, MID, SMALL), (neck, MID)), line((neck, MID), (R, MID, SMALL), (R, LOW, BIG), (LEFT, LOW, BIG), (LEFT, LOW + hook)))
    y, x = H * 0.27, n * 0.74
    digit('4', n, stem(x), bar(0, x - LEFT - GAP, y), bar(x, n, y), clip(slope(LEFT, y - B / 2, x - V * 0.2, H, V * 0.98), 0, x + LEFT, y - B / 2))
    digit('5', n, line((n - V * 0.12, TOP), (LEFT, TOP), (LEFT, MID + 60), (R, MID + 60, BIG), (R, LOW, BIG), (LEFT, LOW, BIG), (LEFT, LOW + hook)))
    six = [(R, TOP - hook), (R, TOP, BIG), (LEFT, TOP, BIG), (LEFT, LOW, BIG), (R, LOW, BIG), (R, MID + 36, BIG), (joint, MID + 36)]
    digit('6', n, line(*six))
    digit('7', n, bar(0, n, TOP), clip(slope(n * 0.34, 0, n - V * 0.58, H - B / 2), 0, n))
    digit('8', n, line((LEFT, MID, SMALL), (LEFT, TOP, BIG), (R, TOP, BIG), (R, MID, SMALL), closed=True), line((LEFT, LOW, BIG), (LEFT, MID, SMALL), (R, MID, SMALL), (R, LOW, BIG), closed=True))
    digit('9', n, line(*((n - q[0], H - q[1], *q[2:]) for q in six)))


def signs():
    q, n = V * 0.98, W * 0.9
    R = n - LEFT
    dot = lambda y, x=0: box(x, y, x + q, y + q)
    comma = lambda y, x=0: unary_union([dot(y, x), Polygon([(x + q * 0.3, y), (x + q, y), (x + q * 0.62, y - q * 0.8), (x, y - q * 0.8)])])
    near = dict(left=SIDE * 0.7, right=SIDE * 0.7)
    add('.', q, dot(0), **near)
    add(',', q, comma(0), **near)
    add(':', q, dot(70), dot(420), **near)
    add('·', q, dot(MID - q / 2), **near)
    add('…', q * 5, *(dot(0, q * 2 * i) for i in range(3)), **near)
    add("'", V * 0.9, box(0, H * 0.66, V * 0.9, H), **near)
    add('’', q, comma(H - q), **near)
    add('"', V * 2.4, box(0, H * 0.66, V * 0.9, H), box(V * 1.5, H * 0.66, V * 2.4, H), **near)
    add('!', V, stem(LEFT, B * 1.75), box(0, 0, V, B * 1.05))
    add('?', n, line((LEFT, TOP - HOOK * 0.8), (LEFT, TOP, BIG), (R, TOP, BIG), (R, MID, BIG), (n / 2, MID, SMALL * 0.6), (n / 2, B * 1.75)), box(n / 2 - LEFT, 0, n / 2 + LEFT, B * 1.05))
    add('-', W * 0.5, bar(0, W * 0.5, MID), **near)
    add('–', W * 0.8, bar(0, W * 0.8, MID), **near)
    s = W * 0.72
    add('−', s, bar(0, s, MID))
    add('+', s, bar(0, s, MID), box(s / 2 - B / 2, MID - s / 2, s / 2 + B / 2, MID + s / 2))
    add('/', W * 0.7, slope(V * 0.5, 0, W * 0.7 - V * 0.5, H, V * 0.85), left=10, right=10)
    c = W * 0.36
    paren = line((c, H + 40 - B / 2), (LEFT, H + 40 - B / 2, SMALL), (LEFT, B / 2 - 40, SMALL), (c, B / 2 - 40))
    add('(', c, paren, right=SIDE * 0.3)
    add(')', c, affinity.scale(paren, -1, 1, origin=(c / 2, 0)), left=SIDE * 0.3)
    small = affinity.scale(glyphs['0'][0], 0.52, 0.5, origin=(0, 0))
    p = W * 1.35
    add('%', p, affinity.translate(small, 0, MID), affinity.translate(small, p - n * 0.52, 0), slope(W * 0.38, 0, W * 0.97, H, V * 0.7))


def accents():
    """Names of players can hold these."""
    y = H + 50
    marks = {
        'dots': [box(-130, y, -130 + V, y + V), box(130 - V, y, 130, y + V)],
        'acute': [slope(-30, y, 60, y + 130, V * 0.9)], 'grave': [slope(30, y, -60, y + 130, V * 0.9)],
        'hat': [slope(-110, y, 0, y + 130, V * 0.8), slope(110, y, 0, y + 130, V * 0.8)],
        'caron': [slope(0, y, -110, y + 130, V * 0.8), slope(0, y, 110, y + 130, V * 0.8)],
        'tilde': [box(-140, y + 20, 140, y + 20 + B * 0.8)],
        'ring': [Point(0, y + 75).buffer(100).difference(Point(0, y + 75).buffer(42))],
        'tail': [slope(-50, -150, 10, 20, V * 0.8)],
    }
    for mark, pairs in {
        'dots': 'AÄ EË IÏ OÖ UÜ YŸ', 'acute': 'AÁ CĆ EÉ IÍ NŃ OÓ SŚ UÚ YÝ ZŹ', 'grave': 'AÀ EÈ IÌ OÒ UÙ', 'hat': 'AÂ EÊ IÎ OÔ UÛ',
        'caron': 'CČ EĚ RŘ SŠ ZŽ', 'tilde': 'AÃ NÑ OÕ', 'ring': 'AÅ UŮ', 'tail': 'CÇ SŞ',
    }.items():
        for base, char in pairs.split():
            shape, width, left, right = glyphs[base]
            add(char, width, shape, *(affinity.translate(m, width / 2, 0) for m in marks[mark]), left=left, right=right)
    shape, width, left, right = glyphs['O']
    add('Ø', width, shape, slope(V * 0.9, 0, width - V * 0.9, H, V * 0.7), left=left, right=right)


# --- font file -------------------------------------------------------------

KERN = {'LT': -60, 'LY': -60, 'LV': -52, 'TA': -8, 'AT': -8, 'PA': -40, 'FA': -32, 'TO': -10, 'RT': -10, 'T.': -60, 'YO': -20, '7.': -40}


def polygons(shape): return [p for p in getattr(shape, 'geoms', [shape]) if p.area > 40]


def write_font(path):
    pen_of = lambda: TTGlyphPen(None)
    names, cmap, shapes, metrics = {}, {32: 'space'}, {'.notdef': pen_of().glyph(), 'space': pen_of().glyph()}, {'.notdef': (500, 0), 'space': (250, 0)}
    for char, (shape, width, left, right) in glyphs.items():
        name = names[char] = UV2AGL.get(ord(char)) or f'uni{ord(char):04X}'
        pen = pen_of()
        for poly in polygons(shape.simplify(0.35)):
            for n, ring in enumerate((poly.exterior, *poly.interiors)):
                points = list(ring.coords)[:-1]
                if ring.is_ccw == (n == 0): points.reverse()  # outlines run clockwise, holes the other way
                pen.moveTo((round(points[0][0] + left), round(points[0][1])))
                for x, y in points[1:]: pen.lineTo((round(x + left), round(y)))
                pen.closePath()
        shapes[name] = pen.glyph()
        metrics[name] = (round(left + width + right), round(left + shape.bounds[0]))
        cmap[ord(char)] = name
        if len(char.lower()) == 1: cmap[ord(char.lower())] = name  # small letters look like capitals
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(list(shapes))
    font.setupCharacterMap(cmap)
    font.setupGlyf(shapes)
    font.setupHorizontalMetrics(metrics)
    font.setupHorizontalHeader(ascent=900, descent=-200)
    font.setupNameTable({'familyName': 'Sungrid Headings', 'styleName': 'Regular', 'uniqueFontIdentifier': 'Sungrid Headings 1.0', 'fullName': 'Sungrid Headings', 'psName': 'SungridHeadings-Regular', 'version': 'Version 1.0'})
    font.setupOS2(sTypoAscender=900, sTypoDescender=-200, sTypoLineGap=0, usWinAscent=950, usWinDescent=200, sCapHeight=H, sxHeight=H)
    font.setupPost()
    font.font['head'].created = font.font['head'].modified = 3850000000  # fixed, for the same file on every run
    font.font.recalcTimestamp = False
    addOpenTypeFeaturesFromString(font.font, 'feature kern {' + ''.join(f'pos {names[a]} {names[b]} {k};' for (a, b), k in KERN.items()) + '} kern;')
    font.font.flavor = 'woff2'
    font.font.save(path)


# --- logo and icons --------------------------------------------------------

def symbol():
    """Two buildings joined by a line in the shape of an S, with an open switch in the middle. 100 units, y down."""
    def arc(cx, cy, r, a, b): return [(cx + r * math.cos(math.radians(d)), cy + r * math.sin(math.radians(d))) for d in range(a, b + 1, 6)]
    half = [(78, 14), *reversed(arc(36, 36, 22, 180, 270)), *reversed(arc(28, 36, 14, 90, 180)), (34, 50)]
    turned = [(100 - x, 100 - y) for x, y in half]
    line_, blade = [LineString(p).buffer(6, cap_style='flat', join_style='round') for p in (half, turned)], LineString([(35, 53.5), (63, 37)]).buffer(6, cap_style='flat')
    return unary_union([*line_, box(72, 0, 100, 28), box(0, 72, 28, 100)]), blade


def path_of(shape):
    rings = [r for p in polygons(shape.simplify(0.02)) for r in (p.exterior, *p.interiors)]
    return ''.join('M' + 'L'.join(f'{x:.5g} {y:.5g}' for x, y in list(r.coords)[:-1]) + 'Z' for r in rings)


def word(text, height):
    """The outlines of a word, as tall as `height`, standing on y = height."""
    parts, x = [], -glyphs[text[0]][2]
    for char in text:
        if char == ' ':
            x += 250
            continue
        shape, width, left, right = glyphs[char]
        parts.append(affinity.translate(shape, x + left, 0))
        x += left + width + right
    k = height / H
    return affinity.affine_transform(unary_union(parts), [k, 0, 0, -k, 0, height])


def write_logo(path, ink, accent):
    lines, blade = symbol()
    name = affinity.translate(word('SUNGRID 2035', 78), 130, 11)
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {math.ceil(name.bounds[2])} 100"><title>Sungrid 2035</title><path fill="{ink}" d="{path_of(lines)}{path_of(name)}"/><path fill="{accent}" d="{path_of(blade)}"/></svg>\n')


def write_icons(folder):
    # Drawn on 16 x 16 whole points, so that it stays sharp in a browser tab.
    (folder / 'icon.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="{TILE}"/><path fill="none" stroke="{PAPER}" stroke-width="2" d="M10 4H6A2 2 0 0 0 6 8M10 8A2 2 0 0 1 10 12H6"/><path fill="{PAPER}" d="M10 2h4v4h-4zM2 10h4v4H2z"/><path stroke="{RED}" stroke-width="2" d="M5.5 9 10.5 6.5"/></svg>\n')
    for size in (180, 512):
        big = size * 4
        image = Image.new('RGB', (big, big), TILE)
        draw, k = ImageDraw.Draw(image), big * 0.62 / 100
        for shape, colour in zip(symbol(), (PAPER, RED)):
            for poly in polygons(shape): draw.polygon([(x * k + big * 0.19, y * k + big * 0.19) for x, y in poly.exterior.coords], fill=colour)
        image.resize((size, size), Image.LANCZOS).save(folder / f'icon-{size}.png', optimize=True)


if __name__ == '__main__':
    letters(), digits(), signs(), accents()
    brand = ROOT / 'src/ui/brand'
    brand.mkdir(exist_ok=True)
    write_font(brand / 'headings.woff2')
    write_logo(brand / 'logo.svg', INK, DEEP_RED)
    write_logo(ROOT / 'docs/images/logo-on-light.svg', INK, DEEP_RED)
    write_logo(ROOT / 'docs/images/logo-on-dark.svg', PAPER, RED)
    write_icons(ROOT / 'public')
