import bpy, os, sys, time, numpy as np; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from kit import *
from land import *
which, outp, W, SPP = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); palette(); greenery(); landmats(which); SCENIC = len(sys.argv) > 5
if outp == 'export': LEAF[:] = [.13, 2.3]
S = bpy.context.scene; r = random.Random(3)
cache = {}
def dress(p, name): # headquarters and hydrogen hall wear local walls
    if name in ('hq', 'hydrogen') and 'timber' in p.mi:
        wall = {'nl': 'brick', 'it': 'ochre', 'fr': 'lime'}[which]; p.mi = {(wall if k == 'timber' else k): v for k, v in p.mi.items()}
    return p
def P(f, *a, bev=.05, x=0, y=0, rz=0, z=None, s=1, **k):
    key = (f.__name__, a, tuple(k.items())); cache[key] = cache.get(key) or dress(f(*a, **k), f.__name__).mesh(f.__name__, bev); return place(cache[key], x, y, H(x, y) if z is None else z, rz, s)
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def ns(x, y, f, o=0): return noise.fractal(Vector((x * f + o, y * f, o)), 1, 2, 4)
FOS = (112, 128)
def flat(x, y): return max(1 - sm(30, 48, math.hypot(x - 96, y - 22)), 1 - sm(88, 122, math.hypot(x, y * 1.35)), 1 - sm(34, 52, math.hypot(x - FOS[0], y - FOS[1])))
canal = lambda x: -66 + 4 * math.sin(x * .012)
road_pts = {'nl': [(-260, -52), (-90, -47), (0, -43), (92, -42), (134, -20), (142, 60), (132, 104)], 'it': [(-260, -70), (-90, -54), (0, -43), (92, -42), (134, -20), (142, 60), (132, 104)], 'fr': [(-260, -30), (-110, -44), (0, -43), (92, -42), (134, -20), (142, 60), (132, 104)]}[which]
def dseg(x, y, pts):
    m = 1e9
    for (a, b), (c, d) in zip(pts, pts[1:]): t = max(0, min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); m = min(m, math.hypot(x - a - t * (c - a), y - b - t * (d - b)))
    return m
def H(x, y):
    f = flat(x, y); d = math.hypot(x, y)
    if which == 'nl':
        h = ns(x, y, .02) * .25 * (1 - f); c = abs(y - canal(x)); h += -3.2 * (1 - sm(5, 9, c)) + 1.1 * (1 - sm(9, 13, c)) * sm(6, 9, c); h += 7 * math.exp(-((y - 205 - .1 * x) / 13) ** 2); return h
    if which == 'it':
        h = 34 * math.exp(-((x + 28) ** 2 / 2600 + (y - 240) ** 2 / 1500)) + (ns(x, y, .008, 3) * 16 + ns(x, y, .03) * 2.4) * (1 - f) + sm(120, 420, y + .25 * abs(x)) * 80 + 46 * sm(140, 380, d) * max(0, ns(x, y, .005, 8) + .4); q = h / 3.2; return (math.floor(q) + sm(.62, 1, q - math.floor(q))) * 3.2 * (1 - f) * .75 + h * .25 if y > 20 else h
    h = (ns(x, y, .01, 5) * 7 + ns(x, y, .05) * .8) * (1 - f); cl = y + 46 * ns(x, y, .009, 9) + 9 * ns(x, y, .05, 4) - .16 * x; up = 1 + .5 * ns(x, y, .012, 7); h += (30 * sm(196, 226, cl) * up + 26 * sm(232, 246, cl) + 22 * sm(262, 300, cl) * up) + ns(x, y, .045, 2) * 7 * sm(200, 240, cl); return h
# ---- terrain with painted masks
n = 420; xs = np.linspace(-330, 330, n); ys = np.linspace(-150, 460, n); vs = []; mask = []
for y in ys:
    for x in xs:
        z = H(x, y); vs.append((x, y, z)); rd = dseg(x, y, road_pts); j = ns(x, y, .09) * 2.5; yard = max(1 - sm(74, 88, math.hypot(x, y * 1.45) + j * 3), 1 - sm(28, 38, math.hypot(x - FOS[0], y - FOS[1]) + j * 2)); mask += [yard, 1 - sm(3.6, 5.4, rd + j * .3), 0, 1]
