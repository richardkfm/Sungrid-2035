"""What only the Netherlands have: brick houses, a church, smock mills, bridges, pollard willows, cows, and the gas field.

Axes as in buildings.py: x to the right, front towards -y, z up, in metres. Houses stand on 2 x 3 map cells with the
narrow side to the street, and touch their neighbours.
"""
import math, random
from mathutils import Matrix, Vector
from kit import Part, mat, leafmat, pi
from buildings import silo, vol, yard, tube, turned, cabinet, door, sweep, orb, light
from pieces import *

W, D = 7.9, 11.4


def palette():
    mat('brickR', (.25, .085, .05), .88, kind='bricks'); mat('brickB', (.155, .062, .04), .88, kind='bricks'); mat('brickY', (.40, .28, .155), .88, kind='bricks'); mat('chalk', (.58, .55, .48), .7); mat('lime', (.50, .47, .41), .85, kind='bricks'); mat('tar', (.042, .047, .047), .7, kind='timber')
    mat('pan', (.33, .105, .05), .8, kind='tile'); mat('panD', (.075, .08, .088), .6, kind='tile'); mat('leaded', (.17, .20, .205), .5, .4); mat('doorG', (.02, .075, .045), .4); mat('deck', (.155, .125, .095), .85, kind='timber'); mat('rails', (.60, .60, .57), .5)
    mat('reed', (.19, .145, .085), .95, kind='tile'); mat('linen', (.58, .54, .44), .9); mat('coat', (.52, .50, .45), .85); mat('coatD', (.022, .02, .018), .8)
    leafmat('leafE', (.045, .075, .02)); leafmat('leafW', (.085, .11, .05)); [leafmat(n, c) for n, c in (('tulR', (.42, .03, .02)), ('tulY', (.60, .38, .04)), ('leafT', (.06, .11, .035)))]


def panes(p, x, y, z, w, h, lit=False):
    """A sash window in a white frame, on a wall that looks to the front."""
    p.box(x, y - .03, z, w + .22, .1, h + .22, 'chalk'); p.box(x, y - .07, z + .1, w, .08, h, 'lampW' if lit else 'glass'); p.box(x, y - .11, z + .1 + h * .5, w, .05, .07, 'chalk')


def roof(p, w, d, h, rise, m, over=.25):
    """Two slopes with the ridge along y."""
    a = math.atan2(rise, w / 2); L = math.hypot(rise, w / 2) + over
    for s in (-1, 1): p.box(s * (w / 4 + .06), 0, h + rise / 2 - .08, L, d + over, .18, m, ry=s * a)


def cottage(k):
    """One storey under a steep roof, as in the villages."""
    wall, tiles = (('brickR', 'pan'), ('brickB', 'panD'), ('lime', 'pan'))[k]; h, rise = 3.2, 4.3; r = random.Random(k); p = Part(); w, d = W - .5, D - .4
    p.box(0, 0, 0, w, d, h, wall); p.prism(0, 0, h, w, d, rise, wall); p.box(0, 0, 0, w + .1, d + .1, .5, 'tar'); roof(p, w, d, h, rise, tiles); p.box(w * .2, d * .22, h + rise * .45, .8, .8, rise * .75, 'brickB' if wall != 'brickB' else 'brickR')
    for s, M in ((1, None), (-1, Matrix.Rotation(pi, 4, 'Z'))): # front and garden side
        q = Part(); panes(q, -2.1, -d / 2, .9, 1.7, 1.5, r.random() < .3); panes(q, 2.1, -d / 2, .9, 1.7, 1.5); panes(q, 0, -d / 2, h + .5, 1.3, 1.5, r.random() < .3); q.box(0, -d / 2 - .05, 0, 1.15, .14, 2.3, 'doorG'); add(p, q, M)
    for s in (-1, 1): # dormers
        p.box(s * w * .27, -1.4, h + .9, 1.6, 1.7, 1.5, 'chalk'); p.box(s * (w * .27 + .78), -1.4, h + 1.15, .12, 1.2, .95, 'glass'); p.box(s * w * .27, -1.4, h + 2.4, 2, 2, .14, 'leaded')
    return p


def add(p, q, M=None):
    """Puts one part into another, turned or moved."""
    names = list(q.mi); o = len(p.v); p.v += [tuple(M @ Vector(v)) if M else v for v in q.v]
    for f, m, s, mv in zip(q.f, q.m, q.smooth, q.mv): p.f.append(tuple(i + o for i in f)); p.m.append(p.mi.setdefault(names[m], len(p.mi))); p.smooth.append(s); p.mv.append(mv)


