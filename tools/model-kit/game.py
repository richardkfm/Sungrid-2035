"""Builds the game's own low-detail models into one binary the browser loads directly.

    python game.py ../../public/game

Every vertex carries its colour, surface and baked contact shading, so one shader draws everything.
Layout per vertex, 20 bytes: position int16 x3 (2 mm steps), sway uint8, spare, normal int8 x3, spare,
colour uint8 x3 (square root of linear), shade uint8, roughness, metalness, kind, glow uint8.
"""
import json, os, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from kit import *
from mathutils.bvhtree import BVHTree
import land

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'out'); os.makedirs(OUT, exist_ok=True)
KIND = {'': 0, 'panel': 1, 'pv': 2, 'brick': 3, 'tile': 4, 'timber': 5, 'camo': 6, 'leaf': 7, 'grain': 8, 'team': 10}
GRAIN = {'gravel', 'sedum', 'soil', 'sand', 'asphalt', 'canvas'}
UNIT = 500  # position steps per metre

bpy.ops.wm.read_factory_settings(use_empty=True); palette(); greenery(); land.landmats('it')

# Round things get fewer sides: on screen they are a few pixels wide.
_cyl, _ball = Part.cyl, Part.ball
def cyl(s, x, y, z, r, h, m, r2=None, n=16, M=None):
    n = 3 if r < .07 else 4 if r < .15 else min(n, 6) if r < .5 else min(n, 10) if r < 2 else min(n, 18)
    return _cyl(s, x, y, z, r, h, m, r2, n, M)
def ball(s, x, y, z, r, m, n=24, k=14, sz=1):
    big = r > 2; return _ball(s, x, y, z, r, m, 18 if big else 6, 10 if big else 4, sz)
def rail(s, pts, z, m='steel', h=1.1):
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b); n = max(1, int(L / 4)); s.rod((*a, z + h), (*b, z + h), .06, m)
        for i in range(n + 1): t = i / n; x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t; s.rod((x, y, z), (x, y, z + h), .06, m)
    return s
Part.cyl, Part.ball, Part.rail = cyl, ball, rail

# ---------------------------------------------------------------- buildings that only the game has
def barracks():
    p = Part(); p.box(0, 0, 0, 26, 19, .3, 'concrete')
    for k, x in enumerate((-6.5, 6.5)):
        p.box(x, 2, .3, 10.5, 13, 4.2, 'ochre'); p.box(x, 2, 4.5, 11.2, 13.7, .4, 'concreteD'); p.box(x, 2, 4.9, 10.2, 12.7, .2, 'sedum')
        p.box(x, -4.6, 3.7, 10.6, .2, .7, 'blue'); p.box(x, -4.55, .3, 2, .15, 2.6, 'dark')
        for i in (-3.4, 3.4): p.box(x + i, -4.55, 1.5, 1.7, .1, 1.3, 'lampW')
        for i in range(3): p.box(x + 5.28 * (1 if k else -1), -2 + i * 4, 1.5, .1, 1.8, 1.3, 'lampW')
        pv_row(p, x, 3.5, 5.5, 8, 3.4, .3)
    p.box(0, 3, .3, 3, 9, 3.4, 'glass'); p.box(0, 3, 3.7, 3.4, 9.6, .3, 'blue'); hesco(p, -8, -8.6, 5); hesco(p, 8, -8.6, 5); p.rod((0, -7.5, 0), (0, -7.5, 8), .1, 'steel'); p.box(1.3, -7.5, 6.3, 2.5, .08, 1.5, 'blue')
    return p
