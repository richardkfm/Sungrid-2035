"""The buildings of the game in metres, x to the right, front towards -y, z up. One map cell is 4 m.

What an energy company could build in 2035: straight metal walls, glass, thin roofs, and one
machine in plain view that says what the place does. Moving parts work as in pieces.py: a part added inside
`with moving(p, ...)` is turned or slid by the shader.
"""
import math, random
from mathutils import Matrix
from kit import Part, pi
from pieces import *


# ---------------------------------------------------------------- command and grid
def headquarters():
    p = Part(); yard(p, 23.8, 19.2, 'asphalt'); vol(p, -1.6, .6, .2, 20, 14, .12, 'conc', .8)
    # glass ground floor, and an upper floor that reaches out over it
    glazed(p, -2.2, 1.4, .3, 15.4, 9.4, 3.1, .5, 1.3); vol(p, -2.2, 1.0, 3.4, 18.2, 11.4, 3.3, 'clad', .7); vol(p, -2.2, 1.0, 3.32, 17.4, 10.6, .1, 'gun', .6); ribbon(p, -2.2, 1.0, 4.35, 18.2, 11.4, 1.35, .7)
    for i in range(15): p.box(-10.3 + i * 1.16, -4.76, 4.3, .06, .16, 1.45, 'alloy')
    top = roof(p, -2.2, 1.0, 6.7, 18.9, 12.1, .9, .34); green(p, -7.9, 1, top, 5.8, 10.4, 3)
    vol(p, -3.2, 3.4, top, 2.2, 4.6, 1.5, 'cladD', .15, 3); p.box(-3.2, 1.08, top + .3, 1.5, .05, .8, 'gun'); [vent(p, -3.2, y, top + 1.5, .7, .16) for y in (2.6, 4.2)]; duct(p, -3.2, .8, -3.2, -3.6, top); duct(p, -3.2, -3.6, -1.2, -3.6, top); whirl(p, 2.9, -2.6, top); whirl(p, 4.3, -2.6, top, .42, 26); tube(p, (3.4, 2, top), (3.4, 2, top + .3), .16, 'gun', n=8) # its own small generator
    with moving(p, TRACKER, (3.4, 2, top)): dish(p, 3.4, 2, top, .9)
    chiller(p, .2, 4.8, top, 3); chiller(p, .2, -2.6, top, 2); vol(p, .3, 1.1, top, 3, 2.6, .9, 'cladD', .2)
    for x in (-10.4, 6): [tube(p, (x, y, .3), (x, y, 3.4), .13, 'alloy', n=8) for y in (-4.1, 6)]
    # entrance
    door(p, -2.2, -3.4, .32, 3, 2.5); vol(p, -2.2, -5.7, 2.95, 5, 3, .16, 'clad', .2, 2); p.box(-2.2, -7.2, 2.98, 4.6, .05, .1, 'seam'); [tube(p, (-2.2 + s * 2.2, -6.9, .3), (-2.2 + s * 2.2, -6.9, 2.95), .07, 'alloy', n=6) for s in (-1, 1)]
    # control tower
    X, Y = 8, 3; loft(p, [rr(3.4, 3.4, .9, .2, X, Y), rr(3.0, 3.0, .9, 10.6, X, Y)], 'conc'); p.box(X, Y - 1.62, 1, .5, .14, 9.4, 'pane'); p.box(X - 1.62, Y, 1, .14, .5, 9.4, 'pane'); loft(p, [rr(3.1, 3.1, .9, 10.4, X, Y), rr(5.2, 5.2, 1.3, 11.5, X, Y)], 'cladD'); loft(p, [rr(5.1, 5.1, 1.3, 11.5, X, Y), rr(5.8, 5.8, 1.5, 13.3, X, Y)], 'pane')
    loft(p, [rr(5.22, 5.22, 1.3, 11.4, X, Y), rr(5.24, 5.24, 1.3, 11.62, X, Y)], 'blue', caps=(False, False)); top = roof(p, X, Y, 13.3, 6.3, 6.3, 1.6, .3)
    vol(p, X, Y, top, 2.4, 2.4, .5, 'cladD', .3)
    with moving(p, TURN, (X, Y, top + .5), 9): vol(p, X, Y, top + .5, .5, .5, .4, 'gun', .1, 2); p._add([(X + a * 1.7, Y + b, top + z) for a, b, z in ((-1, -.3, .8), (1, -.3, .8), (1, .12, 2.7), (-1, .12, 2.7), (-1, .1, .8), (1, .1, .8), (1, .4, 2.6), (-1, .4, 2.6))], [(0, 1, 2, 3), (5, 4, 7, 6), (1, 5, 6, 2), (4, 0, 3, 7), (3, 2, 6, 7), (4, 5, 1, 0)], 'clad'); p.box(X, Y - .14, top + 1.2, 3.0, .03, 1.0, 'gun', rx=-.22)
    tube(p, (X + 1.7, Y + 1.7, top), (X + 1.7, Y + 1.7, top + 4), .07, 'alloy', .03, 6); p.box(X + 1.7, Y + 1.7, top + 4, .14, .14, .14, 'tail')
    # yard: parking with charging posts, planters of plain concrete, lights
    for i in range(5): p.box(5 + i * 1.5, -7.4, .21, .07, 2.6, .01, 'clad'); (cabinet(p, 5.75 + i * 1.5, -5.7, .2, .3, .25, 1.1) if i < 4 else 0)
    vol(p, 6.5, -7.2, .55, 1.1, 2.3, .55, 'ceram', .3); vol(p, 6.5, -7.1, 1.05, .95, 1.3, .4, 'pane', .3); vol(p, 9.5, -7.2, .55, 1.1, 2.3, .55, 'gun', .3); vol(p, 9.5, -7.1, 1.05, .95, 1.3, .4, 'pane', .3)
    [turned(p, (x + sx * .5, -7.2 + sy * .75, .5), (sx, 0, 0), [(.28, 0), (.28, .1)], 'rubber', 10, False) for x in (6.5, 9.5) for sx in (-1, 1) for sy in (-1, 1)]
    [vol(p, x, -8.3, .2, 2.2, .7, .55, 'conc', .15, 2) for x in (-10, -7, 1.2)]; [light(p, x, -8.7, 4, 0, 1) for x in (-8.5, 3.4)]; [(tube(p, (x, -8.3, .7), (x, -8.3, 7.6), .06, 'alloy', n=6), flag(p, x + .06, -8.3, 6.1, 2.1, 1.3)) for x in (-10.4, -7.4)]; chiller(p, 10.4, 7.6, .2, 2, True, .45); return p


def switchyard():
    p = Part(); yard(p, 15.6, 11.8, 'conc')
    # closed switchgear hall
    vol(p, 0, 3.7, .2, 14, 3.2, 3.3, 'cladD', .35); p.box(0, 2.06, 1.9, 12.6, .06, .8, 'pane'); top = roof(p, 0, 3.7, 3.5, 14.3, 3.5, .45, .24); ballast(p, -4.1, 3.7, top, 5, 2.6); duct(p, -1.2, 3.7, 3.2, 3.7, top, .55); hatch(p, .6, 4.7, top); [whirl(p, x, 2.6, top, .3, 24) for x in (-.6, 1.2, 2.6)]; chiller(p, 4.9, 3.7, top, 2, True, .45); door(p, 5.9, 2.08, .22, 1, 1.35)
    for x in (-4.6, 0, 4.6):
        # low-noise transformer between two walls
        [p.box(x + s * 1.98, -1.7, .2, .16, 4.2, 2.9, 'conc') for s in (-1, 1)]; vol(p, x, -1.6, .2, 3.4, 3.6, .3, 'kerb', .1, 2); vol(p, x, -1.5, .5, 2.0, 2.2, 1.9, 'clad', .16, 2); vol(p, x, -1.5, 2.4, 2.1, 2.3, .13, 'blue', .16, 2)
        for s in (-1, 1): [p.box(x + s * 1.28, -2.4 + k * .23, .7, .44, .06, 1.5, 'gun') for k in range(9)]
        fan(p, x - .5, -3.0, .5, .4, 0); fan(p, x + .5, -3.0, .5, .4, 1); p.box(x, -2.64, 1.3, .8, .04, .35, 'gun'); p.box(x, -2.66, 1.95, .8, .03, .07, 'level')
        for k in (-.62, 0, .62):
            turned(p, (x + k, -1.3, 2.5), UP, [(.13, 0), (.09, .06)] + [q for j in range(5) for q in ((.17, .14 + j * .17), (.09, .2 + j * .17))] + [(.05, 1.1)], 'ceram', 8, False); tube(p, (x + k, -1.3, 3.55), (x + k, .55, 5.6), .025, 'copper', n=3, smooth=False, caps=(False, False)); tube(p, (x + k, .55, 5.65), (x + k, .55, 6.1), .07, 'ceram', n=6); tube(p, (x + k, .55, 5.6), (x + k, 2.6, 3.9), .025, 'copper', n=3, smooth=False, caps=(False, False)); turned(p, (x + k, 2.6, 3.5), UP, [(.12, 0), (.16, .1), (.09, .2), (.05, .5)], 'ceram', 6, False)
            # disconnector: closed while there is power, and seen from afar when it is not
            turned(p, (x + k, 1.45, 3.5), UP, [(.1, 0), (.14, .1), (.08, .2), (.05, .75)], 'ceram', 6, False)
            with moving(p, BREAKER, (x + k, 2.6, 4.05), 0, 1.2): p.box(x + k, 1.95, 4.02, .09, 1.35, .09, 'pipeY'); p.box(x + k, 1.36, 3.98, .16, .16, .17, 'copper')
        # slim pole with one arm instead of a lattice
        tube(p, (x - 1.98, .55, .2), (x - 1.98, .55, 6.5), .17, 'alloy', .11, 10); p.box(x - .45, .55, 6.1, 3.3, .16, .2, 'alloy')
    vol(p, 0, -4.9, .2, 13.4, .5, .5, 'kerb', .1, 2); [cabinet(p, x, -4.4, .2, .9, .5, 1.3) for x in (-2.3, 2.3)]
    screen(p, -7.5, -5.5, -7.5, 1.7); screen(p, 7.5, -5.5, 7.5, 1.7); return p


def pylon(p, x, y, h=15.5):
    """Slim mast of the national grid with two arms. The line itself goes on underground."""
    vol(p, x, y, 0, 2.2, 2.2, .45, 'conc', .2, 2); turned(p, (x, y, .4), UP, [(.42, 0), (.36, h * .5), (.2, h)], 'ceram', 12)
    for z, w in ((h - 1.2, 2.6), (h - 4, 3.4)):
        for s in (-1, 1):
            limb(p, (x, y, z), (x + s * w, y, z + .5), .3, .5, .18, .2, 'ceram'); turned(p, (x + s * w, y, z + .4), (0, 0, -1), [(.05, 0)] + [q for j in range(5) for q in ((.17, .1 + j * .2), (.08, .18 + j * .2))] + [(.05, 1.15)], 'glassB', 8, False)
    p.box(x, y, h + .4, .14, .14, .16, 'tail'); turned(p, (x, y, h - 2.6), UP, [(.31, 0), (.3, .5)], 'pipeY', 12, True, (False, False))


