"""Shapes that buildings and units share: walls, glass, roofs, machines on them, robots.

x to the right, front towards -y, z up, in metres. The numbers of the motions are those in src/render/rig.ts.
"""
import math, random
from contextlib import contextmanager
from mathutils import Matrix, Vector, Vector as V
from kit import pi

WHEEL, STEERED, ROTOR, THIGH, SHIN, ARMS, RECOIL, TRACK, HEAP, ROUND = range(1, 11)
TURN, SLIDE, SWING, DOOR, TILT, NOD, LIFT, LEVEL, WIND = range(11, 20)
FOOT, TORSO, HEAD, LOOK, WHIP, CRANE, BOOM, FOREARM, CLAW, GATE = range(20, 30)
FOOTING, UPPER, LOWER, TOOL, TROLLEY, HOIST, TARGET, TRACKER, FLAG, AXLE, FLAP, BREAKER, BELT, YAW, FLAP_WING = range(30, 45)
UP = (0, 0, 1)
TAU = 2 * pi


@contextmanager
def moving(p, kind, pivot=(0, 0, 0), phase=0, reach=0., extra=0.):
    """phase: 0..255, meaning depends on the kind. reach and extra: metres, up to 2.55."""
    before, p.move = p.move, (kind, tuple(pivot), phase, reach, extra)
    yield
    p.move = before


def loft(p, rings, m, smooth=False, caps=(True, True), M=None):
    """Skin over rings of equally many points, listed counter-clockwise when seen from the last ring."""
    n = len(rings[0]); vs = [q for r in rings for q in r]
    p._add(vs, [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(rings) - 1) for i in range(n)], m, M, smooth)
    ends = ([tuple(range(n - 1, -1, -1))] if caps[0] else []) + ([tuple(range(len(vs) - n, len(vs)))] if caps[1] else [])
    if ends: p._add(vs, ends, m, M)


def block(p, x, y, z, w, d, h, m, c=.06, tx=0., ty=0., shift=0., M=None):
    """A box standing on z with cut edges at the corners and the top. tx, ty taper the top, shift slides it."""
    def ring(a, b, k, sy, at):
        return [(x + i, y + j + sy, at) for i, j in ((-a + k, -b), (a - k, -b), (a, -b + k), (a, b - k), (a - k, b), (-a + k, b), (-a, b - k), (-a, -b + k))]
    a, b, t = w / 2, d / 2, 1 - c / h
    loft(p, [ring(a, b, c, 0, z), ring(a - tx * t, b - ty * t, c, shift * t, z + h - c), ring(a - tx - c, b - ty - c, c * .6, shift, z + h)], m, M=M)


def plate(p, profile, x0, x1, m, c=.05):
    """A convex side view of (y, z) points drawn out from x0 to x1, with cut edges on both sides."""
    cy, cz = (sum(q[i] for q in profile) / len(profile) for i in (0, 1))
    def ring(x, k):
        out = []
        for y, z in profile:
            far = math.hypot(y - cy, z - cz) or 1; out.append((x, y - (y - cy) / far * k, z - (z - cz) / far * k))
        return out
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(profile, profile[1:] + profile[:1]))
    rings = [ring(x0, c), ring(x0 + c, 0), ring(x1 - c, 0), ring(x1, c)]
    loft(p, [r if area > 0 else r[::-1] for r in rings], m)


def tube(p, a, b, r0, m, r1=None, n=6, smooth=True, caps=(True, True)):
    turned(p, a, Vector(b) - Vector(a), [(r0, 0), (r0 if r1 is None else r1, (Vector(b) - Vector(a)).length)], m, n, smooth, caps)


def turned(p, at, axis, outline, m, n=12, smooth=True, caps=(True, True)):
    """A lathe: outline is (radius, distance along the axis)."""
    M = Matrix.Translation(Vector(at)) @ Vector(axis).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    loft(p, [[(r * math.cos(2 * pi * (i + .5) / n), r * math.sin(2 * pi * (i + .5) / n), t) for i in range(n)] for r, t in outline], m, smooth, caps, M)