def townhouse(k):
    """A tall house on the canal. Its gable is a stair, a neck or a bell, or a plain cornice."""
    wall, h, gable, tiles = (('brickB', 8.8, 'stair', 'pan'), ('tar', 10.4, 'neck', 'panD'), ('brickR', 9.6, 'cornice', 'panD'), ('brickY', 8.4, 'bell', 'pan'))[k]
    r = random.Random(k + 3); p = Part(); w, d = W, D - .2; rise = 4.6; y = -d / 2; p.box(0, .1, 0, w, d - .2, h, wall); p.prism(0, .1, h, w, d - .2, rise, wall); roof(p, w, d - .5, h, rise, tiles, 0); p.box(w * .24, 2.6, h + 1.4, .9, .9, rise, 'brickB')
    p.box(0, y - .02, 0, w, .3, .7, 'leaded')
    if gable == 'stair':
        for i in range(5): t = i / 5; p.box(0, y, h + rise * 1.06 * t, w * (1 - t) + .1, .5, rise / 5 + .3, wall); p.box(0, y, h + rise * 1.06 * (t + .2) + .1, w * (1 - t) + .2, .62, .15, 'chalk')
    elif gable == 'cornice': p.box(0, y, h - .1, w + .1, .5, 1.5, wall); p.box(0, y - .25, h + 1.2, w + .3, 1.1, .45, 'chalk'); p.box(0, y - .2, h + .2, w, .5, .2, 'chalk')
    else:
        slim = 2.9 if gable == 'neck' else 3.4; p.box(0, y, h - .1, slim, .5, rise + .7, wall); p.box(0, y, h + rise + .6, slim + .3, .65, .25, 'chalk'); p.prism(0, y, h + rise + .85, slim + .2, .6, .8, 'chalk')
        n = 5 # the scrolls beside the neck
        for s in (-1, 1): q = [(s * slim / 2, h), *[(s * (slim / 2 + (w / 2 - slim / 2) * (1 - math.sin(a * pi / 2 / n))), h + rise * (.78 if gable == 'bell' else .62) * (1 - math.cos(a * pi / 2 / n))) for a in range(n + 1)]]; m = 'chalk' if gable == 'neck' else wall; p._add([(x, y - .25, z) for x, z in q] + [(x, y + .2, z) for x, z in q], [tuple(range(len(q)))[::s], tuple(range(len(q), 2 * len(q)))[::-s]] + [(i, (i + 1) % len(q), (i + 1) % len(q) + len(q), i + len(q)) for i in range(len(q))], m)
    floors = int(h / 2.9)
    for f in range(floors):
        for x in (-2.5, 0, 2.5):
            z = .95 + f * 2.95
            if f == 0 and x == 0: p.box(0, y - .06, 0, 1.3, .16, 2.9, 'chalk'); p.box(0, y - .13, .25, 1.0, .1, 2.1, 'doorG'); p.box(0, y - .5, 0, 1.9, .9, .28, 'stone'); continue
            panes(p, x, y, z, 1.25, 1.95 - .15 * f, r.random() < .25)
    panes(p, 0, y - .22, h + .8, 1.1, 1.6); p.box(0, y - .7, h + 3.1, .18, 1.5, .18, 'deck') # the beam for hoisting furniture
    for f in range(floors): [panes_back(p, x, -y - .1, .95 + f * 2.95) for x in (-2.2, 2.2)]
    return p


def panes_back(p, x, y, z): p.box(x, y + .05, z, 1.5, .1, 1.9, 'chalk'); p.box(x, y + .1, z + .12, 1.25, .08, 1.65, 'glass')


