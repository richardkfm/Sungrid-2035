"""Landmarks and planting that give each country its own face."""
from kit import *

def landmats(which):
    mat('thatch', (.2, .15, .085), .97, var=.4, scale=1.5, bump=1.2, dirt=0); mat('sailcloth', (.62, .57, .46), .9, var=.12, dirt=0, streak=.3); mat('cream', (.6, .54, .41), .85, var=.12, bump=.3); mat('ochre', (.52, .33, .15), .9, var=.2, bump=.35, streak=.45); mat('rose', (.48, .27, .19), .9, var=.2, bump=.35, streak=.45); mat('brickD', (.12, .05, .036), .9, kind='brick', var=.35, bump=.5); mat('lime', (.56, .49, .37), .88, kind='brick', var=.22, bump=.55, dirt=.25); mat('marble', (.62, .55, .43), .75, var=.25, bump=.5, dirt=.2, streak=.5); mat('hide', (.55, .52, .47), .8, var=.1, dirt=0); mat('hideD', (.02, .018, .016), .8, dirt=0)
    leafmat('tulR', (.5, .012, .012)); leafmat('tulY', (.72, .42, .015)); leafmat('tulP', (.62, .1, .24)); leafmat('tulO', (.72, .16, .01)); leafmat('tulW', (.72, .66, .55)); leafmat('tulV', (.2, .03, .24)); leafmat('leafT', (.06, .12, .03)); leafmat('vine', (.075, .12, .022)); leafmat('hedge', (.022, .05, .014))

def leaves(p, m, r, count, box, size, up=.6, web=(.16, 2.2)):
    vs, fs = [], []; few = LEAF[0] < 1; count = int(count * (web[0] if few else 1)); size *= web[1] if few else 1
    for _ in range(count):
        c = Vector((r.uniform(-1, 1) * box[0], r.gauss(0, .5) * box[1], r.uniform(box[2], box[3]))); q = Vector((r.gauss(0, .6), r.gauss(0, .6), up + r.random())).normalized().to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(r.random() * 6.3, 3, 'Z'); s = size * r.uniform(.7, 1.3); o = len(vs); vs += [c + q @ Vector(v) for v in ((-s, -s * .5, 0), (s * .2, -s * .7, .03), (s, 0, -.03), (s * .1, s * .7, .03), (-s * .8, s * .45, -.02))]; fs.append(tuple(range(o, o + 5)))
    p._add(vs, fs, m); return p
def tulips(c, seed): r = random.Random(seed); p = Part(); leaves(p, 'leafT', r, 90, (1.7, .34, .05, .34), .13); return leaves(p, c, r, 190, (1.7, .36, .36, .56), .085, .9, (.24, 2.7))
def vines(seed):
    r = random.Random(seed); p = Part(); [p.rod((x, 0, 0), (x, 0, 1.7), .05, 'timber', 5) for x in (-1.7, 1.7)]; return leaves(p, 'vine', r, 620, (1.8, .34, .55, 1.75), .13, .2)

def windmill():
    p = Part(); p.cyl(0, 0, 0, 5, 5.5, 'brickD', 4.5, 8); p.cyl(0, 0, 5.5, 7, .25, 'timber', 7, 8); p.rail([(6.8 * math.cos(i * pi / 4), 6.8 * math.sin(i * pi / 4)) for i in range(9)], 5.75, 'white'); [p.rod((4.7 * math.cos(a), 4.7 * math.sin(a), 3), (6.7 * math.cos(a), 6.7 * math.sin(a), 5.5), .13, 'timber') for a in [(i + .5) * pi / 4 for i in range(8)]]
    p.cyl(0, 0, 5.7, 4.3, 12, 'thatch', 2.6, 8); p.cyl(0, 0, 17.6, 2.75, .5, 'white', 2.75, 8); p.ball(0, .2, 18, 2.9, 'thatch', 20, 12, .85); p.rod((0, 0, 18.8), (0, -4.4, 19.2), .32, 'timber', 10); p.rod((0, 2, 19), (0, 8.5, 6), .16, 'white'); p.rod((-3, 3, 17), (0, 7.4, 8), .1, 'white'); p.rod((3, 3, 17), (0, 7.4, 8), .1, 'white')
    p.box(0, -4.75, 0, 1.6, .3, 2.6, 'green2' if 'green2' in MATS else 'timber'); [(p.box(s * 2.2, -4.15, 2, .9, .3, 1.3, 'lampW'), p.box(0, -3.75 + .42 * k, 7.5 + k * 3.4, .9, .3, 1.2, 'white')) for s in (-1, 1) for k in range(3)]; return p