def connection():
    """The connection point before anyone builds on it: the mast, a sealed cable end and marker posts."""
    p = Part(); pylon(p, 0, 2.6); vol(p, 0, -1.6, 0, 5.4, 3.4, .22, 'conc', .3); cabinet(p, -1.4, -1.5, .22, 1.5, .8, 1.5); cabinet(p, .5, -1.5, .22, 1.1, .8, 1.2)
    for k in (-.5, 0, .5): tube(p, (1.9 + k * .8, -1.5, .22), (1.9 + k * .8, -1.5, 1.2), .1, 'pipeY', n=8)
    [p.box(x, y, 0, .35, .35, 1.1, 'hazard') for x in (-5.4, 5.4) for y in (-5.4, 5.4)]; return p


def grid_link():
    p = Part(); yard(p, 19.4, 19.2, 'conc'); pylon(p, 6.6, 6.2)
    # converter hall: tall, closed, with the opening through which the three lines leave
    vol(p, -3.4, 4.4, .2, 11.6, 8.2, .4, 'kerb', .3); vol(p, -3.4, 4.4, .6, 11.2, 7.8, 6.0, 'cladD', .4); vol(p, -3.4, .46, 1.2, 9.6, .2, 4.4, 'clad', .08, 2); p.box(-3.4, .32, 5.0, 9.2, .06, .5, 'pane'); door(p, -7.6, .32, .62, 1.5, 2.4)
    top = roof(p, -3.4, 4.4, 6.6, 11.9, 8.5, .6, .3); lantern(p, -6.6, 4.4, top, 1.8, 6.4); [whirl(p, x, y, top, .55, 22 + int(x)) for x in (-3.6, -1.9) for y in (2.6, 6.2)]; chiller(p, .4, 5.8, top, 2, False, .55); duct(p, -4.8, 2, -4.8, 6.8, top); hatch(p, .5, 2.4, top)
    # three transformers in front, each with a switch that is closed while there is power
    for i, x in enumerate((-6.8, -1.9, 3.0)):
        vol(p, x, -4.4, .2, 3.8, 4.4, .3, 'kerb', .12, 2); vol(p, x, -4.5, .5, 2.3, 2.7, 2.3, 'ceram', .18, 2); vol(p, x, -4.5, 2.8, 2.4, 2.8, .15, 'blue', .18, 2); p.box(x + 2.3, -4.4, .2, .18, 4.8, 3.2, 'conc')
        for s in (-1, 1): [p.box(x + s * 1.42, -5.5 + k * .26, .75, .46, .07, 1.8, 'gun') for k in range(9)]
        fan(p, x - .55, -6.2, .55, .42, 0); fan(p, x + .55, -6.2, .55, .42, 1); p.box(x, -5.88, 1.5, .9, .05, .4, 'gun'); p.box(x, -5.9, 2.2, .9, .03, .09, 'level')
        turned(p, (x, -4.2, 2.9), UP, [(.18, 0), (.12, .06)] + [q for j in range(6) for q in ((.24, .14 + j * .2), (.13, .22 + j * .2))] + [(.06, 1.5)], 'ceram', 8, False)
        tube(p, (x, -4.2, 4.35), (x, -1.3, 4.35), .05, 'copper', n=5, smooth=False); turned(p, (x, -1.3, .2), UP, [(.16, 0), (.16, 2.6), (.24, 2.7), (.12, 2.9), (.24, 3.1), (.12, 3.3), (.07, 4.1)], 'ceram', 8, False)
        with moving(p, BREAKER, (x, -1.3, 4.45), 0, 1.6): p.box(x, -.5, 4.42, .12, 1.7, .12, 'pipeY'); p.box(x, .28, 4.38, .22, .22, .24, 'copper')
    # the line of the national grid comes up from the ground at the foot of the mast
    for k in (-1, 0, 1): turned(p, (6.6 + k * .95, 2.2, .2), UP, [(.22, 0), (.22, 1.2), (.32, 1.3), (.16, 1.5), (.32, 1.7), (.16, 1.9), (.07, 2.6)], 'ceram', 8, False); tube(p, (6.6 + k * .95, 2.2, 2.75), (6.6 + k * .95, 5.2, 7 + k * .2), .035, 'copper', n=3, smooth=False, caps=(False, False))
    vol(p, 6.6, 2.2, .2, 3.6, 1.5, .16, 'kerb', .1, 2); pipe(p, [(4.4, 2.2, .5), (2.4, 2.2, .5)], .16, 'pipeY', 8)
    vol(p, 7.2, -4.8, .2, 3.2, 5, 2.5, 'clad', .25); ribbon(p, 7.2, -4.8, 1.3, 3.2, 5, .8, .25); t2 = roof(p, 7.2, -4.8, 2.7, 3.6, 5.4, .35, .2); chiller(p, 7.2, -3.6, t2, 2, True, .4)
    screen(p, -9.3, -9.2, -9.3, 9.2, 1.7); screen(p, 9.3, -9.2, 9.3, 9.2, 1.7); screen(p, -9.3, 9.2, 9.3, 9.2, 1.7); light(p, -8.6, -8.4, 4, 0, 1); light(p, 8.6, -8.4, 4, 0, 1); return p


def solar_field():
    p = Part(); vol(p, 0, 0, 0, 19.8, 19.2, .14, 'gravelR', .6)
    for r in range(5):
        y = -7.4 + r * 3.75; h = 1.75
        for x in (-7.4, -2.6, 2.6, 7.4): tube(p, (x, y, .1), (x, y, h), .11, 'alloy', n=8); p.box(x, y, h - .12, .3, .3, .24, 'gun')
        vol(p, 0, y, h - .32, .7, .5, .5, 'clad', .1, 2)
        with moving(p, TILT, (0, y, h)):
            p.box(0, y, h - .02, 18.8, .15, .15, 'alloy')
            for s in (-1, 1):
                for i in range(6): # large glass modules without a frame
                    x0 = s * (.35 + i * 1.5) - (1.44 if s < 0 else 0); p.box(x0 + .72, y, h + .16, 1.44, 3.2, .05, 'alloy'); p._add([(x0 + .03, y - 1.57, h + .222), (x0 + 1.41, y - 1.57, h + .222), (x0 + 1.41, y - .02, h + .222), (x0 + .03, y - .02, h + .222)], [(0, 1, 2, 3)], 'pvb'); p._add([(x0 + .03, y + .02, h + .222), (x0 + 1.41, y + .02, h + .222), (x0 + 1.41, y + 1.57, h + .222), (x0 + .03, y + 1.57, h + .222)], [(0, 1, 2, 3)], 'pvb')
        if r % 3 == 1:
            with moving(p, TILT, (0, y, h), 60 * r, 0, .84): vol(p, 0, y, h + .25, .7, 3.4, .2, 'ceram', .1, 2); p.box(0, y, h + .45, .4, .9, .02, 'blue'); [p.box(s * .38, y, h + .23, .1, 3.2, .1, 'dark') for s in (-1, 1)] # cleaning robot, drives along the row
    for r in range(4): y = -5.5 + r * 3.75; p.box(0, y, .14, 18.6, .3, .06, 'kerb'); cabinet(p, 0, y, .14, .9, .5, 1.1)
    return p


def battery_hall():
    p = Part(); yard(p, 15.4, 11.8, 'conc')
    for x in (-3.9, 3.4):
        for y, side in ((-3.1, -1), (3.1, 1)):
            vol(p, x, y, .2, 6.7, 2.9, .2, 'kerb', .2, 2)
            for k, z in enumerate((.4, 2.4)): # two layers of cabinets
                vol(p, x, y, z, 6.4, 2.5, 1.85, 'ceram', .14, 3); vol(p, x, y, z + 1.85, 6.2, 2.3, .15, 'gun', .1, 2)
                for f in (-1, 1): [p.box(x - 3.2 + 1.28 * j, y + f * 1.255, z + .08, .035, .03, 1.7, 'gun') for j in range(1, 5)]; [p.box(x - 2.56 + 1.28 * j, y + f * 1.26, z + .16, .85, .03, .34, 'gun') for j in range(5)]
            vol(p, x, y, 4.4, 6.5, 2.6, .12, 'blue', .16, 3); vol(p, x, y, 4.52, 6.2, 2.3, .2, 'cladD', .14, 3); [fan(p, x - 2.3 + i * 1.15, y, 4.72, .46, i % 2) for i in range(5)]
            for f in (-1, 1): [gauge(p, x + s * 1.92, y + f * 1.27, .9, .22, 2.9, f) for s in (-1, 1)]
    # one transformer serves all four blocks
    vol(p, -.2, 0, .2, 4.6, 1.9, .2, 'kerb', .2, 2); vol(p, -1.1, 0, .4, 1.8, 1.4, 1.6, 'clad', .14, 2); [p.box(-1.1, s * .84, .55, 1.5, .26, 1.2, 'gun') for s in (-1, 1)]; cabinet(p, 1, 0, .4, 1.6, 1.2, 1.9); [tube(p, (-1.5 + k * .4, 0, 2), (-1.5 + k * .4, 0, 2.6), .07, 'ceram', n=6) for k in range(3)]
    [p.box(x, 0, .2, 3.4, .5, .14, 'gun') for x in (-4.9, 4.4)]; cabinet(p, 7.1, 0, .2, .5, 1.6, 1.6); screen(p, 7.4, -5.5, 7.4, 5.5, 1.6); screen(p, -7.4, 5.5, 7.4, 5.5, 1.6); screen(p, -7.4, -5.5, -7.4, 5.5, 1.6); return p


def sphere(p, x, y, r, legs=8):
    orb(p, (x, y, 4.1), r, 'ceram', n=26, k=14); turned(p, (x, y, 3.98), UP, [(r * 1.01, 0), (r * 1.01, .24)], 'blue', 26, True, (False, False))
    for i in range(legs): a = TAU * i / legs + .2; q = (x + r * .97 * math.cos(a), y + r * .97 * math.sin(a)); tube(p, (*q, .2), (*q, 4.2), .12, 'alloy', n=8)
    turned(p, (x, y, 4.1 + r * .97), UP, [(.7, 0), (.7, .14)], 'alloy', 14, False); turned(p, (x, y, 4.1 + r * .97 + .14), UP, [(.22, 0), (.22, .4), (.1, .5)], 'gun', 8); hoop(p, (x, y, 4.1 + r * .97 + .75), UP, .72, .05, .05, 'alloy', 14); [p.box(x + .72 * math.cos(k * pi / 3), y + .72 * math.sin(k * pi / 3), 4.1 + r * .97 + .1, .04, .04, .65, 'alloy') for k in range(6)]