def church():
    """Nave along y with the tower in front. 3 x 8 cells."""
    p = Part(); p.box(0, 4.4, 0, 9.4, 22, 7.2, 'brickR'); p.prism(0, 4.4, 7.2, 9.4, 22, 7.6, 'brickR'); roof(p, 9.9, 22, 7.2, 8, 'panD', .2); p.cyl(0, 15.4, 0, 4.4, 7.2, 'brickR', n=8); p.cyl(0, 15.4, 7.2, 4.8, 6, 'panD', .2, 8)
    for s in (-1, 1):
        for i in range(4): y = -2.6 + i * 4.8; p.box(s * 4.72, y, 1.9, .16, 1.7, 3.9, 'glass'); p.box(s * 4.74, y, 1.9, .2, .16, 3.9, 'chalk'); p.box(s * 5.1, y + 2.4, 0, .9, .8, 5.4, 'brickB')
    y = -10.4; p.box(0, y, 0, 7, 7, 20, 'brickR'); [p.box(0, y, z, 7.3, 7.3, .4, 'chalk') for z in (6.6, 13.2, 19.8)]; p.box(0, y - 3.5, 0, 2.2, .2, 3.8, 'doorG'); p.cyl(0, y - 3.45, 9.9, 1.25, .2, 'chalk', n=12, M=Matrix.Rotation(pi / 2, 4, 'X'))
    for x, z_, w, d in ((0, y - 3.52, 1.5, .1), (0, y + 3.52, 1.5, .1), (-3.52, y, .1, 1.5), (3.52, y, .1, 1.5)): p.box(x, z_, 14.6, w, d, 3.8, 'dark')
    p.cyl(0, y, 20.2, 3.1, 4.2, 'chalk', 2.8, 8); [p.box(math.cos(a) * 2.75, y + math.sin(a) * 2.75, 20.8, .9, .9, 2.8, 'dark', a) for a in [i * pi / 2 + pi / 8 for i in range(4)]]; p.cyl(0, y, 24.4, 3.5, 2.2, 'leaded', 2.1, 8); p.cyl(0, y, 26.6, 2.0, 2.2, 'leaded', 1.7, 8); p.cyl(0, y, 28.8, 2.3, 11, 'leaded', .08, 8); p.rod((0, y, 39.6), (0, y, 42), .09, 'hazard'); p.box(0, y, 41, .1, 1.3, .12, 'hazard'); return p


def mill():
    """A smock mill. Its sails turn with the clock that the scene gives it."""
    p = Part(); p.cyl(0, 0, 0, 5.2, 4.6, 'brickB', 4.7, 8); p.cyl(0, 0, 4.6, 6.3, .22, 'deck', 6.3, 8); c = [(6.1 * math.cos(i * pi / 4), 6.1 * math.sin(i * pi / 4)) for i in range(9)]; p.rail(c, 4.8, 'rails', 1)
    for i in range(8): a = i * pi / 4; p.rod((4.8 * math.cos(a), 4.8 * math.sin(a), 2.6), (6.0 * math.cos(a), 6.0 * math.sin(a), 4.6), .15, 'deck')
    p.cyl(0, 0, 4.8, 4.3, 10.4, 'reed', 2.5, 8); p.cyl(0, 0, 15.2, 2.75, .4, 'chalk', 2.75, 8); p.ball(0, .2, 15.5, 2.8, 'reed', 12, 6, .85); hub = (0, -3.5, 16.6); p.rod((0, .5, 16.2), hub, .4, 'deck'); p.rod((0, 2, 16.6), (0, 7.4, 5), .18, 'rails'); [p.rod((s * 2.2, 2, 15.4), (0, 6.6, 6.6), .12, 'rails') for s in (-1, 1)]
    for a in (0, pi): p.box(math.cos(a) * 0, -4.85 if a == 0 else 4.85, 0, 1.5, .3, 2.5, 'doorG')
    [p.box(0, -3.55 + .5 * k, 7 + k * 3, 1, .3, 1.3, 'chalk') for k in range(3)]
    with moving(p, WIND, hub, 9):
        p.ball(*hub, .6, 'deck', 6, 4); L = 11.6
        for k in range(4):
            q = Part(); q.rod((0, 0, 0), (0, 0, L), .2, 'deck'); [q.box(.75, -.06, 1.9 + i * 1.35, 2.3, .07, .1, 'rails') for i in range(8)]; [q.box(x, -.06, 1.9, .09, .07, L - 1.9, 'rails') for x in (-.35, 1.9)]; q.box(.85, .02, 1.9, 1.9, .05, (L - 1.9) * .8, 'linen')
            M = Matrix.Translation(hub) @ Matrix.Rotation(k * pi / 2, 4, 'Y'); names = list(q.mi); o = len(p.v); p.v += [tuple(M @ Vector(v)) for v in q.v]
            for f, m in zip(q.f, q.m): p.f.append(tuple(i + o for i in f)); p.m.append(p.mi.setdefault(names[m], len(p.mi))); p.smooth.append(False); p.mv.append(p.move)
    return p