me = bpy.data.meshes.new('ground'); me.from_pydata(vs, [], [(i * n + j, i * n + j + 1, i * n + n + j + 1, i * n + n + j) for i in range(n - 1) for j in range(n - 1)]); a = me.color_attributes.new('mask', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', mask); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
g = bpy.data.materials.new('ground'); t, N, L = nt(g); b = N['Principled BSDF']; b.inputs['Roughness'].default_value = .95; b.inputs['Specular IOR Level'].default_value = .2; geo = N.new('ShaderNodeNewGeometry')
def nz(sc, det=8, st=(1, 1, 1)): mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = st; L.new(geo.outputs['Position'], mp.inputs[0]); q = N.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = sc; q.inputs['Detail'].default_value = det; q.inputs['Roughness'].default_value = .7; L.new(mp.outputs[0], q.inputs[0]); return q.outputs['Fac']
def rp(f, *st):
    q = N.new('ShaderNodeValToRGB'); e = q.color_ramp.elements
    while len(e) < len(st): e.new(.5)
    for i, (p, c) in enumerate(st): e[i].position = p; e[i].color = (*c, 1)
    L.new(f, q.inputs[0]); return q.outputs[0]
def mx(f, A, B, mode='MIX'): q = N.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = mode; L.new(f, q.inputs[0]) if not isinstance(f, float) else setattr(q.inputs[0], 'default_value', f); [L.new(v, q.inputs[i]) if not isinstance(v, tuple) else setattr(q.inputs[i], 'default_value', (*v, 1)) for i, v in ((6, A), (7, B))]; return q.outputs[2]
G = {'nl': ((.035, .062, .014), (.07, .1, .026), (.12, .125, .045)), 'it': ((.115, .09, .036), (.21, .165, .07), (.3, .235, .115)), 'fr': ((.085, .078, .032), (.16, .135, .06), (.27, .235, .15))}[which]
grass = rp(nz(.035), (.36, G[0]), (.5, G[1]), (.66, G[2])); grass = mx(rp(nz(1.3), (.35, (0, 0, 0)), (.7, (.7,) * 3)), grass, tuple(x * .45 for x in G[0]))
fv = N.new('ShaderNodeTexVoronoi'); fv.inputs['Scale'].default_value = .011 if which != 'nl' else .013; mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, .45, 0) if which == 'nl' else (1, 1, 0); L.new(geo.outputs['Position'], mp.inputs[0]); L.new(mp.outputs[0], fv.inputs[0]); hs = N.new('ShaderNodeHueSaturation'); sp = N.new('ShaderNodeSeparateColor'); L.new(fv.outputs['Color'], sp.inputs[0]); mr = N.new('ShaderNodeMapRange'); L.new(sp.outputs[0], mr.inputs[0]); mr.inputs[3].default_value = .55; mr.inputs[4].default_value = 1.45; L.new(mr.outputs[0], hs.inputs['Value']); L.new(grass, hs.inputs['Color']); grass = hs.outputs[0]
wv = N.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = .22; wv.inputs['Distortion'].default_value = .5; wv.bands_direction = 'DIAGONAL'; L.new(geo.outputs['Position'], wv.inputs[0]); f2 = N.new('ShaderNodeMath'); f2.operation = 'GREATER_THAN'; f2.inputs[1].default_value = .6; L.new(sp.outputs[1], f2.inputs[0]); f3 = N.new('ShaderNodeMath'); f3.operation = 'MULTIPLY'; L.new(f2.outputs[0], f3.inputs[0]); L.new(wv.outputs['Fac'], f3.inputs[1]); f4 = N.new('ShaderNodeMath'); f4.operation = 'MULTIPLY'; f4.inputs[1].default_value = .5; L.new(f3.outputs[0], f4.inputs[0]); grass = mx(f4.outputs[0], grass, (.075, .055, .03))
dirt = {'nl': rp(nz(.25), (.3, (.06, .052, .038)), (.7, (.14, .125, .09))), 'it': rp(nz(.25), (.3, (.15, .115, .07)), (.7, (.29, .235, .155))), 'fr': rp(nz(.25), (.3, (.17, .15, .115)), (.7, (.33, .3, .235)))}[which]; dirt = mx(rp(nz(2.6), (.4, (0, 0, 0)), (.75, (.6,) * 3)), dirt, (.05, .042, .03)); trk = rp(nz(.5, 4, (.12, 1.4, 1)), (.54, (0, 0, 0)), (.62, (.55,) * 3)); dirt = mx(trk, dirt, (.055, .046, .034))
at = N.new('ShaderNodeVertexColor'); at.layer_name = 'mask'; ms = N.new('ShaderNodeSeparateColor'); L.new(at.outputs[0], ms.inputs[0]); col = mx(ms.outputs[0], grass, dirt); road = rp(nz(.4), (.3, (.035, .035, .036)), (.75, (.085, .082, .078))); col = mx(ms.outputs[1], col, road)
nrm = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], nrm.inputs[0]); rock = rp(nz(.3, 10, (1, 1, 3.5)), (.3, (.15, .125, .095)), (.7, (.46, .42, .35))); col = mx(rp(nrm.outputs[2], (.62, (1, 1, 1)), (.82, (0, 0, 0))) if which != 'nl' else 0.0, col, rock); L.new(col, b.inputs['Base Color']); bm = N.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = .55; bm.inputs['Distance'].default_value = .35; L.new(nz(1.1, 10), bm.inputs['Height']); L.new(bm.outputs[0], b.inputs['Normal'])
me.materials.append(g); S.collection.objects.link(bpy.data.objects.new('ground', me))
# ---- the base: a hub with armoured ducts to every building
P(hq, x=2, y=26); P(switchyard, x=0, y=-10); P(works, x=-50, y=-8); P(battery, x=50, y=28); P(solar, x=-50, y=37); P(hydrogen, x=48, y=-10); c = Part()
dead = which == 'fr' and not SCENIC
for pts, live in (([(0, 0.5), (0, 9)], 1), ([(-13.5, -10), (-28, -10)], 1), ([(13.5, -10), (27.5, -10)], not dead), ([(-13.5, -4), (-24, -4), (-24, 20), (-31, 26)], 1), ([(13.5, -4), (26, -4), (26, 22), (32, 26)], not dead), ([(68.5, -6), (76, 4), (82, 11)], not dead), ([(-9, -20.5), (-20, -31)], 1), ([(9, -20.5), (24, -31)], not dead)): conduit(c, pts, live)
[P(laser, x=x, y=y, rz=z) for x, y, z in ((-22, -34.5, -.2), (26, -34.5, .25), (84, -28, .5))]
P(gasplant, 'blue', x=96, y=24, rz=-.06)
# ---- the fossil site
fx, fy = FOS; P(rig, x=fx, y=fy, rz=.25); [P(pumpjack, x=fx - 42 + i * 13, y=fy - 30 + (i % 2) * 6, rz=.5 + i) for i in range(3)] if which == 'it' else None
pl = Part(); pp = [(fx - 22, fy - 14), (76, 88), (72, 40), (79, 18)]; [[pl.rod((a[0] + (b_[0] - a[0]) * i / 12, a[1] + (b_[1] - a[1]) * i / 12, H(a[0] + (b_[0] - a[0]) * i / 12, a[1] + (b_[1] - a[1]) * i / 12) + 1), (a[0] + (b_[0] - a[0]) * (i + 1) / 12, a[1] + (b_[1] - a[1]) * (i + 1) / 12, H(a[0] + (b_[0] - a[0]) * (i + 1) / 12, a[1] + (b_[1] - a[1]) * (i + 1) / 12) + 1), .42, 'hazard' if i % 6 == 0 else 'steel', 12) for i in range(12)] for a, b_ in zip(pp, pp[1:])]; place(pl.mesh('pipeline', 0)); [P(truck, 'orange' if which != 'nl' else 'blue', 'tanker', bev=.03, x=x, y=y, rz=z) for x, y, z in ((139.5, 20, 3.05), (139, 58, 3.1), (120, -24, 2.1))]
# ---- forces
T = lambda f, x, y, rot, t='blue', **k: P(f, t, bev=.025, x=x, y=y, rz=rot, **k)
for x, y, z in ((-8, -46, 1.45), (-21, -45, 1.6), (-34, -46.5, 1.5), (6, -52, 1.3)): T(tank, x, y, z)
for x, y, z in ((20, -44, 1.5), (31, -42.5, 1.55), (-15, -53, 1.5)): T(ifv, x, y, z)
T(truck, -30, -26, .9); T(truck, 30, 6, .1); P(truck, 'blue', 'scrap', bev=.03, x=-62, y=-43, rz=1.5); P(truck, 'blue', 'scrap', bev=.03, x=-44, y=-27, rz=-.4)
for i in range(26): cx, cy = ((-2, -36), (14, -49), (-27, -53), (12, 6))[i % 4]; P(soldier, 'blue', (-1, 0, 1)[i % 3], bev=.01, x=cx + r.gauss(0, 1.8), y=cy + r.gauss(0, 1.6), rz=r.uniform(-.7, .7), s=1.15)
[T(drone, x, y, .3 + x * .01, z=z, s=1.5) for x, y, z in ((-12, -30, 17), (4, -34, 21), (38, -26, 19), (18, -40, 15), (-34, -20, 24))]
if which == 'fr' and not SCENIC:
    for x, y, z in ((60, -58, -1.2), (72, -52, -1.35), (48, -64, -1.1)): T(tank, x, y, z, 'orange')
    for x, y, z in ((80, -61, -1.3), (66, -68, -1.2)): T(ifv, x, y, z, 'orange')
    [P(soldier, 'orange', 1, bev=.01, x=54 + r.gauss(0, 5), y=-58 + r.gauss(0, 3), rz=-1.3 + r.gauss(0, .3), s=1.15) for _ in range(12)]; [T(drone, x, y, -2, 'orange', z=z, s=1.5) for x, y, z in ((56, -44, 18), (66, -40, 23), (44, -48, 20))]
    lz = Part(); lz.rod((25, -37.5, 4), (43, -48, 20.2), .07, 'laser', 6); [lz.rod((x, y, z), (x + 3.5, y + 1.1, z + .05), .05, 'fire', 5) for x, y, z in ((22, -50, 2.3), (34, -48, 2.4), (44, -46, 2.2), (30, -55, 2.6))]; place(lz.mesh('fx', 0))
