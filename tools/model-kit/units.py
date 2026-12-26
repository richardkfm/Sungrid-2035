"""The units of the game: x to the right, front towards -y, z up, in metres before the scale in game.py.

What an army could drive in 2035: flat armour, turrets without a crew, cameras, electric lorries.
Parts that move carry a motion (see `Motion` in src/render/rig.ts). Everything added inside
`with moving(p, ...)` gets it. The shader turns the part around its pivot, so a unit stays one draw call.
"""
import math, random
from mathutils import Matrix, Vector
from kit import Part, pi
from pieces import *


# ---------------------------------------------------------------- small parts
def handle(p, a, b, out, m='gun', r=.02):
    """A grab rail from a to b, standing off the surface by `out`."""
    a, b, o = Vector(a), Vector(b), Vector(out); [tube(p, i, j, r, m, n=4, smooth=False, caps=(False, False)) for i, j in ((a, a + o), (a + o, b + o), (b + o, b))]


def cable(p, pts, r=.03, m='steel'):
    """A tow cable with an eye at both ends."""
    [tube(p, a, b, r, m, n=5, caps=(False, False)) for a, b in zip(pts, pts[1:])]; [p.box(*V(q) - V((0, 0, .06)), .1, .16, .1, 'gun') for q in (pts[0], pts[-1])]


def bolts(p, pts, axis, m='gun', r=.035): [turned(p, q, axis, [(r, 0), (r * .8, .025)], m, 6, False, (False, True)) for q in pts]


def roll(p, x, y, z, long, r=.13, m='cloth'):
    """A rolled tarpaulin across the vehicle, with two straps."""
    tube(p, (x - long / 2, y, z + r), (x + long / 2, y, z + r), r, m, n=8); [tube(p, (x + k * long * .28 - .025, y, z + r), (x + k * long * .28 + .025, y, z + r), r * 1.08, 'dark', n=8) for k in (-1, 1)]


def antenna(p, a, b, r=.014, hull=True):
    """A whip that bends. hull: it follows the rocking of the hull, on a turret only shots and wind move it."""
    a, b = Vector(a), Vector(b); n = 4
    with moving(p, WHIP, a, int(hull), b.z - a.z): [tube(p, a.lerp(b, i / n), a.lerp(b, (i + 1) / n), r, 'dark', n=4, caps=(False, False)) for i in range(n)]


# ---------------------------------------------------------------- running gear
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
        p.move = (TRACK, along, 0 if side < 0 else 1, 0., 0.)
        p._add([(x0, *a), (x1, *a), (x1, *b), (x0, *b)], [(0, 1, 2, 3)], 'track')
        for x, flip in ((x0, False), (x1, True)):
            f = (0, 1, 2, 3) if flip else (3, 2, 1, 0); p._add([(x, *a), (x, *b), (x, *ib), (x, *ia)], [f], 'track')
        run += long
    p.move = None


def scout(p, x, y, z, s=1.):
    """A camera head that looks around on its own."""
    with moving(p, LOOK, (x, y, z)): optic(p, x, y, z, s)


# ---------------------------------------------------------------- tank
def tank_hull():
    p = Part(); wheels = [(-2.35 + i * .93, .4, .36) for i in range(6)]; front, back = (-3.12, .72, .3), (3.1, .7, .32)
    for s in (-1, 1):
        x0, x1 = sorted((s * 1.18, s * 1.82)); track(p, s, x0, x1, wheels + [front, back])
        for y, z, r in wheels + [front, back]:
            with moving(p, WHEEL, (s * 1.5, y, z), int(s > 0), r): turned(p, (s * 1.3, y, z), (s, 0, 0), [(r, 0), (r, .37), (r * .8, .46), (r * .74, .36), (r * .24, .4)], 'milD', 12, False, (False, True)); [p.box(s * 1.7, y + .2 * math.cos(TAU * i / 3), z + .2 * math.sin(TAU * i / 3) - .04, .06, .08, .08, 'dark') for i in range(3)]
        # one flat skirt in three parts, cut off towards the rear
        for a, b, low, low2 in ((-3.3, -1.25, .74, .58), (-1.2, .95, .58, .58), (1.0, 3.3, .58, .84)): plate(p, [(a, low), (b, low2), (b, 1.4), (a, 1.4 if a > -3 else 1.12)], *sorted((s * 1.84, s * 1.98)), 'blue' if a == -1.2 else 'mil', .03)
        plate(p, [(-3.45, 1.14), (3.4, 1.14), (3.4, 1.42), (-2.9, 1.42)], *sorted((s * 1.1, s * 1.9)), 'mil', .04)
        p.box(s * 1.45, -3.42, 1.2, .5, .05, .06, 'lampC'); p.box(s * 1.45, 3.42, 1.22, .5, .04, .07, 'tail'); vol(p, s * 1.5, 1.9, 1.42, .55, 2.0, .16, 'milD', .06, 2)
    plate(p, [(-3.3, .62), (-2.8, .42), (3.0, .42), (3.42, .8), (3.42, 1.44), (-1.7, 1.46), (-3.62, .98)], -1.16, 1.16, 'mil', .05)
    for i in range(5): p.box(0, 1.75 + i * .3, 1.45, 1.8, .16, .05, 'gun')
    for x in (-.6, 0, .6): vol(p, x, -1.72, 1.36, .5, .5, .13, 'milD', .08, 2); p.box(x, -1.98, 1.4, .34, .03, .07, 'lens') # hatches of the three crew
    turned(p, (0, .15, 1.44), UP, [(1.2, 0), (1.2, .08)], 'gun', 20, False)
    slope = lambda y: .98 + (y + 3.62) * .25 # height of the front armour
    for s in (-1, 1):
        bolts(p, [(s * 1.98, y, z) for y in (-2.9, -1.65, -.95, .7, 1.3, 2.9) for z in (.74, 1.28) if z > 1 or -2 < y < 2], (s, 0, 0)); p.box(s * 1.45, 3.5, .5, .62, .03, .62, 'dark')
        block(p, s * .8, -3.5, .72, .16, .22, .2, 'gun', .04); block(p, s * .7, 3.44, .72, .16, .18, .2, 'gun', .04); p.box(s * 1.45, -3.3, 1.19, .56, .04, .1, 'gun')
        cable(p, [(s * 1.62, -2.5, 1.45), (s * 1.75, -1.6, 1.46), (s * 1.74, .2, 1.46), (s * 1.6, .8, 1.46)]); handle(p, (s * 1.3, 2.2, 1.58), (s * 1.3, 2.9, 1.58), (0, 0, .09)); p.box(s * 1.5, 1.35, 1.42, .5, .5, .14, 'mil'); p.box(s * 1.775, 1.9, 1.5, .02, .3, .05, 'gun')
        p.box(s * .55, 3.43, .95, .7, .05, .3, 'gun'); [p.box(s * .55, 3.46, .98 + i * .085, .66, .03, .03, 'dark') for i in range(3)]
    for i in range(5): p.box(-.62 + i * .31, -2.75, slope(-2.75) - .01, .27, .34, .08, 'track', rx=.245); p.box(-.62 + i * .31, -2.75, slope(-2.75) + .07, .08, .3, .03, 'gun', rx=.245) # spare links as extra armour
    p.box(0, -3.1, slope(-3.1), 1.9, .05, .1, 'mil', rx=.245); return p