def limb(p, a, b, w0, d0, w1, d1, m):
    """A flattened, tapered limb between two points: w across x, d along y."""
    a, b = Vector(a), Vector(b)
    ring = lambda c, w, d: [tuple(c + Vector((i * w / 2, j * d / 2, 0))) for i, j in ((-.6, -1), (.6, -1), (1, -.4), (1, .4), (.6, 1), (-.6, 1), (-1, .4), (-1, -.4))]
    loft(p, [ring(a, w0, d0), ring(b, w1, d1)] if b.z > a.z else [ring(b, w1, d1), ring(a, w0, d0)], m, True)


def sweep(p, pts, w, h, m, up=None, closed=False, smooth=False):
    """A beam with a square section along points. up: function of a point giving the direction of its height."""
    pts = [V(q) for q in pts]; n = len(pts); rings = []
    for k, q in enumerate(pts):
        a, b = (pts[(k - 1) % n], pts[(k + 1) % n]) if closed else (pts[max(0, k - 1)], pts[min(n - 1, k + 1)])
        t = (b - a).normalized(); u = V(up(q)) if up else V(UP)
        side = t.cross(u)
        if side.length < 1e-4: side = t.cross(V((1, .01, 0)))
        side.normalize(); u = side.cross(t); s = k / max(1, n - 1)
        ww, hh = (w(s) if callable(w) else w) / 2, (h(s) if callable(h) else h) / 2
        rings.append([tuple(q + side * i * ww + u * j * hh) for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1))])
    if closed: rings.append(rings[0])
    loft(p, rings, m, smooth, (not closed, not closed))


def hoop(p, c, axis, R, w, h, m, n=28, a0=0., a1=TAU, start=(1, 0, 0)):
    """A ring or part of one. w along the axis, h along the radius."""
    c, z = V(c), V(axis).normalized(); x = V(start) - z * V(start).dot(z)
    x = x.normalized() if x.length > .1 else z.orthogonal().normalized(); y = z.cross(x); whole = abs(a1 - a0 - TAU) < 1e-6
    k_ = n if whole else n + 1; pts = [c + (x * math.cos(a0 + (a1 - a0) * k / n) + y * math.sin(a0 + (a1 - a0) * k / n)) * R for k in range(k_)]
    sweep(p, pts, w, h, m, lambda q: q - c, whole)


def disc(p, x, y, z, rx, ry, h, m, n=32, cut=.08):
    ring = lambda k, at: [(x + (rx - k) * math.cos(TAU * i / n), y + (ry - k) * math.sin(TAU * i / n), at) for i in range(n)]
    loft(p, [ring(0, z), ring(0, z + h - cut), ring(cut, z + h)], m)


def orb(p, c, r, m, sz=1., n=20, k=10, a=0., b=pi):
    """A ball or a slice of one between two angles from the top."""
    turned(p, (c[0], c[1], c[2]), UP, [(max(.01, r * math.sin(b + (a - b) * i / k)), r * sz * math.cos(b + (a - b) * i / k)) for i in range(k + 1)], m, n)


def blades(p, c, r, way=0, n=5, m='alloy'):
    with moving(p, ROTOR, c, way):
        turned(p, (c[0], c[1], c[2] - .06), UP, [(r * .16, 0), (r * .14, .12), (.02, .2)], 'gun', 8)
        for k in range(n):
            M = Matrix.Translation(V(c)) @ Matrix.Rotation(k * TAU / n, 4, 'Z') @ Matrix.Rotation(.3 if way else -.3, 4, 'X')
            p._add([(r * .12, -r * .05, 0), (r * .5, -r * .16, 0), (r * .95, -r * .04, 0), (r * .95, r * .06, 0), (r * .5, r * .1, 0), (r * .12, r * .06, 0)], [(0, 1, 2, 3, 4, 5)], m, M)


def rr(w, d, r, z, x=0, y=0, n=4):
    """Rectangle with round corners."""
    r = min(r, w / 2 - .01, d / 2 - .01); return [(x + sx * (w / 2 - r) + r * math.cos(a0 + pi / 2 * k / n), y + sy * (d / 2 - r) + r * math.sin(a0 + pi / 2 * k / n), z) for sx, sy, a0 in ((1, -1, -pi / 2), (1, 1, 0), (-1, 1, pi / 2), (-1, -1, pi)) for k in range(n + 1)]