def hydrogen_plant():
    p = Part(); yard(p, 19.8, 14.8, 'conc')
    for x in (-6.3, .3): sphere(p, x, 3.4, 2.75); pipe(p, [(x, 3.4, 1.4), (x, 3.4, .7), (x, -.6, .7), (x, -.6, 1.6)], .15, 'copper', 8)
    # hall with a glass front: the stacks that split the water stand behind it
    vol(p, -4.2, -4.1, .2, 10.6, 4.9, .3, 'kerb', .3); vol(p, -4.2, -3.6, .5, 10.2, 3.6, 3.1, 'clad', .3); top = roof(p, -4.2, -4.2, 3.6, 11.4, 5.9, .5, .26); lantern(p, -7.6, -4.2, top, 1.7, 4.6); lantern(p, -5.0, -4.2, top, 1.7, 4.6); [vent(p, -2.9, y, top, 1.1, .2) for y in (-6, -4.6, -3.2)]; hatch(p, -2.2, -2.2, top); chiller(p, -.6, -4.2, top, 2, False, .55)
    for i in range(7): # stacks: cell packs between end plates
        x = -8.4 + i * 1.4; vol(p, x, -5.75, .5, .96, .7, .16, 'gun', .06, 2); [p.box(x, -5.75, .7 + k * .2, .8, .6, .15, 'copper' if k % 3 == 1 else 'alloy') for k in range(8)]; vol(p, x, -5.75, 2.3, .96, .7, .16, 'gun', .06, 2); tube(p, (x, -5.75, 2.4), (x, -5.75, 3.5), .06, 'pipeB', n=6)
        for s in (-1, 1): # gas rising in two glass columns
            c = x + s * .3; p.box(c, -6.3, .5, .24, .24, .2, 'gun'); p.box(c, -6.3, 3.1, .24, .24, .25, 'gun'); p.box(c, -6.2, .7, .16, .03, 2.4, 'dark')
            for k in range(4):
                at = .6 * k + .1 + (.3 if s > 0 else 0)
                with moving(p, BELT, (c, -6.3, .7 + at), round(at * 10), 1, .24): turned(p, (c, -6.3, .62 + at), UP, [(.01, 0), (.07, .07), (.01, .15)], 'lit', 4, True, (False, False))
    [p.box(-9.2 + i * 1.4, -6.62, .5, .08, .12, 3.1, 'alloy') for i in range(8)]; p.box(-4.2, -6.62, .5, 9.9, .06, .3, 'gun'); p.box(-4.2, -5.42, 3.3, 9.4, .1, .06, 'lit')
    # upright rack of storage tubes
    for x in (4.1, 6.4, 8.9): [p.box(x, y, .2, .16, .16, 3.4, 'alloy') for y in (-6.3, -2.6)]; [p.box(x, -4.45, z, .16, 3.8, .12, 'alloy') for z in (.6, 1.7, 2.8)]
    for j in range(4):
        for k in range(3): y, z = -5.85 + j * .94, 1.18 + k * 1.1; turned(p, (3.7, y, z), (1, 0, 0), [(.12, 0), (.36, .2), (.4, .45), (.4, 5.1), (.36, 5.35), (.12, 5.55)], 'ceram', 12); turned(p, (4.7, y, z), (1, 0, 0), [(.408, 0), (.408, .3)], 'blue', 12, True, (False, False))
    [tube(p, (-9, y, 1.7), (3.4, y, 1.7), .1, m, n=8) for y, m in ((-.75, 'alloy'), (-.45, 'pipeB'))]; [p.box(x, -.6, .2, .12, .7, 1.4, 'gun') for x in (-8.4, -3.2, 2.9)]
    gauge(p, 3.3, -1.45, .6, .4, 2.4); vol(p, 3.3, -1.15, .2, .7, .45, 3.1, 'clad', .08, 2); chiller(p, 6.9, 1.4, .2, 3, True, .65); vol(p, 7, 4.9, .2, 4, 2, 2.2, 'cladD', .2); roof(p, 7, 4.9, 2.4, 4.3, 2.3, .3, .16, team=False); door(p, 6.2, 3.88, .22, .9, 1.5)
    tube(p, (9.2, 6.4, .2), (9.2, 6.4, 7), .13, 'alloy', .1, 8); p.box(9.2, 6.4, 7, .14, .14, .14, 'tail'); return p


def gas_plant():
    p = Part(); yard(p, 19.7, 13.4, 'conc')
    # turbine hall, glazed where the machine stands
    vol(p, -3.6, .9, .2, 9.6, 6.6, .4, 'kerb', .4); vol(p, -3.6, 1.5, .6, 9.4, 5.2, 4.7, 'cladD', .4); p.box(-3.6, -1.16, .6, 9.3, .1, .3, 'gun')
    [p.box(-8.1 + i * 1.5, -2.1, .6, .1, .14, 4.7, 'alloy') for i in range(7)]; [p.box(-3.6, -2.1, z, 9.1, .08, .08, 'alloy') for z in (.6, 2.9, 5.2)]
    ax = (1, 0, 0); turned(p, (-7.8, -1.55, 1.9), ax, [(.5, 0), (.95, .3), (.95, 1.6), (.7, 2.2), (.62, 3.0)], 'clad', 16); turned(p, (-4.8, -1.55, 1.9), ax, [(.62, 0), (.8, .1), (.8, 1.1), (.66, 1.2)], 'ember', 16, False, (False, False)); turned(p, (-3.6, -1.55, 1.9), ax, [(.66, 0), (1.05, .8), (1.05, 2.0), (.8, 2.4)], 'alloy', 16); [turned(p, (x, -1.55, 1.9), ax, [(1.06, 0), (1.06, .1)], 'gun', 16, False) for x in (-7.2, -6.3, -2.4, -1.7)]; [p.box(x, -1.55, .6, .5, 1.3, .6, 'gun') for x in (-6.8, -2.2)]
    with moving(p, AXLE, (-8.0, -1.55, 1.9), 90): # first stage of the compressor, and the shaft to the generator
        turned(p, (-7.95, -1.55, 1.9), (-1, 0, 0), [(.3, 0), (.24, .2), (.03, .36)], 'gun', 10)
        for k in range(9): p._add([V((-7.98, -1.55, 1.9)) + Matrix.Rotation(TAU * k / 9, 3, 'X') @ V(q) for q in ((-.1, -.08, .26), (.08, .08, .26), (.05, .2, .92), (-.12, -.16, .92))], [(0, 1, 2, 3), (3, 2, 1, 0)], 'alloy')
    with moving(p, AXLE, (-1.2, -1.55, 1.9), 60): turned(p, (-1.5, -1.55, 1.9), ax, [(.3, 0), (.3, .5)], 'steel', 8, False); [p.box(-1.05, -1.55 + s * .3, 1.82, .4, .14, .16, 'pipeY') for s in (-1, 1)]
    top = roof(p, -3.6, .7, 5.3, 9.9, 7.0, .6, .28); [p.box(-6.6 + i * 3, 1, top, 1.6, 4.4, .3, 'clad') for i in range(3)]; [p.box(-6.6 + i * 3, -.8 + k * .6, top + .3, 1.3, .3, .12, 'alloy') for i in range(3) for k in range(7)]
    # air intake
    vol(p, -9.0, 1.6, 2.8, 1.5, 4.4, 3.2, 'ceram', .14, 2); p.box(-9.76, 1.6, 3.0, .04, 4.1, 2.8, 'dark')
    for i in range(6): # louvres, shut without power
        with moving(p, FLAP, (-9.84, 1.6, 3.2 + i * .44), 0, 1.0): p.box(-9.84, 1.6, 2.98 + i * .44, .06, 4.0, .44, 'alloy')
    [p.box(-9.2, y, .2, .18, .18, 2.7, 'alloy') for y in (0, 3.2)]
    # heat recovery and twin chimneys
    loft(p, [[(1.1, -.4, 1.4), (2.6, -1.6, .8), (2.6, 3.6, .8), (1.1, 2.4, 1.4)], [(1.1, -.4, 3.6), (2.6, -1.6, 6.9), (2.6, 3.6, 6.9), (1.1, 2.4, 3.6)]], 'alloy'); vol(p, 4.5, 1, .2, 4.2, 5.4, 7.2, 'clad', .3); ribbon(p, 4.5, 1, 6.5, 4.2, 5.4, .3, .3, 'blue'); [p.box(4.5, -1.76, 1.2 + k * 1.2, 3.4, .1, .5, 'gun') for k in range(4)]; vol(p, 4.5, 1, 7.4, 3.4, 4.4, .4, 'cladD', .2); [tube(p, (3.4 + i * .75, 1, 7.8), (3.4 + i * .75, 1, 8.5), .14, 'alloy', n=8) for i in range(4)]
    for y in (-.6, 2.4):
        turned(p, (8.1, y, .2), UP, [(1.0, 0), (.95, .5), (.86, 13.2), (.86, 13.5)], 'clad', 20); turned(p, (8.1, y, 12.5), UP, [(.875, 0), (.875, .5)], 'blue', 20, True, (False, False)); turned(p, (8.1, y, 13.68), UP, [(.8, 0), (.8, .03)], 'dark', 16, False); p.box(6.9, y, 5.2, 1.2, 1.1, 1.3, 'alloy')
    p.box(8.1, .9, 8.4, 1.0, 1.4, .1, 'alloy'); p.box(8.1, .9, 11.6, 1.0, 1.4, .1, 'alloy'); p.box(8.1, -.6, 13.7, .14, .14, .16, 'tail')
    # gas line, coolers
    pipe(p, [(-9.7, -4.7, .8), (6.6, -4.7, .8), (6.6, -3, .8), (4.6, -3, .8), (4.6, -1.8, .8)], .2, 'pipeY', 10); pipe(p, [(-4.3, -4.7, .8), (-4.3, -2.5, .8), (-4.3, -1.55, 1.2)], .13, 'pipeY', 8)
    for x in (-7, 2.4): turned(p, (x - .3, -4.7, .8), ax, [(.32, 0), (.32, .1), (.24, .1), (.24, .5), (.32, .5), (.32, .6)], 'gun', 12, False); vol(p, x, -4.7, 1.0, .4, .4, .5, 'blue', .08, 2)
    vol(p, -2.6, 5.35, .2, 13.4, 1.9, .2, 'kerb', .2, 2); chiller(p, -2.6, 5.4, .4, 6, True, .78); cabinet(p, 8.4, -4.4, .2, 1.4, .9, 1.7); light(p, -9.2, -6, 4, 0, 1); return p