def yard():
    p = Part(); p.box(0, 0, 0, 34, 26, .3, 'asphalt'); p.box(-8, 5, .3, 16, 13, 6.5, 'grey'); p.box(-8, 5, 6.8, 16.6, 13.6, .4, 'concreteD'); p.box(-8, -1.7, 5.4, 16.2, .2, .9, 'blue')
    p.box(-8, -1.6, .3, 9, .2, 4.8, 'dark'); [pv_row(p, -8, 1.5 + i * 3.6, 7.8, 13, 2.8, .3) for i in range(3)]
    p.box(8, 7, .3, 9, 7, 3, 'rust', tx=.4, ty=.4); p.box(8, 7, 3.3, 5, 4, 3, 'hazard', tx=-1.2, ty=-1.2); p.rod((8, 7, 4.5), (-1, 6, 7.5), .5, 'steel')
    p.cyl(12, -5, .3, 1.2, 5, 'hazard', .9); p.rod((12, -5, 5), (6, -8, 9), .35, 'hazard'); p.rod((6, -8, 9), (3, -9.3, 4), .25, 'hazard'); p.ball(3, -9.3, 3.5, 1, 'dark')
    for i in range(26): p.box(R.gauss(4, 2.6), R.gauss(-8, 1.9), .2, R.uniform(.8, 2.2), R.uniform(.8, 2), R.uniform(.5, 1.7), R.choice(('rust', 'steel', 'dark', 'rust')), R.random() * 3)
    [p.box(-15 + i * 3.4, -11.6, .3, 2.9, 1.2, 1.5, ('blue', 'rust', 'canvas')[i % 3]) for i in range(4)]; return p
def pad():
    p = Part(); p.box(0, 0, 0, 28, 28, .3, 'concrete')
    for x in (-7, 7):
        for y in (-7, 5):
            p.box(x, y, .3, 9, 9, .5, 'asphalt'); [p.box(x + a * 4.2, y + b * 4.2, .8, .7, .7, .12, 'lampC') for a in (-1, 1) for b in (-1, 1)]
            p.box(x, y, .8, 3.4, .5, .05, 'white'); [p.box(x + a * 1.6, y, .8, .5, 3.4, .05, 'white') for a in (-1, 1)]
    p.box(0, 12, .3, 22, 4, 3.6, 'timber'); p.box(0, 12, 3.9, 22.6, 4.6, .35, 'concreteD'); p.box(0, 9.8, 3, 22.2, .2, .7, 'blue'); [p.box(-8 + i * 4, 9.92, 1.2, 2.4, .1, 1.4, 'lampW') for i in range(5)]
    p.box(0, 0, .3, 2.6, 12, 1.3, 'white'); [p.box(0, -4.5 + i * 3, 1.6, 2.2, 2, .12, 'pv') for i in range(4)]; mast(p, 8, 12, 4.2, 7); return p
def pump():
    p = Part(); p.box(0, 0, 0, 12, 12, .3, 'concrete'); p.box(-2, 2, .3, 5, 5, 3.2, 'grey'); p.box(-2, 2, 3.5, 5.4, 5.4, .3, 'blue')
    p.pipe([(-6, -3, 1.2), (6, -3, 1.2)], .55, 'hazard'); [p.cyl(x, -3, .3, .8, 1.8, 'steel') for x in (-3, 3)]; p.pipe([(3.5, -3, 1.2), (3.5, 2, 1.2), (.5, 2, 1.2)], .35, 'rust'); p.cyl(3.8, 3.8, .3, 1.2, 3.8, 'white'); p.ball(3.8, 3.8, 4.1, 1.2, 'white'); return p
def turret_base():
    p = Part(); p.cyl(0, 0, 0, 4, 1.1, 'concrete', 3.4, 8); p.cyl(0, 0, 1.1, 2, .7, 'grey', 1.8, 12); sandbags(p, 0, 0, 4.4, .2, pi - .2, 3); return p
def turret_gun():
    p = Part(); p.box(0, .3, 0, 3, 3.4, 1.7, 'camoB', tx=.35, ty=.4); p.box(0, .6, 1.7, 1.7, 1.6, .15, 'blue'); M = Matrix.Rotation(pi / 2 - .05, 4, 'X')
    for s in (-.55, .55): p.cyl(s, -1.2, .95, .19, 4.2, 'dark', .15, 6, M); p.cyl(s, -4.9, 1.13, .27, .7, 'dark', .27, 6, M)
    [p.box(s * 1.6, .3, .3, .3, 2, 1.1, 'blue') for s in (-1, 1)]; p.box(.8, .1, 1.7, .5, .5, .5, 'lampC'); return p