def sails(L=12.5):
    p = Part()
    for k in range(4):
        a = k * pi / 2; M = Matrix.Rotation(a, 4, 'Y'); q = Part(); q.rod((0, 0, 0), (0, 0, L), .17, 'timber', 6); [q.rod((-.4, -.05, z), (1.9, -.05, z), .045, 'white', 4) for z in [2 + i * .75 for i in range(int((L - 2) / .75) + 1)]]; [q.rod((x, -.05, 2), (x, -.05, L), .05, 'white', 4) for x in (-.4, .75, 1.9)]; q.box(.85, .02, 2, 1.95, .03, (L - 2) * .82, 'sailcloth')
        o = len(p.v); names = list(q.mi); p.v += [tuple(M @ Vector(v)) for v in q.v]
        for f, m, s in zip(q.f, q.m, q.smooth): p.f.append(tuple(i + o for i in f)); p.m.append(p.mi.setdefault(names[m], len(p.mi))); p.smooth.append(s)
    p.ball(0, 0, 0, .5, 'timber', 10, 8); return p
def canalhouse(k):
    r = random.Random(k); w, d, h = r.uniform(5.6, 7.4), 13, r.choice((8.6, 9.4, 11.4, 12)); wall = ('brick', 'brickD', 'cream', 'brick', 'rose')[k % 5]; p = Part(); p.box(0, 0, 0, w, d, h, wall); z = w * .72; a = math.atan2(z, w / 2); L = math.hypot(z, w / 2) + .2; p.prism(0, 0, h, w, d, z, wall)
    for s in (-1, 1): p.box(s * w / 4 + s * .1, .1, h + z / 2 - .1, L, d, .2, 'tile' if k % 2 else 'slate', ry=s * a)
    n = 5
    for i in range(n): p.box(0, -d / 2 - .1, h + i * z / n, w * (1 - i / n) + .3, .5, z / n + .25, wall); p.box(0, -d / 2 - .1, h + (i + 1) * z / n + .22, w * (1 - i / n) + .5, .7, .14, 'white')
    fl = int((h - .6) / 2.8)
    for f in range(fl + 1):
        for x in ((-w * .3, 0, w * .3) if f < fl else (0,)):
            if f == 0 and x == 0: p.box(0, -d / 2 - .08, 0, 1.2, .2, 2.5, 'timber'); p.box(0, -d / 2 - .4, 0, 1.9, 1, .3, 'stone'); continue
            p.box(x, -d / 2 - .04, .85 + f * 2.8, 1.35, .14, 1.95, 'white'); p.box(x, -d / 2 - .09, .95 + f * 2.8, 1.1, .12, 1.72, 'lampW' if r.random() < .4 else 'glass'); p.box(x, -d / 2 - .14, 1.8 + f * 2.8, 1.15, .08, .07, 'white')
    p.box(w * .22, 2, h + z * .4, .8, .8, z * .75, 'brick'); return p
def kerk():
    p = Part(); p.box(0, 8, 0, 11, 26, 9, 'brick'); p.prism(0, 8, 9, 12, 27, 9, 'slate'); p.box(0, -9, 0, 7.5, 7.5, 25, 'brick'); p.box(0, -9, 24.6, 8.2, 8.2, .6, 'cream'); [p.box(sx * 3.4, -9 + sy * 3.4, 25, .8, .8, 3, 'cream') for sx in (-1, 1) for sy in (-1, 1)]; p.cyl(0, -9, 25.2, 3.4, 5, 'cream', 3.1, 8); p.cyl(0, -9, 30.2, 3.7, 17, 'slate', .08, 8); p.rod((0, -9, 47), (0, -9, 50), .08, 'hazard')
    [(p.box(s * 5.55, 0 + i * 5, 2.4, .2, 1.7, 4.6, 'glass'), p.box(s * 5.9, 2.5 + i * 5, 0, 1, .9, 7, 'brick')) for s in (-1, 1) for i in range(5)]; [p.box(0, -12.8, z, 1.6, .2, 3.4, 'dark') for z in (12, 19)]; p.box(0, -12.85, 0, 2.4, .2, 4, 'timber'); p.cyl(0, -12.78, 17.2, 1.3, .15, 'cream', n=24, M=Matrix.Rotation(pi / 2, 4, 'X')); return p