def tank_gun():
    """Flat turret with nobody in it."""
    p = Part(); half = [(.36, -2.05), (.95, -1.3), (1.28, .1), (1.28, 1.7), (1.05, 2.1)]
    loft(p, [sym(half, .02, .84), sym(half, .22), sym(half, .4, .98), sym(half, .66, .74, .12)], 'mil')
    for s in (-1, 1):
        p._add([(s * .5, -1.92, .24), (s * .95, -1.34, .24), (s * .9, -1.22, .42), (s * .48, -1.8, .42)][::s], [(0, 1, 2, 3)], 'gun'); p.box(s * 1.285, .9, .23, .015, 1.2, .14, 'blue')
        vol(p, s * .98, 1.35, .5, .34, .8, .2, 'milD', .05, 2); [turned(p, (s * 1.0, -.35 + i * .22, .5), (s * .8, -.25, .6), [(.065, 0), (.065, .2)], 'dark', 6, False) for i in range(3)]
    with moving(p, RECOIL, (0, -1.7, .34), 0, .55):
        plate(p, [(-3.9, .24), (-1.7, .16), (-1.7, .52), (-3.9, .5)], -.17, .17, 'mil', .05); tube(p, (0, -3.8, .37), (0, -5.9, .43), .095, 'gun', .09, 12); plate(p, [(-6.3, .3), (-5.8, .3), (-5.8, .57), (-6.3, .57)], -.17, .17, 'gun', .04); [p.box(s * .165, -6.05, .36, .02, .3, .14, 'dark') for s in (-1, 1)]
    vol(p, 0, -1.75, .1, .7, .7, .5, 'milD', .1, 2); scout(p, .5, -.5, .64, 1.15); p.box(0, 1.3, .655, 1.5, 1.3, .02, 'blue')
    # remote cannon against drones
    turned(p, (-.35, .35, .64), UP, [(.26, 0), (.2, .16)], 'gun', 12, False); antenna(p, (.85, 1.8, .55), (.9, 1.95, 1.9), hull=False)
    with moving(p, LOOK, (-.35, .35, .64)): vol(p, -.35, .35, .8, .42, .62, .28, 'milD', .06, 2); tube(p, (-.35, .1, .94), (-.35, -1.15, 1.0), .04, 'gun', n=8); vol(p, -.06, .4, .82, .14, .36, .26, 'gun', .04, 2)
    # basket at the back with the crew's gear, sensors against incoming rockets, handles and lids
    for z in (.16, .5): tube(p, (-.98, 2.62, z), (.98, 2.62, z), .025, 'gun', n=4); [tube(p, (s * .98, 2.05, z), (s * .98, 2.62, z), .025, 'gun', n=4) for s in (-1, 1)]
    [tube(p, (-.98 + i * .49, 2.62, .16), (-.98 + i * .49, 2.62, .5), .02, 'gun', n=4) for i in range(5)]; p.box(0, 2.35, .13, 1.96, .55, .03, 'gun'); roll(p, -.25, 2.38, .16, 1.25, .16); canister(p, .62, 2.36, .16); canister(p, .86, 2.36, .16, 'mil')
    for s in (-1, 1):
        handle(p, (s * 1.27, -.1, .34), (s * 1.27, .22, .34), (s * .08, 0, .02)); block(p, s * .78, -1.05, .62, .2, .2, .16, 'gun', .03); p.box(s * .78, -1.155, .66, .12, .02, .08, 'lens'); bolts(p, [(s * x, y, .655) for x, y in ((.55, -1.35), (.92, -.5), (.95, .4))], UP)
    p.box(0, .35, .655, .42, .5, .03, 'milD'); p.box(.45, .3, .655, .3, .3, .05, 'milD'); cable(p, [(.1, -.6, .67), (.18, 0, .67), (.2, .5, .67)], .018, 'dark'); turned(p, (.8, .9, .6), UP, [(.09, 0), (.09, .1), (.03, .1), (.03, .3), (.1, .32), (.1, .36)], 'gun', 8, False); return p


# ---------------------------------------------------------------- wheeled carrier
def carrier_hull():
    p = Part()
    for i, y in enumerate((-2.62, -1.05, .85, 2.35)): [wheel(p, s, s * 1.2, y, .62, .46, i < 2, 'gun') for s in (-1, 1)]; tube(p, (-1, y, .62), (1, y, .62), .1, 'dark', n=6)
    plate(p, [(-3.2, .6), (3.3, .6), (3.7, 1.0), (3.7, 1.4), (-3.9, 1.4), (-3.75, 1.05)], -.92, .92, 'milD', .06)
    loft(p, [[(-1.45, -3.9, 1.32), (1.45, -3.9, 1.32), (1.45, 3.7, 1.32), (-1.45, 3.7, 1.32)], [(-1.45, -3.6, 1.6), (1.45, -3.6, 1.6), (1.45, 3.75, 1.6), (-1.45, 3.75, 1.6)], [(-1.12, -1.9, 2.36), (1.12, -1.9, 2.36), (1.12, 3.6, 2.36), (-1.12, 3.6, 2.36)]], 'mil')
    p._add([(x, y, z + .02) for x, y, z in ((-1.0, -2.62, 2.045), (1.0, -2.62, 2.045), (.95, -2.14, 2.26), (-.95, -2.14, 2.26))], [(0, 1, 2, 3)], 'glassB') # narrow window
    for s in (-1, 1):
        for y0, y1 in ((-1.9, .1), (.16, 1.9), (1.96, 3.6)): # flat add-on plates on the slope
            n = V((s * .76, 0, .33)).normalized() * .05; at = lambda y, t: V((s * (1.45 - .33 * t), y, 1.6 + .76 * t)) + n; q = [at(y0, .1), at(y1, .1), at(y1, .82), at(y0, .82)]; e = [v - n * 1.2 for v in q]; q, e = (q, e) if s > 0 else (q[::-1], e[::-1]); p._add(q + e, [(0, 1, 2, 3)] + [(k, k + 4, (k + 1) % 4 + 4, (k + 1) % 4) for k in range(4)], 'mil' if y0 != .16 else 'blue')
        p.box(s * 1.46, .6, 1.4, .02, 4.4, .14, 'blue'); p.box(s * .95, -3.92, 1.4, .8, .04, .07, 'lampC'); p.box(s * 1.1, 3.78, 1.42, .4, .04, .08, 'tail'); vol(p, s * .8, 2.9, 2.36, .5, 1.1, .16, 'milD', .06, 2)
    p.box(0, 2.75, 2.36, 1.0, 1.4, .02, 'blue')
    plate(p, [(3.6, .95), (3.82, .95), (3.72, 2.2), (3.5, 2.2)], -.7, .7, 'milD', .03); [turned(p, (x, y, 2.35), UP, [(.3, 0), (.3, .07), (.24, .1)], 'milD', 14, False) for x, y in ((0, 2.75),)]; [p.box(0, -1.5 + i * .16, 2.36, 1.1, .09, .04, 'gun') for i in range(4)]; antenna(p, (-1, 3.3, 2.3), (-1.04, 3.5, 4.1), .015)
    nose = lambda y: 1.6 + (y + 3.6) * .447 # height of the front slope
    [p.box(x, -3.0, nose(-3.0) - .01, .62, .5, .05, 'milD', rx=.42) for x in (-.55, .55)]; p.box(0, -3.52, nose(-3.52), 2.3, .05, .12, 'mil', rx=.42); [p.box(x, -2.2, 2.2, .26, .16, .14, 'gun') for x in (-.5, 0, .5)]; [p.box(x, -2.285, 2.25, .2, .02, .07, 'lens') for x in (-.5, 0, .5)]
    for s in (-1, 1):
        for y in (-1.85, .95, 1.6): p.box(s * 1.47, y - .1, 1.12, .08, .3, .05, 'gun'); p.box(s * 1.45, y - .1, 1.1, .03, .04, .3, 'gun') # steps
        out = V((s * .92, 0, .4)); n = lambda y, t: V((s * (1.45 - .33 * t), y, 1.6 + .76 * t)) + out * .06
        bolts(p, [n(y, t) for y in (-1.78, -.02, .28, 1.78, 2.08, 3.48) for t in (.2, .72)], out); handle(p, n(-1.4, .5), n(-.5, .5), out * .09); handle(p, n(2.3, .5), n(3.2, .5), out * .09)
        cable(p, [(s * 1.5, 1.95, 1.6), (s * 1.5, 2.7, 1.56), (s * 1.5, 3.5, 1.6)]); block(p, s * .72, -3.76, .92, .14, .2, .2, 'gun', .04); [p.box(s * 1.2, y + .78, .5, .44, .03, .5, 'dark') for y in (-2.62, 2.35)]
        tube(p, (s * 1.0, .4, 2.36), (s * 1.0, 2.2, 2.4), .02, 'gun', n=4)
    tube(p, (1.18, .9, 2.2), (1.3, 2.0, 2.3), .09, 'gun', n=8); [tube(p, (1.2 + .011 * i, 1.05 + i * .2, 2.215 + i * .018), (1.205 + .011 * i, 1.12 + i * .2, 2.22 + i * .018), .12, 'steel', n=8) for i in range(4)] # generator exhaust in its shield
    roll(p, -.05, 1.55, 2.37, 1.5, .13); canister(p, -.85, 1.95, 2.36); p.box(0, 3.83, 1.55, .9, .05, .06, 'gun'); handle(p, (.45, 3.72, 1.9), (.45, 3.76, 1.5), (0, .08, 0)); return p


