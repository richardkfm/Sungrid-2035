"""The buildings of the game in metres, x to the right, front towards -y, z up. One map cell is 4 m.

Moving parts work as in units.py: a part added inside `with moving(p, ...)` is turned or slid by the shader.
"""
import math, random
from mathutils import Matrix, Vector
from kit import Part, pi
from units import RECOIL, ROTOR, block, limb, loft, moving, plate, tube, turned

TURN, SLIDE, SWING, DOOR, TILT, NOD, LIFT, LEVEL = range(11, 19)
UP = (0, 0, 1)


# ---------------------------------------------------------------- pieces
def ground(p, w, d, m='concrete', kerb='concreteD'):
    block(p, 0, 0, 0, w, d, .22, m, .06)
    for s in (-1, 1): p.box(s * (w / 2 - .12), 0, .2, .24, d, .1, kerb); p.box(0, s * (d / 2 - .12), .2, w, .24, .1, kerb)


def fan(p, x, y, z, r, way=0, m='grey'):
    """A cooling fan lying flat, with blades that turn while the building has power."""
    turned(p, (x, y, z), UP, [(r * 1.12, 0), (r * 1.12, .3), (r, .3), (r, .12)], m, 12, False, (False, False)); p.box(x, y, z + .02, r * 1.9, r * 1.9, .03, 'dark')
    with moving(p, ROTOR, (x, y, z + .2), way):
        turned(p, (x, y, z + .14), UP, [(r * .22, 0), (r * .18, .12)], 'steel', 6)
        for k in range(4):
            M = Matrix.Translation((x, y, z + .2)) @ Matrix.Rotation(k * pi / 2, 4, 'Z') @ Matrix.Rotation(.35, 4, 'X')
            p._add([(r * .15, -r * .12, 0), (r * .94, -r * .24, 0), (r * .94, r * .24, 0), (r * .15, r * .12, 0)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'white', M)


def cooler(p, x, y, z, n=2, along=True, r=.55):
    long, wide = n * r * 2.5 + .1, r * 2.7
    block(p, x, y, z, long if along else wide, wide if along else long, .75, 'grey', .05)
    for i in range(n): o = (i - (n - 1) / 2) * r * 2.5; fan(p, x + (o if along else 0), y + (0 if along else o), z + .74, r, i % 2)
    for s in (-1, 1):
        if along: p.box(x, y + s * wide / 2, z + .12, long - .3, .05, .5, 'dark')
        else: p.box(x + s * wide / 2, y, z + .12, .05, long - .3, .5, 'dark')


def windows(p, x0, x1, y, z, n, h, side=-1, dark=(), M=None):
    """A row of framed windows on a wall that looks along y. The dark ones have their light off."""
    step = (x1 - x0) / n
    for i in range(n):
        x = x0 + step * (i + .5); p.box(x, y, z - .08, step * .82, .1, h + .16, 'dark'); p.box(x, y + side * .05, z, step * .7, .06, h, 'glass' if i in dark else 'glow')
        p.box(x, y + side * .1, z - .13, step * .9, .16, .07, 'concrete')


def side_windows(p, y0, y1, x, z, n, h, side, dark=()):
    step = (y1 - y0) / n
    for i in range(n): y = y0 + step * (i + .5); p.box(x, y, z - .08, .1, step * .82, h + .16, 'dark'); p.box(x + side * .05, y, z, .06, step * .7, h, 'glass' if i in dark else 'glow')


def hall(p, x, y, z, w, d, h, wall, roof='concreteD', edge=.3, plinth=.5):
    """Walls on a plinth, with a roof edge that throws a shadow line."""
    p.box(x, y, z, w + .14, d + .14, plinth, 'concreteD'); p.box(x, y, z + plinth, w, d, h - plinth, wall)
    top = z + h; p.box(x, y, top, w - .1, d - .1, .1, roof)
    for s in (-1, 1): p.box(x + s * w / 2, y, top - .15, edge, d + edge, .45, 'concreteD'); p.box(x, y + s * d / 2, top - .15, w + edge, edge, .45, 'concreteD')
    return top + .1


def band(p, x, y, z, w, d, h=.38, m='blue'):
    """Recognition colour all the way round a building."""
    for s in (-1, 1): p.box(x, y + s * (d / 2 + .06), z, w + .24, .12, h, m); p.box(x + s * (w / 2 + .06), y, z, .12, d + .24, h, m)


def panels(p, x, y, z, w, d, n, tilt=.3):
    """A tilted row of solar modules on a frame. Its lower edge is at the front."""
    u = w / n; M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(tilt, 4, 'X')
    p.box(x, y, z - .07, w + .05, d + .05, .06, 'steel', rx=tilt)
    for i in range(n): a = -w / 2 + u * i + .035; p._add([(a, -d / 2, .02), (a + u - .07, -d / 2, .02), (a + u - .07, d / 2, .02), (a, d / 2, .02)], [(0, 1, 2, 3)], 'pv', M)
    for s in (-1, 1): p.box(x + s * w * .36, y + d * .3, z - .55, .08, .08, .6 + d * .3 * math.sin(tilt), 'steel')


def fence(p, w, d, gap=0., h=1.5):
    """Posts and two wires, open at the front in the middle."""
    a, b = w / 2, d / 2
    runs = [((-a, -b), (-a, b)), ((-a, b), (a, b)), ((a, b), (a, -b))] + ([((a, -b), (gap / 2, -b)), ((-gap / 2, -b), (-a, -b))] if gap else [((a, -b), (-a, -b))])
    for q, r in runs:
        L = math.dist(q, r); n = max(1, round(L / 2.6))
        for i in range(n + 1): t = i / n; p.box(q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t, .2, .09, .09, h, 'steel')
        for z in (.95, h + .1): p.box((q[0] + r[0]) / 2, (q[1] + r[1]) / 2, z, abs(q[0] - r[0]) + .06, abs(q[1] - r[1]) + .06, .05, 'steel')


def lattice(p, x, y, z, h, w0, w1, n, m='steel', r=.07, brace=.04, colour=None):
    """A mast of four corner tubes with crossed braces."""
    at = lambda k, t: (x + (w0 + (w1 - w0) * t) / 2 * (1, 1, -1, -1)[k % 4], y + (w0 + (w1 - w0) * t) / 2 * (-1, 1, 1, -1)[k % 4], z + h * t)
    for k in range(4):
        tube(p, at(k, 0), at(k, 1), r, m, n=4, smooth=False)
        for i in range(n):
            a, b = i / n, (i + 1) / n; c = colour if colour and i % 3 == 1 else m
            tube(p, at(k, a), at(k + 1, b), brace, c, n=3, smooth=False, caps=(False, False)); tube(p, at(k + 1, a), at(k, b), brace, c, n=3, smooth=False, caps=(False, False)); tube(p, at(k, b), at(k + 1, b), brace, c, n=3, smooth=False, caps=(False, False))


def pipe(p, pts, r, m, n=8):
    for a, b in zip(pts, pts[1:]): tube(p, a, b, r, m, n=n)
    for q in pts[1:-1]: turned(p, (q[0], q[1], q[2] - r * 1.15), UP, [(r * .5, 0), (r * 1.15, r * .6), (r * 1.15, r * 1.7), (r * .5, r * 2.3)], m, n)


def silo(p, x, y, z, r, h, m='white', team=True, n=16):
    """An upright tank with a domed top, hoops and a ladder."""
    turned(p, (x, y, z), UP, [(r, 0), (r, h), (r * .82, h + r * .25), (r * .4, h + r * .4), (0.02, h + r * .44)], m, n); turned(p, (x, y, z), UP, [(r * 1.06, 0), (r * 1.06, .18)], 'concreteD', n, False)
    if team: turned(p, (x, y, z + h * .78), UP, [(r * 1.015, 0), (r * 1.015, h * .13)], 'blue', n, True, (False, False))
    for s in (-.16, .16): p.box(x + s, y - r - .1, z, .05, .05, h + .5, 'steel')
    for i in range(int(h / .6)): p.box(x, y - r - .1, z + .4 + i * .6, .32, .04, .04, 'steel')
    turned(p, (x, y, z + h + r * .4), UP, [(r * .2, 0), (r * .2, .25), (r * .1, .32)], 'dark', 6, False)


def bullet(p, x0, x1, y, z, r, m='white'):
    L = x1 - x0; turned(p, (x0, y, z), (1, 0, 0), [(r * .35, 0), (r * .8, r * .25), (r, r * .7), (r, L - r * .7), (r * .8, L - r * .25), (r * .35, L)], m, 12)
    for t in (.22, .78): p.box(x0 + L * t, y, z - r * 1.35, .3, r * 1.5, r * .7, 'concreteD')


def barrier(p, x, y, n, along=True):
    """Filled wire baskets."""
    for i in range(n): t = (i - (n - 1) / 2) * .95; block(p, x + (t if along else 0), y + (0 if along else t), .2, .92, .92, 1.05, 'canvas', .08); p.box(x + (t if along else 0), y + (0 if along else t), 1.24, .72, .72, .05, 'soil')


def container(p, x, y, z, w, d, h, m, rz=0):
    p.box(x, y, z, w, d, h, m, rz)
    for a in (-1, 1): p.box(x + a * w / 2 * math.cos(rz), y + a * w / 2 * math.sin(rz), z, .1, d + .05, h + .04, 'dark', rz)


def lamp(p, x, y, z, h, d=1): p.rod((x, y, z), (x, y, z + h), .06, 'steel'); p.box(x, y - d * .3, z + h, .3, .7, .1, 'dark'); p.box(x, y - d * .4, z + h - .04, .22, .4, .04, 'glow')
def gauge(p, x, y, z, w, h, side=-1):
    """How full the store is. The shader draws the bar as high as the charge."""
    p.box(x, y, z - .06, w + .12, .08, h + .12, 'dark')
    with moving(p, LEVEL, (x, y, z)): p.box(x, y + side * .06, z, w, .06, h, 'level')


# ---------------------------------------------------------------- command and grid
def headquarters():
    p = Part(); ground(p, 23.8, 19.2, 'asphalt')
    # low main wing with a planted roof
    p.box(-1.8, 1, .22, 17.4, 12, .5, 'concreteD'); loft(p, [[(-10.4, -4.9, .7), (6.8, -4.9, .7), (6.8, 6.9, .7), (-10.4, 6.9, .7)], [(-10.1, -4.7, 4.1), (6.5, -4.7, 4.1), (6.5, 6.7, 4.1), (-10.1, 6.7, 4.1)]], 'concrete')
    p.box(-1.8, 1, 4.1, 17.2, 12, .35, 'concreteD'); p.box(-1.8, 1, 4.42, 16.4, 11.2, .14, 'sedum'); band(p, -1.8, 1, 4.1, 17.2, 12, .4)
    for i in range(7): x = -9.3 + i * 1.62; p.box(x, -4.88, 1.1, 1.36, .12, 2.5, 'dark'); p.box(x, -4.96, 1.2, 1.18, .06, 2.3, 'glass' if i in (1, 4, 5) else 'glow')
    for i in range(8): p.box(-10.1 + i * 1.62, -5.25, .3, .2, .7, 3.9, 'timber')
    side_windows(p, -3, 6, -10.32, 1.6, 5, 1.3, -1, (1, 4))
    # entrance with a canopy
    p.box(3.9, -5.2, .3, 3.6, 1, 3.1, 'glass'); block(p, 3.9, -6.3, 3.25, 4.8, 3.4, .28, 'blue', .06); [p.box(3.9 + s * 2.1, -7.7, .3, .18, .18, 3, 'steel') for s in (-1, 1)]; p.box(3.9, -5.75, .4, 1.7, .06, 2.4, 'glow'); [p.box(3.9, -7.2 - i * .32, .2, 3.4, .34, .3 - i * .1, 'concrete') for i in range(3)]
    # control tower
    oct_ = lambda r, z, x=1.6, y=2.2: [(x + r * math.cos(pi / 8 + i * pi / 4), y + r * math.sin(pi / 8 + i * pi / 4), z) for i in range(8)]
    loft(p, [oct_(3.5, 4.4), oct_(3.1, 8.2)], 'concrete'); loft(p, [oct_(3.15, 8.2), oct_(4.2, 8.7), oct_(4.2, 8.95)], 'concreteD'); loft(p, [oct_(3.95, 8.95), oct_(4.3, 10.4)], 'glass')
    for i in range(8): a = pi / 8 + i * pi / 4; tube(p, (1.6 + 4.0 * math.cos(a), 2.2 + 4.0 * math.sin(a), 8.95), (1.6 + 4.34 * math.cos(a), 2.2 + 4.34 * math.sin(a), 10.4), .09, 'steel', n=4)
    loft(p, [oct_(4.7, 10.4), oct_(4.75, 10.75), oct_(4.2, 10.95)], 'blue'); loft(p, [oct_(4.0, 10.94), oct_(3.9, 11.05)], 'concreteD')
    for i in range(3): p.box(1.6 - 3.2 * math.sin(.4), -1.05, 5.1 + i * 1.05, .9, .1, .6, 'glow' if i != 1 else 'glass'); p.box(3.0, -1.05, 5.1 + i * 1.05, .9, .1, .6, 'glow' if i else 'glass')
    # radar, turning
    turned(p, (2.6, 3, 11), UP, [(.6, 0), (.4, .9)], 'white', 8)
    with moving(p, TURN, (2.6, 3, 11.9), 9):
        p.box(2.6, 3, 11.85, .7, .7, .4, 'dark'); w = 2.1
        rows = [[(2.6 + x, 3 - .55 + .32 * (x / w) ** 2 * 1.6 + .25 * (z * z), 13 + z * .75) for z in (-1, 0, 1)] for x in (-w, -w * .5, 0, w * .5, w)]
        vs = [q for r in rows for q in r]; p._add(vs, [f for i in range(4) for j in range(2) for f in ((i * 3 + j, i * 3 + 3 + j, i * 3 + 4 + j, i * 3 + 1 + j),)], 'white', None, True); tube(p, (2.6, 3, 12.2), (2.6, 2.45, 13), .1, 'steel'); tube(p, (2.6, 2.6, 12.4), (2.6, 1.3, 12.8), .05, 'steel', n=4); p.box(2.6, 1.3, 12.7, .3, .25, .25, 'dark')
    lattice(p, -.6, 3.4, 11, 4.4, .7, .4, 4, r=.05, brace=.03); p.rod((-.6, 3.4, 15.4), (-.6, 3.4, 17), .03, 'steel'); p.box(-.6, 3.4, 15.4, .22, .22, .22, 'tail')
    [p.box(-.6 + math.cos(a) * .55, 3.4 + math.sin(a) * .55, 13.6, .3, .14, 1.3, 'white', a) for a in (.5, 2.6, 4.7)]
    for i in range(3): panels(p, -7, -2.2 + i * 2.6, 5.15, 4.6, 1.9, 5)
    cooler(p, -7.2, 5.6, 4.55, 2); cooler(p, -2.8, 5.4, 4.55, 2); p.box(-3.2, -2.4, 4.5, 1.6, 1.4, .8, 'grey'); p.box(-3.2, -3.12, 4.65, 1.2, .06, .5, 'dark')
    # garage and service yard
    hall(p, 9.2, 3.6, .22, 4.4, 8, 3.1, 'grey'); band(p, 9.2, 3.6, 2.75, 4.4, 8, .34); p.box(9.2, -.45, .4, 3.2, .1, 2.3, 'dark'); [p.box(9.2, -.52, .6 + i * .36, 3.1, .05, .06, 'steel') for i in range(6)]; cooler(p, 9.2, 5, 3.4, 2, False, .5); panels(p, 9.2, 1.6, 4.0, 3.6, 2, 4)
    barrier(p, -6.6, -8.3, 7); barrier(p, 9.4, -8.3, 4); barrier(p, 11, -4.6, 4, False); [lamp(p, x, -8.6, .2, 3.6, -1) for x in (-1.8, 6.6)]; [p.box(x, -8.6, .2, .3, .3, .8, 'hazard') for x in (0, 1.4, 2.8, 4.2)]
    return p


def switchyard():
    p = Part(); ground(p, 15.6, 11.8, 'gravel')
    for x in (-4.4, 0, 4.4): # transformers with radiators, bushings and fans
        p.box(x, -1.9, .2, 3.3, 3.4, .3, 'concrete'); block(p, x, -1.9, .5, 2.0, 1.7, 1.9, 'grey', .08); block(p, x, -1.9, 2.36, 2.14, 1.84, .14, 'blue', .04)
        for s in (-1, 1):
            for k in range(6): p.box(x + s * 1.32, -2.6 + k * .28, .75, .52, .07, 1.5, 'steel')
            tube(p, (x + s * 1.3, -2.7, 2.15), (x + s * 1.3, -1.1, 2.15), .07, 'steel', n=5)
        tube(p, (x - .8, -1.25, 2.95), (x + .8, -1.25, 2.95), .26, 'steel', n=8); fan(p, x, -3.1, .55, .42, 0)
        for k in (-.6, 0, .6):
            turned(p, (x + k, -2.2, 2.48), UP, [(.14, 0), (.1, .1), (.15, .2), (.1, .3), (.14, .4), (.08, .55), (.05, .8)], 'insul', 6); tube(p, (x + k, -2.2, 3.25), (x + k, 1.6, 4.75), .025, 'copper', n=3, smooth=False, caps=(False, False))
    for y in (1.6, 4.4):
        [lattice(p, x, y, .2, 5.1, .55, .4, 5, r=.05, brace=.028) for x in (-6.6, 0, 6.6)]; p.box(0, y, 5.2, 13.6, .3, .1, 'steel'); p.box(0, y, 5.55, 13.6, .3, .06, 'steel')
        for i in range(12): p.box(-6.05 + i * 1.1, y, 5.25, .05, .06, .34, 'steel', ry=.6 * (-1) ** i)
    for g in (-4.4, 0, 4.4):
        for k in (-.6, 0, .6):
            x = g + k; [turned(p, (x, y, 5.2), (0, 0, -1), [(.08, 0), (.11, .1), (.07, .18), (.11, .26), (.07, .34), (.05, .45)], 'insul', 5) for y in (1.6, 4.4)]; tube(p, (x, 1.6, 4.75), (x, 4.4, 4.75), .025, 'copper', n=3, smooth=False, caps=(False, False))
            p.box(x, 3, .2, .16, .16, 1.4, 'steel'); turned(p, (x, 3, 1.6), UP, [(.12, 0), (.08, .12), (.13, .24), (.08, .36), (.12, .48), (.06, .7)], 'insul', 6)
        p.box(g, 3, 1.5, 1.7, .3, .12, 'steel'); block(p, g, 3.75, .2, .8, .5, 1.1, 'white', .05); p.box(g, 3.48, .9, .4, .04, .2, 'level')
    hall(p, -5.9, -4.6, .2, 3, 2, 2.2, 'white', edge=.16, plinth=.25); band(p, -5.9, -4.6, 1.9, 3, 2, .28); p.box(-5.2, -5.63, .4, .7, .08, 1.6, 'dark'); p.box(-6.6, -5.63, 1.1, .9, .08, .6, 'glow')
    fence(p, 15.2, 11.4, 4); lamp(p, 6.9, -5, .2, 4, -1); p.box(-6.6, 1.6, 5.7, .2, .2, .2, 'tail'); return p


def solar_field():
    p = Part(); ground(p, 19.8, 19.2, 'gravel', 'gravel')
    for r in range(5):
        y = -7.4 + r * 3.75; h = 1.55
        for x in (-7.6, -2.55, 2.55, 7.6): block(p, x, y, .2, .5, .5, .18, 'concrete', .04); tube(p, (x, y, .3), (x, y, h), .1, 'steel', n=6)
        p.box(0, y, h - .2, .5, .4, .4, 'blue')
        with moving(p, TILT, (0, y, h)): # the rows follow the sun, and lie flat under clouds
            tube(p, (-9.3, y, h), (9.3, y, h), .09, 'steel', n=5); M = Matrix.Translation((0, y, h + .12))
            for s in (-1, 1):
                x0 = .22 if s > 0 else -9.42; p._add([(a, b, c) for c in (0, .06) for a, b in ((x0, -1.52), (x0 + 9.2, -1.52), (x0 + 9.2, 1.52), (x0, 1.52))], [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'steel', M)
                for i in range(8):
                    for j in (-1.5, .03): a = x0 + .02 + i * 1.148; p._add([(a, j, .065), (a + 1.1, j, .065), (a + 1.1, j + 1.47, .065), (a, j + 1.47, .065)], [(0, 1, 2, 3)], 'pv', M)
    for r in range(4): y = -5.5 + r * 3.75; block(p, 0, y, .2, 1.0, .5, 1.1, 'white', .05); p.box(0, y - .27, .8, .3, .04, .12, 'level'); p.box(4.7, y, .2, 8, .3, .1, 'concreteD')
    return p


def battery_hall():
    p = Part(); ground(p, 15.4, 11.8, 'concrete')
    for i, x in enumerate((-4, 3.4)):
        for j, y in enumerate((-2.9, 2.6)):
            p.box(x, y, .22, 6.5, 2.7, .25, 'concreteD'); block(p, x, y, .45, 6.2, 2.4, 2.35, 'white', .06); block(p, x, y, 2.78, 6.3, 2.5, .16, 'blue', .04)
            for k in range(6): p.box(x - 2.55 + k * .86, y - 1.22, .7, .78, .06, 1.9, 'white'); p.box(x - 2.27 + k * .86, y - 1.27, 1.4, .06, .05, .4, 'dark'); p.box(x - 2.55 + k * .86, y - 1.26, .8, .56, .03, .34, 'dark')
            gauge(p, x + 2.78, y - 1.24, .75, .34, 1.8); [gauge(p, x + s * 1.2, y + 1.24, .75, .34, 1.8, 1) for s in (-1, 1)]
            fan(p, x - 2.3, y, 2.94, .52, 0); fan(p, x - .9, y, 2.94, .52, 1); block(p, x + 1.3, y, 2.94, 2.0, 1.4, .3, 'grey', .04); p.box(x + 1.3, y, 3.24, 1.7, 1.1, .02, 'pv')
            pipe(p, [(x + 3.1, y + .5, 1), (x + 3.5, y + .5, 1), (x + 3.5, y + .5, .3)], .09, 'dark', 5); pipe(p, [(x + 3.1, y + .8, 1.3), (x + 3.7, y + .8, 1.3), (x + 3.7, y + .8, .3)], .09, 'hazard', 5)
    p.box(-.3, -.15, .22, 13.6, .9, .22, 'concreteD'); [p.box(-6.6 + i * 1.4, -.15, .44, .08, .9, .03, 'steel') for i in range(10)]
    block(p, 7.05, -4.2, .22, .9, 1.7, 1.7, 'grey', .05); p.box(7.05, -5.08, 1.2, .5, .05, .3, 'level'); fence(p, 15, 11.4, 3); [lamp(p, x, 5.2, .2, 3.8) for x in (-7, 7)]; return p


def hydrogen_plant():
    p = Part(); ground(p, 19.8, 14.8)
    for x in (-6.4, .2): # spheres on legs
        c = (x, 3.1, 4.0); r = 2.75; turned(p, (x, 3.1, 4 - r), UP, [(max(.02, r * math.sin(pi * k / 12)), r - r * math.cos(pi * k / 12)) for k in range(13)], 'white', 20)
        turned(p, (x, 3.1, 3.8), UP, [(r * 1.012, 0), (r * 1.012, .42)], 'blue', 20, True, (False, False))
        for i in range(8):
            a = i * pi / 4 + .2; q = (x + 2.6 * math.cos(a), 3.1 + 2.6 * math.sin(a)); tube(p, (*q, .2), (*q, 4), .13, 'white', n=6); b = a + pi / 4; tube(p, (*q, .7), (x + 2.6 * math.cos(b), 3.1 + 2.6 * math.sin(b), 2.7), .035, 'steel', n=3, smooth=False)
        turned(p, (x, 3.1, 6.7), UP, [(.9, 0), (.9, .08)], 'steel', 10, False); [p.box(x + .85 * math.cos(k * pi / 4), 3.1 + .85 * math.sin(k * pi / 4), 6.75, .05, .05, .6, 'steel') for k in range(8)]; turned(p, (x, 3.1, 7.3), UP, [(.87, 0), (.87, .05), (.8, .05), (.8, 0)], 'steel', 10, False, (False, False)); turned(p, (x, 3.1, 6.75), UP, [(.25, 0), (.25, .5), (.1, .6)], 'dark', 6)
        for k in range(12): # stairs around the sphere
            a = -2.2 + k * .16; z = .5 + k * .5; rr = 2.95 if z > 2.5 else 3.1; p.box(x + rr * math.cos(a), 3.1 + rr * math.sin(a), z, .55, .5, .06, 'steel', a)
        pipe(p, [(x, 3.1, 1.3), (x, 3.1, .75), (x, -.9, .75), (x, -.9, 2.3)], .16, 'copper', 6)
    # electrolyser hall: a glass front shows the stacks
    top = hall(p, -4.6, -4, .22, 9.4, 4.8, 3.2, 'timber', 'concreteD'); p.box(-4.6, -4, top - .02, 8.8, 4.2, .1, 'sedum'); band(p, -4.6, -4, 3.0, 9.4, 4.8, .34)
    p.box(-4.6, -6.44, .7, 8.4, .1, 2.2, 'dark')
    for i in range(6): x = -8.1 + i * 1.4; p.box(x, -6.5, .8, 1.26, .06, 2.0, 'glass'); [p.box(x + k * .28, -6.54, .95, .16, .04, 1.3, 'level' if (i + k) % 3 else 'copper') for k in (-1, 0, 1)]
    cooler(p, -7.2, -3.6, top, 2); cooler(p, -2.6, -3.6, top, 3)
    for i in range(3): bullet(p, 4.2, 9.2, -5.6 + i * 1.9, 1.25, .78); pipe(p, [(4.5, -5.6 + i * 1.9, 2.0), (4.5, -5.6 + i * 1.9, 2.4), (3.5, -5.6 + i * 1.9, 2.4)], .07, 'steel', 5)
    for x in (-8.6, -5.4, -2.2, 1, 3.5): p.box(x, -1.1, .2, .14, .14, 2.9, 'steel'); p.box(x, -.7, .2, .14, .14, 2.9, 'steel'); p.box(x, -.9, 2.2, .1, .6, .1, 'steel')
    [tube(p, (-9, y, z), (3.6, y, z), r, m, n=6) for y, z, r, m in ((-1.05, 2.4, .1, 'steel'), (-.75, 2.42, .12, 'copper'), (-1.05, 3.1, .09, 'white'), (-.75, 3.1, .09, 'blue'))]
    gauge(p, 3.9, .3, .6, .5, 2.6); block(p, 3.9, .7, .2, .9, .7, 3.2, 'grey', .05)
    cooler(p, 7.2, 2.2, .22, 3, True, .7); tube(p, (8.9, 5.6, .2), (8.9, 5.6, 7.2), .22, 'steel', .15, 8); p.box(8.9, 5.6, 7.2, .2, .2, .2, 'tail'); tube(p, (5.5, 5.8, .2), (5.5, 5.8, 4.5), .16, 'white', n=6); pipe(p, [(5.5, 5.8, 1), (3.1, 5.8, 1), (3.1, 3.1, 1)], .12, 'steel', 6); return p


def gas_plant():
    p = Part(); ground(p, 19.7, 13.4)
    top = hall(p, -3.6, .6, .22, 9.4, 6.6, 4.8, 'grey', edge=.24); band(p, -3.6, .6, 4.45, 9.4, 6.6, .4)
    for i in range(6): p.box(-7.9 + i * 1.72, -2.76, .7, .22, .16, 4.0, 'steel')
    windows(p, -7.9, .7, -2.74, 3.0, 5, .8, dark=(0, 2)); p.box(-6.2, -2.78, .4, 2.4, .1, 2.2, 'dark'); [p.box(-6.2, -2.85, .6 + i * .35, 2.3, .05, .06, 'steel') for i in range(6)]
    block(p, -5.8, 1, top, 3, 3.2, .9, 'grey', .06); p.box(-5.8, 1, top + .9, 2.4, 2.6, .12, 'dark'); block(p, -1.4, 2.2, top, 2.2, 1.4, .7, 'grey', .05); turned(p, (-1.4, -.6, top), UP, [(.35, 0), (.35, .8), (.55, .85), (.5, 1.1)], 'steel', 8)
    # air intake
    loft(p, [[(-9.4, -.9, 2.2), (-8.3, -.9, 2.2), (-8.3, 2.3, 2.2), (-9.4, 2.3, 2.2)], [(-9.75, -1.3, 3.1), (-8.3, -1.3, 3.1), (-8.3, 2.7, 3.1), (-9.75, 2.7, 3.1)], [(-9.75, -1.3, 5.6), (-8.3, -1.3, 5.6), (-8.3, 2.7, 5.6), (-9.75, 2.7, 5.6)]], 'white'); [p.box(-9.8, .7, 3.3 + i * .38, .1, 3.7, .2, 'dark', ry=.5) for i in range(6)]; [p.box(-9.3, y, .2, .2, .2, 2.1, 'steel') for y in (-.7, 2.1)]
    # heat recovery and stack
    loft(p, [[(1.4, -1.2, 1), (2.4, -1.9, .6), (2.4, 3.1, .6), (1.4, 2.4, 1)], [(1.4, -1.2, 3.2), (2.4, -1.9, 6.8), (2.4, 3.1, 6.8), (1.4, 2.4, 3.2)]], 'steel'); p.box(4.2, .6, .22, 3.8, 5, 7.2, 'steel')
    for i in range(5): p.box(4.2, .6, 1.2 + i * 1.35, 4.0, 5.2, .16, 'rust')
    p.rail([(2.4, -1.8), (6, -1.8), (6, 3), (2.4, 3)], 7.4, 'hazard', .8); [tube(p, (3 + i * .8, .6, 7.4), (3 + i * .8, .6, 8.1), .16, 'steel', n=6) for i in range(4)]; tube(p, (2.7, .6, 8.2), (5.7, .6, 8.2), .3, 'steel', n=8)
    p.box(6.6, .6, 4.6, 1.6, 2, 1.8, 'steel'); turned(p, (8, .6, .22), UP, [(1.25, 0), (1.1, 1), (.95, 14.5), (1.02, 14.6), (1.02, 15)], 'concrete', 16); [turned(p, (8, .6, z), UP, [(r, 0), (r - .02, .9)], 'blue', 16, True, (False, False)) for z, r in ((11.2, 1.03), (13.1, 1.0))]; turned(p, (8, .6, 9.6), UP, [(1.5, 0), (1.5, .08)], 'steel', 12, False); turned(p, (8, .6, 10.4), UP, [(1.5, 0), (1.5, .05), (1.44, .05), (1.44, 0)], 'steel', 12, False, (False, False)); p.box(8, -.3, 15.1, .2, .2, .2, 'tail'); p.box(6.95, .2, .3, .08, .08, 9.5, 'steel'); p.box(6.95, .55, .3, .08, .08, 9.5, 'steel')
    # gas supply, cooler, oil tanks
    pipe(p, [(-9.7, -4.9, .9), (6.8, -4.9, .9), (6.8, -2.6, .9), (5.6, -2.6, .9), (5.6, -1.9, .9)], .2, 'hazard', 8); [(p.box(x, -4.9, .2, .5, .5, .5, 'concreteD'), turned(p, (x, -4.9, 1.1), UP, [(.1, 0), (.1, .5), (.42, .5), (.42, .58)], 'valve' if x < 0 else 'blue', 8, False)) for x in (-4, 3)]
    pipe(p, [(-8, -3.7, 1.1), (1.5, -3.7, 1.1), (1.5, -3.7, 3.4), (1.5, -1.6, 3.4)], .27, 'rust', 8); cooler(p, -4.4, 5.2, .22, 5, True, .72); [silo(p, 3.2 + i * 2.6, 5.1, .22, 1, 2.6, 'white', i == 1, 12) for i in range(2)]; block(p, .5, 5.2, .22, 1.6, 1.4, 1.5, 'grey', .05); lamp(p, -9.3, -6, .2, 3.6, -1); return p


# ---------------------------------------------------------------- fuel
def pumpjack(p, x, y, phase):
    p.box(x, y, .2, 1.7, 6, .3, 'concrete')
    for s in (-1, 1): [tube(p, (x + s * .55, y + d, .5), (x + s * .12, y, 3.5), .09, 'hazard', n=5) for d in (-1, 1)]
    with moving(p, NOD, (x, y, 3.6), 16): # degrees
        p.box(x, y - .1, 3.5, .34, 5.2, .42, 'blue'); plate(p, [(y - 3.2, 2.7), (y - 2.6, 2.75), (y - 2.55, 4.2), (y - 2.95, 4.45), (y - 3.25, 3.7)], x - .22, x + .22, 'hazard', .04); p.box(x, y + 2.35, 3.05, .7, .8, .9, 'dark')
    with moving(p, LIFT, (x, y, 0), 0, .78): tube(p, (x, y - 3.05, 1.2), (x, y - 3.05, 2.9), .04, 'steel', n=4)
    turned(p, (x, y - 3.05, .2), UP, [(.3, 0), (.3, .5), (.16, .55), (.16, 1.1)], 'rust', 8); block(p, x, y + 2.4, .5, 1, 1.2, .8, 'dark', .05)
    for s in (-1, 1): turned(p, (x + s * .5, y + 1.6, 1.25), (s, 0, 0), [(.62, 0), (.62, .14)], 'dark', 10, False)


def fuel_outpost():
    p = Part(); ground(p, 23.8, 17.8, 'gravel')
    # drilling rig
    block(p, 1, 2, .2, 6.4, 5.6, 2.5, 'steel', .06); block(p, 1, 2, 2.7, 7.2, 6.4, .22, 'hazard', .04); [p.box(1 + s * 3.24, 2, .9, .1, 4.6, 1.2, 'dark') for s in (-1, 1)]
    lattice(p, 1, 2, 2.9, 17, 3.7, 1.1, 8, 'white', .12, .055, 'blue'); block(p, 1, 2, 19.9, 1.6, 1.6, .7, 'dark', .05); p.box(1, 2, 20.6, .25, .25, .25, 'tail'); tube(p, (1, 2, 2.9), (1, 2, 19.9), .05, 'steel', n=4)
    with moving(p, LIFT, (1, 2, 9), 0, 2.4): block(p, 1, 2, 9, .9, .9, 1.7, 'hazard', .08); tube(p, (1, 2, 4), (1, 2, 9), .09, 'dark', n=6)
    p.box(1, 2, 12.4, 2.6, 2.6, .1, 'steel'); p.rail([(-.3, .7), (2.3, .7), (2.3, 3.3), (-.3, 3.3), (-.3, .7)], 12.5, 'steel', .7)
    block(p, -1.4, 3.4, 2.92, 1.9, 2.4, 1.8, 'blue', .05); p.box(-1.4, 2.16, 3.6, 1.4, .06, .8, 'glow'); p.rail([(-2.5, -1.1), (4.5, -1.1), (4.5, 5.1)], 2.92, 'steel', .8); limb(p, (4.9, -1.2, .3), (2.8, -1.2, 2.8), .5, .9, .5, .9, 'steel')
    pumpjack(p, 8, -3.6, 0); pumpjack(p, 5, -3.6, 0)
    for i in range(3): silo(p, -9.4, -1.6 + i * 3.4, .22, 1.35, 3.3)
    p.box(-7.7, 1.8, .2, .2, 10.2, .6, 'concreteD'); p.box(-11.2, 1.8, .2, .2, 10.2, .6, 'concreteD'); [pipe(p, [(-8, -1.6 + i * 3.4, .7), (-6, -1.6 + i * 3.4, .7)], .12, 'rust', 6) for i in range(3)]; pipe(p, [(-6, -2.2, .7), (-6, 6, .7), (-2.3, 6, .7), (-2.3, 4, 1.2)], .15, 'rust', 6); pipe(p, [(-6, -1, .7), (-4, -1, .7), (-4, -6.7, .7), (8, -6.7, .7)], .12, 'hazard', 6)
    for i in range(4): m = ('white', 'canvas', 'blue', 'rust')[i]; container(p, -9.6 + i % 2 * 4.4, -7.4 + i // 2 * 1.7, .22, 4, 1.5, 1.6, m)
    for i in range(3): y = 1.6 + i * 2.3; p.box(8.4, y, .22, 5, 1.5, .4, 'dark'); block(p, 9.2, y, .6, 2.6, 1.3, 1.1, 'blue' if i == 1 else 'white', .06); block(p, 6.8, y, .6, 1.3, 1.3, 1.3, 'grey', .05); fan(p, 6.8, y, 1.88, .42, i % 2); pipe(p, [(5.9, y, 1), (5.2, y, 1), (5.2, 2, 1)], .08, 'hazard', 5)
    lattice(p, 10.4, 7.6, .2, 9, .6, .4, 6, r=.05, brace=.03); tube(p, (10.4, 7.6, .2), (10.4, 7.6, 9.9), .12, 'dark', n=6); turned(p, (10.4, 7.6, 9.8), UP, [(.14, 0), (.24, .4)], 'dark', 8); fence(p, 23.4, 17.4, 5); [lamp(p, x, 8.2, .2, 4.4) for x in (-6, 5)]; return p


def pipeline():
    p = Part(); ground(p, 7.8, 7.8); top = hall(p, -1.4, 1.5, .22, 3.6, 3.4, 2.3, 'grey', edge=.18, plinth=.25); p.box(-1.4, 1.5, top - .02, 3.4, 3.2, .06, 'blue'); fan(p, -2.1, 1.5, top + .02, .55); fan(p, -.7, 1.5, top + .02, .55, 1)
    p.box(-2.2, -.24, .4, .8, .08, 1.6, 'dark'); p.box(-.7, -.24, 1.2, 1.1, .08, .6, 'glow')
    tube(p, (-3.9, -2, .95), (3.9, -2, .95), .36, 'hazard', n=10)
    for x in (-3.3, -1.2, 1.2, 3.3): turned(p, (x - .07, -2, .95), (1, 0, 0), [(.5, 0), (.5, .14)], 'steel', 10, False)
    for x in (-2.2, 2.2): block(p, x, -2, .2, .8, .9, .5, 'concreteD', .05); turned(p, (x, -2, 1.2), UP, [(.3, 0), (.3, .35), (.1, .4), (.1, .9)], 'steel', 8); turned(p, (x, -2, 2.05), UP, [(.42, 0), (.42, .07), (.34, .07), (.34, 0)], 'valve', 10, False, (False, False)); p.box(x, -2, 2.06, .74, .06, .05, 'valve'); p.box(x, -2, 2.06, .06, .74, .05, 'valve')
    pipe(p, [(0, -2, 1), (0, -2, 1.9), (0, -.3, 1.9)], .2, 'rust'); silo(p, 2.3, 1.9, .22, .75, 2.2, 'white', True, 12); pipe(p, [(2.3, .9, .7), (2.3, -.5, .7), (2.3, -1.7, .9)], .14, 'steel', 6); p.box(.55, 2.6, .9, .1, .5, .5, 'level'); return p


# ---------------------------------------------------------------- production
def vehicle_works():
    p = Part(); p.box(0, -1.5, 0, 23.7, 21, .22, 'asphalt'); w, d, h = 19.6, 10.8, 4.9; y0 = 2.6; f = y0 - d / 2
    p.box(0, y0, .2, w + .2, d + .2, .5, 'concreteD'); p.box(0, y0 + .5, .7, w, d - 1, h - .7, 'grey') # back part; the front row is open bays
    p.box(0, f + .5, h - 1.2, w, 1.02, 1.2, 'grey'); [p.box(x, f + .5, .7, 1.1 if abs(x) > 9 else 1.6, 1.02, h - 1.9, 'grey') for x in (-9.25, -3.2, 3.2, 9.25)]
    for i in range(6): # saw-tooth roof: glass to one side, solar on the slope
        x = -w / 2 + (i + .5) * w / 6; a, b = x - w / 12, x + w / 12 - .12; y1, y2 = f, y0 + d / 2
        p._add([(a, y1, h), (b, y1, h), (b, y2, h), (a, y2, h), (b, y1, h + 1.6), (b, y2, h + 1.6)], [(0, 1, 4), (2, 3, 5), (3, 0, 4, 5)], 'steel'); p._add([(b, y1, h), (b, y2, h), (b, y2, h + 1.6), (b, y1, h + 1.6)], [(0, 1, 2, 3)], 'dark'); [p.box(b + .02, y1 + .9 + j * 1.78, h + .3, .05, 1.5, 1.0, 'glass' if (i + j) % 4 == 0 else 'glow') for j in range(6)]
        n = Vector((-1.6, 0, b - a)).normalized() * .07
        for j in range(5): q = y1 + .5 + j * 2; p._add([Vector((a + (b - a) * u, v, h + 1.6 * u)) + n for u, v in ((.12, q), (.9, q), (.9, q + 1.8), (.12, q + 1.8))], [(0, 1, 2, 3)], 'pv')
    for k, x in enumerate((-6, 0, 6)): # bays with roller doors
        p.box(x, f + .98, .3, 4.8, .06, 3.3, 'dark'); p.box(x, f + .9, 2.9, 4.4, .05, .12, 'glow'); p.box(x, f - .06, 3.72, 5.2, .16, .3, 'hazard'); [p.box(x + s * 2.6, f - .15, .2, .28, .28, 1.3, 'hazard') for s in (-1, 1)]
        def door():
            p.box(x, f + .12, .25, 4.9, .1, 3.45, 'white'); [p.box(x, f + .05, .5 + i * .42, 4.9, .05, .08, 'steel') for i in range(8)]
        if k == 1:
            with moving(p, DOOR, (x, f, 3.72)): door()
        elif k == 0: door()
        else: block(p, x, f + .5, .25, 2.2, .7, 1.1, 'camoB', .08); p.box(x + 1.7, f + .7, .25, .5, .4, 1.8, 'rust')
    band(p, 0, y0, h - .55, w, d, .42); [cooler(p, x, y0 + d / 2 + .95, .22, 2, True, .5) for x in (-5, 0, 5)]; [pipe(p, [(w / 2, y, 1), (w / 2 + .5, y, 1), (w / 2 + .5, y, 4), (w / 2, y, 4)], .13, 'steel', 6) for y in (0, .6, 5)]; block(p, w / 2 + .7, 3, .2, 1, 1.8, 1.6, 'grey', .05)
    # gantry crane over the yard
    for s in (-1, 1): [lattice(p, s * 10.6, y, .2, 4.9, .6, .6, 4, 'hazard', .07, .035) for y in (-10.6, -4.9)]; block(p, s * 10.6, -7.75, 5.1, .5, 7, .45, 'hazard', .05)
    for y in (-8.5, -7.3): block(p, 0, y, 5.55, 21.8, .34, .55, 'hazard', .05)
    p.box(-7, -8.72, 5.7, 1.6, .06, .3, 'dark')
    with moving(p, SLIDE, (0, -7.9, 0), 6, 6.5):
        block(p, 0, -7.9, 6.1, 1.5, 1.9, .55, 'blue', .06); [tube(p, (s * .3, -7.9, 3.4), (s * .3, -7.9, 6.1), .03, 'dark', n=3, smooth=False) for s in (-1, 1)]; block(p, 0, -7.9, 3.0, 1, .4, .42, 'hazard', .06); block(p, 0, -7.9, 1.9, 2.6, 1.7, .55, 'camoB', .08); [tube(p, (s * .4, -7.9, 3.0), (s * 1.1, -7.9, 2.4), .025, 'dark', n=3, smooth=False) for s in (-1, 1)]
    r = random.Random(3)
    for i in range(5): p.box(-8.6 + i % 3 * 1.5, -10.6 + i // 3 * 1.4, .22, 1.2, 1.1, r.uniform(.6, 1.1), r.choice(('canvas', 'steel', 'rust')), r.uniform(-.2, .2))
    [turned(p, (7.6 + i % 3 * .5, -10.8 + i // 3 * .5, .22), UP, [(.2, 0), (.2, .62)], ('blue', 'rust', 'hazard')[i % 3], 7) for i in range(6)]; [p.box(x, -7.8, .22, .14, 6.4, .02, 'white') for x in (-2.6, 2.6)]; return p


def barracks():
    p = Part(); ground(p, 15.6, 11.4)
    for s in (-1, 1):
        x = s * 4; top = hall(p, x, 1.4, .22, 6.3, 7.6, 2.9, 'ochre', edge=.26); p.box(x, 1.4, top - .02, 5.8, 7.1, .1, 'sedum'); band(p, x, 1.4, 2.72, 6.3, 7.6, .32)
        windows(p, x - 3, x - .7, -2.44, 1.25, 2, .95, dark=(0,) if s > 0 else ()); windows(p, x + .7, x + 3, -2.44, 1.25, 2, .95, dark=(1,) if s < 0 else ()); p.box(x, -2.46, .45, 1.1, .1, 1.95, 'dark'); block(p, x, -2.9, 2.45, 1.7, 1, .12, 'blue', .03); p.box(x, -2.9, .2, 1.5, .9, .14, 'concreteD')
        side_windows(p, -2, 5, x + s * 3.17, 1.25, 4, .95, s, (2,)); [panels(p, x, .6 + i * 2.1, top + .55, 5, 1.6, 5) for i in range(2)]; cooler(p, x, -1.3, top + .06, 2, True, .4); turned(p, (x + 2.3, 4.3, top), UP, [(.16, 0), (.16, .7), (.28, .72), (.25, .95)], 'steel', 7)
    p.box(0, 2, .22, 1.8, 5, 2.3, 'glass'); [p.box(0, -.2 + i * 1.1, .22, 1.9, .1, 2.35, 'steel') for i in range(5)]; block(p, 0, 2, 2.55, 2.3, 5.6, .16, 'blue', .04)
    # training yard: wall, bars, flag
    barrier(p, -4.7, -4.9, 5); barrier(p, 4.7, -4.9, 5); tube(p, (0, -4.6, .2), (0, -4.6, 6), .06, 'steel', n=5)
    with moving(p, SWING, (0, -4.6, 5), 25, .3): p._add([(.06, -4.6, 4.7), (1.0, -4.52, 4.66), (1.9, -4.64, 4.7), (1.9, -4.64, 5.8), (1.0, -4.52, 5.76), (.06, -4.6, 5.8)], [(0, 1, 4, 5), (1, 2, 3, 4)], 'blue', None, True)
    [p.box(x, -3.7, .2, .1, .1, 1.7, 'steel') for x in (-7.2, -6, -4.8)]; p.box(-6, -3.7, 1.85, 2.5, .08, .08, 'steel'); [lamp(p, x, -5.3, .2, 3.2, -1) for x in (-1.6, 1.6)]; container(p, 6.4, 5.2, .22, 2, .8, 1, 'canvas'); return p


def salvage_yard():
    p = Part(); ground(p, 19.7, 15, 'asphalt'); r = random.Random(11)
    top = hall(p, -5, 2.8, .22, 8.6, 7.6, 3.9, 'grey', edge=.24); band(p, -5, 2.8, 3.55, 8.6, 7.6, .4); p.box(-5, -1.06, .4, 4.6, .12, 2.8, 'dark'); p.box(-5, -1.0, 2.6, 4.2, .06, .14, 'glow'); [p.box(-5 + s * 2.5, -1.3, .2, .25, .25, 1.1, 'hazard') for s in (-1, 1)]; [p.box(-9.1 + i * 1.02, -1.04, .7, .16, .1, 3, 'steel') for i in (0, 1, 7, 8)]
    [panels(p, -5, .6 + i * 2.1, top + .55, 7.6, 1.6, 7) for i in range(3)]; cooler(p, -5, 6.0, top, 3, True, .42); side_windows(p, 0, 6, -9.34, 2.2, 4, .8, -1, (1,))
    # shredder: hopper, drum, conveyor
    block(p, 3.4, 3.6, .22, 3.6, 3, 2.2, 'rust', .08); loft(p, [[(2.4, 2.8, 2.4), (4.4, 2.8, 2.4), (4.4, 4.4, 2.4), (2.4, 4.4, 2.4)], [(1.2, 1.7, 4.2), (5.6, 1.7, 4.2), (5.6, 5.5, 4.2), (1.2, 5.5, 4.2)]], 'hazard', caps=(True, False)); p.box(3.4, 3.6, 3.7, 3.4, 2.8, .1, 'rust')
    for k, x in enumerate((2.7, 4.1)): # cutting drums
        with moving(p, NOD, (x, 3.6, 3.9), 40): [p.box(x + r.uniform(-.4, .4), 3.6 + r.uniform(-1, 1), 3.75, .7, .7, .35, r.choice(('steel', 'rust')), r.random() * 3) for _ in range(3)]
    limb(p, (1.5, 4, 1.2), (-.9, 4, 3.0), .25, 1, .25, 1, 'steel'); [p.box(5.25, 3.6 + s, 1.0, .1, .7, .7, 'dark') for s in (-.8, .8)]; block(p, 6.4, 3.6, .22, 1.8, 1.8, 1.6, 'blue', .06); fan(p, 6.4, 3.6, 1.8, .5)
    # crane with a grab
    turned(p, (6.4, -2.4, .22), UP, [(1.1, 0), (1.0, .5), (.55, .6), (.5, 2.5)], 'concreteD', 10)
    with moving(p, SWING, (6.4, -2.4, 2.6), 5, .75):
        block(p, 6.4, -2.4, 2.65, 1.7, 1.9, .5, 'hazard', .06); block(p, 6.95, -2.8, 3.1, .8, 1.0, 1.1, 'blue', .05); p.box(6.95, -3.32, 3.4, .6, .05, .6, 'glass'); block(p, 6.2, -1.6, 3.1, 1.3, .7, .8, 'dark', .05)
        limb(p, (6.1, -2.6, 3.1), (4.6, -3.7, 6.2), .34, .34, .28, .28, 'hazard'); tube(p, (4.6, -3.7, 6.2), (2.4, -4.9, 4.9), .16, 'hazard', .12, 6); tube(p, (5.7, -2.7, 3.2), (4.9, -3.4, 5.1), .08, 'steel', n=5); tube(p, (2.4, -4.9, 4.9), (2.4, -4.9, 3.6), .04, 'dark', n=4); turned(p, (2.4, -4.9, 3.2), UP, [(.2, 0), (.3, .2), (.15, .45)], 'dark', 7)
        for k in range(5): a = k * 2 * pi / 5; c, s = math.cos(a), math.sin(a); tube(p, (2.4 + .2 * c, -4.9 + .2 * s, 3.3), (2.4 + .65 * c, -4.9 + .65 * s, 2.8), .07, 'dark', n=4); tube(p, (2.4 + .65 * c, -4.9 + .65 * s, 2.8), (2.4 + .3 * c, -4.9 + .3 * s, 2.25), .06, 'dark', .02, 4)
    for cx, cy, n, tall, ms in ((2.2, -4.9, 26, 1.5, ('rust', 'steel', 'dark', 'rust')), (8, 5.9, 10, .9, ('white', 'steel', 'grey'))):
        for i in range(n): x, y = r.gauss(0, 1.0), r.gauss(0, .75); p.box(cx + x, cy + y, .2 + max(0, tall - .7 * math.hypot(x, y)) * r.random(), r.uniform(.4, 1.2), r.uniform(.4, 1.1), r.uniform(.25, .7), r.choice(ms), r.random() * 3, r.gauss(0, .3), r.gauss(0, .3))
    for i in range(4): x = -8 + i * 2.3; m = ('blue', 'rust', 'canvas', 'blue')[i]; [p.box(x + a, -6.2, .22, .08, 1.3, 1.0, m) for a in (-.95, .95)]; [p.box(x, -6.2 + b, .22, 1.9, .08, 1.0, m) for b in (-.62, .62)]; p.box(x, -6.2, .6, 1.8, 1.2, .3, ('steel', 'rust', 'copper', 'dark')[i])
    lamp(p, 9, -6.6, .2, 4, -1); return p


def drone_pad():
    p = Part(); ground(p, 15.4, 15.4)
    for x in (-3.9, 3.9):
        for y in (-4.6, 1.7):
            turned(p, (x, y, .22), UP, [(2.75, 0), (2.75, .2), (2.6, .28)], 'asphalt', 8, False); turned(p, (x, y, .505), UP, [(2.3, 0), (2.3, .012), (2.12, .012), (2.12, 0)], 'white', 20, False, (False, False)); vs = lambda a: [(x + a * math.cos(k * pi / 10), y + a * math.sin(k * pi / 10), .515) for k in range(20)]
            p._add(vs(2.3) + vs(2.1), [(k, (k + 1) % 20, 20 + (k + 1) % 20, 20 + k) for k in range(20)], 'white')
            p.box(x, y, .5, 1.1, .24, .03, 'white'); [p.box(x + s * .6, y, .5, .24, 1.7, .03, 'white') for s in (-1, 1)]
            for k in range(8): a = k * pi / 4 + pi / 8; p.box(x + 2.52 * math.cos(a), y + 2.52 * math.sin(a), .48, .18, .18, .1, 'lampB')
            block(p, x + 2.1 * (1 if x < 0 else -1), y + 2.3, .22, .5, .5, 1.3, 'blue', .05); p.box(x + 2.1 * (1 if x < 0 else -1), y + 2.02, 1.0, .26, .05, .22, 'level')
    top = hall(p, -1, 6, .22, 11.6, 2.6, 2.9, 'timber', edge=.24); band(p, -1, 6, 2.65, 11.6, 2.6, .34); windows(p, -6.6, .4, 4.66, 1.2, 5, 1, dark=(2,)); p.box(2.6, 4.66, .4, 3, .1, 2.0, 'dark'); p.box(2.6, 4.6, 2.2, 2.8, .05, .12, 'glow'); panels(p, -3.8, 6, top + .5, 5.4, 1.8, 5, .2); cooler(p, 1.6, 6, top, 2, True, .45)
    # tower with a turning radar
    p.box(6.2, 6, .22, 1.9, 1.9, 4.6, 'concrete'); loft(p, [[(6.2 + a * 1.05, 6 + b * 1.05, 4.8) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(6.2 + a * 1.35, 6 + b * 1.35, 6.1) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]], 'glass'); block(p, 6.2, 6, 6.1, 3, 3, .22, 'blue', .05); tube(p, (6.2, 6, 6.3), (6.2, 6, 6.8), .12, 'steel', n=6)
    with moving(p, TURN, (6.2, 6, 6.8), 14): block(p, 6.2, 6, 6.8, 2.3, .22, .42, 'white', .05); p.box(6.2, 5.86, 6.88, 2.1, .06, .26, 'dark')
    p.rod((7.2, 6.9, 6.3), (7.2, 6.9, 8.6), .03, 'steel'); p.box(7.2, 6.9, 8.6, .16, .16, .16, 'tail')
    block(p, 0, -1.5, .22, 1.5, 6.5, .9, 'white', .05); [p.box(0, -4 + i * 1.65, 1.12, 1.3, 1.45, .05, 'pv') for i in range(4)]; [p.box(s * .78, -1.5, .5, .04, 5.6, .1, 'level') for s in (-1, 1)]
    tube(p, (-7.2, -7.1, .2), (-7.2, -7.1, 3.2), .05, 'steel', n=4)
    with moving(p, SWING, (-7.2, -7.1, 3.1), 18, .5): turned(p, (-7.2, -7.1, 3.05), (1, .15, -.12), [(.26, .1), (.2, .8), (.12, 1.6)], 'hazard', 7, True, (False, False))
    return p


# ---------------------------------------------------------------- defence
def bags(p, r, a0, a1, rows=3):
    rnd = random.Random(2)
    for k in range(rows):
        n = int((a1 - a0) * r / .72)
        for i in range(n): a = a0 + (a1 - a0) * (i + (k % 2) * .5) / n; block(p, 0, 0, k * .26, .7, .4, .27, 'sand', .08, M=Matrix.Translation((r * math.cos(a), r * math.sin(a), .02)) @ Matrix.Rotation(a + pi / 2 + rnd.uniform(-.08, .08), 4, 'Z'))


def turret_base(ring=2.7):
    p = Part(); octo = lambda r, z: [(r * math.cos(pi / 8 + i * pi / 4), r * math.sin(pi / 8 + i * pi / 4), z) for i in range(8)]
    loft(p, [octo(3.5, 0), octo(3.35, .35), octo(2.6, .95)], 'concrete'); turned(p, (0, 0, .95), UP, [(1.75, 0), (1.75, .3), (1.6, .45)], 'dark', 16, False)
    for i in range(8): a = i * pi / 4; p.box(2.75 * math.cos(a), 2.75 * math.sin(a), .62, .5, .9, .06, 'blue' if i % 2 else 'concreteD', a, ry=.62)
    for i in range(12): a = i * pi / 6; p.box(1.67 * math.cos(a), 1.67 * math.sin(a), 1.2, .12, .12, .1, 'steel', a)
    bags(p, 3.65, .35, pi - .35, 3); block(p, -2.6, 2.0, .3, .9, .7, .9, 'canvas', .06); return p


def turret_gun():
    """Twin automatic cannon."""
    p = Part(); ring = lambda k, z, dy=0.: [(x * k, y * k + dy, z) for x, y in ((-.6, -1.5), (.6, -1.5), (1.3, -.7), (1.35, .9), (.9, 1.6), (-.9, 1.6), (-1.35, .9), (-1.3, -.7))]
    turned(p, (0, 0, -.05), UP, [(1.35, 0), (1.35, .12)], 'dark', 14, False); loft(p, [ring(.95, .05), ring(1.02, .5), ring(.95, 1.0), ring(.68, 1.45, .12)], 'camoB')
    for s in (-1, 1):
        block(p, s * 1.45, .35, .3, .34, 1.7, .85, 'blue', .06); block(p, s * .42, -1.45, .45, .42, .7, .5, 'dark', .06)
        with moving(p, RECOIL, (0, 0, 0), 0, .45):
            tube(p, (s * .42, -1.6, .72), (s * .42, -3.0, .8), .15, 'camoB', .13, 8); tube(p, (s * .42, -3.0, .8), (s * .42, -4.4, .88), .085, 'dark', n=7); turned(p, (s * .42, -4.25, .87), (0, -1, .055), [(.1, 0), (.16, .04), (.16, .4), (.11, .46)], 'dark', 8, False)
        for i in range(2): tube(p, (s * .95, .7 + i * .3, 1.15), (s * 1.2, .6 + i * .3, 1.42), .08, 'dark', n=5)
    block(p, 0, .75, 1.42, 1.1, .9, .05, 'blue', .02); block(p, .55, -.3, 1.4, .42, .5, .38, 'dark', .05); p.box(.55, -.57, 1.5, .28, .04, .2, 'lens'); turned(p, (-.45, -.1, 1.42), UP, [(.3, 0), (.3, .1), (.2, .15)], 'camoB', 8, False)
    with moving(p, TURN, (-.3, 1.1, 1.75), 22): p.box(-.3, 1.1, 1.75, .9, .12, .3, 'white')
    tube(p, (-.3, 1.1, 1.45), (-.3, 1.1, 1.75), .06, 'steel', n=5); return p


def laser_base():
    p = turret_base(); block(p, 0, 3.1, .1, 2.2, 1.1, 1.5, 'white', .06); fan(p, -.5, 3.1, 1.58, .42); fan(p, .5, 3.1, 1.58, .42, 1); gauge(p, 0, 3.68, .4, 1.4, .8, 1); pipe(p, [(-.8, 2.6, .9), (-.8, 1.6, 1.1)], .12, 'hazard', 6); pipe(p, [(.8, 2.6, .9), (.8, 1.6, 1.1)], .12, 'dark', 6); return p


def laser_gun():
    """Beam director: a big lens between two trunnions."""
    p = Part(); turned(p, (0, 0, -.45), UP, [(1.35, 0), (1.35, .5), (1.2, .62)], 'camoB', 14, False)
    for s in (-1, 1): plate(p, [(-.8, .1), (.95, .1), (.7, 1.9), (.2, 2.25), (-.35, 2.05)], *sorted((s * 1.0, s * 1.42)), 'camoB', .06); turned(p, (s * 1.38, 0, 1.45), (s, 0, 0), [(.42, 0), (.42, .14), (.2, .18)], 'dark', 10, False); block(p, s * 1.52, .35, .15, .22, 1.0, .8, 'blue', .05)
    ax = (0, -1, .16); turned(p, (0, 1.1, 1.27), ax, [(.55, 0), (.85, .2), (.88, 1.0), (.88, 2.4), (.98, 2.5), (.98, 2.85), (.84, 2.85), (.8, 2.55)], 'white', 16, False, (True, False)); at = Vector((0, 1.1, 1.27)) + Vector(ax).normalized() * 2.6; turned(p, at, ax, [(.82, 0), (.5, .1), (.02, .14)], 'beam', 14, True, (False, False))
    for i in range(6): turned(p, Vector((0, 1.1, 1.27)) + Vector(ax).normalized() * (.35 + i * .18), ax, [(.96, 0), (.96, .06)], 'dark', 14, False)
    turned(p, Vector((0, 1.1, 1.27)) + Vector(ax).normalized() * 1.7, ax, [(.9, 0), (.9, .5)], 'blue', 16, True, (False, False)); tube(p, (0, .2, 2.4), (0, -1.0, 2.6), .17, 'dark', n=8); p.box(0, -1.02, 2.5, .2, .05, .2, 'lens'); [pipe(p, [(s * .5, 1.2, 1.3), (s * .7, 1.5, .9), (s * .7, 1.1, .1)], .08, 'dark', 5) for s in (-1, 1)]; return p
