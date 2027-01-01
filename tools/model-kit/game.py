"""Builds the game's own low-detail models into one binary the browser loads directly.

    python game.py ../../public/game

Every vertex carries its colour, surface and baked contact shading, so one shader draws everything.
A model with moving parts has a list of motions (see `motion`) behind its vertices, and the byte after the sway says which one a vertex follows, 0 for none. Layout per vertex, 20 bytes: position int16 x3 (2 mm steps), sway uint8, spare, normal int8 x3, spare,
colour uint8 x3 (square root of linear), shade uint8, roughness, metalness, kind, glow uint8.
"""
import json, os, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from kit import *
from mathutils.bvhtree import BVHTree
import buildings, dutch, land, units

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'out'); os.makedirs(OUT, exist_ok=True)
KIND = {'': 0, 'panel': 1, 'pv': 2, 'brick': 3, 'tile': 4, 'timber': 5, 'camo': 6, 'leaf': 7, 'grain': 8, 'team': 10, 'track': 11, 'paint': 12, 'teamPaint': 13, 'seam': 14, 'clad': 15, 'pane': 16, 'asphalt': 17, 'armour': 18, 'cloth': 19, 'bricks': 20}
GRAIN = {'gravel', 'gravelR', 'sedum', 'soil', 'sand', 'canvas'}
UNIT = 500  # position steps per metre

bpy.ops.wm.read_factory_settings(use_empty=True); palette(); greenery(); land.landmats('it'); mat('track', (.05, .05, .05), .7, .5, kind='track'); mat('skin', (.42, .26, .18), .7)
mat('burnt', (.05, .043, .038), .9); mat('char', (.02, .019, .018), .95); mat('lens', (.03, .07, .12), .08, .7); mat('tail', emit=(.8, .03, .02), power=2.2); mat('valve', (.42, .035, .025), .5); mat('glow', emit=(.85, .38, .1), power=1); mat('level', emit=(.03, .5, .16), power=1.2); mat('lampB', emit=(.35, .7, 1), power=2); mat('beam', emit=(.8, .05, .03), power=1.6); mat('go', emit=(.05, .7, .1), power=2.2)

# What the buildings are made of: cladding light and dark, window glass, bare metal, plain paint, and the lines of light.
mat('clad', (.50, .53, .55), .4, .25, kind='clad'); mat('cladD', (.06, .07, .08), .42, .35, kind='clad'); mat('pane', (.02, .035, .045), .08, .45, kind='pane'); mat('pvb', (.007, .010, .020), .12, .35, kind='pv'); mat('ceram', (.60, .62, .64), .34); mat('alloy', (.34, .39, .45), .32, .7); mat('gun', (.13, .14, .155), .36, .7)
mat('conc', (.33, .335, .33), .85); mat('kerb', (.2, .205, .205), .85); mat('gravelR', (.23, .22, .195), .95); mat('courtR', (.10, .16, .18), .85); mat('mil', (.115, .135, .10), .62, .1); mat('milD', (.055, .064, .055), .6, .15); mat('cloth', (.12, .125, .1), .9); mat('glassB', (.012, .02, .028), .08, .5); mat('pipeB', (.02, .16, .45), .35, .2); mat('pipeY', (.62, .42, .03), .4, .1)
mat('sandP', (.40, .335, .225), .55, .08); mat('sandD', (.215, .18, .12), .6, .1); mat('cladS', (.43, .37, .26), .5, .2, kind='clad'); mat('blade', (.62, .62, .59), .35); mat('mat', (.12, .115, .1), .85); mat('net', (.15, .145, .085), .95)
mat('hivis', (.85, .21, .02), .7); mat('seam', emit=(.35, .8, 1), power=2.4); MATS['seam']['kind'] = 'seam'; mat('ember', emit=(.8, .16, .02), power=.3); mat('lit', emit=(.5, .66, .78), power=.4)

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
def well(): # the oil seep before anyone builds on it
    p = Part(); p.cyl(0, 0, 0, 7, .15, 'dark', 6.4, 14); p.cyl(0, 0, .1, .7, 1.7, 'rust'); p.box(0, 0, 1.6, 2, .4, .4, 'hazard'); [p.box(math.cos(a) * 7, math.sin(a) * 7, 0, .5, .5, 1.2, 'hazard') for a in (0, 1.57, 3.14, 4.71)]; return p
def scrap(k):
    p = Part(); r = random.Random(k)
    for i in range(16):
        d = r.gauss(0, 2.1); x, y = d, r.gauss(0, 2.1); p.box(x, y, max(0, .9 - .3 * math.hypot(x, y)), r.uniform(.8, 2.8), r.uniform(.7, 2.2), r.uniform(.4, 1.5), r.choice(('rust', 'steel', 'dark', 'rust', 'hazard', 'white')), r.random() * 3, r.gauss(0, .3), r.gauss(0, .3))
    [p.rod((r.gauss(0, 2), r.gauss(0, 2), .2), (r.gauss(0, 2.4), r.gauss(0, 2.4), r.uniform(1.5, 3)), .14, 'rust') for _ in range(5)]; return p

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
def motion(mv, v, scale):
    """12 bytes: pivot int16 x3, spare, kind, phase, reach in cm, extra in cm. Tracks have their way along the loop as pivot."""
    kind, pivot, phase, reach, extra = mv; at = pivot(v) if callable(pivot) else pivot
    return struct.pack('<hhhhBBBB', *[round(x * scale * UNIT) for x in at], 0, kind, phase, min(255, round(reach * scale * 100)), min(255, round(extra * scale * 100)))
