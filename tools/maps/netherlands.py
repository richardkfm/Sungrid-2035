"""Makes the Netherlands map: rules file for the simulation, ground, water and houses for the picture.

    python netherlands.py            (needs numpy and Pillow)

Metres, x to the right, y towards the viewer. The square is 640 m and point-symmetric. Only the half of the
player in the south-west is written down here, the other half is its mirror image. The land around it is scenery:
a town on the canal in the north, farms and villages, and a dike at the end.
All water drawn stops every ground unit. Roads cross it on bridges. Houses block, infantry walks between them.
"""
import json, math, os
import numpy as np
from PIL import Image
from noise import TABLE, fbm, step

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
both = lambda items: [q for p in items for q in (p, (*mirror(p), *p[2:]))]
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
def add(kind, *box, turn=0., town=False, **more):
    if claim(*box, **more): x, y, w, h = box; kind += [(*box, turn, town), (N - x - w, N - y - h, w, h, turn + math.pi, town)]
for x, y in CHURCHES: add(churches, x // 4 - 1, y // 4 - 4, 3, 8)
for x, y in MILLS: add(mills, x // 4 - 1, y // 4 - 1, 3, 3)
def row(x, y, count, along, out, town=False): # houses side by side, an alley after every third; `out` leads away from the street
    at = 0
    for i in range(count):
        if i and i % 3 == 0: at += 1
        if along == 'x': add(houses, x + at, y if out > 0 else y - 2, 2, 3, turn=math.pi if out > 0 else 0., town=town, keep=quay)
        else: add(houses, x if out > 0 else x - 2, y + at, 3, 2, turn=-out * math.pi / 2, town=town, keep=quay)
        at += 2
for x, y, length, along, rows in TOWNS:
    count = int(length / 4 * 3 / 7); start = (x if along == 'x' else y) // 4 - (count * 2 + (count - 1) // 3) // 2; mid = (y if along == 'x' else x) // 4
    for out in (1, -1):
        for k in range(rows):
            off = mid + out * (2 + k * 5)
            row(*((start, off) if along == 'x' else (off, start)), count, along, out, rows > 1 and k == 0)
row(75, 65, 13, 'y', -1, True) # the town in the middle, along the wide canal
built = terrain == '#'; around = sum(np.roll(np.roll(built, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1)) > 0
terrain[around & free] = 'g' # alleys and gardens
for b in boxes(WOODS + TULIPS): terrain[inside(b) & free & (terrain == '.')] = 'g'
terrain[water] = '#'; terrain[water & street] = '='; terrain[:2] = terrain[-2:] = '#'; terrain[:, :2] = terrain[:, -2:] = '#'
assert (terrain == terrain[::-1, ::-1]).all()
def reach(start, closed=None):
    seen = np.zeros((N, N), bool); todo = [start]
    while todo:
        j, i = todo.pop()
        if seen[j, i] or terrain[j, i] not in '.=' or (closed is not None and closed[j, i]): continue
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
rules = {'name': 'Netherlands: the polder', 'country': 'nl', 'fuel': 'gas', 'size': N, 'terrain': [''.join(r) for r in terrain], 'heightDm': [[int(round(v)) for v in r] for r in height], 'starts': pairs([BASE]),
         'scrap': [{**p, 'amount': s['amount']} for s in SCRAP for p in spots([s['at']])], 'oil': spots(GAS), 'connections': spots(CONNECTIONS)}
with open(os.path.join(ROOT, 'data/maps/netherlands.json'), 'w') as f:
    f.write('{\n' + ',\n'.join(f'  "{k}": ' + ('[\n' + ',\n'.join('    ' + json.dumps(r, separators=(',', ':')) for r in v) + '\n  ]' if k in ('terrain', 'heightDm', 'scrap', 'oil', 'connections') else json.dumps(v)) for k, v in rules.items()) + '\n}\n')
print({k: round(float((terrain == k).mean()), 3) for k in '.=g#'}, 'water', round(float((water & ~street).mean()), 3), 'houses', len(houses), 'churches', len(churches), 'mills', len(mills), 'cut off', int(lost.sum()))


# ---------------------------------------------------------------- picture: heights, water, ground colour, houses and planting
out = os.path.join(ROOT, 'public/game'); LAND, LEVEL, DIKE, EXT, ORIGIN, S = 2., 1.1, 1.2, 1088, -224, 273
END = ORIGIN + EXT
# The water runs on outside. In the north it widens, because the town there stands on it.
def longer(b): return (ORIGIN if b[0] <= 0 else b[0], ORIGIN if b[1] <= 0 else b[1], END if b[2] >= SIZE else b[2], END if b[3] >= SIZE else b[3])
HARBOUR = (312, -146, 328, -8); CANAL = [(b[0], HARBOUR[1], *b[2:]) if b[0] == 316 and b[1] <= 0 else longer(b) for b in WATER] + [HARBOUR]; BROAD = [longer(b) for b in wide]
def off(b, x, y): # metres from a box, negative inside
    dx, dy = np.maximum(b[0] - x, x - b[2]), np.maximum(b[1] - y, y - b[3]); return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0)
def nearest(items, x, y): return np.min([off(b, x, y) for b in items], axis=0)
def outside(x, y): return np.maximum(np.maximum(-x, x - SIZE), np.maximum(-y, y - SIZE))
def bank(x, y): return LAND + .2 * (fbm(x, y, .02, 2) - .5) * step(0, 6, nearest(CANAL, x, y)) + DIKE * np.clip(1 - np.maximum(nearest(BROAD, x, y), 0) / 14, 0, 1) + 6 * step(176, 196, outside(x, y))
def height(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float); w = nearest(CANAL, x, y); return np.where(w < 0, bank(x, y) + (LAND - 2.6 - bank(x, y)) * np.clip(-w / 4, 0, 1), bank(x, y))
e = np.linspace(ORIGIN, END, S); ex, ey = np.meshgrid(e, e); np.round(height(ex, ey) * 100).astype('<i2').tofile(os.path.join(out, 'netherlands-height.bin'))

props, r = {}, np.random.default_rng(5)
def put(kind, x, y, s=1., turn=None, z=None): props.setdefault(kind, []).append([round(float(x), 1), round(float(y), 1), round(float(height(x, y) if z is None else z), 2), round(float(r.random() * 6.28 if turn is None else turn), 2), round(float(s), 2)])
def kind_at(x, y): return terrain[int(y // CELL), int(x // CELL)] if 0 <= x < SIZE and 0 <= y < SIZE else None
# bridges, and how high their decks are
decks = []
def span(w, s):
    x0, y0, x1, y1 = max(w[0], s[0]), max(w[1], s[1]), min(w[2], s[2]), min(w[3], s[3]); along = w[3] - w[1] > w[2] - w[0] # the water runs along y
    long, road = (x1 - x0, y1 - y0) if along else (y1 - y0, x1 - x0); ends = ((x0, (y0 + y1) / 2), (x1, (y0 + y1) / 2)) if along else (((x0 + x1) / 2, y0), ((x0 + x1) / 2, y1)); z = max(float(bank(*map(np.float64, p))) for p in ends)
    if any(d[0] <= x0 and d[1] <= y0 and d[2] >= x1 and d[3] >= y1 for d in decks): return
    decks.append([x0, y0, x1, y1, round(z + .05, 2)]); put({(8, 12): 'bridgeNarrow', (8, 16): 'bridgeMiddle', (16, 12): 'bridgeDraw', (16, 16): 'bridgeWide'}[round(long), round(road)], (x0 + x1) / 2, (y0 + y1) / 2, 1, (0 if along else math.pi / 2) + (math.pi if (x0 + x1) / 2 > 320 else 0), z)
for w in WATER:
    for s in [(162, 312, 478, 328)] + STREETS: # the two halves of the road in the middle share one bridge
        if min(w[2], s[2]) > max(w[0], s[0]) and min(w[3], s[3]) > max(w[1], s[1]): span(w, s)
span(HARBOUR, (240, -94, 400, -82))
steps = np.random.default_rng(8).integers(1, 4, 400); TALL, LOW = np.cumsum(steps) % 4, np.cumsum(1 + steps % 2) % 3 # never the same front twice in a row
def house(x, y, turn, town, n):
    front = f'townhouse{TALL[n + 9]}' if town else f'cottage{LOW[n + 9]}'
    put(front, x, y, 1, turn, float(height(x, y)) - .1)
for n, (x, y, w, h, turn, town) in enumerate(houses): house((x + w / 2) * 4, (y + h / 2) * 4, turn, town, n // 2)
for x, y, w, h, turn, _ in churches: put('church', (x + w / 2) * 4, (y + h / 2) * 4, .92, turn)
for x, y, w, h, turn, _ in mills: put('mill', (x + w / 2) * 4, (y + h / 2) * 4, 1, math.pi * .75 if x * 4 > 320 else -math.pi / 4)
for b in boxes(TULIPS):
    for i, y in enumerate(np.arange(b[1] + 2, b[3], 4)):
        for x in np.arange(b[0] + 3.5, b[2] - 2, 6): put('tulipsRed' if i // 4 % 2 else 'tulipsYellow', x, y, 1, 0)
# trees: elms in woods, gardens and along the edge, willows where it is wet
trees = []
def tree(x, y, apart, wet=None):
    if any(math.dist((x, y), t) < apart for t in trees): return
    trees.append((x, y)); put('willow0' if (nearest(CANAL, x, y) < 9 if wet is None else wet) else f'elm{r.integers(2)}', x, y, r.uniform(.8, 1.15))
solid = terrain == '#'
in_any = lambda items, x, y: any(b[0] <= x <= b[2] and b[1] <= y <= b[3] for b in items)
for x, y in r.uniform(6, SIZE - 6, (9000, 2)):
    if kind_at(x, y) != 'g' or in_any(boxes(TULIPS), x, y): continue
    j, i = int(y // 4), int(x // 4); wood = in_any(boxes(WOODS), x, y); beside = solid[j - 1:j + 2, i - 1:i + 2].any()
    if wood or not beside: tree(x, y, 5.5 if wood else 12)
walls = [C for x, y, w, h, *_ in houses + churches for C in [(x * 4, y * 4, (x + w) * 4, (y + h) * 4)]]
for x, y in r.uniform(6, SIZE - 6, (26000, 2)): # small ones in the gardens
    if kind_at(x, y) == 'g' and not in_any(boxes(TULIPS + WOODS), x, y) and nearest(walls, x, y) > 2.6 and not any(math.dist((x, y), t) < 10 for t in trees): trees.append((x, y)); put(f'elm{r.integers(2)}', x, y, r.uniform(.5, .66))
for v in np.arange(8, SIZE, 15):
    for x, y in ((v, 3.5), (3.5, v), *([mirror((v, 3.5)), mirror((3.5, v))])):
        if nearest(CANAL, x, y) > 4 and r.random() < .7: tree(x, y, 8)
# the town in the north: two rows of tall houses on the quays, smaller ones behind, a church where the water ends, and a mill
CHURCH, MILL = (330, -174), (349, -107)
taken = []
def scenery(x, y, turn, town, n):
    if nearest(CANAL, x, y) < 7: return
    taken.append((x, y)); house(x, y, turn, town, n)
for n in range(21):
    y = -30 - n * 8 - n // 4 * 3
    if y < -190: break
    for side in (-1, 1):
        if abs(y + 88) < 11: continue
        if math.dist((320 + side * 23, y), MILL) > 13: scenery(320 + side * 23, y, -side * math.pi / 2, True, n + (2 if side > 0 else -1))
        if n % 5 != 4 and math.dist((320 + side * 42, y), MILL) > 17: scenery(320 + side * 42, y, side * math.pi / 2, False, n)
        if r.random() < .75 and math.dist((320 + side * 62, y), MILL) > 20: scenery(320 + side * 62, y, -side * math.pi / 2, False, n + 1)
        if n % 2 == 0: tree(320 + side * 11.5, y + 4, 6, False)
put('church', *CHURCH, 1.25, 0); put('mill', *MILL, 1.25, -.35); taken += [CHURCH, MILL]
# villages, farms and cows around the map
def village(cx, cy, count, along, church=True):
    for n in range(count):
        for side in (-1, 1): at = (n - count / 2) * 9 + (n // 3) * 4; x, y = (cx + at, cy + side * 11) if along == 'x' else (cx + side * 11, cy + at); scenery(x, y, (0 if side < 0 else math.pi) if along == 'x' else -side * math.pi / 2, n % 3 == 1, n)
    if church: x, y = (cx, cy - 34) if along == 'x' else (cx - 34, cy); put('church', x, y, 1, 0); taken.append((x, y))
village(110, -96, 8, 'x'); village(540, -120, 9, 'x'); village(-110, 130, 9, 'y'); village(748, 250, 9, 'y'); village(-100, 470, 8, 'y', False); village(740, 540, 8, 'y'); village(170, 740, 9, 'x'); village(500, 760, 8, 'x', False)
for x, y in ((210, -40), (610, -46), (-44, 30), (-60, 330), (690, 80), (700, 400), (40, 690), (400, 700), (620, 720)): put('mill' if x % 20 else 'cottage1', x, y, 1, r.uniform(-.8, .8)); taken.append((x, y))
def clear(x, y, far_): return outside(x, y) > 6 and nearest(CANAL, x, y) > 4 and all(math.dist((x, y), t) > far_ for t in taken)
for x, y in r.uniform(ORIGIN + 8, END - 8, (2600, 2)): # rows along the ditches, and a belt of trees below the dike
    belt = outside(x, y) > 168
    if clear(x, y, 12) and (belt and r.random() < .8 or min(y % 120, 120 - y % 120) < 5 or nearest(CANAL, x, y) < 8): tree(x, y, 7 if belt else 10)
for _ in range(14):
    x, y = r.uniform(ORIGIN + 60, END - 60, 2)
    for _ in range(5):
        a, b = x + r.normal(0, 9), y + r.normal(0, 9)
        if clear(a, b, 14) and all(math.dist((a, b), t) > 4 for t in trees): put(f'cow{r.integers(2)}', a, b, 1)

col = lambda r_, g, b: np.array([r_, g, b]) / 255.
def blend(a, b, t): return a + (np.asarray(b) - a) * t[..., None]
def lanes(x, y): return nearest(STREETS + [(240, -94, 400, -82), (328, -160, 336, -12), (304, -160, 312, -12), (304, -162, 336, -146)], x, y)
everywhere = np.array([(q[0], q[1]) for n, v in props.items() if n.startswith(('cottage', 'townhouse', 'church')) for q in v])
def paved(x0, x1, px): # how close to houses, as a soft map
    n = 512; a = np.zeros((n, n), 'f4'); g = (x1 - x0) / n
    for x, y in everywhere:
        i, j, k = int((x - x0) / g), int((y - x0) / g), round(8 / g)
        if k < i < n - k and k < j < n - k: a[j - k:j + k + 1, i - k:i + k + 1] = 1
    k = max(1, round(5 / g))
    for axis in (0, 1): a = np.mean([np.roll(a, i, axis) for i in range(-k, k + 1)], axis=0)
    return np.asarray(Image.fromarray(a.astype('f4')).resize((px, px), Image.BICUBIC))
def ground(x0, x1, px):
    v = x0 + (np.arange(px) + .5) * (x1 - x0) / px; x, y = np.meshgrid(v, v); g = (x1 - x0) / px
    big, mid_, fine = fbm(x, y, .011), fbm(x + 50, y, .05), fbm(x, y + 80, .35, 3); torn = fbm(x + 11, y + 37, .2, 4) - .5
    # Long fields between straight ditches, in greens that are close to each other
    band = np.floor(y / 120); u = x + (band % 2) * 41; field = np.floor(u / 82); pick = TABLE[(field * 7 + band * 31).astype(int) & 255, 9]
    img = np.zeros((*x.shape, 3)) + col(118, 124, 78); img = blend(img, col(130, 132, 86), (pick > .62) * 1.); img = blend(img, col(107, 116, 73), (pick < .3) * 1.); img = blend(img, col(126, 124, 82), step(.4, .7, big) * .6)
    ditch = np.minimum(np.minimum(u % 82, 82 - u % 82), np.minimum(y % 120, 120 - y % 120)); dry = nearest([(BASE[0] - 70, BASE[1] - 70, BASE[0] + 70, BASE[1] + 70), (SIZE - BASE[0] - 70, SIZE - BASE[1] - 70, SIZE - BASE[0] + 70, SIZE - BASE[1] + 70)], x, y)
    img = blend(img, col(92, 104, 58), step(1.7, .8, ditch + torn) * step(0, 12, dry) * .7)
    for b in boxes(TULIPS): inside_ = step(.6, -.6, off(b, x, y) + torn); rows = (y - b[1]) % 4; img = blend(img, col(118, 96, 66), inside_ * .9); img = blend(img, np.where((np.floor((y - b[1]) / 16) % 2 == 1)[..., None], col(150, 66, 50), col(186, 150, 72)), inside_ * step(1.5, 1, np.abs(rows - 2)) * .75)
    stone = paved(x0, x1, px) + .5 * torn; img = blend(img, col(150, 132, 112), step(.34, .44, stone) * .9)
    bare = np.max([step(0, .03, .27 - np.hypot(x - bx, y - by) / 200 + .25 * (mid_ - .5) + .15 * torn) for bx, by in both([BASE])], axis=0); img = blend(img, col(152, 138, 102), bare * .6)
    w = nearest(CANAL, x, y); img = blend(img, col(132, 136, 82), step(5, 3.5, w + 3 * torn) * .8); img = blend(img, col(86, 84, 56), step(-.6, -1.6, w + .8 * torn) * .8)
    rd = lanes(x, y); street_ = step(-1.6, -2.1, rd + .8 * torn); img = blend(img, col(162, 138, 118), street_ * .92); img = blend(img, col(122, 106, 90), street_ * step(-2.9, -2.5, rd) * .6)
    for ox, oy in both(GAS): img = blend(img, col(138, 128, 108), step(17, 9, np.hypot(x - ox, y - oy) + 9 * (mid_ - .5)) * .8)
    for sx, sy in both([s['at'] for s in SCRAP]): img = blend(img, col(118, 96, 72), step(19, 6, np.hypot(x - sx, y - sy) + 10 * (mid_ - .5)) * .8)
    img *= (.84 + .32 * fine)[..., None]; img *= (.92 + .16 * fbm(x, y, .15, 2))[..., None]
    earth = np.maximum(step(.34, .44, stone), np.maximum(street_, .5 * bare))
    for b in boxes(TULIPS): earth = np.maximum(earth, .9 * step(.6, -.6, off(b, x, y)))
    for ox, oy, q in both([(*o, 15) for o in GAS] + [(*s['at'], 16) for s in SCRAP]): earth = np.maximum(earth, step(q, q * .35, np.hypot(x - ox, y - oy) + 9 * (mid_ - .5)))
    return [Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')) for a in (img, np.dstack([.82 * (1 - earth), earth, np.zeros_like(earth)]))]
near_, cover_ = ground(-64, 704, 2048); near_.save(os.path.join(out, 'netherlands-near.jpg'), quality=82); cover_.resize((1024, 1024), Image.BOX).save(os.path.join(out, 'netherlands-cover.webp'), quality=88, method=6); ground(ORIGIN, END, 1024)[0].save(os.path.join(out, 'netherlands-far.jpg'), quality=84)
json.dump({'extent': EXT, 'origin': ORIGIN, 'samples': S, 'near': [-64, 768], 'models': True, 'water': [[*map(float, b), LEVEL] for b in CANAL], 'decks': decks, 'props': props}, open(os.path.join(out, 'netherlands.json'), 'w'), separators=(',', ':'))
print({k: len(v) for k, v in props.items()}, 'decks', len(decks))