def bridge(span, road, portal=False):
    """Over water that runs along y: the road crosses along x, its deck flush with the banks. `portal`: the frames of a drawbridge."""
    p = Part(); L = span + 3; p.box(0, 0, -.45, L, road, .5, 'deck'); [p.box(s * (L / 2 - .5), 0, -2.6, 1, road + .6, 2.2, 'brickB') for s in (-1, 1)]; [p.box(0, s * road / 2, -.75, L, .5, .95, 'rails') for s in (-1, 1)]
    for s in (-1, 1): # railings: posts and two bars
        y = s * (road / 2); n = round(L / 2.4); [p.box(-L / 2 + L * i / n, y, .2, .16, .16, 1.05, 'rails') for i in range(n + 1)]; [p.box(0, y, z, L, .1, .12, 'rails') for z in (.7, 1.2)]
    if span > 10: [p.cyl(x, y, -3.2, .5, 2.8, 'deck') for x in (-span / 6, span / 6) for y in (-road * .36, 0, road * .36)]
    if portal:
        x = -span * .22
        for s in (-1, 1): p.box(x, s * (road / 2 + .1), .2, .6, .6, 8.4, 'rails', tx=.1, ty=.1); sweep(p, [(x - 5.2, s * (road / 2 - .5), 9.9), (x + 6.6, s * (road / 2 - .5), 9.1)], .34, .44, 'rails'); p.box(x + 6.4, s * (road / 2 - .5), .2, .12, .12, 9, 'dark'); p.rod((x, s * (road / 2), 4.6), (x + 3.2, s * (road / 2 - .4), 9.2), .12, 'rails')
        p.box(x, 0, 8.5, .6, road + 1, .7, 'rails'); p.box(x - 5, 0, 9.4, 1.4, road - .6, 1, 'rails'); p.box(x + 6.5, 0, 9, .3, road - .8, .3, 'rails')
    return p


def tree(kind, seed):
    """Elms along the streets, and willows with a cut head along the water. Built like the trees in game.py."""
    r = random.Random(seed); p = Part(); p.leaf = []
    if kind == 'elm': m, H, n, ls = 'leafE', 9.6, 120, .85; p.rod((0, 0, 0), (.1, .1, H * .5), .28, 'bark'); blobs = [(r.gauss(0, 1.1), r.gauss(0, 1.1), H * r.uniform(.5, .88), r.uniform(1.6, 2.3), .9) for _ in range(6)]
    else: m, H, n, ls = 'leafW', 4.2, 80, .6; p.rod((0, 0, 0), (0, 0, 2.2), .42, 'bark'); p.cyl(0, 0, 1.9, .55, .6, 'bark', .7, 6); blobs = [(math.cos(a) * .8, math.sin(a) * .8, 3.2 + r.random() * .4, 1.15, 1.15) for a in [i * 1.57 + r.random() for i in range(4)]]
    tot = sum(b[3] ** 2 for b in blobs)
    for x, y, z, R0, sz in blobs: p.ball(x, y, z, R0 * .82, m, 6, 4, sz); p.leaf.append((Vector((x, y, z)), R0))
    for x, y, z, R0, sz in blobs:
        for _ in range(int(n * R0 ** 2 / tot)):
            d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(.25, 1))).normalized(); c = Vector((x, y, z)) + Vector((d.x, d.y, d.z * sz)) * R0 * r.uniform(.8, 1.08); q = (d + Vector((r.gauss(0, .4), r.gauss(0, .4), r.gauss(.2, .4)))).normalized().to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(r.random() * 6.3, 3, 'Z'); s = ls * r.uniform(.7, 1.25)
            p._add([c + q @ Vector(v) for v in ((-s, -s * .5, 0), (s * .3, -s * .8, .08), (s, .1 * s, -.1), (-s * .2, s * .8, .06))], [(0, 1, 2, 3)], m)
    return p


def cow(low):
    p = Part(); p.box(0, 0, .75, .75, 1.95, .85, 'coat', tx=.1, ty=.08); p.box(0, .35, .8, .78, .65, .83, 'coatD', tx=.1); p.box(0, -.62, .85, .77, .4, .77, 'coatD', tx=.1); [p.box(x, y, 0, .18, .2, .85, 'coat') for x in (-.24, .24) for y in (-.72, .72)]
    p.box(0, -1.25, .15 if low else 1.15, .36, .7, .42, 'coatD', rx=.5 if low else 0); return p