def laser_base():
    p = Part(); p.cyl(0, 0, 0, 3.6, .9, 'concrete', 3.1, 8); p.cyl(0, 0, .9, 1.9, 1.3, 'grey', 1.6, 12); sandbags(p, 0, 0, 5, -.3, pi + .3, 4); p.box(0, 3.6, 0, 2.6, 1.4, 1.7, 'white'); p.box(0, 3.6, 1.7, 2.2, 1, .12, 'live'); return p
def laser_gun():
    p = Part(); p.box(0, 0, 0, 3.4, 3.2, 1.9, 'camoB', tx=.3, ty=.3); [p.box(s * 2, 0, .1, .6, 2.4, 2.2, 'blue', tx=.05, ty=.2) for s in (-1, 1)]; M = Matrix.Rotation(pi / 2 - .18, 4, 'X')
    p.cyl(0, -.9, 1.1, .8, 3, 'dark', .7, 12, M); p.cyl(0, -3.85, 1.65, .6, .15, 'lampC', None, 12, M); p.box(.9, -.6, 1.9, .5, .8, .5, 'dark'); p.rod((-1.1, .8, 1.7), (-1.1, .8, 4), .05, 'steel'); return p
def small_solar():
    p = Part(); p.box(0, 0, 0, 33, 32, .12, 'gravel')
    for r in range(5):
        y = (r - 2) * 6.2; p.box(0, y, 2.1, 30, 4.4, .12, 'pv', rx=.5); p.box(0, y, 1.95, 30.3, 4.6, .14, 'steel', rx=.5); [p.rod((x, y, 0), (x, y, 2.1), .16, 'steel') for x in (-12, -4, 4, 12)]; p.box(15.7, y, 0, .9, .9, 1.4, 'blue')
    return p
def well(): # the oil seep before anyone builds on it
    p = Part(); p.cyl(0, 0, 0, 7, .15, 'dark', 6.4, 14); p.cyl(0, 0, .1, .7, 1.7, 'rust'); p.box(0, 0, 1.6, 2, .4, .4, 'hazard'); [p.box(math.cos(a) * 7, math.sin(a) * 7, 0, .5, .5, 1.2, 'hazard') for a in (0, 1.57, 3.14, 4.71)]; return p
def scrap(k):
    p = Part(); r = random.Random(k)
    for i in range(16):
        d = r.gauss(0, 2.1); x, y = d, r.gauss(0, 2.1); p.box(x, y, max(0, .9 - .3 * math.hypot(x, y)), r.uniform(.8, 2.8), r.uniform(.7, 2.2), r.uniform(.4, 1.5), r.choice(('rust', 'steel', 'dark', 'rust', 'hazard', 'white')), r.random() * 3, r.gauss(0, .3), r.gauss(0, .3))
    [p.rod((r.gauss(0, 2), r.gauss(0, 2), .2), (r.gauss(0, 2.4), r.gauss(0, 2.4), r.uniform(1.5, 3)), .14, 'rust') for _ in range(5)]; return p
def wreck():
    p = Part(); p.box(0, 0, 0, 2.6, 5.4, 1, 'dark', .1, .06); p.box(.3, .5, .9, 1.8, 2.2, .7, 'rust', .5, .2, .15); p.box(-1.4, -2, 0, .8, 2.4, .6, 'dark', .4); p.rod((.2, -.6, 1.4), (.9, -3.6, .5), .14, 'dark'); return p

# ---------------------------------------------------------------- units, hull and turret apart
def wheels(p, xs, ys, r, w=.44):
    for y in ys:
        for s in (-1, 1): p.cyl(s * xs - w / 2, y, r, r, w, 'rubber', n=10, M=Matrix.Rotation(pi / 2, 4, 'Y'))