def drawbridge(L=26):
    p = Part(); p.box(0, 0, 1.4, 5, L, .35, 'timber'); [p.rail([(s * 2.4, -L / 2), (s * 2.4, L / 2)], 1.75, 'white') for s in (-1, 1)]; [p.box(s * 1.8, y, -4, .6, .6, 5.5, 'timber') for s in (-1, 1) for y in (-9, -4, 4, 9)]
    for y in (-4.6, 4.6):
        d = 1 if y > 0 else -1; [p.box(s * 2.7, y, 1, .5, .5, 8.6, 'white') for s in (-1, 1)]; p.box(0, y, 9.3, 6.4, .5, .55, 'white'); [p.rod((s * 2.7, y - d * 4.4, 10.4), (s * 2.7, y + d * 5.4, 9.4), .2, 'white') for s in (-1, 1)]; [p.rod((s * 2.7, y - d * 4.4, 10.4), (s * 2.5, y - d * 4.3, 1.9), .05, 'dark', 5) for s in (-1, 1)]; p.box(0, y + d * 5.4, 8.8, 5.9, .9, 1, 'white')
    return p
def cow(k=0):
    p = Part(); a, b = ('hide', 'hideD') if k % 2 else ('hideD', 'hide'); p.box(0, 0, .75, .72, 1.9, .85, a, tx=.08, ty=.08); p.box(0, .35, .8, .74, .6, .82, b, tx=.08); [p.box(x, y, 0, .16, .18, .85, a) for x in (-.24, .24) for y in (-.72, .72)]; low = k % 3; p.box(0, -1.2, .25 if low else 1.15, .34, .7, .42, a, rx=.5 if low else 0); p.rod((0, .98, 1.5), (0, 1.05, .6), .03, b, 4); return p

def arch(p, x0, x1, z0, spring, top, th, m, y=0, n=12):
    """one bay of an arcade: two half piers and the wall above a round arch"""
    w = x1 - x0; pier = w * .13; r = w / 2 - pier; cx = (x0 + x1) / 2; p.box(x0 + pier / 2, y, z0, pier, th, spring - z0, m); p.box(x1 - pier / 2, y, z0, pier, th, spring - z0, m); xs = [x0, *[cx - r * math.cos(i * pi / n) for i in range(n + 1)], x1]; zs = [spring, *[spring + r * math.sin(i * pi / n) for i in range(n + 1)], spring]
    for i in range(len(xs) - 1):
        a, b, za, zb = xs[i], xs[i + 1], zs[i], zs[i + 1]; vs = [(a, y - th / 2, za), (b, y - th / 2, zb), (b, y - th / 2, top), (a, y - th / 2, top), (a, y + th / 2, za), (b, y + th / 2, zb), (b, y + th / 2, top), (a, y + th / 2, top)]; p._add(vs, [(0, 1, 2, 3), (5, 4, 7, 6), (1, 0, 4, 5), (3, 2, 6, 7)], m)
def aqueduct(n=7, w=21):
    p = Part(); X = -n * w / 2
    for i in range(n): arch(p, X + i * w, X + i * w + w, -14, 7, 18.4, 6, 'lime')
    p.box(0, 0, 18.4, n * w, 6.8, .8, 'lime')
    for i in range(n): arch(p, X + i * w, X + i * w + w, 19.2, 27, 37.5, 4.6, 'lime')
    p.box(0, 0, 37.5, n * w, 5.4, .7, 'lime'); k = n * 4
    for i in range(k): arch(p, X + i * w / 4, X + i * w / 4 + w / 4, 38.2, 41, 44.2, 3, 'lime', n=7)
    p.box(0, 0, 44.2, n * w, 3.7, 1.5, 'lime'); return p