def carrier_gun():
    p = Part(); half = [(.3, -1.05), (.62, -.6), (.8, .8), (.6, 1.1)]; turned(p, (0, 0, -.05), UP, [(.8, 0), (.8, .1)], 'gun', 18, False); loft(p, [sym(half, .03, .88), sym(half, .2), sym(half, .36, .97), sym(half, .58, .72, .05)], 'mil'); vol(p, 0, -.95, .12, .36, .4, .34, 'milD', .05, 2)
    with moving(p, RECOIL, (0, -1.05, .3), 0, .22): p.box(0, -1.5, .22, .16, .9, .18, 'milD'); tube(p, (0, -1.9, .31), (0, -3.1, .35), .05, 'gun', n=8); turned(p, (0, -3.0, .345), (0, -1, .03), [(.05, 0), (.08, .02), (.08, .3), (.055, .32)], 'dark', 8, False)
    for s in (-1, 1): vol(p, s * .98, .15, .14, .28, 1.25, .34, 'milD', .04, 2); p.box(s * .98, -.485, .2, .2, .03, .22, 'gun'); p.box(s * 1.13, .15, .24, .015, .8, .12, 'blue')
    scout(p, .3, -.2, .56, .85); [turned(p, (s * .55, -.62 + i * .16, .4), (s * .7, -.5, .5), [(.055, 0), (.055, .18)], 'dark', 6, False) for s in (-1, 1) for i in range(2)]; p.box(-.25, .5, .57, .5, .5, .035, 'milD'); handle(p, (-.4, .8, .58), (-.1, .8, .58), (0, 0, .07)); bolts(p, [(s * 1.12, y, z) for s in (-1, 1) for y in (-.35, .68) for z in (.2, .42)], UP); return p


# ---------------------------------------------------------------- scout car
def buggy_hull():
    p = Part()
    for y in (-1.5, 1.45):
        for s in (-1, 1): wheel(p, s, s * 1.06, y, .54, .36, y < 0, 'gun', n=16); tube(p, (s * .4, y, .55), (s * .95, y, .54), .07, 'gun', n=6); plate(p, [(y - .72, .98), (y - .5, 1.2), (y + .5, 1.2), (y + .72, .98)], *sorted((s * .78, s * 1.24)), 'milD', .03)
    plate(p, [(-2.2, .62), (-1.9, .42), (2.0, .42), (2.3, .7), (2.3, 1.1), (-2.1, 1.0)], -.76, .76, 'mil', .05)
    loft(p, [[(-.7, -2.28, .82), (.7, -2.28, .82), (.8, -.95, .82), (-.8, -.95, .82)], [(-.62, -2.12, 1.02), (.62, -2.12, 1.02), (.8, -.95, 1.26), (-.8, -.95, 1.26)]], 'mil')
    # closed cabin: dark glass in one piece under a flat roof
    loft(p, [[(-.82, -1.0, 1.0), (.82, -1.0, 1.0), (.82, 1.0, 1.0), (-.82, 1.0, 1.0)], [(-.8, -1.02, 1.24), (.8, -1.02, 1.24), (.8, 1.02, 1.24), (-.8, 1.02, 1.24)]], 'mil'); loft(p, [[(-.79, -1.0, 1.24), (.79, -1.0, 1.24), (.79, .95, 1.24), (-.79, .95, 1.24)], [(-.62, -.38, 1.9), (.62, -.38, 1.9), (.62, .85, 1.9), (-.62, .85, 1.9)]], 'glassB'); vol(p, 0, .24, 1.88, 1.36, 1.4, .1, 'blue', .12, 2)
    for s in (-1, 1): [tube(p, (s * .8, y0, 1.24), (s * .635, y1, 1.9), .045, 'milD', n=5) for y0, y1 in ((-1.0, -.38), (.1, .2), (.96, .86))]; p.box(s * .83, 0, 1.05, .015, 1.5, .13, 'blue'); p.box(s * .42, -2.27, .9, .42, .04, .06, 'lampC'); p.box(s * .55, 2.31, .9, .3, .03, .07, 'tail')
    vol(p, 0, 1.68, 1.08, 1.4, 1.1, .3, 'milD', .1, 2); p.box(0, 1.68, 1.38, 1.1, .85, .04, 'gun'); p.box(0, -1.55, 1.155, .5, .8, .015, 'blue', rx=.2); turned(p, (0, .3, 1.97), UP, [(.32, 0), (.3, .1)], 'gun', 14, False); antenna(p, (-.65, 2.1, 1.3), (-.7, 2.25, 3.1))
    # bar in front of the bumper, winch, wipers, spare wheel, cans, roof rails and lamps
    tube(p, (-.6, -2.42, .72), (.6, -2.42, .72), .035, 'gun', n=6); tube(p, (-.45, -2.42, 1.06), (.45, -2.42, 1.06), .03, 'gun', n=6); [tube(p, (s * x, -2.42, .55), (s * x, -2.42, 1.06), .03, 'gun', n=5) for s in (-1, 1) for x in (.45,)]; tube(p, (-.16, -2.36, .62), (.16, -2.36, .62), .07, 'steel', n=8)
    turned(p, (.12, 2.3, .98), (0, 1, 0), [(.4, 0), (.43, .06), (.43, .2), (.4, .26), (.24, .22), (.1, .26)], 'rubber', 14, True); turned(p, (.12, 2.5, .98), (0, 1, 0), [(.23, 0), (.2, .04), (.08, .07)], 'gun', 8, False); canister(p, -.52, 2.42, .8, 'mil', .2, .24, .42)
    for s in (-1, 1):
        tube(p, (s * .58, -.3, 2.04), (s * .58, .8, 2.04), .022, 'gun', n=4); [p.box(s * .58, y, 1.97, .05, .05, .07, 'gun') for y in (-.25, .75)]; p.box(s * .3, -.42, 1.98, .2, .08, .08, 'gun'); p.box(s * .3, -.465, 1.995, .16, .015, .05, 'lampC')
        p.box(s * .826, -.42, 1.02, .012, .025, .22, 'dark'); p.box(s * .826, .62, 1.02, .012, .025, .22, 'dark'); p.box(s * .84, .4, 1.18, .03, .16, .035, 'gun'); block(p, s * .95, -.8, 1.3, .14, .1, .17, 'gun', .03); tube(p, (s * .8, -.8, 1.3), (s * .93, -.8, 1.36), .018, 'gun', n=4)
        tube(p, (s * .1, -.985, 1.275), (s * .52, -.72, 1.56), .014, 'dark', n=4); p.box(s * 1.06, -.88, .42, .34, .025, .42, 'dark'); p.box(s * 1.06, 2.1, .42, .34, .025, .42, 'dark'); p.box(s * .84, 0, .72, .16, 1.5, .05, 'gun')
    [p.box(-.3 + i * .15, -1.95, 1.055, .09, .3, .02, 'dark', rx=.2) for i in range(5)]; roll(p, 0, 1.45, 1.42, 1.0, .11); [p.box(x, 1.9, 1.41, .4, .36, .16, 'milD') for x in (-.26, .22)]; return p