def tank_hull():
    p = Part()
    for s in (-1.42, 1.42): p.box(s, 0, .1, .76, 7, .95, 'rubber', ty=.35)
    p.box(0, 0, .55, 2.2, 7, .8, 'camoB'); p.box(0, -3.1, .75, 3.5, 1.6, .7, 'camoB', ty=.5, shift=.45); p.box(0, .5, 1.3, 3.6, 5.9, .4, 'camoB', tx=.12, ty=.1)
    for s in (-1, 1): p.box(s * 1.84, .2, .55, .12, 5.8, .8, 'camoB'); p.box(s * 1.92, 1.2, .7, .06, 2.6, .5, 'blue'); p.box(s * 1.2, -3.55, 1.1, .4, .12, .2, 'lampC')
    p.box(0, 2.7, 1.7, 2.4, 1.3, .12, 'dark'); return p
def tank_gun():
    p = Part(); p.box(0, -.2, 0, 2.5, 3.4, .9, 'camoB', tx=.42, ty=.35, shift=.15); p.box(0, -1.6, .1, 1, 1.1, .6, 'camoB', ty=.2); M = Matrix.Rotation(pi / 2 - .02, 4, 'X'); p.cyl(0, -1.9, .42, .15, 4.6, 'dark', .13, 6, M); p.cyl(0, -5.6, .5, .24, .9, 'dark', .22, 6, M)
    p.box(.62, -.3, .85, .42, .5, .5, 'dark'); p.box(-.1, .75, .88, 1.7, 1.1, .08, 'blue'); p.box(0, 1.75, .1, 2, .8, .6, 'canvas'); p.rod((.9, 1.2, .8), (.9, 1.4, 3), .04, 'dark'); return p
def carrier_hull():
    p = Part(); wheels(p, 1.2, (-2.6, -.95, .7, 2.35), .62); p.box(0, .1, .75, 2.7, 7.4, .75, 'camoB', ty=-.05); p.box(0, .35, 1.5, 2.75, 6.7, .85, 'camoB', tx=.35, ty=.75, shift=.35); p.box(0, -2.65, 1.75, 1.7, .1, .35, 'glass', rx=-.7)
    p.box(0, 2.5, 2.36, 1.7, 1.2, .08, 'blue'); [p.box(s * 1.38, 1.4, 1, .07, 2.4, .45, 'blue') for s in (-1, 1)]; [p.box(s * .95, -3.7, 1.1, .35, .1, .2, 'lampC') for s in (-1, 1)]; return p
def carrier_gun():
    p = Part(); p.box(0, .1, 0, 1.6, 2, .75, 'camoB', tx=.25, ty=.3); p.cyl(0, -.7, .4, .1, 2.6, 'dark', .08, 4, Matrix.Rotation(pi / 2 - .06, 4, 'X')); p.box(.5, .2, .7, .4, .45, .4, 'dark'); return p
def buggy_hull():
    p = Part(); wheels(p, 1.05, (-1.5, 1.5), .56, .4); p.box(0, 0, .55, 1.7, 4.4, .45, 'camoB'); p.box(0, -1.7, .95, 1.6, 1.2, .35, 'camoB', ty=.2); p.box(0, 1.5, .95, 1.5, 1.2, .5, 'canvas'); [p.rod((s * .75, -.9, 1), (s * .7, -.3, 2), .08, 'dark') for s in (-1, 1)]; [p.rod((s * .7, -.3, 2), (s * .7, 1.1, 2), .08, 'dark') for s in (-1, 1)]; [p.rod((s * .7, 1.1, 2), (s * .75, 1.4, 1), .08, 'dark') for s in (-1, 1)]
    p.box(0, .4, 1.98, 1.5, 1.4, .08, 'blue'); p.box(0, -1.75, 1.3, 1, .8, .05, 'blue'); [p.box(s * .55, -2.22, .75, .3, .08, .2, 'lampC') for s in (-1, 1)]; return p
def buggy_gun():
    p = Part(); p.box(0, 0, 0, .45, .7, .4, 'dark'); p.cyl(0, -.3, .25, .08, 1.5, 'dark', .07, 4, Matrix.Rotation(pi / 2, 4, 'X')); return p