def chateau():
    p = Part(); p.box(0, 2, -4, 62, 40, 4.6, 'lime'); p.box(0, 4, .6, 40, 15, 12.5, 'lime'); p.box(0, 4, 13.1, 41, 16, .5, 'cream'); p.box(0, 4, 13.6, 40, 15.4, 9, 'slate', tx=5, ty=7.2)
    for x, y, h, r in ((-20, -3.5, 16, 3.7), (20, -3.5, 16, 3.7), (-20, 11.5, 14, 3.4), (20, 11.5, 14, 3.4)): p.cyl(x, y, -4, r, h + 4.6, 'lime', n=24); p.cyl(x, y, h + .4, r + .35, .6, 'cream', n=24); p.cyl(x, y, h + 1, r + .6, 10.5, 'slate', .06, 24); p.rod((x, y, h + 11), (x, y, h + 13), .06, 'dark', 5); [p.box(x, y - r - .02, z, .8, .3, 1.7, 'glass') for z in (3, 7.5, 12)]
    p.box(0, -4.6, .6, 9, 3, 15.2, 'lime'); p.prism(0, -4.6, 15.8, 9.4, 3.6, 5.5, 'slate'); p.box(0, -6.2, .6, 2.2, .2, 3.6, 'timber'); [p.box(x, -6.15, z, 1.2, .15, 2.4, 'lampW') for x in (-2.6, 0, 2.6) for z in (5.4, 10)]
    for x in (-15.5, -12, -8.5, 8.5, 12, 15.5):
        for z in (1.8, 5.8, 9.8): p.box(x, -3.55, z, 1.75, .14, 2.75, 'cream'); p.box(x, -3.62, z + .15, 1.25, .12, 2.4, 'lampW' if (int(x) + int(z)) % 3 == 0 else 'glass')
        p.box(x, -2.4, 14, 1.9, 1.8, 2.6, 'cream'); p.prism(x, -2.4, 16.6, 2.3, 2.2, 1.6, 'slate'); p.box(x, -3.35, 14.4, 1.1, .1, 1.8, 'glass')
    [p.box(x, 4, 17, 1.2, 2.4, 8.5, 'brick') for x in (-11, 11)]; [p.box(sx * 13, -12, .6, 14, .9, 1, 'hedge') for sx in (-1, 1)]; [p.cyl(sx * x, -12, .6, 1.1, 3.4, 'hedge', .1, 12) for sx in (-1, 1) for x in (6, 13, 20)]; p.cyl(0, -13, .6, 3.4, .7, 'marble', n=28); p.cyl(0, -13, .8, 3, .56, 'glass', n=28); return p
def duomo():
    p = Part(); p.box(0, 6, 0, 15, 30, 13, 'cream'); p.prism(0, 6, 13, 16, 31, 4, 'tile'); p.box(0, -9.3, 0, 16, 1.2, 15, 'marble'); p.prism(0, -9.3, 15, 16.6, 1.6, 5.2, 'marble'); p.cyl(0, -9.95, 11.6, 2.1, .2, 'glass', n=24, M=Matrix.Rotation(pi / 2, 4, 'X')); [p.box(x, -10, 0, w, .2, h, 'timber') for x, w, h in ((0, 3, 6), (-5.3, 1.8, 4), (5.3, 1.8, 4))]; [p.cyl(x, -10.3, 0, .4, 12, 'marble', n=12) for x in (-7.4, -3, 3, 7.4)]
    p.cyl(0, 14, 12, 7.6, 6, 'cream', n=8); p.cyl(0, 14, 18, 8, .6, 'marble', n=8); p.ball(0, 14, 18.4, 7.4, 'tile', 32, 18, 1.12); [p.cyl(0, 14, 26, 1.3, 2.6, 'marble', n=10), p.cyl(0, 14, 28.6, 1.6, 2.2, 'tile', .05, 10)]
    p.box(13, -4, 0, 6, 6, 34, 'cream'); [p.box(13, -4, z, 6.6, 6.6, .5, 'marble') for z in (10, 19, 28, 34)]; [p.box(13 + dx * 3.03, -4 + dy * 3.03, z, 1.7 if dy else .12, 1.7 if dx else .12, 4.6, 'dark') for z in (21.5, 29) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]; p.cyl(13, -4, 34.5, 4.5, 6, 'tile', .05, 4, Matrix.Rotation(pi / 4, 4, 'Z')); return p
def temple():
    p = Part(); r = random.Random(4); [p.box(0, 0, -1.5 + k * .55, 19 - k * 1.3, 38 - k * 1.3, .56 if k else 1.6, 'marble') for k in range(3)]; z = .15; cols = [(-7 + i * 2.8, y) for i in range(6) for y in (-16.5, 16.5)] + [(x, -13.75 + i * 2.75) for i in range(11) for x in (-7, 7)]
    for x, y in cols:
        whole = y < 4 or r.random() < .35; h = 8 if whole else r.uniform(1.2, 5); p.cyl(x, y, z, .92, h, 'marble', .92 - .22 * h / 8, 18)
        if whole: p.cyl(x, y, z + 8, .72, .5, 'marble', 1.15, 18); p.box(x, y, z + 8.5, 2.3, 2.3, .4, 'marble')
    p.box(0, -16.5, z + 8.9, 16.4, 1.9, 2.5, 'marble'); p.prism(0, -16.5, z + 11.4, 17.2, 2, 3, 'marble'); [p.box(s * 7, -7.5, z + 8.9, 1.9, 20, 1.5 if s > 0 else 2.4, 'marble') for s in (-1, 1)]; [p.cyl(r.uniform(-16, 16), r.uniform(8, 26), -.4, .9, r.uniform(.8, 1.6), 'marble', n=16) for _ in range(9)]; return p