def vol(p, x, y, z, w, d, h, m, r=.4, n=4, cut=0.): loft(p, [rr(w, d, r, z, x, y, n), rr(w, d, r, z + h - cut, x, y, n)] + ([rr(w - 2 * cut, d - 2 * cut, max(.05, r - cut), z + h, x, y, n)] if cut else []), m)


# ---------------------------------------------------------------- parts of buildings
def yard(p, w, d, m='asphalt', edge='kerb'):
    vol(p, 0, 0, 0, w, d, .16, edge, .6); vol(p, 0, 0, .16, w - .7, d - .7, .05, m, .4)


def glazed(p, x, y, z, w, d, h, r=.4, step=1.2, fin='alloy', deep=.1, sides='fblr'):
    """A glass storey with thin upright fins in front of it."""
    vol(p, x, y, z, w, d, h, 'pane', r)
    for s, c in ((-1, 'f'), (1, 'b')):
        if c in sides:
            k = max(1, round((w - 2 * r) / step)); [p.box(x - w / 2 + r + (w - 2 * r) * i / k, y + s * (d / 2 + deep / 2), z, .07, deep, h, fin) for i in range(k + 1)]
    for s, c in ((-1, 'l'), (1, 'r')):
        if c in sides:
            k = max(1, round((d - 2 * r) / step)); [p.box(x + s * (w / 2 + deep / 2), y - d / 2 + r + (d - 2 * r) * i / k, z, deep, .07, h, fin) for i in range(k + 1)]


def ribbon(p, x, y, z, w, d, h, r=.4, m='pane'):
    """A band of windows that runs all the way round, set flush into the wall."""
    loft(p, [rr(w + .04, d + .04, r + .02, z, x, y), rr(w + .04, d + .04, r + .02, z + h, x, y)], m, caps=(False, False))


def ballast(p, x, y, z, w, d, m='gravelR'):
    """Gravel on a flat roof, held by a metal edge, with a walkway of slabs across it."""
    p.box(x, y, z, w, d, .05, 'alloy'); p.box(x, y, z + .05, w - .16, d - .16, .02, m); n = max(2, round(w / .95)); [p.box(x - w / 2 + w * (i + .5) / n, y - d * .18, z + .07, w / n * .82, .75, .05, 'conc') for i in range(n)]


def green(p, x, y, z, w, d, seed=1):
    """A planted roof: low sedum in a metal frame, with grasses and a few bushes that sway in the wind."""
    r = random.Random(seed); p.box(x, y, z, w, d, .24, 'alloy'); p.box(x, y, z + .2, w - .2, d - .2, .08, 'sedum'); p.sway = z + .28
    for i in range(round(w * d * 1.5)):
        a, b, high = x + r.uniform(-.5, .5) * (w - .7), y + r.uniform(-.5, .5) * (d - .7), r.uniform(.35, .85); p.leaf.append((Vector((a, b, z + .1)), high))
        for k in range(4): # four broad blades that lean outwards
            q = r.uniform(0, TAU); c, t = math.cos(q), math.sin(q); f = r.uniform(.16, .3); e = r.uniform(.2, .5) * high
            p._add([(a - t * f * .5, b + c * f * .5, z + .26), (a + t * f * .5, b - c * f * .5, z + .26), (a + c * e + t * f * .6, b + t * e - c * f * .6, z + .26 + high * .7), (a + c * e * 1.7, b + t * e * 1.7, z + .26 + high)], [(0, 1, 2, 3)], r.choice(('leafA', 'leafA', 'leafO', 'dry')))
    for i in range(round(w * d / 9)): # bushes
        a, b, R = x + r.uniform(-.5, .5) * (w - 1.8), y + r.uniform(-.5, .5) * (d - 1.8), r.uniform(.45, .75); c = Vector((a, b, z + .28 + R * .7)); p.leaf.append((c, R)); m = r.choice(('leafA', 'leafP', 'leafA')); flower = r.choice(('lav', 'dry', m)); f = R * .36
        for k in range(26):
            v = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(.35, .9))).normalized(); o = c + v * R * r.uniform(.6, 1); o.z = max(o.z, z + .3); M = (v + Vector((r.gauss(0, .4), r.gauss(0, .4), .3))).normalized().to_track_quat('Z', 'Y').to_matrix()
            g = f if k % 4 or flower != 'lav' else f * .5 # blossoms are smaller than leaves
            p._add([o + M @ Vector(q) * (g / f) for q in ((-f, -f * .6, 0), (f * .5, -f, .05), (f, f * .3, -.05), (-f * .3, f, .04))], [(0, 1, 2, 3)], m if k % 4 else flower)