def tulips(m):
    """Six metres of one bed."""
    r = random.Random(4); p = Part(); p.leaf = [(Vector((x, 0, .1)), .9) for x in (-2, 0, 2)]
    for i in range(34):
        x = -2.9 + 5.8 * (i % 17) / 16; y = -.35 if i < 17 else .35; s = .3; p._add([(x - s, y - .2, .1), (x + s, y - .2, .1), (x + s, y + .2, .42), (x - s, y + .2, .42)], [(0, 1, 2, 3)], 'leafT'); z = .45 + r.random() * .1; p._add([(x - .2, y - .2, z), (x + .2, y - .2, z), (x + .2, y + .2, z + .05), (x - .2, y + .2, z + .05)], [(0, 1, 2, 3)], m)
    return p


# ---------------------------------------------------------------- gas from the ground, in place of the oil of Italy
def gas_well(x=0, y=0, z=.25, p=None):
    """A wellhead with its valves, called a christmas tree."""
    p = p or Part(); tube(p, (x, y, z), (x, y, z + .5), .55, 'gun', n=10); tube(p, (x, y, z + .5), (x, y, z + 3.2), .22, 'pipeY', n=8)
    for h in (.9, 1.7, 2.5): turned(p, (x, y, z + h), UP, [(.42, 0), (.42, .16)], 'gun', 10, False)
    for s in (-1, 1): tube(p, (x, y, z + 1.45), (x + s * 1.1, y, z + 1.45), .15, 'pipeY', n=6); turned(p, (x + s * .75, y, z + 1.45), (s, 0, 0), [(.32, 0), (.32, .12)], 'gun', 8, False); hoop(p, (x + s * .55, y - .45, z + 1.45), (0, 1, 0), .3, .06, .06, 'valve', 10)
    hoop(p, (x, y - .5, z + 2.15), (0, 1, 0), .34, .06, .06, 'valve', 10); return p


def gas_source():
    """A drilled and closed well, before anybody builds on it. The oil seep of this map."""
    p = Part(); vol(p, 0, 0, 0, 11, 11, .2, 'gravelR', .8); vol(p, 0, 0, .2, 4.6, 4.6, .12, 'conc', .3); gas_well(0, 0, .3, p)
    for x, y in ((-5, -5), (5, -5), (5, 5), (-5, 5)): p.box(x, y, .2, .2, .2, 1.3, 'hazard')
    for a, b in (((-5, -5), (5, -5)), ((5, -5), (5, 5)), ((-5, 5), (-5, -5))): p.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1.3, abs(a[0] - b[0]) or .08, abs(a[1] - b[1]) or .08, .1, 'hazard')
    return p