def export(name, p, scale=1., limit=5., ground=True, smooth_paint=False):
    """smooth_paint: painted plates, without the folds of the sheet metal on the houses."""
    names = list(p.mi); polys = []
    for f, m, sm, mv in zip(p.f, p.m, p.smooth, p.mv):
        n = names[m]; slab = n in ('asphalt', 'concrete', 'gravel', 'sedum', 'concreteD', 'grey', 'ochre', 'cream', 'lime', 'marble', 'stone')
        pts = [Vector(p.v[i]) for i in f]
        if ground and max(q.z for q in pts) < .02: continue # undersides
        for q in split_large(p.v, f, limit / scale if slab else 1e9): polys.append((q, n, sm, mv))
    allv, allf = [], []
    for q, n, _, _ in polys:
        if MATS[n].get('kind') == 'leaf': continue
        o = len(allv); allv += q; allf.append(tuple(range(o, o + len(q))))
    tree = BVHTree.FromPolygons(allv, allf) if allf else None
    smooth, parts = {}, {} # the different motions, numbered from 1
    for q, n, sm, mv in polys:
        if sm:
            nn = (q[1] - q[0]).cross(q[-1] - q[0])
            for v in q: k = (round(v.x, 3), round(v.y, 3), round(v.z, 3)); smooth[k] = smooth.get(k, Vector()) + nn
    out, idx, seen = bytearray(), [], {}
    lo, hi = [1e9] * 3, [-1e9] * 3
    for q, n, sm, mv in polys:
        nn = (q[1] - q[0]).cross(q[2] - q[0])
        if nn.length < 1e-7 and len(q) > 3: nn = (q[2] - q[0]).cross(q[3] - q[0])
        if nn.length < 1e-9: continue
        nn.normalize(); m = MATS[n]; ids = []; leafy = m.get('kind') == 'leaf'
        if n == 'blue': kind = 10
        elif n in GRAIN: kind = 8
        elif n == 'asphalt': kind = KIND[n]
        else: kind = KIND.get(m.get('kind', ''), 0)
        if smooth_paint and n in ('mil', 'milD'): kind = KIND['armour']
        elif smooth_paint and n == 'cloth': kind = KIND['cloth']
        elif smooth_paint and not m.get('emit'): kind = {0: 12, 1: 12, 10: 13}.get(kind, kind)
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
            part = 0 if mv is None else parts.setdefault(motion(mv, v, scale), len(parts) + 1)
            rec = struct.pack('<hhhBB', *[max(-32767, min(32767, round(x * UNIT))) for x in s], min(255, int(max(0, v.z - p.sway) * 230 if p.sway else max(0, s[2] - .8) * 18)) if leafy else 0, part) + struct.pack('<bbbB', *[round(max(-1, min(1, x)) * 127) for x in vn_], 0) + bytes((*c, int(shade * 255), int(m.get('rough', .6) * 255), int(m.get('metal', 0) * 255), kind, glow))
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
    vo = len(blob); blob.extend(b''.join(table)); mo = len(blob); blob.extend(b''.join(parts)); assert len(parts) < 256, name
    io = len(blob); blob.extend(struct.pack(f'<{len(tris)}H', *tris))
    index[name] = {'v': vo, 'n': len(table), 'i': io, 'k': len(tris), 'lo': [round(x, 2) for x in lo], 'hi': [round(x, 2) for x in hi], **({'a': mo} if parts else {})}
    print(f'{name:12} {len(tris) // 3:6} triangles {len(table):6} vertices  {[round(b - a, 1) for a, b in zip(lo, hi)]}')

def save(name):
    open(os.path.join(OUT, name + '.bin'), 'wb').write(blob); json.dump({'unit': UNIT, 'stride': 20, 'models': index}, open(os.path.join(OUT, name + '.json'), 'w'), separators=(',', ':'))
    print(name, 'bytes', len(blob)); blob.clear(); index.clear()