def whirl(p, x, y, z, r=.42, phase=20):
    """A round ventilator with curved blades that turns while there is power."""
    tube(p, (x, y, z), (x, y, z + r), r * .62, 'gun', n=10)
    with moving(p, TURN, (x, y, z), phase):
        turned(p, (x, y, z + r), UP, [(r * .7, 0), (r * .98, r * .4), (r * .98, r * .9), (r * .55, r * 1.35), (.03, r * 1.45)], 'alloy', 12, False)
        for k in range(8): a = TAU * k / 8; p.box(x + math.cos(a) * r * .98, y + math.sin(a) * r * .98, z + r * 1.3, r * .3, r * .1, r * .72, 'dark' if k % 4 else 'clad', a + .7)


def lantern(p, x, y, z, w, d, h=.75, step=1.3):
    """A raised skylight along y: glass on its long sides, so light falls in from above without looking like a solar panel."""
    vol(p, x, y, z, w, d, .14, 'gun', .08, 2); vol(p, x, y, z + .14, w - .2, d - .2, h, 'pane', .06, 2); n = max(1, round(d / step))
    for s in (-1, 1): [p.box(x + s * (w / 2 - .08), y - d / 2 + .12 + (d - .24) * i / n, z + .14, .07, .08, h, 'alloy') for i in range(n + 1)]
    ridge = z + .14 + h; loft(p, [[(x - w / 2 - .12, y - d / 2 - .08, ridge), (x + w / 2 + .12, y - d / 2 - .08, ridge), (x + w / 2 + .12, y + d / 2 + .08, ridge), (x - w / 2 - .12, y + d / 2 + .08, ridge)], [(x - .12, y - d / 2 - .08, ridge + w * .16), (x + .12, y - d / 2 - .08, ridge + w * .16), (x + .12, y + d / 2 + .08, ridge + w * .16), (x - .12, y + d / 2 + .08, ridge + w * .16)]], 'clad')


def duct(p, x0, y0, x1, y1, z, w=.6):
    """A square air duct on short feet, with a flange every two metres."""
    L = math.dist((x0, y0), (x1, y1)); n = max(1, round(L / 2)); along = abs(x1 - x0) > abs(y1 - y0); a, b = (L, w) if along else (w, L); p.box((x0 + x1) / 2, (y0 + y1) / 2, z + .18, a, b, w * .7, 'alloy')
    for i in range(n + 1): x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n; p.box(x, y, z, *((.09, w + .1) if along else (w + .1, .09)), .22 + w * .7, 'gun')


def hatch(p, x, y, z): vol(p, x, y, z, 1.1, 1.1, .28, 'gun', .08, 2); vol(p, x, y, z + .28, 1.2, 1.2, .1, 'clad', .1, 2); p.box(x, y - .5, z + .38, .3, .07, .07, 'pipeY')


def vent(p, x, y, z, h=.9, r=.2): turned(p, (x, y, z), UP, [(r, 0), (r, h), (r * 1.7, h), (r * 1.7, h + .12), (r * .3, h + .28)], 'alloy', 10, False)


def dish(p, x, y, z, r=.8): tube(p, (x, y, z), (x, y, z + r), .07, 'gun', n=6); turned(p, (x, y, z + r), (.35, -.75, .6), [(r * .12, 0), (r * .7, r * .16), (r, r * .42), (r * .95, r * .42), (r * .6, r * .2), (.02, r * .1)], 'ceram', 14)


