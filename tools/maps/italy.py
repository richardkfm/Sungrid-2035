"""Makes the Italy map: rules file for the simulation, ground and planting for the picture.

    python italy.py            (needs numpy and Pillow)

Metres, x to the right, y towards the viewer. The playable square is 512 m and point-symmetric, so both
sides get the same ground. The land around it is scenery: a hill town in the north, fields in the south.
"""
import json, math, os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
N, CELL, SIZE = 128, 4, 512
BASE = (104, 408)          # the player's plateau; the opponent's is its mirror image
TEMPLE = (256, 256)
RAMPS = (-48, 8, -104)     # degrees from the plateau centre, y down
KNOLLS = [(142, 236, 24), (300, 398, 20)]
VINEYARDS = [(172, 172, 44, 25), (228, 366, 18, 13)]
GROVES = [(60, 262, 22), (186, 306, 15), (118, 118, 17), (326, 474, 20), (30, 150, 20)]
SCRAP = [{'at': (150, 462), 'amount': 15500}, {'at': (252, 454), 'amount': 12500}, {'at': (52, 66), 'amount': 14000}, {'at': (214, 222), 'amount': 11000}]
OIL = [(206, 420), (112, 50)]
CONNECTIONS = [(62, 286)]    # where a Grid Link joins the national grid
ROADS = [[(150, 372), (196, 318), (226, 290), (286, 222), (316, 194), (362, 140)], [(196, 420), (290, 440), (400, 448), (448, 400), (440, 300), (424, 196)], [(88, 316), (72, 212), (64, 112), (112, 64), (222, 72), (316, 92)]]
mirror = lambda p: (SIZE - p[0], SIZE - p[1])
both = lambda items: [q for p in items for q in (p, (*mirror(p), *p[2:]))]

rng = np.random.default_rng(12); TABLE = rng.random((256, 256)).astype('f4')
def vnoise(x, y):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - xi, y - yi; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    t = lambda a, b: TABLE[b & 255, a & 255]
    return (t(xi, yi) * (1 - u) + t(xi + 1, yi) * u) * (1 - v) + (t(xi, yi + 1) * (1 - u) + t(xi + 1, yi + 1) * u) * v
def fbm(x, y, f, octaves=4): return sum(vnoise(x * f * 2 ** o + o * 17.3, y * f * 2 ** o + o * 9.1) * .5 ** o for o in range(octaves)) / sum(.5 ** o for o in range(octaves))
def sym(x, y, f, octaves=4): return (fbm(x, y, f, octaves) + fbm(SIZE - x, SIZE - y, f, octaves)) / 2
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def segment(x, y, a, b):
    (ax, ay), (bx, by) = a, b; d = (bx - ax) ** 2 + (by - ay) ** 2; t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / d, 0, 1)
    return np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
def road(x, y):
    if np.size(x) > 300000: # large pictures: sample coarsely, the distance is smooth
        n = x.shape[0]; return np.asarray(Image.fromarray(road(x[::4, ::4], y[::4, ::4]).astype('f4')).resize((n, n), Image.BICUBIC))
    return np.min([segment(x, y, a, b) for line in ROADS + [[mirror(p) for p in r] for r in ROADS] for a, b in zip(line, line[1:])], axis=0)
def outside(x, y): return np.maximum(np.maximum(-x, x - SIZE), np.maximum(-y, y - SIZE))

def plateau(x, y, centre, turn):
    dx, dy = x - centre[0], y - centre[1]; d = np.hypot(dx, dy); a = np.degrees(np.arctan2(dy, dx)) + turn
    off = np.min([np.abs((a - r + 180) % 360 - 180) for r in RAMPS], axis=0); ramp = 1 - step(13, 19, off)
    width = 5 + ramp * 48; edge = 96 + 5 * np.sin(np.radians(a * 5))
    return 8.5 * (1 - step(0, 1, (d - edge + ramp * 22) / width))