# ---------------------------------------------------------------- fuel
def fuel_outpost():
    p = Part(); yard(p, 23.8, 17.8, 'gravelR'); X, Y = 1, 2
    vol(p, X, Y, .2, 7.6, 7, .3, 'conc', .3); vol(p, X, Y, .5, 6.6, 6, 2.7, 'cladD', .25); vol(p, X, Y, 3.2, 7.4, 6.8, .24, 'pipeY', .2, 2); [p.box(X, Y - 3.03, .9 + k * .5, 4.8, .06, .3, 'gun') for k in range(4)]
    # closed drilling mast: two solid legs, short cross pieces, wind walls at the foot
    at = lambda s, f, t: (X + s * (1.9 - 1.15 * t), Y + f * (1.5 - .95 * t), 3.4 + 16.6 * t)
    for s in (-1, 1):
        for f in (-1, 1): sweep(p, [at(s, f, 0), at(s, f, 1)], lambda t: .42 - .14 * t, lambda t: .42 - .14 * t, 'ceram', lambda q: V((0, 1, 0)))
        for i in range(9): a, b = i / 9, (i + 1) / 9; tube(p, at(s, -1, a), at(s, 1, b), .07, 'ceram', n=5); tube(p, at(s, 1, b), at(s, -1, b), .07, 'ceram', n=5)
    for i in range(1, 10): t = i / 9; tube(p, at(-1, 1, t), at(1, 1, t), .08, 'ceram', n=5); (tube(p, at(-1, -1, t), at(1, -1, t), .08, 'blue' if i in (6, 7) else 'ceram', n=5) if i > 3 else 0)
    for s in (-1, 1): p._add([at(s * 1.08, -1.1, 0), at(s * 1.08, 1.1, 0), at(s * 1.08, 1.1, .24), at(s * 1.08, -1.1, .24)], [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], 'clad')
    vol(p, X, Y, 20, 2.1, 1.7, .8, 'cladD', .15, 2); p.box(X, Y, 20.8, .2, .2, .2, 'tail'); tube(p, (X, Y, 3.4), (X, Y, 20), .05, 'alloy', n=4)
    with moving(p, TURN, (X, Y, 3.45), 40): turned(p, (X, Y, 3.45), UP, [(.75, 0), (.75, .16)], 'gun', 10, False); [p.box(X + s * .5, Y, 3.6, .3, .2, .14, 'pipeY') for s in (-1, 1)]
    with moving(p, LIFT, (X, Y, 11), 0, 2.5, .01): vol(p, X, Y, 10, .95, .9, 1.7, 'pipeY', .12, 2); tube(p, (X, Y, 6), (X, Y, 10), .1, 'gun', n=8); [tube(p, (X + s * .3, Y, 11.7), (X + s * .3, Y, 13.4), .035, 'dark', n=3, smooth=False) for s in (-1, 1)]
    # driller's cabin
    vol(p, X - 2.7, Y - 1.8, 3.44, 2, 2.6, 2.1, 'clad', .25); ribbon(p, X - 2.7, Y - 1.8, 4.2, 2, 2.6, .9, .25); vol(p, X - 2.7, Y - 1.8, 5.54, 2.3, 2.9, .14, 'blue', .25); limb(p, (6.4, 0, .3), (4.6, 0, 3.3), .5, .9, .5, .9, 'alloy')
    for x in (5.4, 8.2): # sealed pumps with an upright drive
        vol(p, x, -4.6, .2, 1.8, 2.6, .25, 'conc', .1, 2); turned(p, (x, -4.9, .4), UP, [(.42, 0), (.42, .4), (.24, .5), (.24, 3.2), (.3, 3.25), (.3, 3.5)], 'clad', 12); vol(p, x, -3.8, .45, 1.0, .8, 1.5, 'cladD', .1, 2); turned(p, (x, -4.9, 2.6), UP, [(.25, 0), (.25, .3)], 'blue', 12, True, (False, False)); pipe(p, [(x, -5.3, .7), (x, -6.6, .7)], .1, 'copper', 6)
        with moving(p, LIFT, (x, -4.9, 0), 0 if x < 6 else 128, .7): tube(p, (x, -4.9, 3.6), (x, -4.9, 4.6), .07, 'alloy', n=6); turned(p, (x, -4.9, 4.6), UP, [(.2, 0), (.2, .25)], 'pipeY', 8, False)
    for i in range(3): silo(p, -9.2, -1.8 + i * 3.7, 1.55, 3.4)
    [p.box(-9.2 + s * 1.95, 1.9, .2, .16, 11.6, .7, 'kerb') for s in (-1, 1)]; pipe(p, [(-7.4, 6, .6), (-6, 6, .6), (-6, -6.6, .6), (8.2, -6.6, .6)], .13, 'copper', 8); [pipe(p, [(-7.6, -1.8 + i * 3.7, .6), (-6, -1.8 + i * 3.7, .6)], .1, 'copper', 6) for i in range(2)]; pipe(p, [(-6, 2, .6), (-2.6, 2, .6)], .13, 'copper', 8)
    for i in range(3): y = 1 + i * 2.5; vol(p, 8.6, y, .2, 5, 1.9, 1.9, 'clad' if i != 1 else 'cladD', .12, 2); p.box(8, y - .96, .8, 2.6, .04, .8, 'gun'); [fan(p, 7.2 + k * 1.3, y, 2.1, .5, k % 2) for k in range(3)]
    for i in range(2): vol(p, -8.6 + i * 4.6, -6.4, .2, 4.2, 1.7, 1.8, ('ceram', 'cladD')[i], .1, 2); p.box(-8.6 + i * 4.6, -7.26, 1.1, 2.6, .04, .5, 'pane')
    tube(p, (10.6, 7.8, .2), (10.6, 7.8, 8.6), .11, 'alloy', n=8); turned(p, (10.6, 7.8, 8.6), UP, [(.12, 0), (.24, .5)], 'gun', 10); light(p, -4, 8, 4.4, 0, -1); return p


def pipeline():
    p = Part(); yard(p, 7.8, 7.8, 'conc'); vol(p, -.9, 1.6, .2, 5, 3.4, 2.2, 'clad', .35); ribbon(p, -.9, 1.6, 1.1, 5, 3.4, .75, .35); top = roof(p, -.9, 1.6, 2.4, 5.4, 3.8, .5, .2); fan(p, -2.3, 1.6, top, .6); fan(p, -.8, 1.6, top, .6, 1); hatch(p, .9, 2.4, top); whirl(p, .9, .7, top, .34); door(p, .9, -.1, .22, .8, 1.5)
    tube(p, (-3.9, -2, .95), (3.9, -2, .95), .38, 'pipeY', n=16)
    for x in (-3.3, -1.2, 1.2, 3.3): turned(p, (x - .08, -2, .95), (1, 0, 0), [(.52, 0), (.52, .16)], 'gun', 16, False)
    for x in (-2.2, 2.2): vol(p, x, -2, .2, .8, 1.1, .4, 'kerb', .08, 2); orb(p, (x, -2, .95), .56, 'alloy', n=14, k=8); tube(p, (x, -2, 1.4), (x, -2, 1.8), .14, 'gun', n=8); vol(p, x, -2, 1.75, .62, .5, .55, 'blue', .12, 3); p.box(x, -2.26, 1.95, .3, .03, .12, 'level')
    for x in (-2.2, 2.2): # hand wheel on the drive of each valve
        with moving(p, TRACKER, (x, -2, 2.3)): hoop(p, (x, -2, 2.45), UP, .34, .05, .05, 'pipeY', 12); [p.box(x, -2, 2.43, *q, .05, 'pipeY') for q in ((.66, .05), (.05, .66))]; tube(p, (x, -2, 2.3), (x, -2, 2.5), .05, 'gun', n=6)
    pipe(p, [(0, -2, 1), (0, -2, 1.7), (0, -.2, 1.7)], .2, 'copper', 10); silo(p, 2.75, 2.2, .72, 2.1); cabinet(p, 2.8, -.1, .2, .9, .5, 1.3); return p


# ---------------------------------------------------------------- production
def vehicle_works():
    p = Part(); vol(p, 0, -1.5, 0, 23.7, 21, .16, 'kerb', .6); vol(p, 0, -1.5, .16, 23.1, 20.4, .05, 'asphalt', .4); w, d, h, y0 = 19.6, 10.2, 5.2, 2.9; f = y0 - d / 2
    vol(p, 0, y0 + .6, .2, w, d - 1.2, h, 'clad', .4); vol(p, 0, y0 + .6, .2, w + .06, d - 1.14, .6, 'cladD', .4); [p.box(s * (w / 2 + .02), y0 + .6, 3.4, .06, 7.2, .9, 'pane') for s in (-1, 1)]
    top = roof(p, 0, y0 - .5, h + .2, w + .8, d + 1.6, .7, .36)
    for i in range(4): lantern(p, -7.35 + i * 4.9, y0 - .1, top, 2.3, 9.2, .95)
    for i in range(3): duct(p, -4.9 + i * 4.9, y0 - 4.2, -4.9 + i * 4.9, y0 + 2.6, top, .7); whirl(p, -4.9 + i * 4.9, y0 + 3.7, top, .55, 18 + i * 4)
    for x in (-9.5, -3.2, 3.2, 9.5): p.box(x, f + .55, .2, .5, 1.3, h, 'cladD')
    p.box(0, f + .5, 4.5, w - .6, .5, .9, 'cladD'); p.box(0, f + .22, 4.62, w - 1, .06, .1, 'seam')
    for k, x in enumerate((-6.35, 0, 6.35)): # tall glass doors, the middle one opens
        def gate():
            p.box(x, f + .5, .24, 5.7, .1, 4.2, 'pane'); [p.box(x - 2.85 + j * .95, f + .42, .24, .06, .08, 4.2, 'alloy') for j in range(7)]; [p.box(x, f + .42, .24 + j * 1.4, 5.7, .08, .06, 'alloy') for j in range(4)]
        p.box(x, f + 1.12, .24, 5.7, .06, 4.2, 'cladD'); p.box(x, f + 1.0, 3.6, 4.6, .06, .1, 'lit')
        if k == 1:
            with moving(p, DOOR, (x, f, 4.4)): gate()
        else: gate()
    vol(p, 0, f + .4, .24, 2.2, .8, .9, 'mil', .12, 2)
    # yard: a hull on a driverless carrier between two robots, under a slim portal crane
    p.box(0, -6.6, .21, 6.4, 8.6, .02, 'conc'); [p.box(s * 3.1, -6.6, .23, .1, 8.4, .012, 'pipeY') for s in (-1, 1)]
    vol(p, 0, -6.8, .35, 2.7, 5.2, .4, 'gun', .3); vol(p, 0, -6.8, .75, 2.72, 5.0, .08, 'pipeY', .3); loft(p, [[(-1.0, -9.2, .85), (1.0, -9.2, .85), (1.1, -4.4, .85), (-1.1, -4.4, .85)], [(-1.35, -8.9, 1.35), (1.35, -8.9, 1.35), (1.35, -4.3, 1.35), (-1.35, -4.3, 1.35)], [(-1.15, -7.6, 1.8), (1.15, -7.6, 1.8), (1.15, -4.5, 1.8), (-1.15, -4.5, 1.8)]], 'mil'); disc(p, 0, -6.1, 1.8, .85, .85, .08, 'dark', 16)
    arm(p, -3.6, -8, .2, pi / 2, 1.1, 'lit'); arm(p, 3.6, -5.6, .2, -pi / 2, 1.1, 'lit')
    for s in (-1, 1): [sweep(p, [(s * 10.6, y, .2), (s * 10.6, y, 6.2)], .5, .4, 'ceram', lambda q: V((0, 1, 0))) for y in (-10.6, -4.6)]; p.box(s * 10.6, -7.6, 6.1, .55, 7, .5, 'ceram'); p.box(s * 10.6, -7.6, .2, .7, 7.2, .3, 'gun')
    p.box(0, -7.6, 6.5, 21.8, .9, .7, 'ceram'); p.box(0, -8.07, 6.75, 21, .03, .16, 'blue')
    with moving(p, TROLLEY, (0, -8.2, 7.1), 0, 0, .8): vol(p, 0, -7.6, 7.2, 1.7, 1.5, .5, 'cladD', .12, 2); p.box(0, -8.2, 7.1, 1.0, .5, .16, 'gun'); p.box(0, -7.6, 7.72, .3, .3, .12, 'glow')
    with moving(p, HOIST, (0, -8.2, 7.1), 0, 1.9, .8): [tube(p, (s * .3, -8.2, 5.2), (s * .3, -8.2, 7.1), .03, 'dark', n=3, smooth=False) for s in (-1, 1)]; vol(p, 0, -8.2, 4.8, 1, .4, .45, 'pipeY', .08, 2); tube(p, (0, -8.2, 4.45), (0, -8.2, 4.8), .06, 'steel', n=6); p.box(0, -8.2, 4.35, .5, .12, .1, 'steel')
    [vol(p, -8.4 + i * 1.5, -10.8, .2, 1.3, 1.1, .8 + .3 * (i % 2), ('clad', 'cladD', 'ceram')[i], .08, 2) for i in range(3)]; chiller(p, -5, 8.4, .2, 3, True, .5); chiller(p, 4, 8.4, .2, 3, True, .5); return p