def roof(p, x, y, z, w, d, r=.6, t=.28, m='clad', team=True):
    """A thin roof slab with a line in the colour of its owner."""
    vol(p, x, y, z, w, d, t, m, r, cut=.05)
    if team: loft(p, [rr(w + .03, d + .03, r, z + .07, x, y), rr(w + .03, d + .03, r, z + .07 + t * .42, x, y)], 'blue', caps=(False, False))
    return z + t


def fan(p, x, y, z, r, way=0): turned(p, (x, y, z), UP, [(r * 1.12, 0), (r * 1.12, .2), (r, .2), (r, .03)], 'gun', 14, False, (False, False)); disc(p, x, y, z, r, r, .03, 'dark', 12, .01); blades(p, (x, y, z + .13), r * .93, way)


def chiller(p, x, y, z, n=2, along=True, r=.5):
    L, W = n * r * 2.4 + .1, r * 2.6; w, d = (L, W) if along else (W, L); vol(p, x, y, z, w, d, .7, 'clad', .12, 2); loft(p, [rr(w + .03, d + .03, .13, z + .14, x, y, 2), rr(w + .03, d + .03, .13, z + .5, x, y, 2)], 'gun', caps=(False, False))
    for i in range(n): o = (i - (n - 1) / 2) * r * 2.4; fan(p, x + (o if along else 0), y + (0 if along else o), z + .7, r, i % 2)


def door(p, x, y, z, w, h, side=-1, lit=True):
    p.box(x, y, z, w + .24, .12, h + .12, 'gun'); p.box(x, y + side * .05, z, w, .08, h, 'pane'); p.box(x, y + side * .08, z, .05, .08, h, 'alloy')
    if lit: p.box(x, y + side * .1, z + h + .02, w, .08, .07, 'lit')


def light(p, x, y, h=3.6, dx=0, dy=-1): tube(p, (x, y, .2), (x, y, h), .05, 'gun', n=5); p.box(x + dx * .35, y + dy * .35, h, .1 + abs(dx) * .8, .1 + abs(dy) * .8, .06, 'gun'); p.box(x + dx * .45, y + dy * .45, h - .02, .07 + abs(dx) * .5, .07 + abs(dy) * .5, .03, 'lit')


def screen(p, x0, y0, x1, y1, h=1.5, step=1.3):
    """A security fence of slim upright bars."""
    L = math.dist((x0, y0), (x1, y1)); n = max(1, round(L / step)); rz = math.atan2(y1 - y0, x1 - x0)
    for i in range(n + 1): t = i / n; p.box(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, .16, .07, .07, h, 'gun', rz)
    for z in (.4, h * .72, h + .08): p.box((x0 + x1) / 2, (y0 + y1) / 2, z, L, .035, .05, 'gun', rz)


def silo(p, x, y, r, h, m='ceram', team=True, n=20):
    turned(p, (x, y, .2), UP, [(r, 0), (r, h), (r * .94, h + r * .1), (.02, h + r * .22)], m, n)
    if team: turned(p, (x, y, .2 + h * .8), UP, [(r * 1.012, 0), (r * 1.012, h * .08)], 'blue', n, True, (False, False))
    turned(p, (x, y, .16), UP, [(r * 1.08, 0), (r * 1.08, .16)], 'kerb', n, False)


def jointed(p, x, y, z, yaw, upper, fore):
    """Motions of an arm with a turning foot, two joints and a tool, as `part(kind)`. Build it with the upper arm standing
    straight up from (x, y, z) and the forearm level to the front. Both lengths in whole decimetres, up to 25.5 m."""
    return lambda kind: moving(p, kind, (x, y, z), round(yaw / TAU * 256) % 256, upper / 10, fore / 10)