def height(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float); h = 2.2 * (sym(x, y, .012) - .5) * 2 + .5 * (sym(x, y, .05, 2) - .5)
    inner = np.maximum(plateau(x, y, BASE, 0), plateau(x, y, mirror(BASE), 180)); h = h * (1 - inner / 8.5 * .92) + inner
    for kx, ky, r in both(KNOLLS): d = np.hypot(x - kx, y - ky) + 9 * (sym(x, y, .06, 2) - .5); h += 11 * (1 - step(r - 7, r + 3, d))
    h += 2.5 * (1 - step(16, 34, np.hypot(x - 256, y - 256)))
    o = outside(x, y); rise = step(0, 150, o); north = step(120, -200, y); town = np.hypot((x - 200) / 1.25, y + 128)
    h += rise * (6 + 62 * north * fbm(x, y, .0065, 5) + 26 * step(0, -220, x) * fbm(x + 90, y, .009) + 20 * step(512, 760, x) * fbm(x, y + 70, .008)) - rise * 14 * step(540, 760, y)
    h += step(6, 46, o) * 30 * (1 - step(24, 92, town)) + step(2, 14, o) * 1.6 * fbm(x, y, .05)
    return h

# ---------------------------------------------------------------- rules
c = np.arange(N + 1) * CELL; gx, gy = np.meshgrid(c, c); H = height(gx, gy); corners = np.stack([H[:-1, :-1], H[1:, :-1], H[:-1, 1:], H[1:, 1:]])
slope = corners.max(0) - corners.min(0); mid = corners.mean(0); m = np.arange(N) * CELL + 2; cx, cy = np.meshgrid(m, m)
terrain = np.full((N, N), '.', dtype='<U1'); grove = np.zeros((N, N), bool)
for gx_, gy_, rx, ry in both(VINEYARDS): grove |= (np.abs(cx - gx_) < rx) & (np.abs(cy - gy_) < ry)
for gx_, gy_, r in both(GROVES): grove |= np.hypot(cx - gx_, cy - gy_) + 14 * (sym(cx, cy, .06, 2) - .5) < r
grove &= road(cx, cy) > 8
terrain[grove] = 'g'; steep = slope > 1.9
# a cell that touches two steep neighbours closes the cliff, so nobody squeezes through a corner
pad_ = np.pad(steep, 1); near = sum(pad_[1 + j:N + 1 + j, 1 + i:N + 1 + i].astype(int) for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))); steep |= near >= 3
terrain[steep] = '#'; terrain[np.hypot((cx - 256 - (cy - 256)) / 1.414 / 15, (cx - 256 + (cy - 256)) / 1.414 / 23) < 1] = '#'
terrain[:2] = terrain[-2:] = '#'; terrain[:, :2] = terrain[:, -2:] = '#'
for s in both([(*s['at'], 9) for s in SCRAP] + [(*o, 17) for o in OIL + CONNECTIONS]): terrain[np.hypot(cx - s[0], cy - s[1]) < s[2]] = '.'
flip = terrain[::-1, ::-1]; terrain[flip == '#'] = '#'; terrain[(flip == 'g') & (terrain == '.')] = 'g'
assert (terrain == terrain[::-1, ::-1]).all()
seen = np.zeros((N, N), bool); todo = [(BASE[1] // 4, BASE[0] // 4)]
while todo: # everything open must be reachable by vehicles
    j, i = todo.pop()
    if seen[j, i] or terrain[j, i] != '.': continue
    seen[j, i] = True; todo += [(j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)]
terrain[(terrain == '.') & ~seen] = '#'
cell = lambda p: [int(p[0] // CELL), int(p[1] // CELL)]
opposite = lambda p: [N - 1 - p[0], N - 1 - p[1]]
def pairs(items): return [q for p in items for q in (cell(p), opposite(cell(p)))]
rules = {'name': 'Italy: the southern hills', 'country': 'it', 'size': N, 'terrain': [''.join(r) for r in terrain], 'heightDm': [[int(round(v * 10)) for v in r] for r in (mid + mid[::-1, ::-1]) / 2],
         'starts': [cell(BASE), opposite(cell(BASE))], 'scrap': [{'x': p[0], 'y': p[1], 'amount': s['amount']} for s in SCRAP for p in (cell(s['at']), opposite(cell(s['at'])))], 'oil': [{'x': p[0], 'y': p[1]} for p in pairs(OIL)], 'connections': [{'x': p[0], 'y': p[1]} for p in pairs(CONNECTIONS)]}
low = min(map(min, rules['heightDm'])); rules['heightDm'] = [[v - low for v in r] for r in rules['heightDm']]
with open(os.path.join(ROOT, 'data/maps/italy.json'), 'w') as f:
    f.write('{\n' + ',\n'.join(f'  "{k}": ' + ('[\n' + ',\n'.join('    ' + json.dumps(r, separators=(',', ':')) for r in v) + '\n  ]' if k in ('terrain', 'heightDm', 'scrap', 'oil', 'connections') else json.dumps(v)) for k, v in rules.items()) + '\n}\n')
print('open', (terrain == '.').mean().round(2), 'grove', (terrain == 'g').mean().round(2), 'blocked', (terrain == '#').mean().round(2))

# ---------------------------------------------------------------- picture: heights, ground colour, planting
out = os.path.join(ROOT, 'public/game'); EXT, S = 960, 241; e = np.linspace(-224, 736, S); ex, ey = np.meshgrid(e, e); np.round(height(ex, ey) * 100).astype('<i2').tofile(os.path.join(out, 'italy-height.bin'))
col = lambda r, g, b: np.array([r, g, b]) / 255.
def blend(a, b, t): return a + (np.asarray(b) - a) * t[..., None]
def trodden(x, y, bx, by, mid_, torn): # ground around a base: bare in one piece with a torn edge
    return step(0, .03, .27 - np.hypot(x - bx, y - by) / 200 + .25 * (mid_ - .5) + .15 * torn)
def ground(x0, x1, px):
    v = x0 + (np.arange(px) + .5) * (x1 - x0) / px; x, y = np.meshgrid(v, v); g = (x1 - x0) / px; w = np.linspace(x0, x1, 512); wx, wy = np.meshgrid(w, w); z = np.asarray(Image.fromarray(height(wx, wy).astype('f4')).resize((px, px), Image.BICUBIC)); hy, hx = np.gradient(z, g); sl = np.hypot(hx, hy)
    big, mid_, fine = fbm(x, y, .011), fbm(x + 50, y, .05), fbm(x, y + 80, .35, 3); img = np.zeros((*x.shape, 3)) + col(168, 142, 92)
    # A few wide meadows with torn edges. Many small patches in strong colours look like the skin of a leopard.
    torn = fbm(x + 11, y + 37, .2, 4) - .5; lush = fbm(x + 40, y + 210, .0062, 3) - .53 + .05 * (mid_ - .5) + .06 * torn; meadow_ = step(0, .018, lush)
    img = blend(img, col(156, 136, 84), step(.35, .65, big) * .7); img = blend(img, col(132, 126, 72), meadow_); img = blend(img, col(118, 118, 66), step(.02, .16, lush) * .7)
    o = outside(x, y); fields = step(4, 14, o) * step(.35, .12, sl) * step(-140, 40, y); tile = np.floor((x * .8 + y * .35) / 74) * 7 + np.floor((y * .8 - x * .35) / 58) * 13; pick = TABLE[(tile.astype(int) * 31) & 255, 7]; rows = .5 + .5 * np.sin((x * .8 + y * .35) * np.where(pick > .5, 1.6, .2) + (y * .8 - x * .35) * np.where(pick > .5, .2, 1.6))
    farm = np.where(pick[..., None] < .3, col(196, 168, 96), np.where(pick[..., None] < .55, col(122, 128, 62), np.where(pick[..., None] < .8, col(150, 110, 72), col(174, 156, 92)))); img = blend(img, farm * (.86 + .2 * rows)[..., None], fields * .85)
    for vx, vy, rx, ry in both(VINEYARDS): inside = step(3, -1, np.maximum(np.abs(x - vx) - rx, np.abs(y - vy) - ry)); img = blend(img, col(134, 100, 64) * (.85 + .2 * (np.sin(y * 2 * math.pi / 4) * .5 + .5))[..., None], inside * .9)
    for vx, vy, r in both(GROVES): img = blend(img, col(116, 106, 62), step(r + 8, r - 8, np.hypot(x - vx, y - vy) + 10 * (mid_ - .5)) * .8)
    rd = road(x, y) + 1.2 * (mid_ - .5); worn = step(4.6, 3.9, rd + 5 * torn); img = blend(img, col(178, 152, 108), step(7.2, 6.2, rd + 9 * torn) * .6); img = blend(img, col(204, 184, 146), worn * .85); img = blend(img, col(146, 122, 84), step(.75, .4, np.abs(rd - 2)) * worn * .6); strip = step(.95, .6, rd + 2.5 * torn) * step(-.12, .06, torn); img = blend(img, col(134, 126, 72), strip * .75)
    for bx, by in both([BASE]): img = blend(img, col(172, 146, 104), trodden(x, y, bx, by, mid_, torn) * .5)
    for ox, oy in both(OIL): img = blend(img, col(66, 54, 42), step(17, 5, np.hypot(x - ox, y - oy) + 9 * (mid_ - .5)) * .8)
    for sx, sy in both([s['at'] for s in SCRAP]): img = blend(img, col(118, 90, 66), step(19, 6, np.hypot(x - sx, y - sy) + 10 * (mid_ - .5)) * .8)
    rock = step(.38, .75, sl + (mid_ - .5) * .3); band = .82 + .3 * fbm(x * .4, z * 1.6, .55, 3); img = blend(img, col(196, 178, 146) * band[..., None], rock); img *= (.8 + .4 * fine)[..., None]; img *= (.9 + .2 * fbm(x, y, .15, 2))[..., None]
    k = int(7 / g); around = (np.roll(z, k, 0) + np.roll(z, -k, 0) + np.roll(z, k, 1) + np.roll(z, -k, 1)) / 4; img *= np.clip(1 - (around - z) * .16, .68, 1.12)[..., None]
    # What grows or lies there, for the close-up surfaces: green grass, earth, rock. The rest is dry grass.
    green = meadow_; earth = np.maximum(step(5.4, 4.4, rd + 6 * torn) * (1 - .8 * strip), .45 * np.max([trodden(x, y, *b, mid_, torn) for b in both([BASE])], axis=0))
    for vx, vy, rx, ry in both(VINEYARDS): earth = np.maximum(earth, .95 * step(3, -1, np.maximum(np.abs(x - vx) - rx, np.abs(y - vy) - ry)))
    for px_, py_, r in both([(*o, 15) for o in OIL] + [(*s['at'], 16) for s in SCRAP]): earth = np.maximum(earth, step(r, r * .35, np.hypot(x - px_, y - py_) + 9 * (mid_ - .5)))
    cover = np.dstack([green * (1 - earth), earth, rock])
    return [Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')) for a in (img, cover)]
near_, cover_ = ground(-64, 576, 2048); near_.save(os.path.join(out, 'italy-near.jpg'), quality=84); cover_.resize((1024, 1024), Image.BOX).save(os.path.join(out, 'italy-cover.webp'), quality=88, method=6); ground(-224, 736, 1024)[0].save(os.path.join(out, 'italy-far.jpg'), quality=84)

props, r = {}, np.random.default_rng(3)
def put(kind, x, y, s=1., turn=None, sink=0.): props.setdefault(kind, []).append([round(float(x), 1), round(float(y), 1), round(float(height(x, y)) - sink, 2), round(float(r.random() * 6.28 if turn is None else turn), 2), round(float(s), 2)])
def kind_at(x, y): return terrain[int(y // CELL), int(x // CELL)] if 0 <= x < SIZE and 0 <= y < SIZE else None
in_vines = lambda x, y: any(abs(x - v[0]) < v[2] + 1 and abs(y - v[1]) < v[3] + 1 for v in both(VINEYARDS))
for vx, vy, rx, ry in both(VINEYARDS):
    for y in np.arange(vy - ry + 2, vy + ry - 1, 4):
        for x in np.arange(vx - rx + 3, vx + rx - 2, 5.4):
            if kind_at(x, y) == 'g': put('vine', x, y, 1, 0)
for x, y in r.uniform(6, SIZE - 6, (5200, 2)):
    k = kind_at(x, y)
    if k == 'g' and not in_vines(x, y) and all(math.dist((x, y), q[:2]) > 6.2 for n in ('olive0', 'olive1', 'olive2') for q in props.get(n, [])): put(f'olive{r.integers(3)}', x, y, r.uniform(.85, 1.2))
for x, y in r.uniform(6, SIZE - 6, (1500, 2)):
    if kind_at(x, y) == '#' and math.dist((x, y), TEMPLE) > 32 and slope[int(y // 4), int(x // 4)] > 1.2: put(('rock0', 'rock1', 'bush', 'rock0', 'bush')[r.integers(5)], x, y, r.uniform(.8, 2), None, .2)
for kx, ky, _ in both(KNOLLS):
    for a in np.linspace(0, 6.28, 6)[:-1]: put(f'pine{r.integers(2)}', kx + math.cos(a) * 7, ky + math.sin(a) * 7, r.uniform(.8, 1.1))
put('temple', *TEMPLE, 1, -math.pi / 4, -.5)
for a in np.linspace(0, 6.28, 13)[:-1]:
    x, y = 256 + 19 * math.cos(a) - 4 * math.sin(a), 256 + 19 * math.cos(a) * -1 * .1 + 19 * math.sin(a)
    if kind_at(x, y) == '#': put('cypress%d' % r.integers(3), x, y, r.uniform(.7, .95))
# the town on its hill, then the countryside
spots = []
for _ in range(4000):
    a, d = r.uniform(0, 6.28), 74 * math.sqrt(r.random()); x, y = 200 + 1.25 * d * math.cos(a), -128 + d * math.sin(a)
    if outside(x, y) > 14 and math.dist((x, y), (196, -140)) > 26 and all(math.dist((x, y), s) > 11.5 for s in spots): spots.append((x, y)); put(f'house{r.integers(5)}', x, y, r.uniform(.85, 1.05), math.atan2(y + 128, x - 200) + math.pi / 2 + r.normal(0, .15), 1.2)
    if len(spots) > 92: break
put('duomo', 196, -140, 1, .2, .6)
for x, y in ((-60, 120), (-84, 330), (590, 210), (566, 420), (330, 590), (90, 600), (470, -60), (-50, -40)): put('house1', x, y, 1.2, None, .6); put('house2', x + 14, y + 7, 1, None, .6); [put('cypress%d' % r.integers(3), x - 14 + i * 7, y - 14, r.uniform(.8, 1.2)) for i in range(5)]
for x, y in r.uniform(-215, 727, (2600, 2)):
    if outside(x, y) < 5 or math.dist((x / 1.25, y), (160, -128)) < 80: continue
    if fbm(x, y, .018) > .54: put(('olive0', 'olive1', 'olive2', 'pine0', 'olive1', 'cypress0', 'pine1')[r.integers(7)], x, y, r.uniform(.8, 1.25))
# cypresses, pines and olives on the slopes around both bases, so the plateaus are not bare
ring = []
for x, y in r.uniform(6, SIZE - 6, (9000, 2)):
    near = min(math.dist((x, y), (26 * CELL, 102 * CELL)), math.dist((x, y), (101 * CELL, 25 * CELL)))
    if kind_at(x, y) != '#' or not 55 < near < 118 or any(math.dist((x, y), q) < 8.5 for q in ring): continue
    ring.append((x, y)); put(('cypress0', 'cypress1', 'olive0', 'cypress2', 'pine0', 'olive2', 'bush')[r.integers(7)], x, y, r.uniform(.75, 1.15), None, .3)
json.dump({'extent': EXT, 'origin': -224, 'samples': S, 'near': [-64, 640], 'props': props}, open(os.path.join(out, 'italy.json'), 'w'), separators=(',', ':'))
print({k: len(v) for k, v in props.items()})
im = Image.new('RGB', (N, N)); im.putdata([{'.': (200, 180, 130), 'g': (90, 130, 60), '#': (60, 50, 45)}[k] for k in terrain.ravel()])
for p in rules['starts']: im.putpixel(p, (0, 0, 255))
for p in rules['scrap']: im.putpixel((p['x'], p['y']), (255, 80, 0))
for p in rules['oil']: im.putpixel((p['x'], p['y']), (255, 0, 255))
im.resize((768, 768), 0).save('/tmp/map.png'); Image.open(os.path.join(out, 'italy-far.jpg')).resize((768, 768)).save('/tmp/far.png')
w = Image.new('RGB', (1536, 768)); w.paste(Image.open('/tmp/map.png'), (0, 0)); w.paste(Image.open('/tmp/far.png'), (768, 0)); w.save('/tmp/both.png')