def barracks():
    p = Part(); yard(p, 15.6, 11.4, 'conc'); y0 = 2.2
    # two floors of finished modules, moved a little against each other
    vol(p, 0, y0, .2, 13.4, 5.8, .25, 'kerb', .2)
    for i in range(5):
        x = -5.36 + i * 2.68; back = .35 * (i % 2)
        for k, z in enumerate((.45, 3.25)):
            y = y0 - .2 + (back if k else .35 - back); vol(p, x, y, z, 2.6, 5.4, 2.72, 'clad' if (i + k) % 2 else 'cladD', .1, 2); front = y - 2.7
            if i == 2 and not k: door(p, x, front, z, 1.5, 2.1); continue
            p.box(x, front - .02, z + .3, 2.0, .08, 2.05, 'gun'); p.box(x, front - .05, z + .38, 1.84, .06, 1.9, 'pane'); p.box(x + .35, front - .09, z + .38, .06, .06, 1.9, 'alloy')
            if k: p.box(x, front - .32, z + .05, 2.3, .6, .07, 'gun'); [p.box(x - 1.1 + j * .22, front - .6, z + .1, .03, .03, .85, 'alloy') for j in range(11)]; p.box(x, front - .6, z + .93, 2.3, .06, .05, 'alloy')
    top = roof(p, 0, y0, 6.0, 14.2, 6.6, .4, .26); green(p, -3.6, y0, top, 6.2, 5.6, 5); whirl(p, 6.3, y0 - 2.4, top, .36); duct(p, .3, y0 + 2, .3, y0 - 2, top, .55); [turned(p, (1.8, y0 + k, top), UP, [(.55, 0), (.55, 1.0), (.1, 1.2)], 'ceram', 14) for k in (-1.4, 0)]; [vent(p, x, y0 - 2.5, top, .5, .13) for x in (-.4, 1, 2.4)]; chiller(p, 4.6, y0 + 1.2, top, 3, True, .42); vol(p, 4.6, y0 - 1.6, top, 2.6, 1.4, .8, 'cladD', .1, 2)
    p.box(0, -2.0, 3.0, 3.4, 2.4, .14, 'blue'); [tube(p, (s * 1.5, -3.0, .2), (s * 1.5, -3.0, 3), .06, 'alloy', n=6) for s in (-1, 1)]
    limb(p, (7.15, -1.2, .3), (7.15, 3.2, 3.2), .9, .3, .9, .3, 'alloy'); p.box(7.1, 4.1, 3.2, 1.0, 1.9, .1, 'alloy')
    # training court
    vol(p, -4.3, -3.9, .2, 5.6, 2.8, .04, 'courtR', .2); [p.box(-4.3 + a, -3.9 + b, .24, w, d, .012, 'clad') for a, b, w, d in ((0, 1.2, 5.2, .06), (0, -1.2, 5.2, .06), (2.6, 0, .06, 2.46), (-2.6, 0, .06, 2.46), (0, 0, .06, 2.46))]
    for x in (3.2, 4.6, 6): p.box(x, -4.2, .2, .1, .1, 2.2, 'gun')
    p.box(4.6, -4.2, 2.35, 2.9, .08, .08, 'gun'); p.box(3.9, -4.2, 1.5, 1.4, .06, .06, 'gun'); vol(p, 4.6, -4.2, .2, 3.6, 1.8, .04, 'gravelR', .1, 2)
    tube(p, (.6, -4.9, .2), (.6, -4.9, 6.4), .06, 'alloy', n=6); flag(p, .66, -4.9, 5, 1.85, 1.1)
    for i in range(4): # targets that pop up while soldiers train
        x = -6.3 + i * 1.33; p.box(x, -2.75, .24, .8, .16, .1, 'gun')
        with moving(p, TARGET, (x, -2.75, .34), i * 40): p.box(x, -2.75, .34, .5, .05, .85, 'ceram'); turned(p, (x, -2.72, 1.32), (0, -1, 0), [(.19, 0), (.19, .05)], 'ceram', 10, False); turned(p, (x, -2.76, .85), (0, -1, 0), [(.15, 0), (.15, .04)], 'valve', 10, False)
    light(p, -7.3, -5.2, 3.4, 0, 1); return p


def salvage_yard():
    p = Part(); yard(p, 19.7, 15, 'asphalt'); r = random.Random(11)
    # open sorting hall: thin roof on columns, the belts run through it
    X, Y, w, d = -4.6, 3, 9.6, 7.4
    for x in (-4.4, 0, 4.4): [p.box(X + x, Y + y, .2, .24, .3, 5.0, 'alloy') for y in (-3.3, 3.3)]
    p.box(X, Y + 3.5, .2, w, .16, 5, 'clad'); p.box(X - 4.7, Y + 1.4, .2, .16, 4.2, 5, 'clad'); top = roof(p, X, Y, 5.2, 10.4, 8.2, .5, .28); [lantern(p, X + k * 3.1, Y, top, 1.6, 6.8, .6) for k in (-1, 0, 1)]; [whirl(p, X + k * 1.55, Y + s * 2.4, top, .42, 20 + k * 3) for k in (-1, 1) for s in (-1, 1)]
    for y in (1.4, 4.4):
        p.box(X + .6, y, .9, 10.4, 1.1, .14, 'dark'); [p.box(X - 4 + k * 2.3, y, .2, .14, 1.0, .75, 'gun') for k in range(5)]; [p.box(X + .6, y + s * .6, .95, 10.4, .08, .24, 'pipeY') for s in (-1, 1)]
        for k in range(12): # scrap riding along
            at = .3 + k * .85
            with moving(p, BELT, (X - 4.6 + at, y, 1.04), round(at * 10), 0, 1.04): p.box(X - 4.6 + at, y + r.uniform(-.25, .25), 1.04, r.uniform(.3, .6), r.uniform(.3, .6), r.uniform(.15, .4), r.choice(('rust', 'steel', 'copper', 'dark')), r.random() * 3)
    vol(p, X - 1.2, 2.9, .2, 2.4, 4.8, 2.9, 'cladD', .2); p.box(X - 1.2, .48, 1.9, 1.6, .05, .6, 'pane'); p.box(X - 1.2, .48, 2.7, 1.6, .05, .08, 'lit'); arm(p, X + 2.6, 2.9, .2, .8, .95)
    # shredder
    vol(p, 4.2, 4.2, .2, 3.6, 3.2, 2.3, 'clad', .2, 3); loft(p, [rr(2.4, 2.0, .1, 2.5, 4.2, 4.2, 1), rr(4.2, 3.8, .1, 4.1, 4.2, 4.2, 1)], 'cladD', caps=(True, False)); loft(p, [rr(4.22, 3.82, .1, 3.8, 4.2, 4.2, 1), rr(4.24, 3.84, .1, 4.12, 4.2, 4.2, 1)], 'blue', caps=(False, False)); p.box(4.2, 4.2, 3.5, 3.4, 3.1, .1, 'rust')
    for k, x in enumerate((3.5, 4.9)):
        with moving(p, NOD, (x, 4.2, 3.7), 40): [p.box(x + r.uniform(-.4, .4), 4.2 + r.uniform(-1, 1), 3.55, .7, .7, .35, r.choice(('steel', 'rust')), r.random() * 3) for _ in range(3)]
    chiller(p, 7.9, 5.2, .2, 2, False, .5)
    # electric crane with a grab
    turned(p, (6.6, -2, .2), UP, [(1.2, 0), (1.2, .3), (.6, .4), (.55, 2.2)], 'gun', 14, False)
    x, y, z, u, f = 6.6, -2, 3.2, 3.6, 3.4; part = jointed(p, x, y, z, 0, u, f)
    with part(FOOTING): vol(p, x, y + .4, 2.3, 1.9, 2.4, .9, 'ceram', .2, 3); vol(p, x + .72, y - .5, 2.4, .85, 1.1, 1.5, 'pane', .2, 3); vol(p, x + .72, y - .5, 3.9, .9, 1.15, .1, 'blue', .2, 3); p.box(x, y + 1.5, 2.4, 1.6, .3, .7, 'gun'); turned(p, (x - .3, y, z), (1, 0, 0), [(.3, 0), (.3, .6)], 'gun', 10, False)
    with part(UPPER): sweep(p, [(x, y, z), (x, y, z + u)], lambda t: .4 - .1 * t, lambda t: .55 - .15 * t, 'ceram', lambda q: V((0, 1, 0))); turned(p, (x - .28, y, z + u), (1, 0, 0), [(.27, 0), (.27, .56)], 'gun', 10, False); tube(p, (x, y - .32, z + .4), (x, y - .25, z + 2.2), .08, 'alloy', n=6)
    with part(LOWER): sweep(p, [(x, y + .5, z + u), (x, y - f, z + u)], lambda t: .3 - .08 * t, lambda t: .42 - .16 * t, 'ceram'); tube(p, (x, y + .2, z + u + .26), (x, y - 1.6, z + u + .2), .06, 'alloy', n=6)
    with part(TOOL):
        q = V((x, y - f, z + u)); tube(p, q, q - V((0, 0, .6)), .06, 'dark', n=5); turned(p, q - V((0, 0, 1.0)), UP, [(.2, 0), (.32, .2), (.16, .5)], 'gun', 8); q -= V((0, 0, .85))
        for k in range(5): a, b = math.cos(k * TAU / 5), math.sin(k * TAU / 5); tube(p, q + V((.2 * a, .2 * b, 0)), q + V((.62 * a, .62 * b, -.5)), .07, 'gun', n=5); tube(p, q + V((.62 * a, .62 * b, -.5)), q + V((.2 * a, .2 * b, -1.05)), .06, 'gun', .02, 5)
    # concrete bays with sorted material
    for i, m in enumerate(('rust', 'steel', 'copper', 'dark')):
        x = -8 + i * 2.7; p.box(x - 1.3, -5.2, .2, .18, 2.8, 1.5, 'conc'); p.box(x, -3.88, .2, 2.6, .18, 1.5, 'conc')
        for k in range(9): a, b = r.gauss(0, .5), r.gauss(0, .5); p.box(x + a, -5 + b, .2 + max(0, .7 - .7 * math.hypot(a, b)) * r.random(), r.uniform(.4, .9), r.uniform(.4, .9), r.uniform(.2, .5), m, r.random() * 3, r.gauss(0, .2), r.gauss(0, .2))
    p.box(1.4, -5.2, .2, .18, 2.8, 1.5, 'conc')
    for k in range(18): a, b = r.gauss(0, .9), r.gauss(0, .6); p.box(3.4 + a, -5.4 + b, .2 + max(0, 1.4 - .8 * math.hypot(a, b)) * r.random(), r.uniform(.4, 1.1), r.uniform(.4, 1), r.uniform(.25, .6), r.choice(('rust', 'steel', 'dark', 'ceram')), r.random() * 3, r.gauss(0, .3), r.gauss(0, .3))
    light(p, 9.2, -6.6, 4.4, -1, 0); return p