def hauler():
    p = Part(); wheels(p, 1.02, (-3.1, 1.6, 2.9), .6); p.box(0, 0, .75, 1.1, 8.4, .35, 'dark'); p.box(0, -3.4, .8, 2.4, 1.9, 2, 'white', ty=.18, shift=.12); p.box(0, -4.3, 1.75, 2.1, .1, .7, 'glass', rx=-.1); p.box(0, -3.3, 2.8, 2.1, 1.5, .12, 'blue')
    p.box(0, 1.1, 1.1, 2.5, 5.8, .3, 'dark'); [p.box(s * 1.2, 1.1, 1.3, .12, 5.8, 1.1, 'hazard') for s in (-1, 1)]; [p.box(0, 1.1 + s * 2.85, 1.3, 2.4, .12, 1.1, 'hazard') for s in (-1, 1)]; [p.box(s * .85, -4.4, 1, .4, .1, .2, 'lampC') for s in (-1, 1)]; return p
def tanker():
    p = Part(); wheels(p, 1.02, (-3.1, 1.6, 2.9), .6); p.box(0, 0, .75, 1.1, 8.4, .35, 'dark'); p.box(0, -3.4, .8, 2.4, 1.9, 2, 'white', ty=.18, shift=.12); p.box(0, -4.3, 1.75, 2.1, .1, .7, 'glass', rx=-.1); p.box(0, -3.3, 2.8, 2.1, 1.5, .12, 'blue')
    p.rod((0, -1.9, 2.2), (0, 4.2, 2.2), 1.2, 'steel'); p.rod((0, .6, 2.2), (0, 1.8, 2.2), 1.25, 'blue'); return p
def droney():
    p = Part(); p.box(0, 0, 0, 1.2, 2.2, .5, 'grey', tx=.2, ty=.3); p.box(0, .1, .5, .8, 1.3, .07, 'blue'); p.cyl(0, -.7, -.25, .22, .3, 'dark')
    for s in (-1, 1):
        for y in (-1.3, 1.3): p.rod((s * .4, y * .4, .3), (s * 1.5, y, .4), .09, 'dark'); p.cyl(s * 1.5, y, .35, .15, .3, 'dark'); p.cyl(s * 1.5, y, .66, .95, .03, 'glass')
        p.rod((s * .4, 0, -.2), (s * .4, -1.3, -.2), .1, 'canvas')
    p.ball(0, 1, .3, .1, 'red'); return p
def trooper(kind):
    p = Part(); body = {'rifle': 'camoB', 'missile': 'camoB', 'engineer': 'hazard'}[kind]
    [p.box(s * .13, s * .1, 0, .2, .24, .86, 'canvas') for s in (-1, 1)]; p.box(0, 0, .8, .54, .36, .66, body, tx=.04); p.box(0, .27, .85, .42, .24, .6, 'blue'); p.box(0, -.02, 1.5, .3, .32, .3, 'white' if kind == 'engineer' else 'blue', tx=.05, ty=.05)
    [p.box(s * .3, -.12, 1, .14, .4, .3, body) for s in (-1, 1)]
    if kind == 'rifle': p.box(.1, -.5, 1.13, .07, .95, .12, 'dark')
    if kind == 'missile': p.rod((.3, -.9, 1.55), (.3, .75, 1.55), .13, 'dark'); p.box(.3, .5, 1.42, .3, .35, .3, 'camoB')
    if kind == 'engineer': p.box(.35, -.2, .5, .22, .5, .35, 'steel')
    return p

