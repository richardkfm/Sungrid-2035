"""DRAFT of the Netherlands map: rules file for the simulation and a plan to look at. No ground or planting yet.

    python netherlands.py [plan.png]            (needs numpy and Pillow)

Metres, x to the right, y towards the viewer. The square is 640 m and point-symmetric. Only the half of the
player in the south-west is written down here, the other half is its mirror image.
All water drawn stops every ground unit. Roads cross it on bridges. Houses block, infantry walks between them.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
N, CELL, SIZE = 160, 4, 640
BASE = (130, 510)
# x0, y0, x1, y1, width. The wide canal runs as a Z between the two halves, the narrow ones divide the polders.
CANALS = [(0, 200, 320, 200, 16), (320, 200, 320, 440, 16), (320, 440, 320, 640, 8), (192, 200, 192, 380, 8), (192, 380, 320, 380, 8), (0, 300, 192, 300, 8), (488, 440, 488, 640, 8)]
ROADS = [(98, 424, 98, 98), (98, 98, 542, 98), (162, 430, 162, 320), (162, 320, 320, 320), (258, 542, 258, 98)]
LANES = [(176, 250, 208, 250), (472, 606, 504, 606), (14, 354, 98, 354), (542, 494, 626, 494)]    # short ways: two over a bridge of their own, two into a village
# Streets with houses on both sides: middle, length, 'x' or 'y' for the direction, rows of houses on each side.
TOWNS = [(98, 250, 76, 'y', 2), (288, 542, 44, 'x', 1), (382, 492, 76, 'y', 2), (594, 494, 64, 'x', 1), (48, 354, 68, 'x', 1), (258, 250, 72, 'y', 1), (450, 542, 50, 'x', 1)]
CHURCHES = [(126, 250), (410, 490)]
MILLS = [(18, 322), (474, 582), (298, 606)]
WOODS = [(14, 560, 44, 626), (206, 342, 222, 370), (560, 536, 626, 552), (340, 618, 420, 630)]
TULIPS = [(346, 572, 394, 604)]
SCRAP = [{'at': (178, 566), 'amount': 15500}, {'at': (290, 494), 'amount': 12500}, {'at': (590, 592), 'amount': 14000}, {'at': (218, 286), 'amount': 11000}]
GAS = [(218, 450), (438, 600)]      # same rules as the oil seeps in Italy, hence "oil" in the rules file
CONNECTIONS = [(130, 362)]

mirror = lambda p: (SIZE - p[0], SIZE - p[1])
both = lambda items: [q for p in items for q in (p, mirror(p))]
def boxes(items): return [q for a in items for q in (a, (SIZE - a[2], SIZE - a[3], SIZE - a[0], SIZE - a[1]))]
def strip(line, width): # a straight line as a box
    x0, y0, x1, y1 = line[:4]; h = width / 2; return (min(x0, x1) - h * (x0 == x1), min(y0, y1) - h * (y0 == y1), max(x0, x1) + h * (x0 == x1), max(y0, y1) + h * (y0 == y1))
def round_corner(c): x0, y0, x1, y1, w = c; return (x0, y0, x1, y1 + w / 2, w) if x0 == x1 and y0 == 200 and w == 16 else c
WATER = boxes([strip(round_corner(c), c[4]) for c in CANALS])
STREETS = boxes([strip(r, 16 if r[1] == r[3] == 320 else 12) for r in ROADS + LANES])

# ---------------------------------------------------------------- rules
m = np.arange(N) * CELL + 2; cx, cy = np.meshgrid(m, m)
inside = lambda b: (cx > b[0]) & (cx < b[2]) & (cy > b[1]) & (cy < b[3])
any_of = lambda items: np.any([inside(b) for b in items], axis=0)
near = lambda points, r: np.any([np.hypot(cx - x, cy - y) < r for x, y in both(points)], axis=0)
water, street = any_of(WATER), any_of(STREETS)
free = ~(water | street | near([BASE], 92) | near([s['at'] for s in SCRAP], 11) | near(GAS + CONNECTIONS, 18))
quay = any_of([(b[0] - 8, b[1] - 8, b[2] + 8, b[3] + 8) for b in WATER])
terrain = np.full((N, N), '.', dtype='<U1'); houses, churches, mills = [], [], []
def claim(x0, y0, w, h, mark='#', keep=None): # cells; refuses anything that is not free
    s = np.s_[y0:y0 + h, x0:x0 + w]
    if x0 < 2 or y0 < 2 or x0 + w > N - 2 or y0 + h > N - 2 or not free[s].all() or (keep is not None and keep[s].any()): return False
    for t in (s, np.s_[N - y0 - h:N - y0, N - x0 - w:N - x0]): terrain[t] = mark; free[t] = False
    return True
def add(kind, *box, **more):
    if claim(*box, **more): x, y, w, h = box; kind += [box, (N - x - w, N - y - h, w, h)]
for x, y in CHURCHES: add(churches, x // 4 - 1, y // 4 - 4, 3, 8)
for x, y in MILLS: add(mills, x // 4 - 1, y // 4 - 1, 3, 3)
def row(x, y, count, along, out): # houses side by side, an alley after every third; `out` leads away from the street
    at = 0
    for i in range(count):
        if i and i % 3 == 0: at += 1
        if along == 'x': add(houses, x + at, y if out > 0 else y - 2, 2, 3, keep=quay)
        else: add(houses, x if out > 0 else x - 2, y + at, 3, 2, keep=quay)
        at += 2
for x, y, length, along, rows in TOWNS:
    count = int(length / 4 * 3 / 7); start = (x if along == 'x' else y) // 4 - (count * 2 + (count - 1) // 3) // 2; mid = (y if along == 'x' else x) // 4
    for out in (1, -1):
        for k in range(rows):
            off = mid + out * (2 + k * 5)
            row(*((start, off) if along == 'x' else (off, start)), count, along, out)
row(75, 65, 13, 'y', -1) # the town in the middle, along the wide canal
built = terrain == '#'; around = sum(np.roll(np.roll(built, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1)) > 0
terrain[around & free] = 'g' # alleys and gardens
for b in boxes(WOODS): terrain[inside(b) & free & (terrain == '.')] = 'g'
terrain[water & ~street] = '#'; terrain[:2] = terrain[-2:] = '#'; terrain[:, :2] = terrain[:, -2:] = '#'
assert (terrain == terrain[::-1, ::-1]).all()
def reach(start, closed=None):
    seen = np.zeros((N, N), bool); todo = [start]
    while todo:
        j, i = todo.pop()
        if seen[j, i] or terrain[j, i] != '.' or (closed is not None and closed[j, i]): continue
        seen[j, i] = True; todo += [(j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)]
    return seen
seen = reach((BASE[1] // 4, BASE[0] // 4)); lost = (terrain == '.') & ~seen; terrain[lost] = 'g'
cell = lambda p: [int(p[0] // CELL), int(p[1] // CELL)]
pairs = lambda items: [q for p in items for q in (cell(p), [N - 1 - v for v in cell(p)])]
spots = lambda items: [{'x': x, 'y': y} for x, y in pairs(items)]
for x, y in pairs([s['at'] for s in SCRAP] + GAS + CONNECTIONS): assert terrain[y, x] == '.' and seen[y, x], (x, y)
# Flat land: dikes of a good metre beside the wide canal, water below. Far less than the 4 m that count as high ground.
wide = [b for b in WATER if min(b[2] - b[0], b[3] - b[1]) > 10]; far = np.min([np.hypot(np.maximum(np.maximum(b[0] - cx, cx - b[2]), 0), np.maximum(np.maximum(b[1] - cy, cy - b[3]), 0)) for b in wide], axis=0)
height = 20 + 12 * np.clip(1 - far / 14, 0, 1); height[water & ~street] = 4
rules = {'name': 'Netherlands: the polder', 'country': 'nl', 'size': N, 'terrain': [''.join(r) for r in terrain], 'heightDm': [[int(round(v)) for v in r] for r in height], 'starts': pairs([BASE]),
         'scrap': [{**p, 'amount': s['amount']} for s in SCRAP for p in spots([s['at']])], 'oil': spots(GAS), 'connections': spots(CONNECTIONS)}
with open(os.path.join(ROOT, 'data/maps/netherlands.json'), 'w') as f:
    f.write('{\n' + ',\n'.join(f'  "{k}": ' + ('[\n' + ',\n'.join('    ' + json.dumps(r, separators=(',', ':')) for r in v) + '\n  ]' if k in ('terrain', 'heightDm', 'scrap', 'oil', 'connections') else json.dumps(v)) for k, v in rules.items()) + '\n}\n')
print({k: round(float((terrain == k).mean()), 3) for k in '.g#'}, 'water', round(float((water & ~street).mean()), 3), 'houses', len(houses), 'churches', len(churches), 'mills', len(mills), 'cut off', int(lost.sum()))

# ---------------------------------------------------------------- plan
if len(sys.argv) < 2: sys.exit()
K = 4; rng = np.random.default_rng(7); px = SIZE * K
v = (np.arange(px) + .5) / K; X, Y = np.meshgrid(v.astype('f4'), v.astype('f4'))
# Long fields between the ditches, in related greens
u = np.floor((X + (np.floor(Y / 120) % 2) * 23) / 46) * 7 + np.floor(Y / 120) * 3; shade = np.random.default_rng(3).random(512).astype('f4')[u.astype(int) & 511]
greens = np.array([(112, 128, 74), (121, 134, 78), (104, 121, 70), (132, 138, 84)], 'f4'); img = greens[(shade * 4).astype(int)]
coarse = Image.fromarray(rng.random((80, 80)).astype('f4')).resize((px, px), Image.BICUBIC); fine = Image.fromarray(rng.random((640, 640)).astype('f4')).resize((px, px), Image.BILINEAR)
img *= (.93 + .1 * np.asarray(coarse) + .05 * np.asarray(fine))[..., None]; im = Image.fromarray(np.clip(img, 0, 255).astype('uint8')); d = ImageDraw.Draw(im, 'RGBA')
B = lambda b: [round(t * K) for t in b]; C = lambda b: (b[0] * 4, b[1] * 4, (b[0] + b[2]) * 4, (b[1] + b[3]) * 4)
disc = lambda x, y, r, **kw: d.ellipse(B((x - r, y - r, x + r, y + r)), **kw)
for x, y in both([BASE]): disc(x, y, 62, fill=(150, 138, 104, 70))
for b in boxes(TULIPS):
    n = 6; w = (b[3] - b[1]) / n
    for i in range(n): d.rectangle(B((b[0], b[1] + i * w + .5, b[2], b[1] + (i + 1) * w - .5)), fill=((172, 62, 50), (206, 166, 72), (190, 104, 112))[i % 3] + (255,))
for j, i in zip(*np.nonzero(terrain == 'g')): d.rectangle(B((i * 4, j * 4, i * 4 + 4, j * 4 + 4)), fill=(86, 104, 58, 255))
for b in WATER: d.rectangle(B((b[0] - 1.5, b[1] - 1.5, b[2] + 1.5, b[3] + 1.5)), fill=(146, 146, 98, 255))
for b in WATER: d.rectangle(B((b[0] + .8, b[1] + .8, b[2] - .8, b[3] - .8)), fill=(74, 104, 118, 255))
for b in STREETS: s = 2.6 if min(b[2] - b[0], b[3] - b[1]) < 14 else 3.4; d.rectangle(B((b[0] + s * (b[3] - b[1] > b[2] - b[0]), b[1] + s * (b[2] - b[0] > b[3] - b[1]), b[2] - s * (b[3] - b[1] > b[2] - b[0]), b[3] - s * (b[2] - b[0] > b[3] - b[1]))), fill=(168, 142, 122, 255))
deck = water & street # bridges: only where a street crosses water
for j, i in zip(*np.nonzero(deck)): d.rectangle(B((i * 4, j * 4, i * 4 + 4, j * 4 + 4)), fill=(196, 178, 150, 255))
for j, i in zip(*np.nonzero(deck)):
    for dj, di, e in ((0, -1, (0, 0, .7, 4)), (0, 1, (3.3, 0, 4, 4)), (-1, 0, (0, 0, 4, .7)), (1, 0, (0, 3.3, 4, 4))):
        if water[j + dj, i + di] and not street[j + dj, i + di]: d.rectangle(B((i * 4 + e[0], j * 4 + e[1], i * 4 + e[2], j * 4 + e[3])), fill=(245, 240, 228, 255))
for j, i in zip(*np.nonzero(terrain == 'g')):
    if rng.random() < .5: x, y, r = i * 4 + rng.uniform(.5, 3.5), j * 4 + rng.uniform(.5, 3.5), rng.uniform(1.2, 2.2); disc(x + .8, y + .8, r, fill=(30, 36, 20, 90)); disc(x, y, r, fill=(66, 88, 44, 255)); disc(x - .4, y - .4, r * .6, fill=(84, 106, 54, 255))
def roof(b, colour, ridge):
    x0, y0, x1, y1 = b; d.rectangle(B((x0 + 1.4, y0 + 1.4, x1 + 1.4, y1 + 1.4)), fill=(24, 24, 18, 110)); dark = tuple(int(t * .74) for t in colour)
    if ridge == 'y': mid = (x0 + x1) / 2; d.rectangle(B((x0, y0, mid, y1)), fill=colour); d.rectangle(B((mid, y0, x1, y1)), fill=dark)
    else: mid = (y0 + y1) / 2; d.rectangle(B((x0, y0, x1, mid)), fill=colour); d.rectangle(B((x0, mid, x1, y1)), fill=dark)
TILES = [(178, 88, 58), (160, 76, 52), (190, 104, 68), (96, 92, 92), (134, 72, 54), (170, 84, 56)]
for h in houses: b = C(h); g = rng.uniform(.3, .7); roof((b[0] + g, b[1] + g, b[2] - g, b[3] - g), TILES[rng.integers(6)], 'y' if h[3] > h[2] else 'x')
for h in churches: b = C(h); roof((b[0], b[1] + 9, b[2], b[3]), (92, 96, 104), 'y'); roof((b[0] + 2, b[1], b[2] - 2, b[1] + 9), (128, 88, 70), 'y'); disc((b[0] + b[2]) / 2, b[1] + 4.5, 2.6, fill=(70, 74, 84, 255))
for h in mills:
    b = C(h); x, y = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2; disc(x + 1.5, y + 1.5, 5.5, fill=(24, 24, 18, 110)); disc(x, y, 5.5, fill=(122, 98, 66, 255)); disc(x, y, 3, fill=(92, 74, 52, 255))
    for a in (.5, .5 + math.pi / 2): d.line(B((x - 11 * math.cos(a), y - 11 * math.sin(a), x + 11 * math.cos(a), y + 11 * math.sin(a))), fill=(244, 238, 222, 255), width=round(1.5 * K))
for s in both([s['at'] for s in SCRAP]): [disc(s[0] + rng.normal(0, 3), s[1] + rng.normal(0, 3), rng.uniform(1.2, 2.6), fill=((128, 84, 58), (104, 96, 90), (150, 104, 70))[i % 3] + (255,)) for i in range(16)]
font = lambda s, bold=True: ImageFont.load_default(s * K)
def mark(p, letter, fill, ink='white', r=7): disc(*p, r + 1, fill=(24, 24, 20, 255)); disc(*p, r, fill=fill); d.text((p[0] * K, p[1] * K), letter, fill=ink, font=font(9), anchor='mm')
RED, BLUE, AMBER, TEAL, RUST = (196, 52, 40, 255), (44, 84, 140, 255), (232, 178, 44, 255), (40, 122, 116, 255), (120, 76, 50, 255)
for p, letter, fill in zip(both([BASE]), '12', (BLUE, RED)): mark(p, letter, fill, r=13)
for p in both([s['at'] for s in SCRAP]): mark(p, 'S', RUST)
for p in both(GAS): mark(p, 'G', TEAL)
for p in both(CONNECTIONS): x, y = p; d.polygon([round(t * K) for q in ((x, y - 11), (x + 11, y), (x, y + 11), (x - 11, y)) for t in q], fill=AMBER, outline=(24, 24, 20, 255), width=K); d.text((x * K, y * K), 'L', fill='black', font=font(9), anchor='mm')
side = 196; sheet = Image.new('RGB', ((SIZE + side) * K, px), (240, 234, 220)); sheet.paste(im, (0, 0)); d = ImageDraw.Draw(sheet, 'RGBA'); x = SIZE + 14
write = lambda y, t, s=8, ink=(32, 30, 28): d.text((x * K, y * K), t, fill=ink, font=font(s))
write(14, 'Netherlands', 20); write(40, 'The polder. First draft.', 9); write(54, '640 x 640 m', 9)
y = 84
for letter, fill, text in (('1', BLUE, 'Player 1'), ('2', RED, 'Player 2'), ('S', RUST, 'Scrap'), ('G', TEAL, 'Gas source (fracking)'), ('L', AMBER, 'Grid Link point')):
    disc(x + 7, y, 7, fill=fill); d.text(((x + 7) * K, y * K), letter, fill='black' if letter == 'L' else 'white', font=font(9), anchor='mm'); d.text(((x + 20) * K, y * K), text, fill=(32, 30, 28), font=font(9), anchor='lm'); y += 20
y += 8
for colour, text in (((74, 104, 118), 'Canal: stops ground units'), ((196, 178, 150), 'Bridge'), ((168, 142, 122), 'Road'), ((178, 88, 58), 'House: solid'), ((92, 96, 104), 'Church: solid'), ((86, 104, 58), 'Garden, alley, wood:\ninfantry only'), ((190, 104, 112), 'Tulips: one field a side')):
    d.rectangle(B((x, y - 6, x + 14, y + 6)), fill=colour); d.text(((x + 20) * K, y * K), text, fill=(32, 30, 28), font=font(9), anchor='lm'); y += 24
d.rectangle(B((x, 600, x + 100, 603)), fill=(32, 30, 28)); write(607, '100 m')
sheet.resize(((SIZE + side) * 2, SIZE * 2), Image.LANCZOS).save(sys.argv[1])