def buggy_gun():
    p = Part(); turned(p, (0, 0, -.15), UP, [(.26, 0), (.2, .22)], 'gun', 12, False); vol(p, 0, .05, .06, .36, .7, .3, 'milD', .06, 2); vol(p, .28, .1, .08, .18, .5, .26, 'mil', .04, 2); vol(p, -.27, -.02, .1, .16, .34, .24, 'gun', .04, 2); p.box(-.27, -.2, .16, .11, .03, .12, 'lens'); p.box(.375, .1, .14, .015, .36, .1, 'blue')
    with moving(p, RECOIL, (0, -.25, .2), 0, .12): tube(p, (0, -.28, .2), (0, -1.5, .23), .04, 'gun', n=8); turned(p, (0, -.3, .2), (0, -1, .02), [(.075, 0), (.075, .5)], 'gun', 8, False)
    return p


# ---------------------------------------------------------------- missile car of the Assembly
def raider_hull():
    """Light 6x6 with an open back: speed and four missiles instead of armour."""
    p = Part()
    for i, y in enumerate((-2.15, .75, 1.95)):
        for s in (-1, 1): wheel(p, s, s * 1.08, y, .56, .4, i == 0, 'sandD', n=16); tube(p, (s * .4, y, .56), (s * .95, y, .56), .08, 'gun', n=6)
    for s in (-1, 1): plate(p, [(-2.86, .84), (-2.6, 1.14), (-1.75, 1.22), (-1.35, 1.0)], *sorted((s * .6, s * 1.28)), 'sandD', .03); plate(p, [(-.02, 1.05), (.2, 1.22), (2.5, 1.22), (2.75, 1.05)], *sorted((s * .8, s * 1.28)), 'sandD', .03)
    plate(p, [(-3.0, .7), (-2.6, .45), (2.6, .45), (2.95, .75), (2.95, 1.12), (-2.95, 1.0)], -.8, .8, 'sandP', .05)
    loft(p, [[(-.72, -3.1, .82), (.72, -3.1, .82), (.84, -1.6, .82), (-.84, -1.6, .82)], [(-.66, -2.98, 1.0), (.66, -2.98, 1.0), (.84, -1.6, 1.3), (-.84, -1.6, 1.3)]], 'sandP')
    # cabin for two, steep glass, roll cage around it
    loft(p, [[(-.86, -1.65, 1.0), (.86, -1.65, 1.0), (.86, .05, 1.0), (-.86, .05, 1.0)], [(-.84, -1.65, 1.32), (.84, -1.65, 1.32), (.84, .05, 1.32), (-.84, .05, 1.32)]], 'sandP'); loft(p, [[(-.82, -1.62, 1.32), (.82, -1.62, 1.32), (.82, .0, 1.32), (-.82, .0, 1.32)], [(-.68, -1.0, 1.92), (.68, -1.0, 1.92), (.68, -.05, 1.92), (-.68, -.05, 1.92)]], 'glassB'); vol(p, 0, -.52, 1.91, 1.44, 1.05, .08, 'blue', .1, 2)
    for s in (-1, 1):
        pts = [(s * .92, -1.72, 1.3), (s * .78, -1.02, 2.04), (s * .78, .1, 2.04), (s * .95, 2.6, 1.3)]; [tube(p, a, b, .045, 'gun', n=6) for a, b in zip(pts, pts[1:])]; p.box(s * .87, -.8, 1.06, .015, 1.4, .18, 'blue'); p.box(s * .45, -3.09, .88, .4, .04, .07, 'lampC'); p.box(s * .6, 2.96, .9, .3, .03, .07, 'tail'); block(p, s * 1.0, -1.45, 1.4, .13, .1, .17, 'gun', .03)
        [p.box(s * 1.0, .2 + i * .34, 1.32, .04, .06, .4, 'gun') for i in range(7)]; [p.box(s * 1.0, 1.25, z, .035, 2.2, .05, 'gun') for z in (1.36, 1.52, 1.68)]; canister(p, s * .62, 2.62, 1.12, 'sandD')
    [tube(p, (-.78, y, 2.04), (.78, y, 2.04), .045, 'gun', n=6) for y in (-1.02, .1)]; [p.box(x, -1.08, 2.06, .16, .06, .1, 'lampC') for x in (-.5, -.2, .2, .5)]
    p.box(0, 1.4, 1.1, 1.6, 2.6, .06, 'gun'); turned(p, (0, 1.0, 1.14), UP, [(.5, 0), (.46, .2)], 'gun', 16, False); tube(p, (-.6, -3.25, .75), (.6, -3.25, .75), .04, 'gun', n=6); [tube(p, (s * .5, -3.25, .5), (s * .5, -3.2, 1.05), .035, 'gun', n=5) for s in (-1, 1)]; roll(p, 0, 2.45, 1.45, 1.5, .15, 'net'); antenna(p, (.8, 2.5, 1.2), (.9, 2.7, 3.35)); return p


def raider_top():
    p = Part(); turned(p, (0, 0, 0), UP, [(.36, 0), (.26, .3), (.26, .62)], 'gun', 14, False); vol(p, 0, .05, .5, .55, .7, .4, 'sandP', .07, 2); scout(p, 0, -.05, .9, .9)
    with moving(p, RECOIL, (0, .45, .68), 0, .25):
        for s in (-1, 1):
            plate(p, [(-1.15, .5), (1.0, .42), (1.0, .98), (-1.15, 1.06)], *sorted((s * .34, s * .98)), 'sandP', .04); p.box(s * .985, 0, .66, .02, 1.5, .16, 'blue')
            for k in (-1, 1): turned(p, (s * .66 + k * .15, -1.13, .78), (0, -1, 0), [(.135, 0), (.135, .05), (.11, .05), (.11, .01)], 'gun', 14, False); turned(p, (s * .66 + k * .15, -1.12, .78), (0, -1, 0), [(.1, 0), (.05, .1), (.01, .13)], 'white', 12); turned(p, (s * .66 + k * .15, .98, .7), (0, 1, 0), [(.12, 0), (.12, .06)], 'dark', 10, False)
    return p


# ---------------------------------------------------------------- electric lorries
def lorry(p):
    for i, y in enumerate((-3.15, 1.55, 2.85)):
        for s in (-1, 1): wheel(p, s, s * 1.04, y, .56, .4 if i == 0 else .5, i == 0, 'gun', n=16)
        tube(p, (-.9, y, .56), (.9, y, .56), .09, 'dark', n=6)
    for s in (-1, 1):
        p.box(s * .42, .35, .72, .16, 7.6, .28, 'dark'); plate(p, [(-2.35, .42), (.85, .42), (.85, 1.0), (-2.35, 1.0)], *sorted((s * 1.0, s * 1.24)), 'ceram', .03); p.box(s * 1.245, -.75, .7, .015, 2.9, .08, 'blue'); p.box(s * .8, 3.98, .75, .5, .04, .08, 'tail')
    # electric cab: low nose, one deep windscreen, cameras instead of mirrors
    side = [(-4.62, .5), (-2.35, .5), (-2.35, 2.72), (-3.3, 2.78), (-3.75, 2.66), (-4.5, 1.42), (-4.7, .95)]; plate(p, side, -1.16, 1.16, 'ceram', .08)
    n = V((0, -1.24, .75)).normalized() * .02; p._add([V((x, y, z)) + n for x, y, z in ((-1.02, -4.44, 1.52), (1.02, -4.44, 1.52), (.98, -3.8, 2.578), (-.98, -3.8, 2.578))], [(0, 1, 2, 3)], 'glassB')
    for s in (-1, 1): q = [(s * 1.165, -4.28, 1.5), (s * 1.165, -3.05, 1.5), (s * 1.165, -3.05, 2.45), (s * 1.165, -3.7, 2.45)]; p._add(q if s > 0 else q[::-1], [(0, 1, 2, 3)], 'glassB'); p.box(s * .72, -4.7, 1.0, .62, .06, .07, 'lampC'); p.box(s * 1.22, -4.1, 2.2, .16, .1, .08, 'gun'); block(p, s * 1.1, -3.15, 1.12, .28, 1.35, .06, 'gun', .02)
    p.box(0, -4.69, .58, 1.9, .06, .28, 'gun'); vol(p, 0, -2.85, 2.72, 2.1, .95, .12, 'blue', .1, 2)
    glass = lambda x, t: V((x, -4.44 + .64 * t, 1.52 + 1.058 * t)) + n * 2
    [p.box(0, -4.725, .62 + i * .07, 1.5, .02, .03, 'dark') for i in range(3)]; [p.box(x, -3.72, 2.68, .12, .08, .05, 'glow') for x in (-.7, -.35, 0, .35, .7)]
    for s in (-1, 1):
        tube(p, glass(s * .12, .02), glass(s * .8, .34), .016, 'dark', n=4); p.box(s * 1.165, -2.98, 1.0, .012, .03, 1.5, 'dark'); p.box(s * 1.165, -3.62, 1.44, .012, 1.3, .025, 'dark'); p.box(s * 1.18, -3.2, 1.3, .03, .22, .05, 'gun'); handle(p, (s * 1.165, -2.86, 1.25), (s * 1.165, -2.86, 2.1), (s * .07, 0, 0))
        [p.box(s * 1.14, -4.2, .5 + i * .24, .16, .42, .04, 'gun') for i in range(2)]; turned(p, (s * .85, -2.62, 2.84), UP, [(.1, 0), (.1, .04)], 'gun', 8, False); turned(p, (s * .85, -2.62, 2.88), UP, [(.08, 0), (.07, .13), (.03, .16)], 'glow', 8)
        [p.box(s * 1.245, -2.2 + i * .36, .46, .02, .05, .18, 'gun') for i in range(9)]; [p.box(s * 1.04, y, .3, .5, .03, .62, 'dark') for y in (-2.48, 3.55)]; p.box(s * 1.245, .72, .8, .02, .1, .1, 'glow'); block(p, s * .95, -4.78, .62, .16, .14, .16, 'gun', .03)
    for y in (-2.2, -1.95): tube(p, (-.7, y, 1.05), (.7, y, 1.05), .035, 'dark', n=5) # cables behind the cab
    block(p, 0, -2.12, 1.05, 1.5, .3, 1.1, 'gun', .05); [p.box(-.6 + i * .2, -1.96, 1.15, .08, .02, .9, 'dark') for i in range(7)]