# ---------------------------------------------------------------- trees: a dark core with larger leaves around it
def gtree(kind, seed):
    r = random.Random(seed); p = Part(); leaf = {'olive': 'leafO', 'cypress': 'leafC', 'pine': 'leafP', 'bush': 'leafA'}[kind]; H = {'olive': 5.6, 'cypress': 13, 'pine': 12, 'bush': 1.7}[kind]
    if kind == 'olive': p.rod((0, 0, 0), (.3, .1, 2.6), .3, 'bark'); blobs = [(r.gauss(0, 1), r.gauss(0, 1), H * r.uniform(.55, .8), r.uniform(1.3, 1.8), .8) for _ in range(5)]; n, ls = 75, .62
    if kind == 'pine': p.rod((0, 0, 0), (.5, .2, H * .84), .3, 'bark'); blobs = [(r.gauss(0, 2), r.gauss(0, 2), H * r.uniform(.86, .95), r.uniform(1.8, 2.6), .42) for _ in range(6)]; n, ls = 95, .8
    if kind == 'cypress': blobs = [(0, 0, 1.2 + i * 2.1, 1.45 * math.sin(pi * (.2 + .74 * i / 5)) + .15, 1.3) for i in range(6)]; n, ls = 90, .55
    if kind == 'bush': blobs = [(r.gauss(0, .5), r.gauss(0, .5), .6, .9, .75) for _ in range(2)]; n, ls = 20, .45
    p.leaf = []; tot = sum(b[3] ** 2 for b in blobs)
    for x, y, z, R0, sz in blobs:
        _ball(p, x, y, z, R0 * .82, leaf, 6, 4, sz); p.leaf.append((Vector((x, y, z)), R0))
    for x, y, z, R0, sz in blobs:
        for _ in range(int(n * R0 ** 2 / tot)):
            d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(.25, 1))).normalized(); c = Vector((x, y, z)) + Vector((d.x, d.y, d.z * sz)) * R0 * r.uniform(.8, 1.08); q = (d + Vector((r.gauss(0, .4), r.gauss(0, .4), r.gauss(.2, .4)))).normalized().to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(r.random() * 6.3, 3, 'Z'); s = ls * r.uniform(.7, 1.25)
            p._add([c + q @ Vector(v) for v in ((-s, -s * .5, 0), (s * .3, -s * .8, .08), (s, .1 * s, -.1), (-s * .2, s * .8, .06))], [(0, 1, 2, 3)], leaf)
    return p
def vine():
    r = random.Random(3); p = Part(); p.leaf = [(Vector((x, 0, 1.1)), .8) for x in (-1.6, 0, 1.6)]; [p.rod((x, 0, 0), (x, 0, 1.8), .07, 'timber') for x in (-2, 2)]
    for _ in range(26):
        c = Vector((r.uniform(-2, 2), r.gauss(0, .3), r.uniform(.6, 1.8))); q = Vector((r.gauss(0, .7), r.gauss(0, .7), 1)).normalized().to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(r.random() * 6.3, 3, 'Z'); s = r.uniform(.35, .6); p._add([c + q @ Vector(v) for v in ((-s, -s * .5, 0), (s * .3, -s * .8, .05), (s, 0, -.05), (-s * .2, s * .8, 0))], [(0, 1, 2, 3)], 'vine')
    return p

# ---------------------------------------------------------------- export
DIRS = [Vector((math.cos(i * 2.39996) * math.sqrt(1 - ((i + .5) / 40) ** 2), math.sin(i * 2.39996) * math.sqrt(1 - ((i + .5) / 40) ** 2), (i + .5) / 40)) for i in range(40)]
def split_large(verts, face, limit):
    """Cut big quads into a grid, so contact shading has corners to live on."""
    if len(face) != 4: return [[Vector(verts[i]) for i in face]]
    a, b, c, d = (Vector(verts[i]) for i in face); nu = max(1, min(14, math.ceil(max((b - a).length, (c - d).length) / limit))); nv = max(1, min(14, math.ceil(max((d - a).length, (c - b).length) / limit)))
    at = lambda u, v: a.lerp(b, u).lerp(d.lerp(c, u), v)
    return [[at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)] for i in range(nu) for j in range(nv)]