if __name__ == '__main__':
    R.seed(5)
    for n, f in (('headquarters', 'headquarters'), ('switchyard', 'switchyard'), ('solarField', 'solar_field'), ('batteryHall', 'battery_hall'), ('hydrogenPlant', 'hydrogen_plant'), ('gasPlant', 'gas_plant'), ('fuelOutpost', 'fuel_outpost'), ('pipeline', 'pipeline'), ('vehicleWorks', 'vehicle_works'), ('barracks', 'barracks'), ('salvageYard', 'salvage_yard'), ('dronePad', 'drone_pad'), ('gunTurret', 'turret_base'), ('laser', 'laser_base')): export(n, getattr(buildings, f)(), limit=3., smooth_paint=True)
    export('gunTurretTop', buildings.turret_gun(), ground=False, smooth_paint=True); export('laserTop', buildings.laser_gun(), ground=False, smooth_paint=True)
    for n, h, g, k in (('tank', units.tank_hull, units.tank_gun, 1.15), ('carrier', units.carrier_hull, units.carrier_gun, 1.1), ('buggy', units.buggy_hull, units.buggy_gun, 1.15), ('hauler', units.hauler, units.hauler_bed, 1.05)): export(n, h(), k, ground=False, smooth_paint=True); export(n + 'Top', g(), k, ground=False, smooth_paint=True)
    export('tanker', units.tanker(), 1.05, ground=False, smooth_paint=True); export('drone', units.drone_missiles(units.drone(), json.load(open(os.path.join(HERE, '..', '..', 'data', 'units.json')))['drone']['ammo']), 1.2, ground=False, smooth_paint=True); [export(k, units.trooper(k), 1.65, ground=False, smooth_paint=True) for k in ('rifle', 'missile', 'engineer')]
    export('gridNode', buildings.grid_node(), limit=3., smooth_paint=True); export('windTurbine', buildings.wind_turbine(), limit=3., smooth_paint=True); export('gridLink', buildings.grid_link(), limit=3., smooth_paint=True); export('connection', buildings.connection(), limit=3., smooth_paint=True)
    export('raider', units.raider_hull(), 1.12, ground=False, smooth_paint=True); export('raiderTop', units.raider_top(), 1.12, ground=False, smooth_paint=True)
    export('worker', units.trooper('worker'), 1.35, ground=False, smooth_paint=True); export('siteCrane', buildings.site_crane(), smooth_paint=True); export('siteCraneTop', buildings.site_crane_top(), ground=False, smooth_paint=True); export('bird', units.bird(), 1.25, ground=False)
    export('well', well()); [export(f'scrap{k}', scrap(k), 1.2) for k in range(3)]; export('wreck', units.wreck(), 1.12, smooth_paint=True)
    for k in range(3): export(f'olive{k}', gtree('olive', k), 1.1); export(f'cypress{k}', gtree('cypress', k + 9))
    for k in range(2): export(f'pine{k}', gtree('pine', k + 20))
    export('bush', gtree('bush', 4)); export('vine', vine(), 1.2)
    r = random.Random(8)
    for k in range(5): export(f'house{k}', house(('ochre', 'cream', 'stone', 'rose', 'plaster')[k], 'tile', r.uniform(8, 10), r.uniform(11, 15), (5, 7.8, 5, 7.8, 10.6)[k]), limit=9)
    export('duomo', land.duomo(), 1, 9); export('temple', land.temple(), .8, 9)
    q = Part(); q.box(0, 0, 0, 6, 6, 26, 'cream'); q.box(0, 0, 26, 7, 7, .6, 'stone'); q.prism(0, 0, 26.6, 6.6, 6.6, 3, 'tile'); [q.box(0, s * 3.02, 19, 1.8, .1, 4, 'dark') for s in (-1, 1)]; [q.box(s * 3.02, 0, 19, .1, 1.8, 4, 'dark') for s in (-1, 1)]; export('campanile', q)
    for k in range(2):
        q = Part(); r = random.Random(k); _ball(q, 0, 0, .3, 1.2, 'lime', 7, 5, .7); q.v = [tuple(np.array(v) * (1 + .3 * r.uniform(-1, 1))) for v in q.v]; q.smooth = [False] * len(q.f); export(f'rock{k}', q)
    export('dataCentre', buildings.data_centre(), limit=3., smooth_paint=True)
    for n, f, k in (('jammer', units.carrier_hull, 1.1), ('jammerTop', units.jammer_top, 1.1), ('railTank', units.rail_tank_hull, 1.35), ('railTankTop', units.rail_tank_top, 1.35), ('swarmTruck', units.swarm_truck, 1.05), ('swarmDrone', units.swarm_drone, 1.7)): export(n, f(), k, ground=False, smooth_paint=True)
    export('swarmHangar', buildings.swarm_hangar(), limit=3., smooth_paint=True); export('swarm', units.swarm_drone('ceram', True), 1.3, ground=False, smooth_paint=True)
    export('sensorMast', buildings.sensor_mast(), limit=3., smooth_paint=True); export('batteryTruck', units.battery_truck(), 1.05, ground=False, smooth_paint=True); export('batteryTruckTop', units.battery_truck_top(), 1.05, ground=False, smooth_paint=True)
    save('models')
    # What only one map has comes with that map.
    dutch.palette(); [export(n, f(), 1, limit) for n, (f, limit) in dutch.MODELS.items()]
    export('gasWell', dutch.gas_source(), limit=3., smooth_paint=True); export('frackingSite', dutch.fracking_site(), limit=3., smooth_paint=True)
    save('netherlands-models')