# ---- country dressing
vis = lambda x, y: flat(x, y) < .12 and dseg(x, y, road_pts) > 9
def scatter(kinds, count, box, dens=None, smin=.7, smax=1.25):
    ms_ = [[tree(k, i).mesh(k, 0) for i in range(3)] for k in kinds]; c_ = 0
    for _ in range(count * 6):
        x, y = r.uniform(box[0], box[1]), r.uniform(box[2], box[3])
        if c_ >= count: break
        if not vis(x, y) or (dens and not dens(x, y)): continue
        place(r.choice(r.choice(ms_)), x, y, H(x, y) - .15, r.random() * 6.3, r.uniform(smin, smax)); c_ += 1
if which == 'nl':
    wm = bpy.data.materials.new('water'); q = nt(wm)[1]['Principled BSDF']; q.inputs['Base Color'].default_value = (.012, .02, .018, 1); q.inputs['Roughness'].default_value = .06; bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -66, -1.3)); o = bpy.context.object; o.scale = (700, 34, 1); o.data.materials.append(wm)
    [(place(turbine().mesh('t'), x, y, H(x, y)), (lambda o: (setattr(o, 'rotation_euler', (0, i * .7, -.35))))(place(rotor().mesh('r', 0), x + 1.2, y - 3.6, H(x, y) + 66, 0))) for i, (x, y) in enumerate(((-150, 190), (-78, 197), (-6, 204), (66, 211), (138, 218), (-222, 183)))]
    pm = [tree('poplar', i).mesh('poplar', 0) for i in range(3)]; [place(r.choice(pm), x, 128 + .06 * x, H(x, 128), r.random() * 6, r.uniform(.8, 1.05)) for x in range(-240, 60, 9)]; [place(r.choice(pm), -118 + r.gauss(0, .6), y, H(-118, y), r.random() * 6, r.uniform(.75, 1)) for y in range(-40, 120, 9)]
    for i in range(3): # greenhouses
        gh = Part(); [(gh.box(k * 6.4, 0, 0, 6.3, 60, 3.4, 'glass'), gh.prism(k * 6.4, 0, 3.4, 6.4, 60, 1.6, 'glass'), [gh.rod((k * 6.4 - 3.2, y, 3.4), (k * 6.4, y, 5.05), .05, 'white', 4) for y in range(-30, 31, 3)], gh.box(k * 6.4, 0, 2.6, .3, 56, .08, 'lampW')) for k in range(7)]; place(gh.mesh('gh', 0), -205 + i * 52 - (30 if i == 0 else 0), 62 + i * 30 if i else 30, 0)
    [place(house('brick', 'slate', 10, 18, 4).mesh('h', .04), x, y, 0, z) for x, y, z in ((-140, 150, .3), (-112, 156, 1.2), (24, 160, .2), (-170, -20, 1.1))]; scatter(['broad', 'bush'], 130, (-250, 200, 60, 200), lambda x, y: ns(x, y, .02, 4) > .22); scatter(['bush'], 160, (-160, 160, -84, -50), None, .5, 1)