def drone_pad():
    p = Part(); yard(p, 15.4, 15.4, 'conc')
    for x in (-3.9, 3.9):
        for y in (-4.7, 1.2):
            vol(p, x, y, .2, 5.4, 5.2, .3, 'cladD', .7); vol(p, x, y, .5, 5.0, 4.8, .03, 'asphalt', .6); hoop(p, (x, y, .54), UP, 1.9, .012, .14, 'clad', 32); p.box(x, y, .535, .9, .16, .012, 'clad'); [p.box(x + s * .5, y, .535, .16, 1.3, .012, 'clad') for s in (-1, 1)]
            loft(p, [rr(5.42, 5.22, .7, .36, x, y), rr(5.42, 5.22, .7, .42, x, y)], 'seam', caps=(False, False)); [p.box(x + a * 2.3, y + b * 2.2, .53, .14, .14, .05, 'lampB') for a in (-1, 1) for b in (-1, 1)]
            s = 1 if x < 0 else -1; q = (x + s * 3.1, y + 1.2); vol(p, *q, .2, .5, .7, 1.4, 'clad', .1, 3); p.box(q[0], q[1] - .37, 1.0, .3, .03, .3, 'level'); arm(p, x + s * 3.1, y - .1, .2, -s * pi / 2, .75, 'lampB')
    # hangar with a glass front
    glazed(p, -1.6, 5.9, .2, 10.4, 2.5, 2.7, .3, 1.3, sides='f'); p.box(-1.6, 7.1, .2, 10.5, .2, 2.7, 'clad'); [p.box(-1.6 + s * 5.2, 5.9, .2, .2, 2.5, 2.7, 'clad') for s in (-1, 1)]; top = roof(p, -1.6, 5.7, 2.9, 11.2, 3.3, .4, .24); green(p, -5, 5.7, top, 3.9, 2.7, 7); duct(p, -2.8, 5.9, .8, 5.9, top, .5); hatch(p, -1, 5, top); chiller(p, 2.4, 5.9, top, 2, True, .42)
    X, Y = 6, 5.9; loft(p, [rr(1.9, 1.9, .5, .2, X, Y), rr(1.7, 1.7, .5, 6.2, X, Y)], 'conc'); p.box(X, Y - .95, 1, .34, .1, 5, 'pane'); loft(p, [rr(1.75, 1.75, .5, 6.1, X, Y), rr(2.7, 2.7, .7, 6.7, X, Y)], 'cladD'); loft(p, [rr(2.65, 2.65, .7, 6.7, X, Y), rr(3.0, 3.0, .8, 7.9, X, Y)], 'pane'); top = roof(p, X, Y, 7.9, 3.4, 3.4, .9, .22); tube(p, (X, Y, top), (X, Y, top + .5), .1, 'gun', n=6)
    with moving(p, TURN, (X, Y, top + .5), 14): vol(p, X, Y, top + .5, 2.2, .24, .4, 'ceram', .1, 2)
    tube(p, (X + 1.1, Y + 1.1, top), (X + 1.1, Y + 1.1, top + 2.2), .03, 'alloy', n=4); p.box(X + 1.1, Y + 1.1, top + 2.2, .12, .12, .12, 'tail'); return p


# ---------------------------------------------------------------- defence
def turret_base():
    p = Part(); octo = lambda r, z, c=.42: [(x * r, y * r, z) for x, y in ((c, -1), (1, -c), (1, c), (c, 1), (-c, 1), (-1, c), (-1, -c), (-c, -1))]
    loft(p, [octo(3.25, 0), octo(3.25, .3), octo(3.05, .5)], 'conc'); loft(p, [octo(2.75, .5), octo(2.45, 1.05), octo(2.0, 1.08)], 'mil'); turned(p, (0, 0, 1.05), UP, [(1.7, 0), (1.7, .2), (1.55, .36)], 'gun', 24, False)
    for k in range(4): a = k * pi / 2; M = Matrix.Rotation(a, 4, 'Z'); p._add([(-.8, -2.68, .66), (.8, -2.68, .66), (.72, -2.52, .95), (-.72, -2.52, .95)], [(0, 1, 2, 3)], 'blue', M); p._add([(-1.1, -3.27, .1), (1.1, -3.27, .1), (1.1, -3.27, .16), (-1.1, -3.27, .16)], [(0, 1, 2, 3)], 'seam', M)
    cabinet(p, 1.9, 2.3, .5, .7, .5, .9); return p