def fracking_site():
    """Drilling mast, a row of pumps that press water and sand into the rock, and the tanks for both. 6 x 5 cells."""
    p = Part(); yard(p, 23.8, 19.6, 'gravelR'); X, Y = -6.6, 3.6
    vol(p, X, Y, .2, 7, 6.4, .3, 'conc', .3); vol(p, X, Y, .5, 6, 5.4, 2.5, 'cladD', .25); vol(p, X, Y, 3.0, 6.8, 6.2, .24, 'pipeY', .2, 2)
    at = lambda s, f, t: (X + s * (1.8 - 1.1 * t), Y + f * (1.4 - .85 * t), 3.2 + 15 * t)
    for s in (-1, 1):
        for f in (-1, 1): sweep(p, [at(s, f, 0), at(s, f, 1)], lambda t: .4 - .14 * t, lambda t: .4 - .14 * t, 'ceram', lambda q: V((0, 1, 0)))
        for i in range(8): a, b = i / 8, (i + 1) / 8; tube(p, at(s, -1, a), at(s, 1, b), .07, 'ceram', n=4); tube(p, at(s, 1, a), at(s, -1, a), .07, 'ceram', n=4)
    for i in range(1, 9): t = i / 8; tube(p, at(-1, 1, t), at(1, 1, t), .08, 'ceram', n=4); (tube(p, at(-1, -1, t), at(1, -1, t), .09, 'blue' if i in (5, 6) else 'ceram', n=4) if i > 2 else 0)
    vol(p, X, Y, 18.2, 2, 1.6, .7, 'cladD', .15, 2); p.box(X, Y, 18.9, .2, .2, .2, 'tail'); tube(p, (X, Y, 3.2), (X, Y, 18.2), .05, 'alloy', n=4)
    with moving(p, TURN, (X, Y, 3.25), 40): turned(p, (X, Y, 3.25), UP, [(.75, 0), (.75, .16)], 'gun', 10, False); [p.box(X + s * .5, Y, 3.4, .3, .2, .14, 'pipeY') for s in (-1, 1)]
    with moving(p, LIFT, (X, Y, 10), 0, 2.4, .01): vol(p, X, Y, 9.2, .95, .9, 1.6, 'pipeY', .12, 2); tube(p, (X, Y, 5.6), (X, Y, 9.2), .1, 'gun', n=6)
    # the well, and the pipe from the pumps to it
    vol(p, -1.2, 1.6, .2, 2.6, 2.6, .2, 'conc', .2, 2); gas_well(-1.2, 1.6, .4, p)
    for i in range(4): # pumps on trailers, side by side, their engines running
        x = 2.9 + i * 2.5; vol(p, x, 4.9, .55, 1.9, 7.4, .3, 'gun', .1, 2); vol(p, x, 6.6, .85, 1.8, 3.2, 1.7, 'blue' if i in (1, 2) else 'clad', .15, 2); vol(p, x, 2.9, .85, 1.5, 2.4, 1, 'cladD', .12, 2); [turned(p, (x + s * .95, y, .6), (s, 0, 0), [(.42, 0), (.42, .12)], 'rubber', 8, False) for s in (-1, 1) for y in (7.4, 6.3, 2.3)]
        with moving(p, LIFT, (x, 2.9, 1.9), i * 64, .22): vol(p, x, 2.6, 1.85, 1.1, .9, .4, 'pipeY', .08, 2)
        with moving(p, ROTOR, (x, 7.4, 2.62), i % 2): [p.box(x, 7.4, 2.6, *q, .05, 'alloy') for q in ((1.3, .18), (.18, 1.3))]
        tube(p, (x, .5, .7), (x, 1.9, 1.1), .14, 'pipeY', n=6)
    tube(p, (.1, .5, .7), (10.8, .5, .7), .26, 'pipeY', n=8); tube(p, (.1, .5, .7), (-.2, 1.5, 1.8), .2, 'pipeY', n=6)
    for i in range(3): silo(p, 2.2 + i * 3.6, -3.4, 1.45, 3.6) # sand
    for i in range(3): vol(p, -9.4 + i * 3.1, -5.2, .2, 2.5, 7.4, 2.5, ('ceram', 'clad', 'ceram')[i], .2, 3); p.box(-9.4 + i * 3.1, -5.2, 2.7, .7, .7, .12, 'gun'); p.box(-9.4 + i * 3.1, -8.94, 1, 1.6, .05, .5, 'blue') # water
    tube(p, (-9.4, -1.2, .6), (1.2, -1.2, .6), .16, 'gun', n=6); tube(p, (1.2, -1.2, .6), (1.2, .5, .7), .16, 'gun', n=6)
    vol(p, 6.4, -7.6, .2, 6.4, 2.4, 2.4, 'clad', .15, 2); p.box(5.2, -8.83, 1.1, 2.8, .05, .9, 'pane'); p.box(8.4, -8.83, .25, .9, .06, 1.9, 'cladD'); light(p, 1, 8.6, 5, 0, -1); return p


MODELS = {**{f'cottage{k}': (lambda k=k: cottage(k), 9) for k in range(3)}, **{f'townhouse{k}': (lambda k=k: townhouse(k), 9) for k in range(4)}, 'church': (church, 9), 'mill': (mill, 9),
          'bridgeNarrow': (lambda: bridge(8, 12), 9), 'bridgeMiddle': (lambda: bridge(8, 16), 9), 'bridgeDraw': (lambda: bridge(16, 12, True), 9), 'bridgeWide': (lambda: bridge(16, 16, True), 9), 'elm0': (lambda: tree('elm', 1), 9), 'elm1': (lambda: tree('elm', 2), 9), 'willow0': (lambda: tree('willow', 3), 9),
          'cow0': (lambda: cow(False), 9), 'cow1': (lambda: cow(True), 9), 'tulipsRed': (lambda: tulips('tulR'), 9), 'tulipsYellow': (lambda: tulips('tulY'), 9)}