def hauler(): p = Part(); lorry(p); tube(p, (0, -1.6, .95), (0, -.4, 1.12), .13, 'alloy', n=8); p.box(0, 3.9, .7, 2.3, .12, .14, 'gun'); return p


def hauler_bed():
    p = Part(); f, b, w = -5.65, .15, 1.24; loft(p, [[(-.95, f + .1, 0), (.95, f + .1, 0), (.95, b, 0), (-.95, b, 0)], [(-w, f, .3), (w, f, .3), (w, b, .3), (-w, b, .3)]], 'gun')
    for s in (-1, 1): plate(p, [(f, .28), (b, .28), (b + .25, 1.4), (f, 1.4)], *sorted((s * (w - .08), s * w)), 'pipeY', .02); p.box(s * w, (f + b) / 2 + .1, 1.38, .14, b - f + .25, .09, 'gun'); plate(p, [(f + .5, .5), (b - .5, .5), (b - .35, 1.15), (f + .5, 1.15)], *sorted((s * (w - .02), s * (w + .05))), 'pipeY', .03); p.box(s * (w + .06), -2.7, .74, .015, 2.6, .16, 'blue')
    for s in (-1, 1): [p.box(s * (w + .035), y, .3, .07, .09, 1.08, 'pipeY') for y in (f + .2, b - .22)]; [p.box(s * (w + .06), f + .55 + i * .95, .42, .02, .5, .07, 'gun') for i in range(5)]; handle(p, (s * w, -.35, .55), (s * w, -.35, 1.2), (s * .09, 0, 0)); p.box(s * .9, b + .3, 1.0, .3, .05, .12, 'tail')
    plate(p, [(f - .02, .28), (f + .08, .28), (f + .08, 1.7), (f - .02, 1.7)], -w, w, 'pipeY', .02); r = random.Random(4)
    with moving(p, GATE, (0, b + .27, 1.25)): plate(p, [(b, .28), (b + .1, .28), (b + .32, 1.25), (b + .22, 1.25)], -w + .1, w - .1, 'pipeY', .02); [p.box(x, b + .22, .5, .1, .1, .62, 'gun', rx=-.22) for x in (-.7, 0, .7)]
    loading_crane(p, (0, f + .12, 2.05), 2.3, 2.0)
    for i in range(22):
        x, y = r.uniform(-.5, .5), r.uniform(f + .7, b - .5); top = .95 * (1 - (abs(y + 2.75) / 3.4) ** 2)
        with moving(p, HEAP, (x, y, .32)): p.box(x, y, .3 + top * r.uniform(.1, .75), r.uniform(.4, 1.1), r.uniform(.5, 1.05), r.uniform(.25, .55), r.choice(('rust', 'steel', 'dark', 'rust', 'ceram')), r.random() * 3, r.gauss(0, .25), r.gauss(0, .25))
    return p


def loading_crane(p, at, long, short):
    """Folded over the bed: the boom to the rear, the forearm beside it and back again, the claw at its end."""
    x, y, z = at; side = .24; tip = y + long - short; p.box(x, y, z - .5, .5, .24, .28, 'gun')
    with moving(p, CRANE, at, 0, long, short): turned(p, (x, y, z - .22), UP, [(.2, 0), (.2, .1), (.13, .14), (.13, .3)], 'gun', 10, False)
    with moving(p, BOOM, at, 0, long, short): sweep(p, [(x, y, z), (x, y + long, z)], lambda t: .2 - .05 * t, lambda t: .26 - .08 * t, 'pipeY'); tube(p, (x, y + .25, z + .2), (x, y + 1.25, z + .16), .05, 'steel', n=6); tube(p, (x - .12, y + long, z), (x + side + .1, y + long, z), .1, 'gun', n=8)
    with moving(p, FOREARM, at, 0, long, short): sweep(p, [(x + side, y + long, z), (x + side, tip, z)], lambda t: .16 - .04 * t, lambda t: .2 - .06 * t, 'pipeY'); tube(p, (x + side, y + long - .3, z + .14), (x + side, y + long - 1.1, z + .1), .04, 'steel', n=6)
    with moving(p, CLAW, at, 0, long, short):
        q = (x + side, tip); tube(p, (*q, z), (*q, z - .3), .05, 'gun', n=6); turned(p, (*q, z - .42), UP, [(.15, 0), (.15, .14)], 'gun', 8, False)
        for k in range(4): a = TAU * k / 4 + .4; c, s = math.cos(a), math.sin(a); u = [(q[0] + c * r, q[1] + s * r, z - h) for r, h in ((.12, .36), (.34, .56), (.1, .84))]; tube(p, u[0], u[1], .045, 'steel', n=4); tube(p, u[1], u[2], .045, 'steel', .015, 4)


def tanker():
    p = Part(); lorry(p); ov = lambda k, y: [(1.18 * k * math.cos(-TAU * i / 24), y, 1.95 + .98 * k * math.sin(-TAU * i / 24)) for i in range(24)]
    loft(p, [ov(k, y)[::-1] for k, y in ((.55, 4.0), (.9, 3.9), (1, 3.65), (1, -1.7), (.9, -1.95), (.55, -2.05))], 'alloy', True); loft(p, [ov(1.012, y)[::-1] for y in (1.5, .9)], 'blue', True, (False, False)); [loft(p, [ov(1.02, y + .06)[::-1], ov(1.02, y)[::-1]], 'gun', False) for y in (-1.2, 3.1)]
    p.box(0, .95, 2.9, .5, 4.6, .07, 'gun'); [turned(p, (0, y, 2.92), UP, [(.28, 0), (.28, .14), (.2, .18)], 'gun', 12, False) for y in (-.6, .95, 2.4)]; [p.box(s * .95, 1.0, .95, .3, 5.4, .16, 'gun') for s in (-1, 1)]; [p.rod((s * .28, 4.02, .8), (s * .28, 4.02, 2.8), .025, 'alloy') for s in (-1, 1)]; [p.rod((-.28, 4.02, .95 + i * .35), (.28, 4.02, .95 + i * .35), .02, 'alloy') for i in range(6)]
    for s in (-1, 1): [tube(p, (s * .3, y, 2.98), (s * .3, y, 3.2), .02, 'alloy', n=4) for y in (-1.2, .2, 1.6, 3.0)]; tube(p, (s * .3, -1.3, 3.2), (s * .3, 3.1, 3.2), .022, 'alloy', n=4); tube(p, (s * 1.12, -1.2, 1.16), (s * 1.12, 3.4, 1.16), .07, 'dark', n=6); p.box(s * 1.18, 2.35, 1.85, .03, .42, .42, 'pipeY')
    block(p, 1.05, 3.75, .75, .35, .4, .5, 'gun', .04); [turned(p, (1.22, 3.65 + i * .2, 1.0), (1, 0, 0), [(.07, 0), (.07, .06), (.03, .08)], 'alloy', 8, False) for i in range(2)]; turned(p, (-.6, 4.0, 1.5), (0, 1, 0), [(.16, 0), (.16, .04), (.05, .06)], 'valve', 10, False); return p