if which == 'it':
    cm = [tree('cypress', i).mesh('cy', 0) for i in range(3)]; [place(r.choice(cm), x, y, H(x, y), r.random() * 6, r.uniform(.8, 1.15)) for x, y in [(-104 - i * 4.5, -38 + i * 7) for i in range(15)] + [(-120 + i * 8, 92 + i * 1.5) for i in range(12)]]
    scatter(['olive'], 420, (-230, 200, 70, 260), lambda x, y: ns(x, y, .012, 4) > -.05); scatter(['bush', 'olive'], 300, (-200, 200, -80, 330), lambda x, y: ns(x, y, .03, 6) > .12, .5, 1.1); scatter(['pine', 'cypress'], 60, (-240, 230, 60, 300), None, .8, 1.2); [place(house(r.choice(('stone', 'plaster')), 'tile', r.uniform(7, 11), r.uniform(9, 16), r.uniform(5, 9)).mesh('h', .04), x, y, H(x, y) - 1.5, r.uniform(-.5, .5)) for x, y in [(-30 + r.gauss(0, 26), 236 + r.gauss(0, 14)) for _ in range(46)]]; tw = Part(); tw.box(0, 0, 0, 6, 6, 27, 'stone'); tw.prism(0, 0, 27, 6.6, 6.6, 3, 'tile'); tw.box(0, 0, 21, 6.1, 2, 3, 'dark'); place(tw.mesh('tower'), -26, 242, H(-26, 242) - 2); place(house('stone', 'tile', 11, 18, 6).mesh('h', .04), -128, 52, H(-128, 52) - .3, .7)