blob = bytearray(); index = {}
def export(name, p, scale=1., limit=5., ground=True):
    names = list(p.mi); polys = []
    for f, m, sm in zip(p.f, p.m, p.smooth):
        n = names[m]; slab = n in ('asphalt', 'concrete', 'gravel', 'sedum', 'concreteD', 'grey', 'ochre', 'cream', 'lime', 'marble', 'stone')
        pts = [Vector(p.v[i]) for i in f]
        if ground and max(q.z for q in pts) < .02: continue # undersides
        for q in split_large(p.v, f, limit / scale if slab else 1e9): polys.append((q, n, sm))
    allv, allf = [], []
    for q, n, _ in polys:
        if n.startswith('leaf') or n == 'vine': continue
        o = len(allv); allv += q; allf.append(tuple(range(o, o + len(q))))
    tree = BVHTree.FromPolygons(allv, allf) if allf else None
    smooth = {}
    for q, n, sm in polys:
        if sm:
            nn = (q[1] - q[0]).cross(q[-1] - q[0])
            for v in q: k = (round(v.x, 3), round(v.y, 3), round(v.z, 3)); smooth[k] = smooth.get(k, Vector()) + nn
    out, idx, seen = bytearray(), [], {}
    lo, hi = [1e9] * 3, [-1e9] * 3
    for q, n, sm in polys:
        nn = (q[1] - q[0]).cross(q[2] - q[0])
        if nn.length < 1e-7 and len(q) > 3: nn = (q[2] - q[0]).cross(q[3] - q[0])
        if nn.length < 1e-9: continue
        nn.normalize(); m = MATS[n]; ids = []; leafy = m.get('kind') == 'leaf'
        if n == 'blue': kind = 10
        elif n in GRAIN: kind = 8
        else: kind = KIND.get(m.get('kind', ''), 0)
        glow = min(255, int(m.get('emit', 0) * 12)) if m.get('emit') else 0
        for v in q:
            vn_ = nn
            if leafy:
                c, r0 = min(p.leaf, key=lambda b: (v - b[0]).length / b[1]); vn_ = ((v - c).normalized() + Vector((0, 0, .35))).normalized(); shade = max(.35, min(1, .42 + .5 * (v - c).length / r0 * (0.55 + .45 * vn_.z)))
            else:
                if sm: vn_ = smooth[(round(v.x, 3), round(v.y, 3), round(v.z, 3))].normalized() if smooth[(round(v.x, 3), round(v.y, 3), round(v.z, 3))].length > 1e-9 else nn
                key = (round(v.x, 2), round(v.y, 2), round(v.z, 2), round(vn_.x, 1), round(vn_.y, 1), round(vn_.z, 1)); shade = seen.get(key)
                if shade is None:
                    inward = sum((w for w in q), Vector()) / len(q) - v; org = v + vn_ * .04 + inward * .06; open_ = tot = 0.
                    rot = vn_.to_track_quat('Z', 'Y').to_matrix()
                    for d in DIRS[::1 if len(polys) < 4000 else 2]:
                        w = rot @ d
                        if w.z < 0 and ground: # the ground is there too
                            tot += d.z * .5
                            if org.z / -w.z > 9: open_ += d.z * .5
                            continue
                        hit = tree.ray_cast(org, w, 9 / max(scale, .5)); tot += d.z; open_ += d.z * (1 if hit[0] is None else min(1, hit[3] * max(scale, .5) / 9) * .8)
                    shade = seen[key] = .25 + .75 * open_ / max(tot, 1e-6)
            c = [int(255 * math.sqrt(max(0, min(1, x))) + .5) for x in m.diffuse_color[:3]]; s = [v.x * scale, v.y * scale, v.z * scale]
            rec = struct.pack('<hhhBB', *[max(-32767, min(32767, round(x * UNIT))) for x in s], min(255, int(max(0, s[2] - .8) * 18)) if leafy else 0, 0) + struct.pack('<bbbB', *[round(max(-1, min(1, x)) * 127) for x in vn_], 0) + bytes((*c, int(shade * 255), int(m.get('rough', .6) * 255), int(m.get('metal', 0) * 255), kind, glow))
            ids.append(rec); lo = [min(a, b) for a, b in zip(lo, s)]; hi = [max(a, b) for a, b in zip(hi, s)]
        idx.append(ids)
    # shared vertices once, then triangles
    table, order, tris = {}, [], []
    for ids in idx:
        k = [table.setdefault(r, len(table)) for r in ids]
        for i in range(1, len(k) - 1):
            if len({k[0], k[i], k[i + 1]}) == 3: tris += [k[0], k[i], k[i + 1]]
    assert len(table) < 65536, name
    while len(blob) % 4: blob.append(0)
    vo = len(blob); blob.extend(b''.join(table)); io = len(blob); blob.extend(struct.pack(f'<{len(tris)}H', *tris))
    index[name] = {'v': vo, 'n': len(table), 'i': io, 'k': len(tris), 'lo': [round(x, 2) for x in lo], 'hi': [round(x, 2) for x in hi]}
    print(f'{name:12} {len(tris) // 3:6} triangles {len(table):6} vertices  {[round(b - a, 1) for a, b in zip(lo, hi)]}')

