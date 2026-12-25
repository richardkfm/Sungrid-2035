"""The units of the game: x to the right, front towards -y, z up, in metres before the scale in game.py.

Parts that move carry a motion (see `Motion` in src/render/rig.ts). Everything added inside
`with moving(p, ...)` gets it. The shader turns the part around its pivot, so a unit stays one draw call.
"""
import math, random
from contextlib import contextmanager
from mathutils import Matrix, Vector
from kit import Part, pi

WHEEL, STEERED, ROTOR, THIGH, SHIN, ARMS, RECOIL, TRACK, HEAP, ROUND = range(1, 11) # 11 to 18 are in buildings.py


@contextmanager
def moving(p, kind, pivot=(0, 0, 0), phase=0, reach=0.):
    """phase: 0..255, meaning depends on the kind. reach: metres, up to 2.55."""
    before, p.move = p.move, (kind, tuple(pivot), phase, reach)
    yield
    p.move = before


# ---------------------------------------------------------------- shapes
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


def wheel(p, side, x, y, r, width, steered=False, hub='grey', tyre='rubber', n=14):
    """x is the middle of the tyre."""
    out = side
    with moving(p, STEERED if steered else WHEEL, (x, y, r), 0, r):
        a = (x - out * width / 2, y, r); ax = (out, 0, 0); w = width
        turned(p, a, ax, [(r * .8, 0), (r * .97, w * .1), (r, w * .3), (r, w * .7), (r * .97, w * .9), (r * .66, w)], tyre, n, True, (True, False))
        turned(p, a, ax, [(r * .66, w), (r * .56, w * .8), (r * .3, w * .84), (r * .22, w * 1.04)], hub, n // 2, False, (False, True))
        for i in range(4): # tread blocks, so that the turning shows
            q = 2 * pi * i / 4; c, s = math.cos(q), math.sin(q); p.box(x + out * w * .47, y + c * r * .43, r + s * r * .43, .05, r * .2, r * .2, 'dark')


def hull_of(circles, n=14):
    """Convex outline around circles in (y, z), as a closed loop."""
    pts = sorted({(round(y + r * math.cos(2 * pi * i / n), 4), round(z + r * math.sin(2 * pi * i / n), 4)) for y, z, r in circles for i in range(n)})
    def half(points):
        out = []
        for q in points:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (q[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (q[0] - out[-2][0]) <= 0: out.pop()
            out.append(q)
        return out[:-1]
    return half(pts) + half(pts[::-1])


def track(p, side, x0, x1, circles):
    """A closed track. The pivot holds how far along the loop each corner lies; the shader draws the links from it."""
    outer = hull_of([(y, z, r + .07) for y, z, r in circles]); inner = hull_of(circles); run = 0.
    cy, cz = (sum(q[i] for q in outer) / len(outer) for i in (0, 1))
    total = sum(math.dist(a, b) for a, b in zip(outer, outer[1:] + outer[:1])); links = round(total / .24) * .24 / total
    for a, b in zip(outer, outer[1:] + outer[:1]):
        long = math.dist(a, b) * links
        ia, ib = (min(inner, key=lambda q: math.dist(q, e)) for e in (a, b))
        at = ((a, run), (ia, run), (b, run + long), (ib, run + long))
        along = lambda v, at=at: (min(at, key=lambda q: math.dist(q[0], v[1:3]))[1], 0, 0)
        p.move = (TRACK, along, 0 if side < 0 else 1, 0.)
        p._add([(x0, *a), (x1, *a), (x1, *b), (x0, *b)], [(0, 1, 2, 3)], 'track')
        for x, flip in ((x0, False), (x1, True)):
            f = (0, 1, 2, 3) if flip else (3, 2, 1, 0); p._add([(x, *a), (x, *b), (x, *ib), (x, *ia)], [f], 'track')
        run += long
    p.move = None


# ---------------------------------------------------------------- tank
def tank_hull():
    p = Part(); wheels = [(-2.35 + i * .93, .4, .36) for i in range(6)]; front, back = (-3.12, .72, .3), (3.1, .7, .32)
    for s in (-1, 1):
        x0, x1 = sorted((s * 1.18, s * 1.82)); track(p, s, x0, x1, wheels + [front, back])
        for y, z, r in wheels + [front, back]:
            with moving(p, WHEEL, (s * 1.5, y, z), int(s > 0), r): # 1: driven by the right track
                a = (s * 1.3, y, z); w = .46
                turned(p, a, (s, 0, 0), [(r, 0), (r, w * .8), (r * .66, w), (r * .4, w * .7), (r * .24, w * 1.05)], 'camoB' if r > .33 else 'steel', 10, False, (False, True))
                for i in range(3): q = 2 * pi * i / 3; p.box(s * 1.66, y + .22 * math.cos(q), z + .22 * math.sin(q) - .05, .12, .08, .1, 'dark')
        # skirts: separate armour plates, the rear ones shorter so the running gear shows
        for i in range(5):
            y = -2.55 + i * 1.12; low = .62 if i < 3 else .82; x0, x1 = sorted((s * 1.84, s * 1.97))
            plate(p, [(y - .53, low), (y + .53, low), (y + .53, 1.34), (y - .53, 1.34)], x0, x1, 'blue' if i == 1 else 'camoB', .035)
        block(p, s * 1.52, .1, 1.3, .86, 6.5, .16, 'camoB', .05) # fender
        block(p, s * 1.5, 1.9, 1.46, .62, 1.7, .34, 'grey', .05); block(p, s * 1.5, -.1, 1.46, .5, .95, .24, 'canvas', .06) # battery packs, stowage
        p.box(s * 1.5, 1.9, 1.8, .4, 1.4, .02, 'pv')
        block(p, s * 1.35, -3.32, 1.12, .34, .22, .22, 'dark', .04); p.box(s * 1.35, -3.44, 1.17, .24, .05, .12, 'lampC') # headlights
        p.box(s * 1.5, 3.42, 1.1, .26, .06, .12, 'tail'); tube(p, (s * .7, -3.3, .92), (s * .7, -3.55, .92), .08, 'dark', n=6)
    plate(p, [(-3.35, .62), (-2.9, .42), (3.0, .42), (3.4, .75), (3.4, 1.42), (-2.1, 1.42), (-3.5, .95)], -1.16, 1.16, 'camoB', .05)
    plate(p, [(-3.42, 1.02), (3.36, 1.02), (3.36, 1.44), (-1.95, 1.52)], -1.14, 1.14, 'camoB', .05) # glacis
    for i in range(6): p.box(0, 1.62 + i * .27, 1.44, 1.7, .13, .09, 'dark', rx=.35) # engine deck
    block(p, 0, -1.72, 1.45, .62, .5, .09, 'camoB', .04); p.box(0, -2.0, 1.36, .5, .1, .12, 'glass', rx=-.5) # driver
    turned(p, (0, .15, 1.44), (0, 0, 1), [(1.22, 0), (1.22, .1)], 'dark', 16) # turret ring
    for s in (-1, 1): tube(p, (s * .95, 3.4, 1.05), (s * .95, 3.62, 1.05), .13, 'dark', n=8)
    for i in range(3): p.box(-.55 + i * .3, -2.55, 1.18, .25, .5, .07, 'rubber', rx=.33) # spare links
    p.rod((-1.0, -2.2, 1.45), (-1.0, .6, 1.52), .035, 'steel'); return p


def tank_gun():
    p = Part(); half = [(.42, -1.72), (1.0, -1.35), (1.34, -.35), (1.3, 1.1), (1.0, 1.75)]
    ring = lambda k, z, dy=0.: [(x * k, y * k + dy, z) for x, y in half + [(-x, y) for x, y in half[::-1]]]
    loft(p, [ring(.84, 0), ring(1, .24), ring(.97, .5), ring(.74, .8, .1)], 'camoB')
    for s in (-1, 1):
        # cheek armour, launchers for smoke, sensors on the corners
        loft(p, [[(s * a, b, z) for a, b in (((.5, -1.92), (1.14, -1.44), (1.42, -.5), (1.2, -.45), (.95, -1.2), (.5, -1.5))[::s])] for z in (.14, .56)], 'blue')
        for i in range(3): tube(p, (s * (1.14 + i * .05), .25 + i * .24, .5), (s * (1.42 + i * .05), .1 + i * .24, .72), .065, 'dark', n=6)
        block(p, s * .98, 1.15, .62, .26, .3, .2, 'dark', .04); p.box(s * 1.33, .55, .2, .05, 1.05, .22, 'blue')
    with moving(p, RECOIL, (0, 0, 0), 0, .55):
        tube(p, (0, -1.5, .4), (0, -4.1, .46), .125, 'camoB', .115, 10); tube(p, (0, -4.1, .46), (0, -5.75, .5), .09, 'dark', .085, 8)
        turned(p, (0, -3.15, .44), (0, -1, .02), [(.12, 0), (.19, .1), (.19, .6), (.12, .7)], 'camoB', 10) # bore evacuator
        turned(p, (0, -5.6, .5), (0, -1, .02), [(.1, 0), (.17, .04), (.17, .2), (.11, .24), (.11, .32), (.17, .36), (.17, .5), (.13, .54)], 'dark', 8, False)
    block(p, 0, -1.72, .14, .86, .55, .52, 'camoB', .1, .08, .1)
    block(p, .58, -.55, .74, .42, .5, .32, 'dark', .05); p.box(.58, -.82, .84, .28, .04, .15, 'lens') # gunner's sight
    turned(p, (-.45, .1, .74), (0, 0, 1), [(.4, 0), (.4, .13), (.3, .17)], 'camoB', 10, False); turned(p, (-.45, .1, .9), (0, 0, 1), [(.27, 0), (.24, .05)], 'dark', 8)
    # remote weapon station
    turned(p, (.42, .55, .78), (0, 0, 1), [(.2, 0), (.15, .2)], 'dark', 8); block(p, .42, .5, .97, .26, .5, .22, 'grey', .04); tube(p, (.42, .3, 1.1), (.42, -.7, 1.13), .035, 'dark', n=5); block(p, .62, .5, 1.0, .14, .3, .2, 'camoB', .03)
    p.box(0, 1.08, .8, 1.3, .8, .03, 'blue') # recognition panel
    for i in range(2): p.box(0, 1.98 + i * .3, .18 + i * .02, 2.0, .035, .04, 'steel')
    for x in (-1, -.5, 0, .5, 1): p.rod((x, 1.62, .2), (x, 2.3, .2), .03, 'steel'); p.rod((x, 2.3, .2), (x, 2.3, .56), .03, 'steel')
    p.rod((-1, 2.3, .56), (1, 2.3, .56), .03, 'steel'); [block(p, x, 1.97, .23, .55, .5, .3, m, .08) for x, m in ((-.65, 'canvas'), (0, 'camoB'), (.62, 'canvas'))]
    for s in (-1, 1): p.rod((s * .85, 1.4, .7), (s * .95, 1.75, 2.5), .018, 'dark')
    return p


# ---------------------------------------------------------------- wheeled carrier
def carrier_hull():
    p = Part(); axles = (-2.62, -1.05, .85, 2.35)
    for i, y in enumerate(axles):
        for s in (-1, 1): wheel(p, s, s * 1.2, y, .62, .46, i < 2, 'camoB')
        tube(p, (-1, y, .62), (1, y, .62), .1, 'dark', n=6)
    plate(p, [(-3.2, .62), (3.3, .62), (3.62, 1.0), (3.62, 1.35), (-3.85, 1.35), (-3.7, 1.05)], -.92, .92, 'camoB', .06)
    # upper hull with sloping sides
    loft(p, [[(-1.42, -3.55, 1.3), (1.42, -3.55, 1.3), (1.42, 3.62, 1.3), (-1.42, 3.62, 1.3)], [(-1.42, -3.1, 1.62), (1.42, -3.1, 1.62), (1.42, 3.62, 1.62), (-1.42, 3.62, 1.62)], [(-1.08, -1.75, 2.3), (1.08, -1.75, 2.3), (1.1, 3.4, 2.3), (-1.1, 3.4, 2.3)], [(-1.0, -1.6, 2.36), (1.0, -1.6, 2.36), (1.02, 3.3, 2.36), (-1.02, 3.3, 2.36)]], 'camoB')
    loft(p, [[(-1.0, -3.84, 1.05), (1.0, -3.84, 1.05), (1.0, -3.2, 1.05), (-1.0, -3.2, 1.05)], [(-1.3, -3.62, 1.36), (1.3, -3.62, 1.36), (1.3, -3.2, 1.36), (-1.3, -3.2, 1.36)]], 'camoB')
    for s in (-1, 1):
        for a, b in ((-3.35, -.28), (.1, 3.1)): block(p, s * 1.34, (a + b) / 2, 1.3, .3, b - a, .09, 'dark', .03) # mudguards
        p.box(s * .5, -2.62, 1.78, .66, .06, .34, 'glass', rx=-1.05); block(p, s * .95, -3.52, 1.36, .3, .16, .2, 'dark', .03); p.box(s * .95, -3.62, 1.4, .22, .04, .12, 'lampC')
        for i, y in enumerate((-.55, .5, 1.55, 2.6)): # add-on armour along the sides
            M = Matrix.Translation((s * 1.31, y, 1.92)) @ Matrix.Rotation(s * -.46, 4, 'Y'); p._add([(a * .05, b * .48, c * .25) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)], 'blue' if i == 1 else 'camoB', M)
        block(p, s * .78, 2.75, 2.34, .5, .95, .3, 'canvas', .1); p.box(s * 1.05, 3.64, 1.5, .18, .05, .3, 'tail')
        p.rod((s * 1.44, -2.2, 1.7), (s * 1.62, -2.35, 1.95), .025, 'dark'); p.box(s * 1.64, -2.36, 1.9, .06, .16, .26, 'dark')
    block(p, 0, 3.6, .95, 1.25, .1, 1.2, 'camoB', .04); p.box(0, 3.67, 1.72, .5, .04, .2, 'glass'); p.box(.45, 3.68, 1.3, .08, .05, .3, 'steel')
    for x, y in ((-.55, -1.35), (.5, -1.35), (0, 2.1)): turned(p, (x, y, 2.33), (0, 0, 1), [(.32, 0), (.32, .07), (.25, .11)], 'camoB', 10, False)
    for i in range(4): p.box(-.65, -.45 + i * .16, 2.35, .6, .08, .06, 'dark', rx=.3)
    p.box(0, 3.0, 2.35, .7, .6, .03, 'blue'); block(p, .7, 1.7, 2.33, .5, .8, .2, 'grey', .04); p.box(.7, 1.7, 2.53, .42, .7, .02, 'pv')
    p.rod((-.95, 3.1, 2.3), (-1.0, 3.35, 4.1), .018, 'dark'); tube(p, (1.3, .2, 1.36), (1.3, 1.5, 1.36), .09, 'steel', n=6); return p


def carrier_gun():
    p = Part(); ring = lambda k, z: [(x * k, y * k, z) for x, y in ((-.42, -.95), (.42, -.95), (.8, -.35), (.76, .75), (.45, 1.05), (-.45, 1.05), (-.76, .75), (-.8, -.35))]
    turned(p, (0, 0, -.06), (0, 0, 1), [(.82, 0), (.82, .1)], 'dark', 14); loft(p, [ring(.92, .02), ring(1, .2), ring(.96, .42), ring(.7, .66)], 'camoB')
    block(p, 0, -.95, .12, .34, .35, .36, 'dark', .05)
    with moving(p, RECOIL, (0, 0, 0), 0, .22):
        tube(p, (0, -1, .32), (0, -2.1, .36), .085, 'camoB', .075, 8); tube(p, (0, -2.1, .36), (0, -3.0, .39), .05, 'dark', n=6); turned(p, (0, -2.95, .39), (0, -1, .03), [(.05, 0), (.09, .03), (.09, .26), (.06, .3)], 'dark', 6, False)
    for s in (-1, 1):
        block(p, s * .98, .1, .16, .3, 1.15, .34, 'camoB', .04); [p.box(s * .98, -.5, .2 + j * .16, .2, .06, .11, 'dark') for j in (0, 1)]; p.box(s * 1.14, .15, .24, .03, .7, .16, 'blue')
        for i in range(2): tube(p, (s * .55, .55 + i * .2, .5), (s * .78, .45 + i * .2, .72), .05, 'dark', n=5)
    block(p, .34, -.35, .62, .3, .36, .28, 'dark', .04); p.box(.34, -.55, .7, .2, .04, .13, 'lens'); turned(p, (-.28, .2, .6), (0, 0, 1), [(.27, 0), (.27, .1), (.2, .14)], 'camoB', 8, False); p.rod((.5, .8, .6), (.55, 1.0, 1.9), .016, 'dark'); return p


# ---------------------------------------------------------------- scout buggy
def buggy_hull():
    p = Part()
    for y in (-1.5, 1.45):
        for s in (-1, 1):
            wheel(p, s, s * 1.06, y, .52, .36, y < 0, 'grey', n=12); tube(p, (s * .4, y, .55), (s * .9, y, .5), .06, 'steel', n=5); tube(p, (s * .45, y + .12, 1.02), (s * .84, y, .56), .075, 'hazard', n=6)
    plate(p, [(-2.2, .62), (-1.9, .42), (2.0, .42), (2.25, .65), (2.2, .82), (-2.25, .82)], -.62, .62, 'camoB', .05)
    loft(p, [[(-.6, -2.28, .8), (.6, -2.28, .8), (.72, -.75, .8), (-.72, -.75, .8)], [(-.5, -2.1, .98), (.5, -2.1, .98), (.68, -.75, 1.22), (-.68, -.75, 1.22)]], 'camoB'); p.box(0, -1.5, 1.09, .5, .85, .03, 'blue', rx=.17)
    for s in (-1, 1):
        plate(p, [(-.8, .6), (.9, .6), (.95, 1.05), (-.75, 1.1)], *sorted((s * .7, s * .8)), 'camoB', .03); p.box(s * .82, .05, .74, .03, 1.1, .18, 'blue')
        pts = [(s * .72, -.85, 1.15), (s * .62, -.35, 1.98), (s * .62, .95, 2.02), (s * .7, 1.75, 1.1)]; [tube(p, a, b, .05, 'dark', n=6) for a, b in zip(pts, pts[1:])]; tube(p, (s * .62, .95, 2.02), (s * .74, .8, .85), .045, 'dark', n=5)
        block(p, s * .34, .22, .8, .46, .5, .16, 'rubber', .05); block(p, s * .34, .52, .88, .44, .16, .68, 'rubber', .05)
        # the two scouts
        block(p, s * .34, .3, .95, .4, .28, .52, 'canvas', .07); block(p, s * .34, .22, 1.02, .36, .26, .36, 'blue', .06); turned(p, (s * .34, .26, 1.5), (0, 0, 1), [(.13, 0), (.17, .08), (.15, .2), (.07, .27)], 'camoB', 8); limb(p, (s * .34, .1, .98), (s * .34, -.42, .9), .3, .18, .26, .16, 'canvas')
        p.box(s * .45, -2.24, .84, .2, .05, .12, 'lampC'); p.box(s * .5, 2.24, .7, .16, .04, .1, 'tail'); block(p, s * 1.02, -1.5, 1.08, .4, .8, .05, 'camoB', .02); block(p, s * 1.02, 1.45, 1.08, .4, .8, .05, 'camoB', .02)
    for y, z in ((-.35, 1.98), (.95, 2.02)): tube(p, (-.62, y, z), (.62, y, z), .05, 'dark', n=6)
    tube(p, (.34, -.62, 1.1), (.34, -.4, 1.2), .03, 'dark', n=5); turned(p, (.34, -.42, 1.17), (0, 1, .5), [(.17, 0), (.17, .03)], 'dark', 8)
    block(p, 0, 1.55, .82, 1.15, 1.1, .34, 'grey', .06); p.box(0, 1.55, 1.16, .95, .9, .02, 'pv'); block(p, 0, 2.18, .85, 1.0, .3, .42, 'canvas', .1); tube(p, (-.6, -2.38, .62), (.6, -2.38, .62), .055, 'dark', n=6)
    block(p, 0, .3, 1.98, 1.24, .62, .07, 'dark', .02) # gun mount
    [p.box(-.45 + i * .3, -.4, 2.0, .16, .1, .12, 'lampC') for i in range(4)]; p.rod((-.6, 1.7, 1.1), (-.72, 2.1, 3.0), .016, 'dark'); return p


def buggy_gun():
    p = Part(); turned(p, (0, 0, -.2), (0, 0, 1), [(.28, 0), (.28, .06), (.09, .08), (.08, .34)], 'dark', 8); block(p, 0, .05, .12, .2, .72, .2, 'grey', .03); block(p, .2, .05, .1, .18, .34, .24, 'camoB', .03)
    with moving(p, RECOIL, (0, 0, 0), 0, .12): tube(p, (0, -.3, .23), (0, -1.45, .26), .045, 'dark', n=6); turned(p, (0, -.4, .23), (0, -1, .02), [(.075, 0), (.075, .5)], 'steel', 6, False)
    for s in (-1, 1): p._add([(s * .08, -.42, 0), (s * .5, -.3, .02), (s * .46, -.24, .52), (s * .08, -.36, .56)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'camoB')
    p.box(0, .1, .34, .1, .2, .1, 'dark'); return p


# ---------------------------------------------------------------- lorries
def lorry(p):
    for i, y in enumerate((-3.15, 1.55, 2.85)):
        for s in (-1, 1): wheel(p, s, s * 1.04, y, .56, .4 if i == 0 else .5, i == 0, 'grey')
        tube(p, (-.9, y, .56), (.9, y, .56), .09, 'dark', n=6)
    for s in (-1, 1): p.box(s * .42, .35, .72, .16, 7.6, .28, 'dark')
    # cab: one big window, light strip, sleeping deck
    loft(p, [[(-1.16, -4.36, .55), (1.16, -4.36, .55), (1.2, -2.35, .55), (-1.2, -2.35, .55)], [(-1.2, -4.48, 1.15), (1.2, -4.48, 1.15), (1.22, -2.35, 1.15), (-1.22, -2.35, 1.15)], [(-1.18, -4.36, 1.62), (1.18, -4.36, 1.62), (1.22, -2.35, 1.62), (-1.22, -2.35, 1.62)]], 'white')
    loft(p, [[(-1.14, -4.34, 1.62), (1.14, -4.34, 1.62), (1.19, -2.95, 1.62), (-1.19, -2.95, 1.62)], [(-1.02, -3.95, 2.5), (1.02, -3.95, 2.5), (1.08, -2.95, 2.5), (-1.08, -2.95, 2.5)]], 'glass')
    loft(p, [[(-1.21, -3.0, 1.62), (1.21, -3.0, 1.62), (1.21, -2.35, 1.62), (-1.21, -2.35, 1.62)], [(-1.1, -3.0, 2.5), (1.1, -3.0, 2.5), (1.1, -2.35, 2.5), (-1.1, -2.35, 2.5)]], 'white')
    loft(p, [[(-1.06, -4.02, 2.48), (1.06, -4.02, 2.48), (1.12, -2.33, 2.48), (-1.12, -2.33, 2.48)], [(-1.0, -3.7, 2.72), (1.0, -3.7, 2.72), (1.05, -2.4, 2.78), (-1.05, -2.4, 2.78)]], 'blue')
    p.box(0, -4.5, 1.3, 2.0, .05, .07, 'lampC'); p.box(0, -4.46, .6, 2.1, .1, .3, 'dark')
    for s in (-1, 1):
        p.box(s * .85, -4.5, .78, .42, .06, .16, 'lampC'); p.rod((s * 1.18, -4.1, 2.2), (s * 1.45, -4.2, 2.2), .03, 'dark'); block(p, s * 1.46, -4.2, 1.75, .1, .2, .5, 'dark', .03); block(p, s * 1.06, -3.15, 1.1, .32, 1.35, .07, 'dark', .03)
        block(p, s * .95, -.9, .5, .5, 1.9, .55, 'grey', .06); p.box(s * 1.21, -.9, .72, .03, 1.5, .08, 'live'); p.box(s * .8, 3.98, .75, .3, .05, .13, 'tail') # battery packs


def hauler():
    p = Part(); lorry(p); block(p, 0, -2.0, .95, 1.9, .5, 1.5, 'grey', .06); [p.box(0, -2.27, 1.15 + i * .2, 1.5, .04, .1, 'dark') for i in range(5)]
    tube(p, (0, -1.6, .95), (0, -.4, 1.12), .13, 'steel', n=8); p.box(0, 3.9, .7, 2.3, .12, .14, 'dark'); return p


def hauler_bed():
    """Turns around its rear hinge, which is the origin. Reaches forward to y = -5.7."""
    p = Part(); f, b, w = -5.65, .15, 1.24
    loft(p, [[(-.95, f + .1, 0), (.95, f + .1, 0), (.95, b, 0), (-.95, b, 0)], [(-w, f, .3), (w, f, .3), (w, b, .3), (-w, b, .3)]], 'dark')
    for s in (-1, 1):
        plate(p, [(f, .28), (b, .28), (b + .22, 1.32), (f, 1.42)], *sorted((s * (w - .09), s * w)), 'hazard', .02); p.box(s * w, (f + b) / 2 + .1, 1.34, .16, b - f + .2, .1, 'dark')
        for i in range(6): block(p, s * (w + .05), f + .35 + i * 1.02, .3, .1, .14, 1.02, 'hazard', .03)
        p.box(s * (w + .02), -2.9, .62, .05, .85, .45, 'blue')
    plate(p, [(f - .02, .28), (f + .09, .28), (f + .09, 1.75), (f - .02, 1.75)], -w, w, 'hazard', .02); p.box(0, f - .32, 1.72, 2.4, .75, .07, 'hazard'); plate(p, [(b, .28), (b + .1, .28), (b + .32, 1.2), (b + .22, 1.2)], -w + .1, w - .1, 'hazard', .02)
    # the load: pieces of scrap that sink away as it empties
    r = random.Random(4)
    for i in range(22):
        x, y = r.uniform(-.5, .5), r.uniform(f + .7, b - .5); top = .95 * (1 - (abs(y + 2.75) / 3.4) ** 2)
        with moving(p, HEAP, (x, y, .32)): p.box(x, y, .3 + top * r.uniform(.1, .75), r.uniform(.4, 1.1), r.uniform(.5, 1.05), r.uniform(.25, .55), r.choice(('rust', 'steel', 'dark', 'rust', 'white')), r.random() * 3, r.gauss(0, .25), r.gauss(0, .25))
    return p


def tanker():
    p = Part(); lorry(p); turned(p, (0, -1.95, 1.98), (0, 1, 0), [(.5, 0), (.95, .1), (1.13, .32), (1.13, 5.6), (.95, 5.82), (.5, 5.92)], 'steel', 16)
    for y in (-1.3, .2, 1.7, 3.2): turned(p, (0, y, 1.98), (0, 1, 0), [(1.17, 0), (1.17, .12)], 'dark', 16, False, (True, True))
    turned(p, (0, .55, 1.98), (0, 1, 0), [(1.16, 0), (1.16, .75)], 'blue', 16, True, (False, False)); p.box(0, .95, 3.08, .5, 4.6, .06, 'grey')
    for y in (-.6, 2.4): turned(p, (0, y, 3.05), (0, 0, 1), [(.3, 0), (.3, .18), (.2, .24)], 'dark', 8, False)
    for s in (-1, 1): p.rod((s * .28, 3.98, .8), (s * .28, 3.98, 3.1), .03, 'steel'); block(p, s * 1.0, .3, .7, .36, 2.2, .4, 'dark', .05); p.rod((s * .3, -1.2, 3.5), (s * .3, 3.1, 3.5), .025, 'steel'); [p.rod((s * .3, y, 3.1), (s * .3, y, 3.5), .025, 'steel') for y in (-1.2, .95, 3.1)]
    [p.rod((-.28, 3.98, .95 + i * .35), (.28, 3.98, .95 + i * .35), .025, 'steel') for i in range(7)]; return p


# ---------------------------------------------------------------- strike drone
def drone():
    p = Part(); ring = lambda y, w, z0, z1: [(-w, y, z0 + (z1 - z0) * .45), (-w * .6, y, z0), (w * .6, y, z0), (w, y, z0 + (z1 - z0) * .45), (w * .5, y, z1), (-w * .5, y, z1)]
    loft(p, [r[::-1] for r in (ring(-1.45, .12, .1, .24), ring(-1.1, .34, .02, .42), ring(-.2, .46, -.04, .56), ring(.8, .36, 0, .5), ring(1.35, .14, .14, .36))], 'grey'); p.box(0, -.1, .55, .5, .95, .03, 'blue'); loft(p, [r[::-1] for r in (ring(-1.0, .2, .36, .44), ring(-.55, .26, .44, .62), ring(-.3, .2, .5, .6))], 'glass')
    for i, (s, y) in enumerate(((-1, -1.25), (1, -1.25), (1, 1.2), (-1, 1.2))):
        hub = (s * 1.55, y, .5); root = Vector((s * .36, y * .32, .3))
        tube(p, root, Vector(hub) - Vector((0, 0, .1)), .1, 'dark', .065, 6); turned(p, (hub[0], hub[1], .28), (0, 0, 1), [(.1, 0), (.15, .06), (.15, .24), (.09, .3)], 'dark', 8)
        n = 16 # guard ring around the blades
        vs = [(hub[0] + 1.03 * math.cos(2 * pi * k / n), hub[1] + 1.03 * math.sin(2 * pi * k / n), z) for z in (.42, .6) for k in range(n)]; p._add(vs, [f for k in range(n) for f in ((k, (k + 1) % n, n + (k + 1) % n, n + k), (n + k, n + (k + 1) % n, (k + 1) % n, k))], 'blue' if y < 0 else 'dark', None, False)
        p.box(hub[0], hub[1], .45, .05, 2.02, .04, 'dark', rz=.7 * s)
        with moving(p, ROTOR, (hub[0], hub[1], .6), i % 2):
            turned(p, (hub[0], hub[1], .56), (0, 0, 1), [(.07, 0), (.05, .1)], 'steel', 6)
            for k in range(3):
                q = 2 * pi * k / 3; M = Matrix.Translation((hub[0], hub[1], .62)) @ Matrix.Rotation(q, 4, 'Z') @ Matrix.Rotation(.2, 4, 'X')
                p._add([(.05, -.05, 0), (.5, -.1, 0), (.95, -.04, 0), (.95, .04, 0), (.5, .1, 0), (.05, .05, 0)], [(0, 1, 2, 3, 4, 5), (5, 4, 3, 2, 1, 0)], 'dark', M)
        p.box(hub[0] + s * 1.0, hub[1], .5, .08, .08, .08, 'tail' if s < 0 else 'go')
    for s in (-1, 1):
        tube(p, (s * .5, -.9, -.42), (s * .5, .9, -.42), .04, 'dark', n=5); [tube(p, (s * .3, y, .05), (s * .5, y * 1.1, -.42), .035, 'dark', n=5) for y in (-.5, .55)]
    turned(p, (0, -1.12, -.02), (0, 0, -1), [(.12, 0), (.17, .08), (.15, .22), (.05, .28)], 'dark', 8); p.box(0, -1.28, -.2, .12, .06, .1, 'lens')
    return p


def drone_missiles(p, count):
    """One round after the other disappears as they are fired."""
    for i in range(count):
        s = -1 if i % 2 else 1; x, z = s * (.42 + .24 * (i // 2)), .02 - .06 * (i // 2)
        with moving(p, ROUND, (x, 0, z), i + 1):
            turned(p, (x, .62, z), (0, -1, 0), [(.05, 0), (.075, .05), (.075, 1.05), (.03, 1.3)], 'white', 6); p.box(x, .55, z - .12, .02, .2, .24, 'dark'); p.box(x, .55, z - .01, .24, .2, .02, 'dark')
    return p


# ---------------------------------------------------------------- what is left of a vehicle
def wreck():
    """Burnt out: sunk to one side, turret thrown off its ring, a wheel lost."""
    p = Part(); M = Matrix.Rotation(.07, 4, 'Y') @ Matrix.Rotation(-.04, 4, 'X')
    plate(p, [(-2.7, .5), (-2.2, .25), (2.5, .25), (2.8, .6), (2.7, 1.15), (-1.5, 1.2), (-2.75, .8)], -.95, .95, 'burnt', .05)
    for s in (-1, 1):
        block(p, s * 1.25, .3 * s, 1.0, .6, 4.6 - .8 * (s > 0), .13, 'burnt', .04)
        for i in range(4):
            if s > 0 and i == 1: continue
            y = -1.95 + i * 1.3; turned(p, (s * 1.02, y, .42), (s, 0, 0), [(.42, 0), (.44, .1), (.42, .4), (.2, .3)], 'char', 10, False)
        plate(p, [(-1.2 + s, .55), (.1 + s, .6), (-.1 + s, 1.05), (-1.1 + s, 1.0)], *sorted((s * 1.56, s * 1.64)), 'rust', .02)
    p.box(0, .1, 1.17, 1.5, 1.5, .05, 'char'); [p.box(-.1, 1.5 + i * .25, 1.16, 1.3, .1, .06, 'rust', rx=.3, rz=.05 * i) for i in range(4)]
    p.v = [tuple(M @ Vector(v)) for v in p.v]; start = len(p.v)
    ring = lambda k, z: [(x * k, y * k, z) for x, y in ((-.4, -1.2), (.4, -1.2), (.95, -.5), (.9, .8), (.5, 1.2), (-.5, 1.2), (-.9, .8), (-.95, -.5))]
    loft(p, [ring(.9, 0), ring(1, .3), ring(.7, .62)], 'burnt'); tube(p, (0, -1.1, .3), (.1, -3.0, .12), .09, 'burnt', .08, 7); turned(p, (-.3, .2, .6), (.3, 0, 1), [(.28, 0), (.28, .06)], 'rust', 8, False)
    T = Matrix.Translation((.5, .7, 1.1)) @ Matrix.Rotation(.6, 4, 'Z') @ Matrix.Rotation(.26, 4, 'Y') @ Matrix.Rotation(.12, 4, 'X')
    p.v = p.v[:start] + [tuple(T @ Vector(v)) for v in p.v[start:]]
    turned(p, (1.9, -2.1, .12), (.15, .1, 1), [(.42, 0), (.44, .1), (.42, .34), (.2, .26)], 'char', 10, False)
    p.box(-1.9, 1.3, 0, .9, .5, .06, 'rust', .7, .1); p.box(2.1, .9, 0, .5, .7, .05, 'burnt', .3, 0, .15); return p


# ---------------------------------------------------------------- infantry
def trooper(kind):
    p = Part(); cloth, vest, hat = {'rifle': ('camoB', 'blue', 'blue'), 'missile': ('camoB', 'blue', 'blue'), 'engineer': ('canvas', 'hazard', 'white')}[kind]; hip, knee = .84, .45
    for i, s in enumerate((-1, 1)):
        x = s * .12
        with moving(p, THIGH, (x, 0, hip), i * 128): limb(p, (x, 0, hip + .04), (x, -.02, knee), .2, .24, .15, .17, cloth)
        with moving(p, SHIN, (x, 0, knee), i * 128, hip - knee):
            limb(p, (x, -.02, knee + .02), (x, .02, .1), .15, .17, .11, .13, cloth); block(p, x, -.05, 0, .13, .32, .12, 'dark', .03); p.box(x, -.1, knee - .06, .13, .05, .13, 'dark')
    block(p, 0, .01, hip - .04, .37, .25, .16, cloth, .05)
    ring = lambda w, d, z, y=0.: [(i * w / 2, j * d / 2 + y, z) for i, j in ((-.6, -1), (.6, -1), (1, -.4), (1, .4), (.6, 1), (-.6, 1), (-1, .4), (-1, -.4))]
    loft(p, [ring(.34, .24, .94), ring(.44, .32, 1.12, -.01), ring(.48, .32, 1.34, -.01), ring(.34, .22, 1.5)], vest, True)
    for i in range(3): p.box(-.13 + i * .13, -.185, 1.0, .1, .06, .15, 'canvas')
    if kind == 'engineer': block(p, 0, .27, 1.0, .36, .22, .44, 'grey', .05); p.box(0, .39, 1.2, .2, .02, .1, 'live'); tube(p, (.12, .3, 1.44), (.12, .3, 1.75), .015, 'dark', n=4)
    else: block(p, 0, .26, .98, .34, .2, .4, 'canvas', .06); limb(p, (-.17, .27, 1.42), (.17, .27, 1.42), .13, .15, .13, .15, 'blue'); p.rod((-.13, .3, 1.4), (-.13, .33, 1.95), .012, 'dark')
    turned(p, (0, -.01, 1.48), (0, 0, 1), [(.07, 0), (.1, .06), (.105, .16), (.08, .24)], 'skin', 8); turned(p, (0, .0, 1.6), (0, 0, 1), [(.145, 0), (.15, .06), (.125, .15), (.06, .2)], hat, 9)
    p.box(0, -.125, 1.6, .17, .05, .07, 'glass' if kind != 'engineer' else 'lens'); turned(p, (0, 0, 1.752), (0, 0, 1), [(.118, 0), (.055, .06)], 'blue' if kind == 'engineer' else 'camoB', 9)
    shoulder = 1.4
    if kind == 'engineer': # the arms swing against the legs, a welding tool in the right hand
        for i, s in enumerate((-1, 1)):
            with moving(p, ARMS, (s * .27, 0, shoulder), i * 128, .01): limb(p, (s * .27, 0, 1.42), (s * .31, .0, 1.14), .15, .17, .11, .13, cloth); limb(p, (s * .31, 0, 1.15), (s * .24, -.27, 1.04), .11, .12, .08, .09, cloth); block(p, s * .24, -.31, .99, .09, .11, .1, 'dark', .02)
        with moving(p, ARMS, (.27, 0, shoulder), 128, .01): tube(p, (.24, -.3, 1.05), (.22, -.62, 1.0), .03, 'steel', n=5); p.box(.22, -.64, .98, .05, .05, .05, 'live')
        return p
    with moving(p, ARMS, (0, 0, shoulder), 34 if kind == 'rifle' else 12): # degrees the weapon hangs lower at rest
        g = (.13, 1.36) if kind == 'rifle' else (.27, 1.54)
        hands = ((-.1, -.52), (g[0], -.2)) if kind == 'rifle' else ((-.02, -.36), (.27, -.12))
        for s, (hx, hy) in zip((-1, 1), hands):
            elbow = (s * .33, -.12, 1.16); limb(p, (s * .26, 0, 1.43), elbow, .15, .17, .11, .13, cloth); a, b = Vector(elbow), Vector((hx, hy, g[1] - .06)); tube(p, a, b, .055, cloth, .045, 6); block(p, hx, hy, g[1] - .11, .09, .1, .1, 'dark', .02)
        if kind == 'rifle':
            x, z = g; block(p, x, -.28, z - .02, .06, .5, .1, 'dark', .015); block(p, x, .03, z - .05, .05, .2, .12, 'dark', .015); p.box(x, -.27, z - .16, .04, .08, .16, 'dark'); tube(p, (x, -.5, z + .04), (x, -.92, z + .04), .018, 'dark', n=5); tube(p, (x, -.9, z + .04), (x, -1.02, z + .04), .03, 'dark', n=5); p.box(x, -.25, z + .08, .04, .14, .06, 'steel')
        else:
            x, z = g; tube(p, (x, .52, z), (x, -.85, z), .085, 'camoB', n=8); turned(p, (x, .52, z), (0, 1, 0), [(.085, 0), (.13, .12)], 'dark', 8, caps=(False, True)); turned(p, (x, -.85, z), (0, -1, 0), [(.11, 0), (.11, .1), (.07, .12)], 'dark', 8); block(p, x + .13, -.2, z - .03, .12, .28, .16, 'dark', .03); p.box(x + .13, -.36, z + .01, .07, .03, .08, 'lens')
    return p