if which == 'fr':
    lm = [tree('lavender', i).mesh('lv', 0) for i in range(3)]
    for k in range(26):
        for i in range(190):
            x, y = -170 + i * 1.15, -74 - k * 2.5 + .05 * i
            if flat(x, y) < .8 and dseg(x, y, road_pts) > 6: place(r.choice(lm), x, y, H(x, y), r.random() * 6, r.uniform(1.3, 1.75))
    scatter(['pine', 'broad'], 170, (-240, 240, 85, 215), lambda x, y: ns(x, y, .016, 4) > -.02); scatter(['bush', 'olive'], 330, (-220, 220, -90, 300), lambda x, y: ns(x, y, .03, 6) > .1, .5, 1.1); [place(house('stone', 'tile', a_, b_, c_).mesh('h', .04), x, y, H(x, y) - .4, z) for x, y, z, a_, b_, c_ in ((-122, 96, .3, 11, 20, 6.5), (-106, 108, 1.7, 8, 13, 5), (-40, 150, .2, 9, 15, 6), (-24, 160, 1.4, 8, 12, 5), (-52, 166, .8, 8, 13, 7), (0, 152, .5, 9, 12, 6))]
if which == 'nl':
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, -1.75)); o = bpy.context.object; o.name = 'far'; o.scale = (9000, 9000, 1); o.data.materials.append(g); a_ = o.data.color_attributes.new('mask', 'FLOAT_COLOR', 'POINT'); a_.data.foreach_set('color', [0, 0, 0, 1] * 4)
exec(open(os.path.join(HERE, 'country.py')).read())
# rocks, debris
for _ in range(150):
    x, y = r.uniform(-130, 130), r.uniform(-76, 120)
    if which != 'nl' and flat(x, y) < .9: q = Part(); s_ = r.uniform(.4, 1.6); q.ball(0, 0, 0, s_, 'concrete', 9, 6, .7); q.v = [tuple(np.array(v) * (1 + .3 * r.uniform(-1, 1))) for v in q.v]; q.smooth = [False] * len(q.f); place(q.mesh('rock', .04), x, y, H(x, y))