# ---------------------------------------------------------------- strike drone
def camera_ball(p):
    with moving(p, LOOK, (0, -1.35, 0)): orb(p, (0, -1.35, .0), .17, 'gun', n=12, k=7); p.box(0, -1.51, -.05, .14, .04, .1, 'lens')


def drone():
    """Fixed wing with four lifting rotors on two booms."""
    p = Part(); ring = lambda y, w, z0, z1: [(-w, y, z0 + (z1 - z0) * .4), (-w * .55, y, z0), (w * .55, y, z0), (w, y, z0 + (z1 - z0) * .4), (w * .5, y, z1), (-w * .5, y, z1)]
    loft(p, [r[::-1] for r in (ring(-1.95, .06, .16, .24), ring(-1.5, .27, .04, .4), ring(-.6, .36, 0, .54), ring(.7, .28, .04, .48), ring(1.7, .09, .2, .36))], 'mil')
    wing = lambda y0, y1, x0, x1, c0, c1, z0, z1, m: [p._add([(s * x0, y0 - c0 / 2, z0), (s * x1, y1 - c1 / 2, z1), (s * x1, y1 + c1 / 2, z1), (s * x0, y0 + c0 / 2, z0), (s * x0, y0 - c0 * .1, z0 + .1), (s * x1, y1 - c1 * .1, z1 + .05)], [f if s > 0 else f[::-1] for f in ((0, 1, 5, 4), (4, 5, 2, 3), (3, 2, 1, 0), (1, 2, 5))], m) for s in (-1, 1)]
    wing(0, .25, .25, 3.0, .95, .45, .36, .46, 'milD'); [p.box(s * 2.5, .2, .52, .7, .32, .015, 'blue', rz=s * .09) for s in (-1, 1)]; [p._add([(s * 3.0, .02, .46), (s * 3.0, .48, .46), (s * 3.12, .6, .82), (s * 3.12, .32, .82)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'blue') for s in (-1, 1)]
    for s in (-1, 1):
        sweep(p, [(s * 1.3, -1.5, .42), (s * 1.3, 2.2, .42)], .13, .15, 'gun'); p._add([(s * 1.3, 1.75, .45), (s * 1.3, 2.25, .45), (s * 1.12, 2.4, 1.05), (s * 1.12, 2.1, 1.05)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'milD'); p.box(s * 1.3, 2.26, .4, .1, .05, .1, 'tail' if s < 0 else 'go')
        for i, y in enumerate((-1.35, 1.5)):
            turned(p, (s * 1.3, y, .46), UP, [(.13, 0), (.13, .12), (.07, .16)], 'gun', 10)
            with moving(p, ROTOR, (s * 1.3, y, .64), (i + (s > 0)) % 2, 0, 1): # these tilt
                for k in range(2): M = Matrix.Translation((s * 1.3, y, .64)) @ Matrix.Rotation(k * pi, 4, 'Z') @ Matrix.Rotation(.16, 4, 'X'); p._add([(.03, -.05, 0), (.45, -.1, 0), (1.0, -.03, 0), (1.0, .03, 0), (.45, .07, 0), (.03, .05, 0)], [(0, 1, 2, 3, 4, 5), (5, 4, 3, 2, 1, 0)], 'dark', M)
    p._add([(-1.12, 2.1, 1.05), (1.12, 2.1, 1.05), (1.12, 2.4, 1.05), (-1.12, 2.4, 1.05)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'milD'); camera_ball(p)
    for s in (-1, 1): tube(p, (s * .5, -.8, -.4), (s * .5, .8, -.4), .03, 'gun', n=5); [tube(p, (s * .25, y, .05), (s * .5, y, -.4), .03, 'gun', n=5) for y in (-.5, .5)]
    for s in (-1, 1):
        p.box(s * .33, .35, .24, .03, .5, .14, 'dark', rz=-s * .12); [p.box(s * .345, .2 + i * .14, .26, .02, .05, .1, 'steel', rz=-s * .12) for i in range(3)]; p.box(s * 1.95, .42, .475, 1.3, .03, .012, 'dark', rz=s * .02); p.box(s * 3.02, .1, .44, .06, .2, .06, 'tail' if s < 0 else 'go'); [p.box(s * 1.3, y, .53, .16, .3, .04, 'gun') for y in (-.5, .55)]
    p.box(0, -.75, .5, .3, .5, .03, 'milD'); p.box(0, .45, .46, .16, .7, .06, 'gun'); turned(p, (0, -.35, .52), UP, [(.09, 0), (.08, .05), (.02, .08)], 'ceram', 10); tube(p, (.1, .9, .4), (.12, 1.05, .85), .012, 'dark', n=4); tube(p, (0, -1.95, .2), (0, -2.35, .2), .014, 'steel', n=4); return p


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
    """The legs bend at hip and knee so that the feet stand still on the ground, see `pose` in src/render/rig.ts."""
    p = Part(); cloth, vest, hat, bags = {'engineer': ('cloth', 'pipeY', 'ceram', 'cloth'), 'worker': ('cloth', 'hivis', 'pipeY', 'dark')}.get(kind, ('cloth', 'milD', 'blue', 'milD')); mends = kind in ('engineer', 'worker'); hip, knee, ankle, neck = .84, .45, .1, 1.5
    part = lambda k, x, i: moving(p, k, (x, 0, hip), i * 128, hip - knee, knee - ankle)
    for i, s in enumerate((-1, 1)):
        x = s * .12
        with part(THIGH, x, i): limb(p, (x, 0, hip + .04), (x, -.02, knee), .2, .24, .15, .17, cloth); block(p, s * .215, .01, .58, .05, .13, .16, bags, .015); p.box(x, -.01, .72, .205, .24, .025, 'dark')
        with part(SHIN, x, i): limb(p, (x, -.02, knee + .02), (x, .02, .1), .15, .17, .11, .13, cloth); p.box(x, -.1, knee - .06, .13, .05, .13, 'dark'); block(p, x, -.105, knee - .05, .12, .05, .14, 'gun', .02); p.box(x, .02, .13, .13, .16, .035, 'dark')
        with part(FOOT, x, i): block(p, x, -.05, 0, .13, .32, .12, 'dark', .03)
    ring = lambda w, d, z, y=0.: [(i * w / 2, j * d / 2 + y, z) for i, j in ((-.6, -1), (.6, -1), (1, -.4), (1, .4), (.6, 1), (-.6, 1), (-1, .4), (-1, -.4))]
    with moving(p, TORSO, (0, 0, hip), 40): # percent of the lean and twist. The hips follow less than the chest.
        block(p, 0, .01, hip - .04, .37, .25, .16, cloth, .05); loft(p, [ring(.4, .29, .93), ring(.41, .3, .99)], 'dark'); block(p, .2, .1, .82, .09, .12, .19, bags, .03); turned(p, (-.2, .13, .82), UP, [(.05, 0), (.05, .15), (.03, .17), (.03, .2)], 'gun', 7) # belt with bottle and bag
    with moving(p, TORSO, (0, 0, hip), 100):
        loft(p, [ring(.34, .24, .94), ring(.44, .32, 1.12, -.01), ring(.48, .32, 1.34, -.01), ring(.34, .22, 1.5)], vest, True)
        for i in range(3): p.box(-.13 + i * .13, -.185, 1.0, .1, .06, .15, bags)
        if kind == 'engineer': block(p, 0, .27, 1.0, .36, .22, .44, 'blue', .05); p.box(0, .39, 1.2, .2, .02, .1, 'lit'); tube(p, (.12, .3, 1.44), (.12, .3, 1.75), .015, 'dark', n=4)
        elif kind != 'worker': block(p, 0, .26, .98, .34, .2, .4, 'blue', .06); limb(p, (-.17, .27, 1.42), (.17, .27, 1.42), .13, .15, .13, .15, 'milD'); p.rod((-.13, .3, 1.4), (-.13, .33, 1.95), .012, 'dark')
        for s in (-1, 1): block(p, s * .235, 0, 1.4, .15, .24, .09, 'blue', .03) # plates in the colour of the player on shoulders and chest
        p.box(0, -.178, 1.28, .2, .02, .05, 'blue'); [p.box(s * .13, -.168, 1.33, .045, .025, .13, 'dark') for s in (-1, 1)]
        block(p, -.15, -.185, 1.2, .07, .05, .12, 'dark', .015); tube(p, (-.17, -.19, 1.3), (-.18, -.19, 1.42), .008, 'dark', n=4); p.box(.09, -.187, 1.21, .1, .03, .07, bags)
    with moving(p, HEAD, (0, 0, neck), 0, 0, hip): # helmet with a wide visor and a lamp
        turned(p, (0, -.01, 1.48), UP, [(.07, 0), (.1, .06), (.105, .16), (.08, .24)], 'skin', 8); turned(p, (0, .0, 1.6), UP, [(.145, 0), (.15, .06), (.125, .15), (.06, .2)], hat, 9)
        p.box(0, -.125, 1.6, .17, .05, .07, 'lens' if mends else 'glass'); turned(p, (0, 0, 1.752), UP, [(.118, 0), (.055, .06)], 'blue' if mends else 'cloth', 9)
        loft(p, [[(x, y, z) for x, y in ((.12, -.1), (.06, -.158), (-.06, -.158), (-.12, -.1), (-.1, -.06), (.1, -.06))][::-1] for z in (1.585, 1.68)], 'glassB'); block(p, 0, -.155, 1.7, .06, .05, .05, 'dark', .012); [block(p, s * .142, .01, 1.58, .04, .09, .11, 'dark', .015) for s in (-1, 1)]
    shoulder = 1.4
    if mends: # the arms swing against the legs, a welding tool in the right hand
        for i, s in enumerate((-1, 1)):
            with moving(p, ARMS, (s * .27, 0, shoulder), i * 128, .01, hip): limb(p, (s * .27, 0, 1.42), (s * .31, .0, 1.14), .15, .17, .11, .13, cloth); limb(p, (s * .31, 0, 1.15), (s * .24, -.27, 1.04), .11, .12, .08, .09, cloth); block(p, s * .24, -.31, .99, .09, .11, .1, 'dark', .02)
        with moving(p, ARMS, (.27, 0, shoulder), 128, .01, hip): tube(p, (.24, -.3, 1.05), (.22, -.62, 1.0), .03, 'steel', n=5); p.box(.22, -.64, .98, .05, .05, .05, 'lit')
        return p
    with moving(p, ARMS, (0, 0, shoulder), 34 if kind == 'rifle' else 12, 0, hip): # degrees the weapon hangs lower at rest
        g = (.13, 1.36) if kind == 'rifle' else (.27, 1.54)
        hands = ((-.1, -.52), (g[0], -.2)) if kind == 'rifle' else ((-.02, -.36), (.27, -.12))
        for s, (hx, hy) in zip((-1, 1), hands):
            elbow = (s * .33, -.12, 1.16); limb(p, (s * .26, 0, 1.43), elbow, .15, .17, .11, .13, cloth); a, b = Vector(elbow), Vector((hx, hy, g[1] - .06)); tube(p, a, b, .055, cloth, .045, 6); block(p, hx, hy, g[1] - .11, .09, .1, .1, 'dark', .02)
        if kind == 'rifle':
            x, z = g; block(p, x, -.28, z - .02, .06, .5, .1, 'dark', .015); block(p, x, .03, z - .05, .05, .2, .12, 'dark', .015); p.box(x, -.27, z - .16, .04, .08, .16, 'dark'); tube(p, (x, -.5, z + .04), (x, -.92, z + .04), .018, 'dark', n=5); tube(p, (x, -.9, z + .04), (x, -1.02, z + .04), .03, 'dark', n=5); p.box(x, -.25, z + .08, .04, .14, .06, 'steel')
        else:
            x, z = g; tube(p, (x, .52, z), (x, -.85, z), .085, 'mil', n=8); turned(p, (x, .52, z), (0, 1, 0), [(.085, 0), (.13, .12)], 'dark', 8, caps=(False, True)); turned(p, (x, -.85, z), (0, -1, 0), [(.11, 0), (.11, .1), (.07, .12)], 'dark', 8); block(p, x + .13, -.2, z - .03, .12, .28, .16, 'dark', .03); p.box(x + .13, -.36, z + .01, .07, .03, .08, 'lens')
    return p


# ---------------------------------------------------------------- birds
def bird():
    """A gull, seen from far above. Its wings beat, see FLAP in pieces.py."""
    p = Part(); loft(p, [[(x * w, y, z + .02) for x, z in ((-1, 0), (0, -w), (1, 0), (0, w))] for y, w in ((.42, .02), (.2, .07), (-.12, .09), (-.36, .05), (-.46, .01))][::-1], 'white'); p._add([(-.03, .3, .02), (.03, .3, .02), (.11, .56, .02), (-.11, .56, .02)], [(0, 1, 2, 3)], 'white')
    for s in (-1, 1):
        with moving(p, FLAP_WING, (s * .06, 0, .05), int(s > 0)):
            for a, b, m in (((.06, -.16, .12), (.42, -.24, .06), 'ceram'), ((.42, -.24, .06), (.74, -.06, .08), 'ceram'), ((.74, -.06, .08), (.98, .1, .12), 'dark')): q = [(s * a[0], a[1], .05), (s * b[0], b[1], .05), (s * b[0], b[2], .05), (s * a[0], a[2], .05)]; p._add(q if s > 0 else q[::-1], [(0, 1, 2, 3)], m)
    return p

def rail_tank_hull():
    """A tank without a crew: the known tracks, no hatches, a power pack where people used to sit."""
    p = tank_hull(); vol(p, 0, -1.75, 1.34, 1.9, .9, .26, 'milD', .1, 2); p.box(0, -2.23, 1.42, 1.4, .03, .1, 'seam')
    for s in (-1, 1): vol(p, s * 1.45, 1.1, 1.42, .72, 3.4, .55, 'mil', .1, 2); [p.box(s * 1.82, -.2 + i * .42, 1.52, .03, .26, .34, 'gun') for i in range(7)]
    return p

def rail_tank_top():
    """Two rails with a glowing gap instead of a barrel, and the coils that feed them."""
    p = Part(); half = [(.45, -2.0), (.95, -1.4), (1.2, .2), (1.2, 2.2), (.9, 2.7)]; loft(p, [sym(half, .02, .84), sym(half, .25), sym(half, .55, .97), sym(half, .85, .72, .14)], 'mil')
    for k in range(3): vol(p, 0, .15 + k * .85, .84, 1.5, .62, .38, 'milD', .1, 2); p.box(0, .15 + k * .85, 1.22, 1.1, .4, .03, 'gun'); [p.box(s * .765, .15 + k * .85, .95, .03, .4, .12, 'seam') for s in (-1, 1)]
    for s in (-1, 1): p.box(s * 1.2, 1.1, .3, .02, 1.6, .18, 'blue')
    with moving(p, RECOIL, (0, -1.7, .5), 0, .7): # two long rails with a gap that glows
        for s in (-1, 1): plate(p, [(-7.2, .4), (-1.6, .26), (-1.6, .86), (-7.2, .72)], *sorted((s * .09, s * .27)), 'gun', .03)
        p.box(0, -4.3, .5, .1, 5.4, .12, 'seam'); [p.box(0, -2.4 - i * .95, .3, .66, .22, .58, 'milD') for i in range(5)]; plate(p, [(-7.35, .36), (-6.95, .36), (-6.95, .78), (-7.35, .78)], -.33, .33, 'gun', .04)
    vol(p, 0, -1.7, .14, .95, .8, .78, 'milD', .1, 2); scout(p, .62, -.65, .72, 1.1); tube(p, (-.8, 2.3, .7), (-.86, 2.5, 2.6), .016, 'dark', n=4); return p

def jammer_top():
    """Four flat aerials on a turning ring, and a mast."""
    p = Part(); turned(p, (0, 0, -.05), UP, [(.85, 0), (.85, .16)], 'gun', 18, False); vol(p, 0, .1, .1, 1.25, 1.7, .8, 'mil', .15, 2); vol(p, 0, 1.1, .1, 1.5, .8, .6, 'milD', .1, 2)
    for s in (-1, 1):
        M = Matrix.Translation((s * .78, -.1, .5)) @ Matrix.Rotation(s * -.35, 4, 'Z') @ Matrix.Rotation(-.16, 4, 'X')
        block(p, s * .55, -.5, 0, 1.0, .18, 1.75, 'ceram', .05, M=M); [p._add([M @ V((s * .55 + a, -.6, z)) for a, z in ((-.4 + i * .28, .12 + j * .27), (-.4 + i * .28 + .22, .12 + j * .27), (-.4 + i * .28 + .22, .12 + j * .27 + .2), (-.4 + i * .28, .12 + j * .27 + .2))], [(0, 1, 2, 3)], 'gun') for i in range(3) for j in range(6)]
        p.box(s * .64, .1, .35, .02, 1.1, .2, 'blue')
    tube(p, (0, .75, .7), (0, .75, 3.5), .08, 'alloy', .05, 8); [p.box(0, .75, 2.0 + i * .42, 1.5 - i * .32, .05, .05, 'alloy') for i in range(4)]; turned(p, (0, .75, 3.5), UP, [(.05, 0), (.26, .06), (.26, .34), (.05, .4)], 'ceram', 12); p.box(0, .75, 3.9, .1, .1, .12, 'tail')
    turned(p, (0, -.1, .9), UP, [(.4, 0), (.4, .06), (.3, .12)], 'gun', 14, False); turned(p, (0, -.1, 1.0), UP, [(.3, 0), (.26, .16), (.02, .24)], 'seam', 14); return p

def swarm_truck():
    """A lorry in the sand of the Assembly with six boxes, each with a drone behind an open lid."""
    p = Part(); lorry(p); p.mi = {'sandP' if n == 'ceram' else n: i for n, i in p.mi.items()}; p.box(0, 1.05, 1.0, 2.4, 5.9, .12, 'gun')
    for i in range(3):
        y = -.85 + i * 1.9
        for s in (-1, 1):
            x = s * .62; [p.box(x + a, y, 1.12, .06, 1.8, 1.35, 'cladS') for a in (-.55, .55)]; [p.box(x, y + b, 1.12, 1.1, .06, 1.35, 'cladS') for b in (-.87, .87)]; p.box(x, y, 1.12, 1.1, 1.74, .3, 'gun'); p.box(x, y, 1.42, .7, 1.2, .04, 'lit')
            n = Matrix.Translation((s * 1.2, y, 2.47)) @ Matrix.Rotation(s * -.5, 4, 'Y'); p._add([n @ V(q) for q in ((-.03, -.86, 0), (.03, -.86, 0), (.03, .86, 0), (-.03, .86, 0), (-.03, -.86, 1.05), (.03, -.86, 1.05), (.03, .86, 1.05), (-.03, .86, 1.05))], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'blue' if i == 1 else 'sandP')
            p.box(s * 1.18, y, 1.3, .02, 1.3, .5, 'sandD'); tube(p, (s * 1.12, y + .6, 2.0), (s * 1.42, y + .6, 2.95), .025, 'alloy', n=5)
    block(p, 0, -2.05, 1.1, 1.9, .5, 1.6, 'sandD', .05); dish(p, .5, -2.05, 2.7, .42); tube(p, (-.6, -2.05, 2.7), (-.6, -2.05, 4.6), .05, 'alloy', .025, 6); p.box(-.6, -2.05, 4.5, .5, .05, .05, 'gun'); return p

def swarm_drone(m='sandP', armed=False):
    """Four rotors and a charge: it does not come back. Armed with two rockets and with guards around the rotors, it is a drone of the Swarm."""
    p = Part(); loft(p, [[(-.05, -.62, .08), (.05, -.62, .08), (.05, -.62, .14), (-.05, -.62, .14)], [(-.13, -.35, 0), (.13, -.35, 0), (.13, -.35, .22), (-.13, -.35, .22)], [(-.13, .3, 0), (.13, .3, 0), (.1, .3, .2), (-.1, .3, .2)], [(-.05, .5, .06), (.05, .5, .06), (.05, .5, .14), (-.05, .5, .14)]], m)
    for s in (-1, 1):
        for y in (-.42, .42):
            tube(p, (s * .08, y * .5, .12), (s * .55, y, .14), .035, 'gun', n=5); turned(p, (s * .55, y, .1), UP, [(.06, 0), (.06, .12)], 'gun', 8); hoop(p, (s * .55, y, .2), UP, .4, .06, .03, m, 14) if armed else 0
            with moving(p, ROTOR, (s * .55, y, .24), int(s * y > 0)): [p._add([(s * .55 + c * .04 - d * .03, y + d * .04 + c * .03, .24), (s * .55 + c * .36 - d * .035, y + d * .36 + c * .035, .24), (s * .55 + c * .36 + d * .02, y + d * .36 - c * .02, .25), (s * .55 + c * .04 + d * .03, y + d * .04 - c * .03, .25)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'dark') for c, d in ((1, 0), (-1, 0))]
        if armed: turned(p, (s * .17, .1, .0), (0, -1, 0), [(.05, 0), (.05, .4), (.02, .5)], 'white', 8)
    p.box(0, 0, .2, .2, .4, .02, 'blue'); orb(p, (0, -.58, .1), .06, 'lens', n=8, k=5); p.box(0, .5, .1, .06, .03, .05, 'tail')
    if not armed: turned(p, (0, -.2, -.08), (0, -1, 0), [(.09, 0), (.09, .3), (.03, .45)], 'gun', 10)
    return p

def battery_truck():
    """The lorry of the Assembly with a bed for three batteries and a cable on a reel."""
    p = Part(); lorry(p); p.mi = {'sandP' if n == 'ceram' else n: i for n, i in p.mi.items()}; p.box(0, .95, 1.0, 2.3, 6.0, .12, 'gun')
    block(p, 0, 2.82, 1.12, 2.2, .34, 1.5, 'sandD', .05); reel(p, 0, 3.55, 1.78, .62, 1.3, 'pipeY'); return p

def battery_truck_top():
    """The batteries. Their lamps show how full they are."""
    p = Part()
    for i in range(3):
        y = -1.2 + i * 1.42; vol(p, 0, y, 1.14, 2.3, 1.34, 1.75, 'cladS', .1, 3); vol(p, 0, y, 2.89, 2.1, 1.16, .1, 'gun', .08, 2); fan(p, -.5, y, 2.98, .4, i % 2); fan(p, .5, y, 2.98, .4, 1 - i % 2)
        for s in (-1, 1): p.box(s * 1.16, y, 1.3, .03, 1.0, .3, 'gun'); p.box(s * 1.16, y, 2.5, .03, 1.1, .16, 'blue'); p.box(s * 1.165, y, 1.72, .03, .3, .66, 'dark')
        for s in (-1, 1):
            with moving(p, LEVEL, (s * 1.185, y, 1.76)): p.box(s * 1.185, y, 1.76, .03, .2, .58, 'level')
    return p