if __name__ == '__main__':
    R.seed(5)
    export('headquarters', hq(), .6); export('switchyard', switchyard(), .6); export('solarField', small_solar(), .6); export('batteryHall', battery(n=2, m=2), .8); export('hydrogenPlant', hydrogen(), .5)
    export('gasPlant', gasplant('blue'), .52); export('fuelOutpost', rig('blue'), .5); export('pipeline', pump(), .65); export('vehicleWorks', works(), .54); export('barracks', barracks(), .6); export('salvageYard', yard(), .58); export('dronePad', pad(), .55)
    export('gunTurret', turret_base(), .8); export('gunTurretTop', turret_gun(), .9, ground=False); export('laser', laser_base(), .8); export('laserTop', laser_gun(), .8, ground=False)
    for n, h, g, s in (('tank', tank_hull, tank_gun, 1.15), ('carrier', carrier_hull, carrier_gun, 1.1), ('buggy', buggy_hull, buggy_gun, 1.15)): export(n, h(), s, ground=False); export(n + 'Top', g(), s, ground=False)
    export('hauler', hauler(), 1.05, ground=False); export('tanker', tanker(), 1.05, ground=False); export('drone', droney(), 1.35, ground=False); [export(k, trooper(k), 1.65, ground=False) for k in ('rifle', 'missile', 'engineer')]
    export('well', well()); [export(f'scrap{k}', scrap(k), 1.2) for k in range(3)]; export('wreck', wreck(), 1.1)
    for k in range(3): export(f'olive{k}', gtree('olive', k), 1.1); export(f'cypress{k}', gtree('cypress', k + 9))
    for k in range(2): export(f'pine{k}', gtree('pine', k + 20))
    export('bush', gtree('bush', 4)); export('vine', vine(), 1.2)
    r = random.Random(8)
    for k in range(5): export(f'house{k}', house(('ochre', 'cream', 'stone', 'rose', 'plaster')[k], 'tile', r.uniform(8, 10), r.uniform(11, 15), (5, 7.8, 5, 7.8, 10.6)[k]), limit=9)
    export('duomo', land.duomo(), 1, 9); export('temple', land.temple(), .8, 9)
    q = Part(); q.box(0, 0, 0, 6, 6, 26, 'cream'); q.box(0, 0, 26, 7, 7, .6, 'stone'); q.prism(0, 0, 26.6, 6.6, 6.6, 3, 'tile'); [q.box(0, s * 3.02, 19, 1.8, .1, 4, 'dark') for s in (-1, 1)]; [q.box(s * 3.02, 0, 19, .1, 1.8, 4, 'dark') for s in (-1, 1)]; export('campanile', q)
    for k in range(2):
        q = Part(); r = random.Random(k); _ball(q, 0, 0, .3, 1.2, 'lime', 7, 5, .7); q.v = [tuple(np.array(v) * (1 + .3 * r.uniform(-1, 1))) for v in q.v]; q.smooth = [False] * len(q.f); export(f'rock{k}', q)
    open(os.path.join(OUT, 'models.bin'), 'wb').write(blob); json.dump({'unit': UNIT, 'stride': 20, 'models': index}, open(os.path.join(OUT, 'models.json'), 'w'), separators=(',', ':'))
    print('bytes', len(blob))