# ---- smoke and fire
def smoke(x, y, z, rad, h, lean=(.35, .2), dens=.5, fire=True):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x + lean[0] * h / 2, y + lean[1] * h / 2, z + h / 2)); o = bpy.context.object; o.scale = (rad * 2 + lean[0] * h + rad, rad * 2 + lean[1] * h + rad, h); m = bpy.data.materials.new('smoke'); t, N, L = nt(m); N.remove(N['Principled BSDF']); v = N.new('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value = (.07, .065, .06, 1); L.new(v.outputs[0], N['Material Output'].inputs['Volume']); ge = N.new('ShaderNodeNewGeometry')
    def M(op, a, b_=None, c_=None):
        q = N.new('ShaderNodeMath'); q.operation = op
        for i, k in enumerate((a, b_, c_)):
            if k is None: continue
            if isinstance(k, (int, float)): q.inputs[i].default_value = k
            else: L.new(k, q.inputs[i])
        return q.outputs[0]
    sp = N.new('ShaderNodeSeparateXYZ'); L.new(ge.outputs['Position'], sp.inputs[0]); hh = M('SUBTRACT', sp.outputs[2], z); u = M('DIVIDE', hh, h); no = N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = .17; no.inputs['Detail'].default_value = 5; no.inputs['Roughness'].default_value = .6; no.inputs['Distortion'].default_value = .6; L.new(ge.outputs['Position'], no.inputs[0]); w = M('MULTIPLY', M('SUBTRACT', no.outputs['Fac'], .5), M('MULTIPLY_ADD', u, 24, 5))
    dx = M('SUBTRACT', M('SUBTRACT', sp.outputs[0], x), M('MULTIPLY', hh, lean[0])); dy = M('SUBTRACT', M('SUBTRACT', sp.outputs[1], y), M('MULTIPLY', hh, lean[1])); d = M('SQRT', M('ADD', M('MULTIPLY', dx, dx), M('MULTIPLY', dy, dy))); R_ = M('MULTIPLY_ADD', M('POWER', M('MAXIMUM', u, .001), .8), rad * 1.1, rad * .3); q = M('SUBTRACT', R_, M('ADD', d, w)); f = N.new('ShaderNodeMapRange'); L.new(q, f.inputs[0]); f.inputs[1].default_value = 0; f.inputs[2].default_value = 2.4; f.inputs[4].default_value = dens; fade = N.new('ShaderNodeMapRange'); L.new(u, fade.inputs[0]); fade.inputs[1].default_value = .3; fade.inputs[2].default_value = 1; fade.inputs[3].default_value = 1; fade.inputs[4].default_value = 0; L.new(M('MULTIPLY', f.outputs[0], fade.outputs[0]), v.inputs['Density'])
    if fire: e = N.new('ShaderNodeMapRange'); L.new(M('ADD', hh, M('MULTIPLY', w, 1.6)), e.inputs[0]); e.inputs[1].default_value = 0; e.inputs[2].default_value = 11; e.inputs[3].default_value = 26; e.inputs[4].default_value = 0; L.new(M('MULTIPLY', e.outputs[0], M('GREATER_THAN', q, .6)), v.inputs['Emission Strength']); v.inputs['Emission Color'].default_value = (1, .2, .025, 1); l = bpy.data.lights.new('fire', 'POINT'); l.energy = 26000; l.color = (1, .36, .1); l.shadow_soft_size = 4; lo = bpy.data.objects.new('fire', l); lo.location = (x, y - 3, z + 9); S.collection.objects.link(lo)
    o.data.materials.append(m)
if dead: smoke(55, 2, 5, 9, 58); smoke(35, -3, .5, 3.5, 24, dens=.6)
fl = Part(); fxx, fyy, fz = fx + 15.5, fy + 17.4, 18; fl.ball(0, 0, 1.6, .9, 'fire', 10, 8, 2.4); fl.ball(.7, 0, 3.6, .55, 'fire', 10, 8, 2); place(fl.mesh('flare', 0), fxx, fyy, H(fx, fy) + fz)
for k, pw in (('lampW', 3.2), ('live', 5.5), ('lampC', 5), ('fire', 25)): MATS[k].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = pw * (.8 if dead else 1)
if dead and outp != 'export': # the hydrogen side of the base has lost its hub connection
    for o in S.objects:
        if o.type == 'MESH' and o.data.name.startswith(('hydrogen', 'gasplant')):
            for i_, m_ in enumerate(o.data.materials):
                if m_.name == 'lampW': o.data.materials[i_] = MATS['glass']
# ---- light and camera
wl = bpy.data.worlds.new('w'); S.world = wl; t, N, L = nt(wl); sk = N.new('ShaderNodeTexSky'); sk.sky_type = 'MULTIPLE_SCATTERING'; cfg = {'nl': (.42, -2.2, .1, 0, 1.2), 'it': (.27, 2.2, .12, 0, 1.2), 'fr': (-.045, 2.6, 1.3, .35, 1)}[which]; sk.sun_elevation = cfg[0]; sk.sun_rotation = cfg[1]; sk.sun_size = .02; sk.aerosol_density = cfg[4]; bg = N['Background']; L.new(sk.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = cfg[2]
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 160, 60)); o = bpy.context.object; o.scale = (900, 900, 150); o.name = 'haze'; hm = bpy.data.materials.new('haze'); t, N, L = nt(hm); N.remove(N['Principled BSDF']); vs_ = N.new('ShaderNodeVolumeScatter'); vs_.inputs['Density'].default_value = {'nl': .0006, 'it': .0007, 'fr': .0009}[which]; vs_.inputs['Anisotropy'].default_value = .5; L.new(vs_.outputs[0], N['Material Output'].inputs['Volume']); o.data.materials.append(hm)
cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); S.collection.objects.link(co); S.camera = co; cd.lens = 31; cd.clip_end = 6000; loc, tgt = {'nl': ((-66, -166, 80), (30, 34, 4)), 'it': ((-70, -164, 82), (28, 36, 6)), 'fr': ((-50, -156, 74), (30, 24, 4))}[which]; co.location = loc; co.rotation_euler = (Vector(tgt) - co.location).to_track_quat('-Z', 'Y').to_euler()
if SCENIC:
    cd.lens, loc, tgt, el, rot, st = {'nl': (30, (-205, -124, 27), (40, -58, 2), .2, -2.75, .125), 'it': (31, (-206, -98, 34), (-14, 70, 24), .24, 2.55, .13), 'fr': (31, (-150, -152, 31), (-14, 90, 20), .22, 2.1, .13)}[which]; co.location = loc; co.rotation_euler = (Vector(tgt) - co.location).to_track_quat('-Z', 'Y').to_euler(); sk.sun_elevation = el; sk.sun_rotation = rot; bg.inputs[1].default_value = st
if outp == 'export': exec(open(os.path.join(HERE, 'export.py')).read()); sys.exit()
C = S.cycles; S.render.engine = 'CYCLES'; C.samples = SPP; C.use_denoising = True; C.max_bounces = 5; C.volume_bounces = 0; C.transparent_max_bounces = 6; C.caustics_reflective = C.caustics_refractive = False; C.sample_clamp_indirect = 4
S.render.resolution_x = W; S.render.resolution_y = W * 9 // 16; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = {'nl': .1, 'it': .1, 'fr': 1.35 if dead else .1}[which]; S.render.image_settings.file_format = 'JPEG'; S.render.image_settings.quality = 93; S.render.filepath = outp; t0 = time.time(); S.render.threads_mode = 'AUTO'; print('objects', len(S.objects)); bpy.ops.render.render(write_still=True); print(which, 'render sec', round(time.time() - t0))