def turret_gun():
    p = Part(); half = [(.55, -1.75), (1.05, -1.2), (1.3, .9), (.95, 1.6)]
    turned(p, (0, 0, -.05), UP, [(1.4, 0), (1.4, .1)], 'gun', 20, False); loft(p, [sym(half, .05, .9), sym(half, .4), sym(half, .95, .96), sym(half, 1.35, .7, .15)], 'mil')
    for s in (-1, 1):
        M = Matrix.Translation((s * 1.42, .35, .28)); loft(p, [[(x * .22, y * .85, z) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for z in (0, .72)], 'milD', M=M); [p.box(s * 1.42, -.51, .36 + j * .33, .34, .04, .24, 'gun') for j in (0, 1)]; p.box(s * 1.65, .35, .5, .02, 1.2, .16, 'blue')
        with moving(p, RECOIL, (0, -1.4, .7), 0, .45): p.box(s * .36, -2.2, .56, .26, 1.4, .3, 'milD'); tube(p, (s * .36, -2.8, .71), (s * .36, -4.6, .78), .085, 'gun', n=10); turned(p, (s * .36, -4.4, .77), (0, -1, .04), [(.1, 0), (.15, .03), (.15, .45), (.1, .48)], 'dark', 10, False)
        p._add([(s * .74, -1.52, .5), (s * 1.12, -1.02, .5), (s * 1.08, -.92, .9), (s * .72, -1.4, .9)][::s], [(0, 1, 2, 3)], 'gun') # flat radar faces
    vol(p, 0, -1.55, .4, 1.1, .6, .6, 'milD', .08, 2); p.box(0, .75, 1.33, 1.1, .7, .06, 'blue'); optic(p, .42, -.35, 1.33, 1.2)
    with moving(p, TURN, (-.35, .1, 1.5), 22): vol(p, -.35, .1, 1.55, .7, .14, .42, 'ceram', .05, 2)
    tube(p, (-.35, .1, 1.3), (-.35, .1, 1.56), .06, 'gun', n=6); return p


def laser_base():
    p = turret_base(); vol(p, 0, 2.95, .2, 2.6, 1.1, 1.5, 'ceram', .12, 3); fan(p, -.65, 2.95, 1.7, .42); fan(p, .65, 2.95, 1.7, .42, 1); gauge(p, 0, 3.52, .5, 1.6, .8, 1); return p


def laser_gun():
    p = Part(); turned(p, (0, 0, -.45), UP, [(1.4, 0), (1.4, .45), (1.25, .55)], 'mil', 24, False)
    for s in (-1, 1): plate(p, [(-.7, .1), (.8, .1), (.55, 1.75), (-.4, 1.75)], *sorted((s * 1.05, s * 1.4)), 'mil', .06); turned(p, (s * 1.38, .05, 1.3), (s, 0, 0), [(.36, 0), (.36, .1), (.3, .12)], 'gun', 16, False); p.box(s * 1.42, .05, .35, .03, 1.0, .18, 'blue')
    # one box with a big window and a small camera, tilted towards the target
    with moving(p, RECOIL, (0, .05, 1.3), 0, .12): laser_box(p)
    [pipe(p, [(s * .5, 1.45, 1.2), (s * .5, 1.75, .9), (s * .5, 1.0, .1)], .07, 'dark', 6) for s in (-1, 1)]; return p


def laser_box(p):
    plate(p, [(-1.35, .62), (1.2, .62), (1.5, .9), (1.5, 1.8), (1.2, 2.1), (-1.35, 2.1)], -1.0, 1.0, 'ceram', .1); plate(p, [(-1.42, .66), (-1.3, .66), (-1.3, 2.06), (-1.42, 2.06)], -.96, .96, 'gun', .02)
    turned(p, (-.22, -1.38, 1.36), (0, -1, 0), [(.62, 0), (.62, .22), (.54, .22), (.52, .1)], 'gun', 24, False, (False, False)); turned(p, (-.22, -1.4, 1.36), (0, -1, 0), [(.53, 0), (.3, .08), (.02, .1)], 'beam', 20, True, (False, False)); turned(p, (.62, -1.38, 1.7), (0, -1, 0), [(.19, 0), (.19, .14)], 'gun', 14, False); turned(p, (.62, -1.5, 1.7), (0, -1, 0), [(.14, 0), (.14, .03)], 'lens', 12, False); p.box(.62, -1.44, 1.05, .4, .05, .3, 'lens')
    for i in range(8): p.box(0, .1 + i * .16, 2.08, 1.5, .05, .2, 'gun')
    p.box(0, -.65, 2.1, 1.2, .8, .02, 'blue')


# ---------------------------------------------------------------- the Assembly: sand-coloured, on wheels or ballast, nothing dug in
def mats(p, x0, y0, x1, y1, step=2.2):
    """Rubber ground mats instead of a concrete yard."""
    nx, ny = max(1, round((x1 - x0) / step)), max(1, round((y1 - y0) / step)); w, d = (x1 - x0) / nx, (y1 - y0) / ny
    [block(p, x0 + w * (i + .5), y0 + d * (j + .5), .02, w - .07, d - .07, .09 + .015 * ((i + j) % 2), 'mat', .03) for i in range(nx) for j in range(ny)]


def box_of(p, x, y, z, w, d, h, m='cladS', team=True):
    """A shipping container: frame, corner castings, team stripe."""
    p.box(x, y, z, w - .12, d - .12, h, m)
    for s in (-1, 1):
        for f in (-1, 1): p.box(x + s * (w / 2 - .07), y + f * (d / 2 - .07), z, .16, .16, h, 'sandD'); [p.box(x + s * (w / 2 - .08), y + f * (d / 2 - .08), z + k, .2, .2, .16, 'gun') for k in (0, h - .14)]
        for k in (.02, h - .12): p.box(x, y + s * (d / 2 - .05), z + k, w - .2, .1, .12, 'sandD'); p.box(x + s * (w / 2 - .05), y, z + k, .1, d - .2, .12, 'sandD')
    if team:
        for s in (-1, 1): (p.box(x, y + s * (d / 2 - .03), z + h * .74, w - .34, .03, h * .13, 'blue') if w >= d else p.box(x + s * (w / 2 - .03), y, z + h * .74, .03, d - .34, h * .13, 'blue'))


def leg(p, x, y, h=.9, out=.5, sx=0, sy=-1): sweep(p, [(x, y, h), (x + sx * out, y + sy * out, h)], .16, .16, 'gun'); tube(p, (x + sx * out, y + sy * out, .16), (x + sx * out, y + sy * out, h + .12), .07, 'alloy', n=8); turned(p, (x + sx * out, y + sy * out, .1), UP, [(.26, 0), (.26, .06), (.1, .1)], 'gun', 10, False)


def snake(p, pts, r=.09, m='dark'): [tube(p, a, b, r, m, n=6, caps=(False, False)) for a, b in zip(pts, pts[1:])]


def curve(a, b, c, n=7): return [tuple(a[k] * (1 - t) ** 2 + 2 * b[k] * t * (1 - t) + c[k] * t * t for k in range(3)) for t in (i / n for i in range(n + 1))]


def grid_node():
    """A mobile substation: half trailer, half container. 2 x 2 cells."""
    p = Part(); mats(p, -3.8, -3.8, 3.8, 3.8, 1.9)
    # trailer with switchgear container
    for s in (-1, 1): p.box(-.2, 1.7 + s * .8, .62, 6.6, .18, .26, 'gun')
    for x in (1.5, 2.6):
        for s in (-1, 1):
            turned(p, (x, 1.7 + s * 1.02, .5), (0, s, 0), [(.42, 0), (.48, .06), (.48, .28), (.3, .34)], 'rubber', 16); turned(p, (x, 1.7 + s * 1.3, .5), (0, s, 0), [(.28, 0), (.2, .06), (.08, .1)], 'sandD', 10, False)
    box_of(p, -.3, 1.7, .9, 6.2, 2.5, 2.5)
    [p.box(-2.5 + i * .95, .42, 1.15, .75, .05, 1.5, 'gun') for i in range(3)]; [p.box(-2.5 + i * .95, .39, 1.25 + k * .2, .66, .03, .05, 'alloy') for i in range(3) for k in range(7)]
    door(p, 1.7, .46, 1.0, .9, 1.85); [p.box(1.7, -.0 + .3 * -k + .2, .72 - .24 * k, .9, .3, .05, 'alloy') for k in range(3)]
    chiller(p, -1.9, 1.8, 3.4, 2, True, .4); whirl(p, .3, 1.7, 3.4, .34, 22); hatch(p, 1.7, 2.1, 3.4)
    leg(p, -3.0, .6, .8, .6); leg(p, -3.0, 2.8, .8, .6, 0, 1); leg(p, 2.4, .6, .8, .0); tube(p, (-3.4, 1.7, .75), (-3.85, 1.7, .55), .08, 'gun', n=6)
    # transformer on its own skid
    p.box(-1.5, -1.9, .12, 3.0, 2.2, .22, 'gun'); block(p, -1.5, -1.9, .34, 1.9, 1.3, 1.5, 'sandP', .06); block(p, -1.5, -1.9, 1.84, 2.0, 1.4, .1, 'blue', .03)
    for s in (-1, 1): [p.box(-2.3 + i * .2, -1.9 + s * .86, .5, .05, .38, 1.15, 'gun') for i in range(9)]
    for k in (-.62, 0, .62):
        turned(p, (-1.5 + k, -1.9, 1.94), UP, [(.11, 0), (.07, .05)] + [q for j in range(4) for q in ((.15, .1 + j * .15), (.07, .16 + j * .15))] + [(.04, .8)], 'ceram', 10, False); snake(p, curve((-1.5 + k, -1.9, 2.72), (-1.5 + k, -.6, 3.3), (-1.5 + k, .5, 3.0)), .03, 'copper')
    turned(p, (-2.75, -1.9, 1.75), (1, 0, 0), [(.22, 0), (.22, .6)], 'sandD', 12)
    # sockets: every building nearby plugs in here
    p.box(1.9, -1.7, .12, 2.6, 1.0, .2, 'gun'); block(p, 1.9, -1.7, .32, 2.4, .7, 1.25, 'sandP', .05); p.box(1.9, -2.07, 1.32, 2.1, .03, .1, 'level')
    for i in range(4):
        x = 1.0 + i * .6; turned(p, (x, -2.05, .85), (0, -1, 0), [(.21, 0), (.21, .1), (.15, .12), (.15, .3), (.1, .42)], 'pipeY' if i % 2 else 'gun', 12, False); snake(p, curve((x, -2.45, .85), (x, -3.1, .85), (x + (i - 1.5) * .25, -3.6, .12)) + [(x + (i - 1.5) * .5, -3.95, .1)], .085)
    # mast: radio, lamp, wind
    tube(p, (3.3, 3.2, .1), (3.3, 3.2, 8.4), .1, 'alloy', .05, 8); [tube(p, (3.3, 3.2, 6.4), (3.3 + a, 3.2 + b, .1), .018, 'dark', n=3, smooth=False, caps=(False, False)) for a, b in ((-.9, .55), (.5, -1.2), (.5, .6))]; p.box(3.3, 3.2, 8.4, .16, .16, .18, 'tail'); vol(p, 3.3, 3.02, 6.9, .34, .14, .9, 'ceram', .04, 2)
    flag(p, 3.24, 3.2, 5.5, 1.5, .9, -1)
    reel(p, 3.0, .1, .72, .55, .6); [canister(p, 3.4, -2.6 - i * .26, .12, 'sandD') for i in range(2)]; return p


def wind_turbine():
    """Stands on ballast, so nothing is dug in. 3 x 3 cells."""
    top, span = 21.5, 9.6; c = (0, -1.55, top)
    p = Part(); vol(p, 0, 0, 0, 11, 11, .08, 'gravel', 1.2)
    for i, j in ((1, 0), (0, 1), (-1, 0), (0, -1)): # ballast blocks on four arms
        sweep(p, [(i * .5, j * .5, .45), (i * 4.0, j * 4.0, .35)], .42, .5, 'gun'); tube(p, (i * 2.6, j * 2.6, .5), (i * .4, j * .4, 3.6), .09, 'gun', n=6)
        [block(p, i * (3.1 + k * .95), j * (3.1 + k * .95), .08, .88 if i else 2.3, 2.3 if i else .88, .95, 'conc', .07) for k in range(2)]; p.box(i * 3.58, j * 3.58, 1.03, 1.9 if i else .16, .16 if i else 1.9, .06, 'pipeY')
    turned(p, (0, 0, .3), UP, [(.95, 0), (.95, .2), (.62, .3), (.6, 7), (.5, 14), (.4, top - 1.0)], 'blade', 20); [turned(p, (0, 0, z), UP, [(r, 0), (r, .16)], 'gun', 20, False) for z, r in ((7.2, .66), (14.2, .56))]; turned(p, (0, 0, 15.6), UP, [(.5, 0), (.485, 1.0)], 'blue', 20, True, (False, False))
    p.box(0, -.68, .6, .62, .12, 1.7, 'gun'); p.box(0, -.75, 2.3, .4, .06, .07, 'lit')
    # machine house and lamp, facing the wind
    with moving(p, YAW):
        vol(p, 0, .35, top - .95, 1.35, 3.0, 1.6, 'sandP', .3, 3, .1); p.box(0, 1.3, top + .65, .9, .9, .3, 'gun'); p.box(0, 1.86, top - .5, .9, .04, .8, 'gun'); [p.box(s * .685, .4, top - .25, .02, 2.0, .3, 'blue') for s in (-1, 1)]; p.box(.3, .3, top + .65, .14, .14, .22, 'tail'); tube(p, (0, 1.7, top + .9), (0, 1.7, top + 1.7), .03, 'dark', n=4)
    with moving(p, WIND, c, 22):
        turned(p, (0, -1.1, top), (0, -1, 0), [(.62, 0), (.66, .25), (.6, .75), (.4, 1.15), (.05, 1.35)], 'blade', 18)
        for k in range(3):
            M = Matrix.Translation(V(c)) @ Matrix.Rotation(TAU * k / 3, 4, 'Y'); rings = []
            for t, chord, thick, twist in ((0, .5, .5, 0), (.06, .55, .5, .1), (.2, 1.25, .34, .5), (.45, .95, .2, .3), (.75, .62, .11, .14), (.97, .36, .05, .05), (1, .1, .03, .05)):
                q = Matrix.Rotation(twist + .12, 3, 'Z'); at = V((0, -.25 * t * t, .55 + (span - .55) * t))
                rings.append([tuple(q @ V((-y * chord, x * thick, 0)) + at) for x, y in ((0, -.35), (.5, -.12), (.42, .2), (0, .65), (-.3, .2), (-.5, -.12))])
            loft(p, rings[:5], 'blade', True, (True, False), M); loft(p, rings[4:], 'blue', True, (False, True), M)
    # converter box and cable
    p.box(3.2, -3.2, .08, 2.6, 1.7, .2, 'gun'); box_of(p, 3.2, -3.2, .28, 2.4, 1.5, 1.7); p.box(3.2, -3.96, 1.15, 1.2, .03, .08, 'level'); fan(p, 3.2, -3.2, 1.98, .5); snake(p, curve((2.0, -3.2, .9), (1.0, -3.0, .1), (.3, -.7, .6)), .08); return p


# ---------------------------------------------------------------- crane on a building site
def lattice(p, a, b, w, m='pipeY', step=1.6):
    """A square frame of four tubes from a to b, with one brace per side and step."""
    a, b = V(a), V(b); way = (b - a).normalized(); u = way.orthogonal().normalized() if abs(way.z) > .9 else V((0, 1, 0)); v = way.cross(u); n = max(1, round((b - a).length / step))
    at = lambda t, k: a.lerp(b, t) + (u * (1 if k in (0, 3) else -1) + v * (1 if k < 2 else -1)) * w / 2
    for k in range(4): tube(p, at(0, k), at(1, k), .07, m, n=3, caps=(False, False)); [tube(p, at(i / n, k), at((i + 1) / n, (k + 1) % 4), .04, m, n=3, caps=(False, False)) for i in range(n)]


SITE_CRANE = 18.
def site_crane(): p = Part(); lattice(p, (0, 0, .5), (0, 0, SITE_CRANE - .5), 1.1); block(p, 0, 0, SITE_CRANE - .5, 1.4, 1.4, .5, 'gun', .1); return p


def site_crane_top():
    """Turns as a whole. The trolley and the hook with a stack of panels move along the jib, see `machine` in rig.ts."""
    p = Part(); block(p, 0, 0, 0, 1.3, 1.3, .5, 'gun', .08); vol(p, .3, -1.1, .2, 1.2, 1.1, 1.5, 'ceram', .15, 2); p.box(.92, -1.1, .8, .03, .8, .7, 'glassB'); p.box(.3, -1.66, .8, .9, .03, .7, 'glassB')
    lattice(p, (.6, 0, 1.0), (15.5, 0, 1.0), .8); lattice(p, (-.6, 0, 1.0), (-6, 0, 1.0), .8); [block(p, -5.6 + i * .7, 0, .1, .6, 1.2, 1.4, 'conc', .05) for i in range(2)]
    tube(p, (0, 0, .5), (0, 0, 4.2), .12, 'pipeY', n=4); [tube(p, (0, 0, 4.2), (x, 0, 1.4), .035, 'dark', n=3) for x in (-5.6, 7, 14)]; p.box(15.4, 0, 1.5, .2, .2, .25, 'tail'); p.box(0, 0, 4.2, .2, .2, .25, 'tail')
    at = (9.5, 0, .5)
    with moving(p, TROLLEY, at, 0, 0, .45): p.box(9.5, 0, .35, 1.1, 1.0, .25, 'gun')
    with moving(p, HOIST, at, 0, 2.5, .45):
        [tube(p, (9.5 + s * .2, 0, .5), (9.5 + s * .12, 0, -4), .025, 'dark', n=3, caps=(False, False)) for s in (-1, 1)]; block(p, 9.5, 0, -4.5, .4, .3, .5, 'pipeY', .05); [tube(p, (9.5, 0, -4.5), (9.5 + x, y, -5.4), .02, 'dark', n=3, caps=(False, False)) for x in (-1, 1) for y in (-.6, .6)]; [p.box(9.5, 0, -5.9 + i * .18, 2.4, 1.5, .13, 'clad') for i in range(3)]
    return p

def data_centre():
    """Two server halls with glass fronts, a cooling plant between them, pipes that carry the heat away. 5 x 4 cells."""
    p = Part(); yard(p, 19.4, 15.4, 'conc')
    for k, x in enumerate((-5.3, 5.3)):
        vol(p, x, 1.1, .2, 8.0, 10.6, 5.0, 'cladD', .35, 3); p.box(x, 1.1, .2, 8.06, 10.66, .5, 'gun')
        # the front is glass, and behind it stand the racks with their lamps
        p.box(x, -4.26, .55, 7.0, .14, 4.2, 'pane')
        for i in range(6):
            q = x - 2.95 + i * 1.18; p.box(q, -4.36, .7, .92, .06, 3.9, 'gun')
            for j in range(9): p.box(q - .12 + .1 * ((i * 3 + j) % 3), -4.41, .95 + j * .4, .46 - .1 * ((i + j * 2) % 3), .03, .07, ('seam', 'lit', 'level')[(i * 5 + j * 3) % 7 % 3])
            p.box(q + .59, -4.44, .55, .07, .2, 4.2, 'alloy')
        for s in (-1, 1):
            for i in range(7): p.box(x + s * 4.03, -2.9 + i * 1.32, 1.1, .08, .72, 3.2, 'gun'); [p.box(x + s * 4.08, -2.9 + i * 1.32, 1.25 + j * .42, .05, .66, .1, 'alloy') for j in range(7)]
        top = roof(p, x, 1.1, 5.2, 8.7, 11.4, .5, .32)
        for i in range(3): chiller(p, x - 1.55 if k == 0 else x + 1.55, -2.5 + i * 3.4, top, 3, False, .46)
        green(p, x + (2.35 if k == 0 else -2.35), 1.1, top, 2.7, 10.2, 5 + k)
    # between them: pumps, a bridge of pipes, and the tower that gives the heat away
    p.box(0, 1.2, .2, 2.2, 10.4, .12, 'gun')
    for s in (-1, 1): pipe(p, [(s * .5, -3.6, .9), (s * .5, 5.6, .9), (s * .5, 5.6, 6.2), (s * 2.6, 5.6, 6.2)], .2, 'pipeB' if s < 0 else 'valve', 10)
    for y in (-2.8, -.6, 1.6): vol(p, 0, y, .3, 1.5, 1.0, .5, 'cladD', .1, 2); turned(p, (0, y, .8), UP, [(.34, 0), (.34, .6), (.2, .75)], 'pipeB', 12)
    vol(p, 0, 4.0, .2, 2.2, 2.2, 7.4, 'ceram', .5, 4); loft(p, [rr(2.24, 2.24, .5, 6.3, 0, 4.0), rr(2.24, 2.24, .5, 6.9, 0, 4.0)], 'blue', caps=(False, False)); fan(p, 0, 4.0, 7.6, .85)
    for z in (1.4, 2.6, 3.8, 5.0): loft(p, [rr(2.25, 2.25, .5, z, 0, 4.0), rr(2.25, 2.25, .5, z + .07, 0, 4.0)], 'seam', caps=(False, False))
    # entrance, power input, dishes
    door(p, 0, -4.0, .3, 1.5, 2.4); vol(p, 0, -4.9, 2.9, 2.5, 1.9, .16, 'clad', .2, 2); p.box(0, -5.86, 2.93, 2.3, .05, .1, 'seam')
    for x in (-8.6, -7.2, 7.2, 8.6): cabinet(p, x, -6.4, .2, 1.1, .7, 1.7)
    vol(p, -4.0, -6.4, .2, 2.4, 1.4, 1.5, 'clad', .12, 2); [p.box(-4.9 + i * .3, -7.14, .4, .12, .06, 1.1, 'gun') for i in range(7)]; [tube(p, (-4.6 + i * .6, -6.4, 1.7), (-4.6 + i * .6, -6.4, 2.3), .07, 'ceram', n=6) for i in range(3)]
    dish(p, 6.6, 5.4, 5.5, 1.0); dish(p, 4.3, 5.6, 5.5, .7); tube(p, (8.9, 6.9, .2), (8.9, 6.9, 11), .09, 'alloy', .04, 6); p.box(8.9, 6.9, 11, .16, .16, .16, 'tail')
    [vol(p, x, -7.0, .2, 2.0, .7, .5, 'conc', .15, 2) for x in (2.6, 5.0)]; [light(p, x, -7.3, 3.6, 0, 1) for x in (-2, 2)]; screen(p, -9.4, 7.5, 9.4, 7.5, 1.6); return p

DRONE_CELLS = [(-6.3 + 2.52 * i, 1.35 + 2.05 * j) for j in range(3) for i in range(6)]
def swarm_hangar():
    """A shelf for drones: three rows of open cells above a landing deck. The drones in it belong to the units, see src/render/flock.ts. 5 x 4 cells."""
    p = Part(); yard(p, 19.4, 15.4, 'conc'); X0, X1, Y0, Y1 = -7.56, 7.56, .6, 5.4
    vol(p, 0, 5.2, .2, 16.0, 2.6, 7.4, 'cladD', .4, 3); p.box(0, 3.85, .2, 15.4, .2, 7.2, 'gun')
    for i in range(7): x = X0 + 2.52 * i; p.box(x, 2.0, .2, .2, 4.4, 6.9, 'clad'); p.box(x, -.22, .2, .24, .08, 6.9, 'blue' if i in (0, 6) else 'alloy')
    for j in range(4): p.box(0, 2.0, .75 + 2.05 * j, 15.2, 4.4, .16, 'clad' if j else 'gun'); p.box(0, -.24, .77 + 2.05 * j, 15.1, .05, .1, 'seam')
    for x, z in DRONE_CELLS: p.box(x, 1.7, z - .42, .9, 1.7, .07, 'gun'); p.box(x, 3.72, z + .2, 1.1, .05, .5, 'lit'); p.box(x + 1.0, -.27, z - .3, .16, .04, .16, 'go')
    top = roof(p, 0, 2.7, 7.6, 17.0, 7.8, .7, .34); green(p, -4.8, 3.4, top, 5.6, 5.2, 9); chiller(p, 1.2, 4.8, top, 3, True, .5); duct(p, 1.2, 2.6, 5.2, 2.6, top)
    with moving(p, TURN, (6.6, 4.6, top + 1.0), 16): vol(p, 6.6, 4.6, top + 1.0, 2.0, .24, .5, 'ceram', .1, 2)
    tube(p, (6.6, 4.6, top), (6.6, 4.6, top + 1.0), .12, 'gun', n=8); dish(p, 5.0, 1.0, top, .7)
    # landing deck with a lit ring, charging posts and two robots that swap batteries
    vol(p, 0, -4.4, .2, 15.4, 6.0, .3, 'cladD', .8); vol(p, 0, -4.4, .5, 15.0, 5.6, .03, 'asphalt', .7); loft(p, [rr(15.42, 6.02, .8, .36, 0, -4.4), rr(15.42, 6.02, .8, .42, 0, -4.4)], 'seam', caps=(False, False))
    for i in range(6): hoop(p, (-6.3 + 2.52 * i, -4.6, .54), UP, .95, .012, .1, 'clad', 24); p.box(-6.3 + 2.52 * i, -4.6, .535, .5, .1, .012, 'clad')
    arm(p, -7.9, -1.3, .2, 0., .85, 'lampB'); arm(p, 7.9, -1.3, .2, 0., .85, 'lampB'); [cabinet(p, s * 8.8, -5.6, .2, .8, 1.4, 1.5) for s in (-1, 1)]; return p

def sensor_mast():
    """A radar on a lattice mast, held by three legs. 2 x 2 cells."""
    p = Part(); vol(p, 0, 0, 0, 7.4, 7.4, .22, 'conc', .8); H_ = 15.5
    for k in range(3): a = TAU * k / 3 + pi / 6; c, s = math.cos(a), math.sin(a); tube(p, (c * 3.1, s * 3.1, .2), (c * .5, s * .5, 6.2), .13, 'ceram', n=8); vol(p, c * 3.1, s * 3.1, .2, .8, .8, .35, 'gun', .1, 2)
    lattice(p, (0, 0, .3), (0, 0, H_), .95, 'ceram', 1.5); disc(p, 0, 0, H_, 1.5, 1.5, .18, 'gun', 20); turned(p, (0, 0, H_ - 1.3), UP, [(.8, 0), (.8, .5)], 'blue', 16, False)
    with moving(p, TURN, (0, 0, H_ + .2), 22):
        turned(p, (0, 0, H_ + .18), UP, [(.5, 0), (.4, .5)], 'gun', 14); vol(p, 0, -.1, H_ + .65, 4.2, .4, 1.5, 'ceram', .12, 2); p.box(0, -.32, H_ + .8, 3.9, .03, 1.2, 'gun'); [p.box(-1.8 + i * .4, -.35, H_ + .8, .05, .04, 1.2, 'alloy') for i in range(10)]; p.box(0, .14, H_ + 1.2, 2.6, .05, .35, 'blue')
    orb(p, (0, 0, H_ + 2.6), .55, 'ceram', n=16, k=8); p.box(0, 0, H_ + 3.15, .12, .12, .2, 'tail'); [vol(p, math.cos(a) * 1.0, math.sin(a) * 1.0, H_ - 3.2, .34, .34, 1.3, 'ceram', .08, 2) for a in (.5, 2.6, 4.7)]
    vol(p, -1.9, 2.1, .22, 2.4, 1.3, 1.7, 'clad', .12, 2); fan(p, -1.9, 2.1, 1.92, .46); cabinet(p, 1.9, -2.3, .22, 1.1, .6, 1.3); return p