def arm(p, x, y, z, yaw=0., s=1., tool='gun'):
    """An assembly robot. It goes from one job to the next while its building is busy, and rests folded otherwise."""
    h, u, f = z + .8 * s, round(1.5 * s, 1), round(1.7 * s, 1); part = jointed(p, x, y, h, yaw, u, f)
    turned(p, (x, y, z), UP, [(.5 * s, 0), (.5 * s, .2 * s), (.36 * s, .3 * s), (.34 * s, .5 * s)], 'gun', 12, False)
    with part(FOOTING): turned(p, (x, y, z + .5 * s), UP, [(.36 * s, 0), (.36 * s, .16 * s)], 'pipeY', 10, False); turned(p, (x - .3 * s, y, h), (1, 0, 0), [(.3 * s, 0), (.3 * s, .6 * s)], 'pipeY', 10, False)
    with part(UPPER): tube(p, (x, y, h), (x, y, h + u), .22 * s, 'pipeY', .17 * s, 8); turned(p, (x - .24 * s, y, h + u), (1, 0, 0), [(.23 * s, 0), (.23 * s, .48 * s)], 'gun', 10, False)
    with part(LOWER): tube(p, (x, y + .3 * s, h + u), (x, y - f, h + u), .17 * s, 'pipeY', .11 * s, 8); orb(p, (x, y - f, h + u), .15 * s, 'gun', n=8, k=5)
    with part(TOOL): tube(p, (x, y - f, h + u), (x, y - f, h + u - .35 * s), .09 * s, 'gun', n=6); tube(p, (x, y - f, h + u - .35 * s), (x, y - f, h + u - .75 * s), .06 * s, tool, .02 * s, 6)


def flag(p, x, y, z, w, h, way=1, n=6):
    """A cloth in the colour of the player that waves in the wind. It hangs on a pole at x."""
    with moving(p, FLAG, (x, y, z)):
        for k in range(n):
            a, b = x + way * w * k / n, x + way * w * (k + 1) / n; p._add([(a, y, z), (b, y, z), (b, y, z + h), (a, y, z + h)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'blue')


def cabinet(p, x, y, z=.2, w=1., d=.6, h=1.3): vol(p, x, y, z, w, d, h, 'clad', .08, 2); p.box(x, y - d / 2 - .02, z + h * .3, w * .7, .03, h * .3, 'gun'); p.box(x, y - d / 2 - .03, z + h * .78, w * .5, .03, .06, 'level')


def gauge(p, x, y, z, w, h, side=-1):
    """How full the store is. The shader draws the bar as high as the charge."""
    p.box(x, y, z - .06, w + .12, .08, h + .12, 'dark')
    with moving(p, LEVEL, (x, y, z)): p.box(x, y + side * .06, z, w, .06, h, 'level')


def pipe(p, pts, r, m, n=8):
    for a, b in zip(pts, pts[1:]): tube(p, a, b, r, m, n=n)
    for q in pts[1:-1]: turned(p, (q[0], q[1], q[2] - r * 1.15), UP, [(r * .5, 0), (r * 1.15, r * .6), (r * 1.15, r * 1.7), (r * .5, r * 2.3)], m, n)


def sym(half, z, k=1., dy=0.): return [(x * k, y * k + dy, z) for x, y in half + [(-x, y) for x, y in half[::-1]]]


def optic(p, x, y, z, s=1.): turned(p, (x, y, z), UP, [(.24 * s, 0), (.24 * s, .1 * s)], 'gun', 12, False); vol(p, x, y, z + .1 * s, .44 * s, .4 * s, .34 * s, 'gun', .1 * s, 2); p.box(x, y - .21 * s, z + .17 * s, .28 * s, .03, .18 * s, 'lens')


def canister(p, x, y, z, m='milD', w=.2, d=.38, h=.46):
    block(p, x, y, z, w, d, h, m, .04); p.box(x, y, z + h, w * .3, d * .55, .04, 'gun'); p.box(x, y - d * .5, z + h * .15, w * .5, .015, h * .6, 'gun')

def reel(p, x, y, z, r=.6, w=.7, m='dark', flange='sandD'):
    for s in (-1, 1): turned(p, (x + s * w / 2, y, z), (s, 0, 0), [(r, 0), (r, .06), (r * .3, .06), (r * .3, .12)], flange, 18, False)
    turned(p, (x - w / 2, y, z), (1, 0, 0), [(r * .78, 0), (r * .78, w)], m, 16)
    [turned(p, (x - w / 2 + w * (i + .5) / 6 - .03, y, z), (1, 0, 0), [(r * .8, 0), (r * .82, .03), (r * .8, .06)], 'gun', 16, True, (False, False)) for i in range(6)]
