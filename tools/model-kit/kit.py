"""Sungrid 2035 model kit: every building and unit is generated here, in metres, z up."""
import bpy, math, random
from mathutils import Vector, Matrix, noise
R = random.Random(5); pi = math.pi
MATS = {}; LEAF = [1, 1]

def nt(m): m.use_nodes = True; t = m.node_tree; return t, t.nodes, t.links
def mat(name, col=(.5, .5, .5), rough=.6, metal=0, var=.25, scale=.6, bump=.15, streak=.25, dirt=.45, kind=None, emit=None, power=0, col2=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); MATS[name] = m; t, N, L = nt(m); b = N['Principled BSDF']; m.diffuse_color = (*col, 1)
    m['kind'] = kind or ''; m['rough'] = rough; m['metal'] = metal
    if emit:
        b.inputs['Base Color'].default_value = (*emit, 1); b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = power; m.diffuse_color = (*emit, 1); m['emit'] = power; return m
    geo = N.new('ShaderNodeNewGeometry'); obj = N.new('ShaderNodeTexCoord')
    def tex(sc, det=6, vec=None, st=(1, 1, 1)):
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = st; L.new(vec or obj.outputs['Object'], mp.inputs['Vector']); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = sc; n.inputs['Detail'].default_value = det; n.inputs['Roughness'].default_value = .65; L.new(mp.outputs[0], n.inputs['Vector']); return n.outputs['Fac']
    def ramp(f, a, b_, ca=(0, 0, 0), cb=(1, 1, 1)):
        r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = a; r.color_ramp.elements[1].position = b_; r.color_ramp.elements[0].color = (*ca, 1); r.color_ramp.elements[1].color = (*cb, 1); L.new(f, r.inputs[0]); return r.outputs[0]
    def mix(f, a, b_, mode='MIX'):
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = mode
        if isinstance(f, float): x.inputs[0].default_value = f
        else: L.new(f, x.inputs[0])
        for i, v in ((6, a), (7, b_)):
            if isinstance(v, tuple): x.inputs[i].default_value = (*v, 1)
            else: L.new(v, x.inputs[i])
        return x.outputs[2]
    c = tuple(col); dk = tuple(x * (1 - var) for x in col); lt = tuple(min(1, x * (1 + var * .8)) for x in col)
    out = ramp(tex(scale), .3, .7, dk, lt)
    if kind == 'camo':
        k = ramp(tex(.55, 2), .47, .5); out = mix(k, out, col2 or (.05, .055, .04)); k = ramp(tex(.8, 2, st=(1, 1.7, 1)), .57, .6); out = mix(k, out, (.21, .185, .13))
    if kind == 'timber':
        w = N.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = 1.6; w.inputs['Distortion'].default_value = 1.2; w.inputs['Detail'].default_value = 3; mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, .06); L.new(obj.outputs['Object'], mp.inputs[0]); L.new(mp.outputs[0], w.inputs[0]); out = mix(ramp(w.outputs['Fac'], .0, .9), mix(.55, out, (.05, .03, .015)), out)
    if kind in ('panel', 'pv', 'brick', 'tile'):
        br = N.new('ShaderNodeTexBrick'); br.offset = .5 if kind in ('brick', 'tile') else 0
        s = {'panel': (2.4, 1.5, .012), 'pv': (.32, .32, .012), 'brick': (.55, .22, .02), 'tile': (.4, .34, .03)}[kind]
        br.inputs['Scale'].default_value = 1; br.inputs['Brick Width'].default_value = s[0]; br.inputs['Row Height'].default_value = s[1]; br.inputs['Mortar Size'].default_value = s[2]; br.inputs['Color1'].default_value = (1, 1, 1, 1); br.inputs['Color2'].default_value = (.82, .82, .82, 1); br.inputs['Mortar'].default_value = (.32, .32, .32, 1) if kind != 'pv' else (3.2, 3.2, 3.4, 1)
        cb = N.new('ShaderNodeCombineXYZ'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(obj.outputs['Object'], sp.inputs[0]); ad = N.new('ShaderNodeMath'); L.new(sp.outputs[0], ad.inputs[0]); L.new(sp.outputs[1], ad.inputs[1])
        if kind == 'pv': L.new(sp.outputs[0], cb.inputs[0]); L.new(sp.outputs[1], cb.inputs[1])
        else: L.new(ad.outputs[0], cb.inputs[0]); L.new(sp.outputs[2], cb.inputs[1])
        L.new(cb.outputs[0], br.inputs['Vector']); out = mix(1.0, out, br.outputs['Color'], 'MULTIPLY')
    if streak: out = mix(ramp(tex(1.1, 5, st=(1, 1, .09)), .52, .75, (0, 0, 0), (streak,) * 3), out, tuple(x * .28 for x in (.5, .42, .33)))
    if dirt: # splash dirt near the ground
        sp = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], sp.inputs[0]); mr = N.new('ShaderNodeMapRange'); L.new(sp.outputs[2], mr.inputs[0]); mr.inputs[1].default_value = .1; mr.inputs[2].default_value = 2.6; mr.inputs[3].default_value = 1; mr.inputs[4].default_value = 0
        ml = N.new('ShaderNodeMath'); ml.operation = 'MULTIPLY'; L.new(mr.outputs[0], ml.inputs[0]); L.new(tex(1.4), ml.inputs[1]); m2 = N.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; L.new(ml.outputs[0], m2.inputs[0]); m2.inputs[1].default_value = dirt * 1.9; m2.use_clamp = True; out = mix(m2.outputs[0], out, (.13, .1, .068))
    L.new(out, b.inputs['Base Color']); b.inputs['Metallic'].default_value = metal
    mr = N.new('ShaderNodeMapRange'); L.new(tex(scale * 3), mr.inputs[0]); mr.inputs[3].default_value = max(.03, rough - .16); mr.inputs[4].default_value = min(1, rough + .16); L.new(mr.outputs[0], b.inputs['Roughness'])
    if bump: bm = N.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = bump; bm.inputs['Distance'].default_value = .05; L.new(tex(6), bm.inputs['Height']); L.new(bm.outputs[0], b.inputs['Normal'])
    return m

def palette():
    mat('concrete', (.36, .35, .33), .85, bump=.4); mat('concreteD', (.13, .135, .135), .85, bump=.35); mat('white', (.62, .62, .59), .42, kind='panel', var=.08, dirt=.6); mat('grey', (.2, .215, .22), .5, .3, kind='panel', var=.12)
    mat('steel', (.3, .31, .32), .38, .85, var=.2); mat('dark', (.028, .031, .034), .5, .4, var=.3); mat('timber', (.33, .19, .095), .7, kind='timber', bump=.3); mat('glass', (.018, .03, .036), .06, .0, var=.1, bump=0, streak=.06, dirt=.1); mat('pv', (.006, .012, .04), .13, .3, kind='pv', bump=0, streak=.05, dirt=.1)
    mat('rust', (.2, .075, .032), .85, .3, var=.55, bump=.6); mat('asphalt', (.062, .062, .063), .9, var=.4, scale=.12, streak=0, dirt=0, bump=.6); mat('gravel', (.24, .215, .175), .95, var=.45, scale=2.5, streak=0, dirt=0, bump=1); mat('soil', (.11, .072, .042), .95, var=.4, scale=1.2, streak=0, dirt=0, bump=1); mat('rubber', (.018, .018, .018), .85, var=.3)
    mat('blue', (.012, .1, .42), .38, .1, var=.15); mat('orange', (.62, .13, .015), .4, .1, var=.15); mat('hazard', (.62, .4, .03), .5, var=.2); mat('copper', (.42, .17, .07), .35, .9); mat('insul', (.16, .05, .03), .25)
    mat('camoB', (.1, .115, .07), .6, .1, kind='camo', dirt=.8); mat('camoO', (.23, .185, .115), .62, .1, kind='camo', col2=(.085, .06, .035), dirt=.8); mat('canvas', (.17, .165, .105), .95, var=.3, bump=.7); mat('sand', (.33, .27, .175), .95, var=.25, bump=.9)
    mat('stone', (.42, .36, .27), .9, kind='brick', var=.3, bump=.6); mat('brick', (.23, .085, .05), .9, kind='brick', var=.35, bump=.5); mat('plaster', (.5, .41, .29), .92, var=.22, bump=.35, streak=.5); mat('tile', (.36, .13, .065), .85, kind='tile', var=.45, bump=.7); mat('slate', (.07, .078, .088), .55, kind='tile', var=.3, bump=.6)
    mat('sedum', (.075, .105, .032), .95, var=.7, scale=.9, streak=0, dirt=0, bump=1.5)
    mat('lampW', emit=(1, .62, .27), power=9); mat('lampC', emit=(.55, .85, 1), power=9); mat('live', emit=(1, .5, .07), power=14); mat('red', emit=(1, .035, .015), power=20); mat('green', emit=(.2, 1, .25), power=5); mat('fire', emit=(1, .24, .03), power=60); mat('laser', emit=(1, .1, .04), power=140)

class Part:
    def __init__(s): s.v = []; s.f = []; s.m = []; s.mi = {}; s.smooth = []; s.mv = []; s.move = None; s.leaf = []; s.sway = 0
    def _add(s, vs, fs, m, M=None, sm=False):
        o = len(s.v); s.v += [tuple(M @ Vector(v)) if M else tuple(v) for v in vs]; k = s.mi.setdefault(m, len(s.mi))
        for f in fs: s.f.append(tuple(i + o for i in f)); s.m.append(k); s.smooth.append(sm); s.mv.append(s.move)
        return s
    def box(s, x, y, z, w, d, h, m, rz=0, rx=0, ry=0, tx=0, ty=0, shift=0):
        """box standing on z; tx/ty taper the top, shift slides it"""
        a, b = w / 2, d / 2; at, bt = a - tx, b - ty
        vs = [(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-at, -bt + shift, h), (at, -bt + shift, h), (at, bt + shift, h), (-at, bt + shift, h)]
        return s._add(vs, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(ry, 4, 'Y'))
    def cyl(s, x, y, z, r, h, m, r2=None, n=16, M=None):
        r2 = r if r2 is None else r2; vs = [(r * math.cos(i * 2 * pi / n), r * math.sin(i * 2 * pi / n), 0) for i in range(n)] + [(r2 * math.cos(i * 2 * pi / n), r2 * math.sin(i * 2 * pi / n), h) for i in range(n)]
        T = Matrix.Translation((x, y, z)) @ (M or Matrix()); s._add(vs, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], m, T, True); return s._add(vs, [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))], m, T)
    def rod(s, a, b, r, m, n=8):
        a, b = Vector(a), Vector(b); d = b - a; return s.cyl(*a, r, d.length, m, n=n, M=d.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    def pipe(s, pts, r, m, n=10):
        for a, b in zip(pts, pts[1:]): s.rod(a, b, r, m, n)
        for p in pts[1:-1]: s.ball(*p, r * 1.05, m, 8, 6)
        return s
    def ball(s, x, y, z, r, m, n=24, k=14, sz=1):
        vs = [(r * math.sin(pi * j / k) * math.cos(2 * pi * i / n), r * math.sin(pi * j / k) * math.sin(2 * pi * i / n), r * sz * math.cos(pi * j / k)) for j in range(k + 1) for i in range(n)]
        return s._add(vs, [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(k) for i in range(n)], m, Matrix.Translation((x, y, z)), True)
    def prism(s, x, y, z, w, d, h, m, rz=0, over=0):
        a, b = w / 2 + over, d / 2 + over; return s._add([(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (0, -b, h), (0, b, h)], [(0, 1, 4), (2, 3, 5), (1, 2, 5, 4), (3, 0, 4, 5), (3, 2, 1, 0)], m, Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z'))
    def truss(s, a, b, w, m, n=6, r=.09):
        a, b = Vector(a), Vector(b); d = (b - a); q = d.to_track_quat('Z', 'Y'); c = [q @ Vector((i * w / 2, j * w / 2, 0)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for k in c: s.rod(a + k, b + k, r, m, 6)
        for i in range(n):
            p, e = a + d * (i / n), a + d * ((i + 1) / n)
            for j in range(4): s.rod(p + c[j], e + c[(j + 1) % 4], r * .6, m, 5); s.rod(e + c[j], e + c[(j + 1) % 4], r * .6, m, 5)
        return s
    def rail(s, pts, z, m='steel', h=1.1):
        for a, b in zip(pts, pts[1:]):
            L = math.dist(a, b); n = max(1, int(L / 2)); s.rod((*a, z + h), (*b, z + h), .035, m, 5); s.rod((*a, z + h * .5), (*b, z + h * .5), .025, m, 5)
            for i in range(n + 1): t = i / n; x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t; s.rod((x, y, z), (x, y, z + h), .035, m, 5)
        return s
    def mesh(s, name, bevel=.05):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); [me.materials.append(MATS[k]) for k in s.mi]; me.polygons.foreach_set('material_index', s.m); me.polygons.foreach_set('use_smooth', s.smooth); me.update(); me['bevel'] = bevel; return me

def place(me, x=0, y=0, z=0, rz=0, s=1, col=None):
    o = bpy.data.objects.new(me.name, me); o.location = (x, y, z); o.rotation_euler = (0, 0, rz); o.scale = (s,) * 3; (col or bpy.context.scene.collection).objects.link(o)
    if me.get('bevel'):
        b = o.modifiers.new('b', 'BEVEL'); b.width = me['bevel']; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = .7; b.harden_normals = False
    return o

# ---------------------------------------------------------------- rooftop detail
def hvac(p, x, y, z, rz=0, s=1):
    p.box(x, y, z, 2.6 * s, 1.8 * s, 1.3 * s, 'grey', rz); c, n = math.cos(rz), math.sin(rz)
    for i in (-.6, .6): p.cyl(x + i * c * s, y + i * n * s, z + 1.3 * s, .5 * s, .16 * s, 'dark', n=14)
def clutter(p, x0, x1, y0, y1, z, n):
    for _ in range(n):
        x, y = R.uniform(x0, x1), R.uniform(y0, y1); k = R.random()
        if k < .4: hvac(p, x, y, z, R.choice((0, pi / 2)), R.uniform(.6, 1))
        elif k < .6: p.cyl(x, y, z, .3, R.uniform(.7, 1.6), 'steel', n=10); p.cyl(x, y, z + 1.2, .42, .2, 'steel', n=10)
        elif k < .8: p.box(x, y, z, R.uniform(.8, 1.8), R.uniform(.8, 1.6), R.uniform(.3, .7), 'steel')
        else: p.pipe([(x, y, z), (x, y, z + .5), (x + R.uniform(1, 3), y, z + .5), (x + 3, y, z)], .11, 'steel')
def mast(p, x, y, z, h):
    p.truss((x, y, z), (x, y, z + h), .7, 'steel', max(3, int(h / 1.4)), .05); [p.box(x + math.cos(a) * .6, y + math.sin(a) * .6, z + h * .82, .3, .16, 1.5, 'white', a) for a in (0, 2.1, 4.2)]; p.rod((x, y, z + h), (x, y, z + h + 2.5), .04, 'steel'); p.ball(x, y, z + h + 2.6, .17, 'red', 8, 6)
def pv_row(p, x, y, z, w, d, tilt=.5, m='pv'):
    p.box(x, y, z, w, d, .06, 'steel', rx=tilt); n = max(1, round(w / 1.15)); u = w / n
    for i in range(n):
        for j in (-1, 1): p.box(x - w / 2 + u * (i + .5), y + j * d * .25 * math.cos(tilt) - .07 * math.sin(tilt), z + j * d * .25 * math.sin(tilt) + .07 * math.cos(tilt), u - .05, d / 2 - .05, .035, m, rx=tilt)
def sandbags(p, x, y, r, a0, a1, rows=3):
    for k in range(rows):
        n = int((a1 - a0) * r / .75)
        for i in range(n): a = a0 + (a1 - a0) * (i + (k % 2) * .5) / n; p.box(x + r * math.cos(a), y + r * math.sin(a), k * .3, .72, .42, .3, 'sand', a + pi / 2 + R.uniform(-.08, .08), tx=.09, ty=.08)
def hesco(p, x, y, n, rz=0, h=1.6):
    c, s = math.cos(rz), math.sin(rz)
    for i in range(n): t = (i - (n - 1) / 2) * 1.45; p.box(x + t * c, y + t * s, 0, 1.4, 1.3, h + R.uniform(-.06, .06), 'canvas', rz); p.box(x + t * c, y + t * s, h - .08, 1.25, 1.15, .16, 'soil', rz)

# ---------------------------------------------------------------- buildings
def hq(team='blue'):
    p = Part(); p.box(0, 0, 0, 40, 32, .3, 'asphalt')
    p.box(-2, 1, .3, 30, 20, 5.2, 'concrete', tx=.9, ty=.9); p.box(-2, 1, 5.5, 29.2, 19.2, .5, 'concreteD'); p.box(-2, 1, 6, 28, 18, .25, 'sedum')
    for i in range(12): x = -14.6 + i * 2.3; p.box(x, -8.95, .3, .5, 1.1, 5.3, 'timber', rx=-.09)
    p.box(-2, -8.6, 2, 26, .3, 2, 'glass', rx=-.09)
    for i in (1, 2, 4, 7, 8, 10): p.box(-13.45 + i * 2.3, -8.82, 2.3, 1.5, .1, 1.1, 'lampW', rx=-.09)
    p.box(1, 3, 6, 15, 11, 4.6, 'grey', tx=1.2, ty=1.2); p.box(1, 3, 7.8, 14.2, 10.2, 1.3, 'glass', tx=.3, ty=.3); [p.box(-5 + i * 3, -1.93, 8, 1.7, .08, .8, 'lampW') for i in (0, 1, 3, 4)]
    p.box(1, 3, 10.6, 13.6, 9.6, .4, 'concreteD'); p.box(1, 3, 11, 5, 5, .5, 'grey'); [pv_row(p, -3.5 + i * 0, 1.2 + i * 2.6, 11.7, 3.6, 2, .35) for i in range(3)]
    p.cyl(5, 5, 11, 1.1, 1.4, 'white'); M = Matrix.Rotation(-.9, 4, 'X'); p.cyl(5, 5, 12.9, .3, .9, 'white', 1.9, 20, M); mast(p, 1, 6, 11, 11); clutter(p, -13, -8, -5, 8, 6.2, 7); clutter(p, 9, 11, -5, 8, 6.2, 4)
    p.box(-2, -9.9, 5, 30.4, .16, .7, team); p.box(13.2, 1, 5, .16, 20, .7, team); p.box(1, 3, 11.35, 5.2, 5.2, .18, team)
    p.box(14.6, 5, .3, 3.4, 6, 3.2, 'concrete', tx=.3, ty=.3); p.box(16.36, 5, .3, .14, 3, 2.5, 'dark'); p.box(16.4, 5, 3, .1, 3.2, .16, 'lampW')
    hesco(p, -6, -14.6, 8); hesco(p, 11, -14.6, 5); hesco(p, 18.6, -5, 6, pi / 2); [p.box(x, -12.4, .3, .5, .5, .9, 'hazard') for x in (0, 2.4, 4.8)]; p.rail([(-15.6, -7.6), (11.6, -7.6), (11.6, 9.6), (-15.6, 9.6)], 6.1); return p
def works(team='blue'):
    p = Part(); p.box(0, -3, 0, 44, 40, .3, 'asphalt'); p.box(0, 3, .3, 36, 20, 8.5, 'grey')
    for i in range(6): # saw-tooth roof
        x = -15 + i * 6; p._add([(x - 3, -7, 8.8), (x + 3, -7, 8.8), (x + 3, 13, 8.8), (x - 3, 13, 8.8), (x + 2.7, -7, 11.6), (x + 2.7, 13, 11.6)], [(0, 1, 4), (2, 3, 5), (3, 0, 4, 5), (3, 2, 1, 0)], 'steel'); p._add([(x + 3, -7, 8.8), (x + 3, 13, 8.8), (x + 2.7, 13, 11.6), (x + 2.7, -7, 11.6)], [(0, 1, 2, 3)], 'glass'); a = -math.atan2(2.8, 5.7)
        for j in range(5): p.box(x - .3, -5 + j * 4, 10.1, 4.3, 3.4, .1, 'pv', ry=a)
        for j in range(6): p.box(x + 3.05, -5.5 + j * 3.4, 9.3, .05, 2.4, 1, 'lampW') if (i + j) % 3 else 0
    for x in (-11.5, 0, 11.5):
        p.box(x, -7.15, .3, 9, .35, 6.6, 'concreteD'); p.box(x, -7.3, .3, 7.8, .2, 5.6 if x else 1.2, 'dark') if x else (p.box(0, -7.32, 4.7, 7.8, .2, 1.2, 'steel'), p.box(0, -7.2, .31, 7.8, .2, 4.4, 'dark'), p.box(0, -7.4, .4, 7, .06, .25, 'lampW'))
        [p.box(x, -7.44, .8 + k * .9, 7.7, .06, .08, 'steel') for k in range(6)] if x else 0; p.box(x, -7.6, 7, 8, .1, .25, 'lampW'); [p.box(x + s * 4.3, -7.6, .3, .35, .35, 2.2, 'hazard') for s in (-1, 1)]
    p.box(0, -7.1, 7.9, 36.4, .3, .8, team); p.box(18.1, 3, 7.9, .3, 20.4, .8, team); clutter(p, 19.5, 20.5, -2, 10, .3, 4); [p.pipe([(18.2, y, .3), (19, y, .3), (19, y, 7), (18.1, y, 7)], .22, 'steel') for y in (0, 1, 8)]
    for y in (-11, -21): # gantry
        [p.truss((s * 17, y, .3), (s * 17, y, 8), .9, 'hazard', 5) for s in (-1, 1)]
    [p.box(s * 17, -16, 8, .7, 13, .8, 'hazard') for s in (-1, 1)]; p.box(0, -15, 8.8, 36, 1.1, 1.2, 'hazard'); p.box(5, -15, 7.6, 2.4, 2, 1.2, 'dark'); p.rod((5, -15, 4), (5, -15, 7.6), .05, 'dark')
    [p.box(R.uniform(-15, -9), R.uniform(-21, -12), .3, 2.2, 2, R.uniform(.8, 1.8), R.choice(('rust', 'canvas', 'steel')), R.random()) for _ in range(6)]; [p.cyl(13 + i % 3 * .75, -20 + i // 3 * .75, .3, .3, .9, R.choice(('blue', 'rust', 'hazard')), n=12) for i in range(9)]; return p
def battery(team='blue', n=4, m=3):
    p = Part(); W, D = n * 8 + 3, m * 6 + 3; p.box(0, 0, 0, W, D, .25, 'gravel')
    for i in range(n):
        for j in range(m):
            x, y = -W / 2 + 5.5 + i * 8, -D / 2 + 4.5 + j * 6; p.box(x, y, .25, 6.4, 2.7, .35, 'concrete'); p.box(x, y, .6, 6.1, 2.44, 2.6, 'white')
            for k in range(11): p.box(x - 2.8 + k * .56, y - 1.24, .75, .22, .06, 2.3, 'white')
            p.box(x - 1.7, y, 3.2, 2.2, 2, .5, 'grey'); [p.cyl(x - 2.2 + k, y, 3.7, .4, .1, 'dark', n=12) for k in (0, 1)]; p.box(x + 1.5, y, 3.2, 2, 1.6, .2, 'steel'); p.box(x, y, 3.05, 6.2, 2.5, .16, team); [p.box(x + 1.2 + k * .45, y - 1.29, 2.1, .28, .06, .55, 'green') for k in range(4)]; p.pipe([(x + 3.1, y, 1), (x + 3.7, y, 1), (x + 3.7, y, .3)], .1, 'dark')
        p.box(-W / 2 + 9.5 + i * 8, 0, .25, .7, D - 2, .3, 'concreteD')
    p.rail([(-W / 2, -D / 2), (W / 2, -D / 2), (W / 2, D / 2), (-W / 2, D / 2), (-W / 2, -D / 2)], 0, 'steel', 2); return p
def switchyard(team='blue'):
    p = Part(); p.box(0, 0, 0, 26, 20, .25, 'gravel')
    for x in (-7, 0, 7):
        p.box(x, -4, .25, 5, 5, .5, 'concrete'); p.box(x, -4, .75, 3.4, 2.6, 3, 'grey'); [p.box(x - 1.5 + k * .3, -4 + s * 1.95, 1, .1, 1.2, 2.4, 'steel') for k in range(11) for s in (-1, 1)]; p.rod((x - 1.6, -3.6, 4.4), (x + 1.4, -3.6, 4.4), .42, 'steel', 14); p.box(x, -4, 3.75, 3.6, 2.8, .14, team)
        for k in (-1, 0, 1): [p.cyl(x + k, -4.8, 3.9 + q * .22, .2, .12, 'insul', n=10) for q in range(6)]; p.rod((x + k, -4.8, 3.8), (x + k, -4.8, 5.4), .07, 'copper'); p.rod((x + k, -4.8, 5.4), (x + k, 4, 7.4), .035, 'dark', 5)
    for y in (4, 8): [p.truss((x, y, .25), (x, y, 8.4), .6, 'steel', 6, .05) for x in (-11, 11)]; p.truss((-11, y, 8.2), (11, y, 8.2), .6, 'steel', 14, .05)
    for x in range(-9, 10, 3): p.rod((x, 4, 7.4), (x, 8, 7.4), .04, 'dark', 5); [[p.cyl(x, y, 7 + q * .16, .15, .09, 'insul', n=8) for q in range(6)] for y in (4, 8)]; p.rod((x, 6, .25), (x, 6, 3), .1, 'steel'); [p.cyl(x, 6, 3 + q * .2, .17, .11, 'insul', n=8) for q in range(7)]
    p.box(-10, -7, .25, 4.5, 3, 3, 'white'); p.box(-10, -7, 3.25, 4.8, 3.3, .2, team); p.box(-9, -8.55, .3, 1, .1, 2.1, 'dark'); p.box(-11, -8.55, 1.6, .9, .08, .6, 'lampW'); p.rail([(-13, -10), (13, -10), (13, 10), (-13, 10), (-13, -10)], 0, 'steel', 2.3); p.ball(-11, 4, 8.9, .15, 'red', 8, 6); return p
def solar(rows=5, w=30):
    p = Part()
    for r in range(rows):
        y = (r - (rows - 1) / 2) * 6.2; pv_row(p, 0, y, 2.1, w, 4.2, .5); [p.rod((x, y, 0), (x, y, 2.1), .11, 'steel') for x in range(int(-w / 2) + 2, int(w / 2), 5)]; p.box(w / 2 + .7, y, 0, .8, .5, 1.3, 'white')
    p.box(-w / 2 - 2.4, 0, 0, 1, rows * 6.2 - 4, .3, 'concreteD'); return p
def hydrogen(team='blue'):
    p = Part(); p.box(0, 0, 0, 40, 30, .3, 'concrete')
    for x in (-11, 2):
        [p.rod((x + math.cos(a) * 4.6, 6 + math.sin(a) * 4.6, .3), (x + math.cos(a) * 4.6, 6 + math.sin(a) * 4.6, 6.5), .22, 'white') for a in [i * pi / 4 for i in range(8)]]; p.ball(x, 6, 7, 5, 'white', 40, 24); [p.cyl(x, 6, 7 + dz, 5.03, .5, team, 5.03, 40) for dz in (-.25,)]; p.cyl(x, 6, 11.9, .8, .3, 'steel'); p.rail([(x + math.cos(a) * 1.6, 6 + math.sin(a) * 1.6) for a in [i * pi / 5 for i in range(11)]], 11.6, 'steel'); p.pipe([(x, 6, 1.6), (x, -2, 1.6)], .3, 'copper')
    for i in range(4): y = -11.5 + i * 2.6; p.rod((9, y, 2), (18, y, 2), 1.05, 'white', 20); p.ball(9, y, 2, 1.05, 'white', 16, 10); p.ball(18, y, 2, 1.05, 'white', 16, 10); [p.box(x, y, .3, .4, 1.8, 1, 'concrete') for x in (11, 16)]
    p.box(-7, -8, .3, 20, 9, 5, 'timber'); p.box(-7, -8, 5.3, 20.6, 9.6, .4, 'concreteD'); p.box(-7, -8, 5.7, 19.4, 8.4, .15, 'sedum'); [p.box(-15.5 + i * 2.4, -12.55, 1.6, 1.5, .1, 2, 'lampW' if i % 3 else 'glass') for i in range(8)]; clutter(p, -14, 0, -11, -6, 5.8, 7); p.box(-7, -12.7, 4.7, 20.6, .14, .5, team)
    for y in (-2.2, -1.4): [p.pipe([(-17, y, z), (8, y, z), (8, y, 1.2)], r, m) for z, r, m in ((3.4, .22, 'steel'), (4, .3, 'copper'), (4.7, .16, 'white'))]
    [p.box(x, -1.8, .3, .25, .25, 4.6, 'steel') for x in range(-16, 9, 4)]; p.cyl(17, 10, .3, .7, 14, 'steel', .5); p.ball(17, 10, 14.6, .25, 'red', 8, 6); return p
def gasplant(team='orange'):
    p = Part(); p.box(0, 0, 0, 38, 26, .3, 'concrete'); p.box(-6, 0, .3, 18, 12, 9, 'grey'); p.box(-6, 0, 9.3, 18.4, 12.4, .4, 'concreteD'); clutter(p, -13, 1, -4, 4, 9.7, 8); p.box(8, 0, .3, 7, 8, 15, 'steel', tx=.8, ty=.8); [p.box(8, -4.2, 2 + k * 2, 7.2, .3, .25, 'rust') for k in range(6)]; p.cyl(15, 0, .3, 1.9, 30, 'concrete', 1.4, 28); [p.cyl(15, 0, z, 1.62, 1, team, 1.58, 28) for z in (25, 28)]; p.ball(15, 0, 30.6, .3, 'red', 8, 6); p.box(11.8, 0, 11, 5, 2.4, 2.4, 'steel')
    p.pipe([(-16, -8, 2), (4, -8, 2), (4, -8, 6), (4, -5, 6)], .5, 'rust'); p.pipe([(-16, -9.4, 1.4), (12, -9.4, 1.4), (12, -4, 1.4)], .35, 'hazard'); [p.box(-13.5 + i * 3, -6.05, 5.6, 2, .1, 1.4, 'lampW' if i % 2 else 'glass') for i in range(5)]; p.box(-6, -6.1, 8.3, 18.2, .15, .7, team); [(p.cyl(-15 + i * 5, 9.4, .3, 2.1, 5, 'rust' if i else 'white', n=26), p.cyl(-15 + i * 5, 9.4, 5.3, 2.1, .7, 'steel', .3, 26)) for i in range(3)]; return p
def rig(team='orange'):
    p = Part(); p.box(0, 0, 0, 48, 36, .25, 'gravel'); p.box(0, 2, .25, 13, 11, 5, 'steel'); p.box(0, 2, 5.25, 14, 12, .4, 'hazard'); c = [(-3.6, -1.6), (3.6, -1.6), (3.6, 5.6), (-3.6, 5.6)]
    for i, (x, y) in enumerate(c): p.rod((x, y, 5.6), (x * .22, 2 + (y - 2) * .22, 42), .26, 'white', 8)
    for k in range(11):
        t, u = k / 11, (k + 1) / 11; f = lambda q, t: (c[q % 4][0] * (1 - .78 * t), 2 + (c[q % 4][1] - 2) * (1 - .78 * t), 5.6 + 36.4 * t)
        for q in range(4): p.rod(f(q, t), f(q + 1, u), .1, 'white', 5); p.rod(f(q + 1, t), f(q, u), .1, 'white', 5); p.rod(f(q, u), f(q + 1, u), .11, 'white' if k % 3 else team, 5)
    p.box(0, 2, 42, 2.4, 2.4, 1.2, 'dark'); p.ball(0, 2, 43.6, .35, 'red', 8, 6); p.box(0, 2, 24, 1.6, 1.4, 3, 'hazard'); p.rod((0, 2, 5.6), (0, 2, 42), .11, 'dark'); [p.rod((x, -1, 5.8), (x * .4, 0, 25), .07, 'steel', 5) for x in (-2.4, -2.1, -1.8, -1.5)]; [p.ball(x * .5, 2 + (y - 2) * .5, 23, .3, 'lampC', 8, 6) for x, y in c]; p.box(-4.4, 3, 5.65, 3, 4, 2.8, team); p.box(-4.4, .95, 6.5, 2.4, .1, 1.2, 'lampW'); p.rail([(-7, -4), (7, -4), (7, 8), (-7, 8)], 5.6)
    [p.box(-17 + i % 3 * 7.4, -13 + i // 3 * 3.1, .25, 6.1, 2.44, 2.6, ('white', 'canvas', 'rust', 'grey', 'white', 'blue')[i]) for i in range(6)]
    for i in range(5): x = 11 + i * 2.7 % 11; y = -13 + i * 3; p.box(16, y, .25, 9, 2.4, 1, 'dark'); p.box(18, y, 1.2, 4.6, 2.2, 1.7, team if i % 2 else 'white'); p.box(12.6, y, 1.1, 2, 2.3, 1.8, 'white'); p.pipe([(20.5, y, 1.5), (22, y, 1.5), (22, 7, 1.5)], .13, 'hazard')
    [(p.cyl(-19, -2 + i * 5.2, .25, 2.2, 6.5, 'white', n=26), p.cyl(-19, -2 + i * 5.2, 6.75, 2.2, .6, 'steel', .4, 26), p.cyl(-19, -2 + i * 5.2, 5.4, 2.24, .5, team, n=26)) for i in range(4)]; p.truss((16, 14, .25), (16, 14, 17), 1, 'steel', 9, .06); p.cyl(16, 14, 17, .35, 1, 'dark', .5); [p.pipe([(-15, y, 1), (-6, y, 1)], .24, m) for y, m in ((1, 'rust'), (3, 'hazard'))]; return p
def pumpjack(team='orange'):
    p = Part(); p.box(0, 0, 0, 9, 3, .4, 'concrete'); [p.rod((x, y, .4), (0, 0, 5), .16, team, 8) for x in (-1.4, 1.4) for y in (-1, 1)]; p.box(.3, 0, 4.9, 8.4, .5, .7, team, ry=.12); p.box(4.5, 0, 3.1, .9, .5, 2.4, team, ry=.1); p.rod((4.8, 0, .4), (4.8, 0, 3.6), .05, 'steel'); p.box(-3, 0, .4, 2, 1.5, 1.4, 'dark'); p.rod((-3, .8, 1.6), (-3.5, .6, 5.2), .1, 'steel'); p.cyl(4.8, 0, .4, .3, .9, 'rust'); return p
def turbine(h=64):
    p = Part(); p.cyl(0, 0, 0, 3.4, .5, 'concrete', n=28); p.cyl(0, 0, .5, 1.9, h, 'white', 1.05, 32); p.box(0, 1.4, h + .3, 2.8, 7.4, 2.8, 'white'); p.box(0, -1.9, 1, 1, .2, 2, 'dark'); p.ball(0, 3, h + 3.4, .28, 'red', 8, 6); return p
def rotor(r=33):
    p = Part(); p.ball(0, 0, 0, 1.35, 'white', 18, 12)
    for k in range(3):
        a = k * 2 * pi / 3; M = Matrix.Rotation(a, 4, 'Y'); n = 12; vs = []; fs = []
        for i in range(n + 1): t = i / n; w = (.75 + 1.5 * min(1, t * 6)) * (1 - .82 * t) + .1; tw = .5 * (1 - t); c, s = math.cos(tw), math.sin(tw); vs += [M @ Vector((x * c - y * s, x * s + y * c, 1 + t * r)) for x, y in ((-w * .35, 0), (0, .2 * w), (w * .65, 0), (0, -.12 * w))]
        for i in range(n): fs += [(i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j) for j in range(4)]
        p._add(vs, fs + [(n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 3)], 'white', None, True)
    return p
def laser(team='blue'):
    p = Part(); p.cyl(0, 0, 0, 3.6, .9, 'concrete', 3.1, 8); p.cyl(0, 0, .9, 1.9, 1.3, 'grey', 1.6, 24); p.box(0, 0, 2.2, 3.4, 3.2, 1.7, 'camoB' if team == 'blue' else 'camoO', tx=.3, ty=.3); [p.box(s * 2, 0, 2.3, .5, 2.2, 2, team, tx=.05, ty=.2) for s in (-1, 1)]; M = Matrix.Rotation(pi / 2 - .25, 4, 'X'); p.cyl(0, -.9, 3.2, .62, 2.4, 'dark', .55, 20, M); p.cyl(0, -3.2, 3.8, .44, .1, 'lampC', n=18, M=M); p.box(.9, -.6, 3.9, .5, .8, .5, 'dark'); p.rod((-1.1, .8, 3.9), (-1.1, .8, 6), .04, 'steel'); p.pipe([(0, 1.6, 1.2), (0, 4, 1.2), (0, 4, .1)], .2, 'dark'); sandbags(p, 0, 0, 5, -.3, pi + .3, 4); return p
def conduit(p, pts, live=True, w=1.5):
    """armoured cable duct between two buildings: the visible grid"""
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b); L = (b - a).length; n = max(1, round(L / 2.4)); d = (b - a) / n; rz = math.atan2(d.y, d.x)
        for i in range(n): c = a + d * (i + .5); p.box(c.x, c.y, 0, L / n - .14, w, .5, 'concreteD', rz, ty=.18); p.box(c.x, c.y, .5, L / n - .5, .24, .05, 'live' if live else 'dark', rz)
    for q in pts: p.box(q[0], q[1], 0, 2.2, 2.2, .85, 'concrete', tx=.12, ty=.12); p.box(q[0], q[1], .85, 1.1, 1.1, .12, 'live' if live else 'dark')

# ---------------------------------------------------------------- units
def track(p, s, L, w, r=.42):
    p.box(s, 0, .12, w, L, .85, 'rubber', ty=-.25); [p.cyl(s + (w / 2 if s > 0 else -w / 2 - .06), -L / 2 + .55 + i * (L - 1.1) / 6, .52, r, .08, 'dark', n=14, M=Matrix.Rotation(pi / 2, 4, 'Y')) for i in range(7)]
def tank(team='blue'):
    p = Part(); C = 'camoB' if team == 'blue' else 'camoO'; [track(p, s, 7, .72) for s in (-1.42, 1.42)]
    p.box(0, 0, .55, 2.2, 7, .8, C); p.box(0, -3.1, .75, 3.5, 1.6, .7, C, rx=0, ty=.5, shift=.45); p.box(0, .5, 1.3, 3.55, 5.9, .35, C, tx=.12, ty=.1); [p.box(s * 1.82, -2.6 + i * 1.32, .5, .12, 1.26, .85, C) for s in (-1, 1) for i in range(5)]; [p.box(-.9 + i * .3, 2.6, 1.62, .14, 1.4, .07, 'dark') for i in range(7)]
    p.box(0, -.35, 1.65, 2.35, 3.3, .85, C, tx=.42, ty=.35, shift=.15); p.box(0, -1.75, 1.75, 1, 1.1, .6, C, ty=.2); M = Matrix.Rotation(pi / 2 - .02, 4, 'X'); p.cyl(0, -2, 2.05, .13, 4.9, 'dark', .1, 14, M); p.cyl(0, -4.2, 2.1, .19, 1, 'dark', .18, 14, M); p.box(.62, -.5, 2.5, .42, .5, .5, 'dark'); p.box(.62, -.77, 2.62, .3, .04, .26, 'lampC'); p.box(-.55, .1, 2.5, .5, .5, .2, 'dark'); p.rod((-.55, 0, 2.85), (-.55, -1.3, 2.95), .045, 'dark'); [p.cyl(s * 1.1, -.9 + k * .28, 2, .08, .32, 'dark', n=8, M=Matrix.Rotation(s * .9, 4, 'Y')) for s in (-1, 1) for k in range(4)]
    p.box(0, 1.55, 1.75, 2, .8, .55, 'canvas'); p.box(0, .75, 2.51, 1.1, .6, .05, team); [p.box(s * 1.9, .8, .75, .05, 1.4, .3, team) for s in (-1, 1)]; p.rod((.9, 1.2, 2.3), (.9, 1.4, 4.4), .02, 'dark', 5); return p
def ifv(team='blue'):
    p = Part(); C = 'camoB' if team == 'blue' else 'camoO'
    for i in range(4): [(p.cyl(s * 1.2 - (.22 if s > 0 else .22), -2.6 + i * 1.65, .62, .62, .44, 'rubber', n=20, M=Matrix.Rotation(pi / 2, 4, 'Y')), p.cyl(s * 1.2 + (.23 if s > 0 else -.27), -2.6 + i * 1.65, .62, .3, .04, 'steel', n=12, M=Matrix.Rotation(pi / 2, 4, 'Y'))) for s in (-1, 1)]
    p.box(0, .1, .75, 2.7, 7.4, .75, C, ty=-.05); p.box(0, .35, 1.5, 2.75, 6.7, .85, C, tx=.35, ty=.75, shift=.35); p.box(0, -2.65, 1.75, 1.7, .1, .35, 'glass', rx=-.7); p.box(0, .5, 2.35, 1.5, 1.9, .65, C, tx=.25, ty=.3); M = Matrix.Rotation(pi / 2 - .06, 4, 'X'); p.cyl(0, -.3, 2.7, .08, 2.6, 'dark', .06, 10, M); p.box(.55, .3, 3, .35, .4, .4, 'dark'); p.box(-.6, .7, 2.9, .3, .9, .35, 'canvas'); p.box(0, 2.6, 2.36, 1.5, .8, .05, team); [p.box(s * 1.38, 1.6, 1.05, .05, 1.5, .35, team) for s in (-1, 1)]; [p.box(s * .95, -3.7, 1.15, .3, .1, .16, 'lampC') for s in (-1, 1)]; p.rod((-.9, 2.8, 2.3), (-.9, 3, 4.8), .02, 'dark', 5); return p
def truck(team='blue', load='battery'):
    p = Part(); [p.cyl(s * 1.02 - .2, y, .55, .55, .4, 'rubber', n=18, M=Matrix.Rotation(pi / 2, 4, 'Y')) for s in (-1, 1) for y in (-3.1, 1.6, 2.9)]; p.box(0, 0, .75, 1.1, 8.4, .35, 'dark'); p.box(0, -3.4, .8, 2.4, 1.9, 1.9, 'canvas', ty=.18, shift=.12); p.box(0, -4.3, 1.75, 2.1, .1, .7, 'glass', rx=-.1); [p.box(s * .85, -4.38, 1, .4, .1, .2, 'lampC') for s in (-1, 1)]; p.box(0, -3.3, 2.7, 1.5, .8, .12, team)
    if load == 'battery': p.box(0, 1, 1.1, 2.45, 5.8, 2.2, 'white'); p.box(0, 1, 3.0, 2.5, 5.9, .18, team); [p.box(s * 1.25, .2 + k * .5, 2, .05, .32, .5, 'green') for s in (-1, 1) for k in range(4)]; p.box(0, 2.4, 3.3, 1.8, 1.8, .3, 'grey')
    elif load == 'tanker': p.rod((0, -1.9, 2.1), (0, 4, 2.1), 1.15, 'steel', 22); p.ball(0, 4, 2.1, 1.15, 'steel', 18, 10); p.ball(0, -1.9, 2.1, 1.15, 'steel', 18, 10); [p.cyl(0, y, 3.2, .3, .2, 'dark') for y in (0, 2)]; p.rod((0, .8, 2.1), (0, 1.4, 2.1), 1.17, team, 22)
    else: p.box(0, 1, 1.1, 2.4, 5.6, 1, 'rust'); [p.box(R.uniform(-.7, .7), R.uniform(-1, 3), 1.7, R.uniform(.6, 1.3), R.uniform(.6, 1.6), R.uniform(.4, .9), R.choice(('rust', 'steel', 'dark')), R.random() * 3) for _ in range(9)]
    return p
def drone(team='blue'):
    p = Part(); p.box(0, 0, 0, .9, 1.5, .34, 'grey', tx=.14, ty=.25); p.box(0, .1, .34, .5, .6, .06, team); p.cyl(0, -.5, -.18, .17, .2, 'dark'); [p.rod((s * .3, y * .4, .22), (s * 1.25, y, .3), .06, 'dark') for s in (-1, 1) for y in (-1.1, 1.1)]; [(p.cyl(s * 1.25, y, .25, .1, .22, 'dark'), p.cyl(s * 1.25, y, .47, .75, .015, 'glass', n=20)) for s in (-1, 1) for y in (-1.1, 1.1)]; [p.rod((s * .3, 0, -.12), (s * .3, -.9, -.12), .07, 'canvas') for s in (-1, 1)]; p.ball(0, .75, .2, .06, 'red', 6, 4); return p
def soldier(team='blue', pose=0):
    p = Part(); [p.rod((s * .1, pose * s * .12, 0), (s * .09, 0, .85), .085, 'canvas', 7) for s in (-1, 1)]; p.box(0, 0, .82, .44, .3, .62, 'camoB' if team == 'blue' else 'camoO', tx=.03); p.box(0, .22, .9, .34, .2, .5, 'canvas'); p.ball(0, -.02, 1.62, .14, 'canvas', 10, 8); p.box(0, .33, 1.15, .24, .02, .2, team); p.rod((.2, -.12, 1.2), (-.02, -.62, 1.22), .03, 'dark', 5); [p.rod((s * .24, 0, 1.38), (s * .1, -.36, 1.16), .06, 'canvas', 6) for s in (-1, 1)]; return p

# ---------------------------------------------------------------- houses and greenery
def house(wall='stone', roof='tile', w=9, d=14, h=5, lit=True, chimney=True):
    p = Part(); p.box(0, 0, 0, w, d, h, wall); p.prism(0, 0, h, w, d, w * .32 if roof == 'tile' else w * .55, wall); z = w * .32 if roof == 'tile' else w * .55; a = math.atan2(z, w / 2); L = math.hypot(z, w / 2) + .5
    for s in (-1, 1): p.box(s * w / 4 + s * .15, 0, h + z / 2 - .15, L, d + .9, .22, roof, ry=s * a)
    n = max(2, int(d / 3.4))
    for s in (-1, 1):
        for i in range(n):
            for f in range(max(1, int(h / 2.8))): y = -d / 2 + (i + .5) * d / n; p.box(s * (w / 2 + .01), y, .9 + f * 2.7, .1, .95, 1.3, 'lampW' if lit and R.random() < .3 else 'glass'); [p.box(s * (w / 2 + .05), y + q * .75, .9 + f * 2.7, .08, .45, 1.35, 'timber') for q in (-1, 1)]
    p.box(0, -d / 2 - .02, 0, 1.2, .1, 2.2, 'timber'); p.box(2.6, -d / 2 - .02, 1, 1, .1, 1.3, 'glass'); p.box(-2.6, -d / 2 - .02, 1, 1, .1, 1.3, 'glass')
    if chimney: p.box(w * .2, d * .3, h + z * .4, .8, .8, z * .8 + .6, 'brick')
    return p
def leafmat(name, c):
    if name in MATS: return
    m = bpy.data.materials.new(name); MATS[name] = m; t, N, L = nt(m); b = N['Principled BSDF']; m.diffuse_color = (*c, 1); m['kind'] = 'leaf'; m['rough'] = .7
    oi = N.new('ShaderNodeObjectInfo'); g = N.new('ShaderNodeNewGeometry'); r = N.new('ShaderNodeValToRGB'); ad = N.new('ShaderNodeMath'); L.new(g.outputs['Random Per Island'], ad.inputs[0]); L.new(oi.outputs['Random'], ad.inputs[1]); mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = .5; L.new(ad.outputs[0], mu.inputs[0]); L.new(mu.outputs[0], r.inputs[0]); r.color_ramp.elements[0].color = (*[x * .45 for x in c], 1); r.color_ramp.elements[1].color = (*[min(1, x * 1.7) for x in c], 1); r.color_ramp.elements[1].position = .85; L.new(r.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .62; tr = N.new('ShaderNodeBsdfTranslucent'); L.new(r.outputs[0], tr.inputs[0]); mx = N.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .3; L.new(b.outputs[0], mx.inputs[1]); L.new(tr.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], N['Material Output'].inputs[0])
def tree(kind='broad', seed=0, leaves=7000):
    r = random.Random(seed); p = Part(); mt = {'broad': 'leafA', 'cypress': 'leafC', 'pine': 'leafP', 'poplar': 'leafA', 'olive': 'leafO', 'bush': 'leafA', 'lavender': 'lav'}[kind]; blobs = []
    H = {'broad': 11, 'cypress': 14, 'pine': 13, 'poplar': 20, 'olive': 5.5, 'bush': 1.6, 'lavender': .7}[kind]
    if kind == 'broad': p.rod((0, 0, 0), (0, 0, H * .5), .3, 'bark', 7); blobs = [(r.gauss(0, 1.7), r.gauss(0, 1.7), H * r.uniform(.4, .86), r.uniform(1.1, 2.2), .8) for _ in range(17)]
    if kind == 'olive': p.rod((0, 0, 0), (.3, .1, 2), .28, 'bark', 7); blobs = [(r.gauss(0, 1.1), r.gauss(0, 1.1), H * r.uniform(.5, .85), r.uniform(.9, 1.4), .8) for _ in range(7)]
    if kind == 'pine': p.rod((0, 0, 0), (.5, .2, H * .82), .26, 'bark', 7); blobs = [(r.gauss(0, 2.5), r.gauss(0, 2.5), H * r.uniform(.84, .95), r.uniform(1.4, 2.3), .45) for _ in range(16)]
    if kind == 'cypress': blobs = [(0, 0, 1 + i * 1.25, 1.35 * math.sin(pi * (.16 + .8 * i / 10)) + .12, 1.1) for i in range(11)]
    if kind == 'poplar': p.rod((0, 0, 0), (0, 0, H * .7), .3, 'bark', 7); blobs = [(r.gauss(0, .4), r.gauss(0, .4), 3 + i * 1.7, 2.1 * math.sin(pi * (.2 + .74 * i / 10)) + .2, 1) for i in range(11)]
    if kind == 'bush': blobs = [(r.gauss(0, .5), r.gauss(0, .5), .6, .8, .75) for _ in range(4)]; leaves //= 6
    if kind == 'lavender': blobs = [(0, 0, .35, .55, .8)]; leaves = 260 * (1 if LEAF[0] == 1 else 1.6)
    for x, y, z, _, _ in blobs[:6] if kind in ('broad', 'pine', 'olive') else []: p.rod((0, 0, H * (.35 if kind != 'pine' else .7)), (x, y, z), .11, 'bark', 5)
    vs, fs = [], []; tot = sum(b[3] ** 2 for b in blobs); ls = {'cypress': .17, 'lavender': .11, 'bush': .13, 'olive': .13}.get(kind, .23)
    for x, y, z, R0, sz in blobs:
        for _ in range(int(leaves * LEAF[0] * R0 ** 2 / tot)):
            d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized() * R0 * r.uniform(.72, 1.06); c = Vector((x + d.x, y + d.y, z + d.z * sz)); nrm = (d.normalized() + Vector((r.gauss(0, .5), r.gauss(0, .5), r.gauss(0, .5) + .3))).normalized(); q = nrm.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(r.random() * 6.3, 3, 'Z'); s = ls * LEAF[1] * r.uniform(.6, 1.3); o = len(vs); vs += [c + q @ Vector(v) for v in ((-s, -s * .5, 0), (s * .2, -s * .7, .05), (s, 0, -.06), (s * .1, s * .7, .05), (-s * .8, s * .45, -.03))]; fs.append((o, o + 1, o + 2, o + 3, o + 4))
    p._add(vs, fs, mt); return p
def greenery():
    mat('bark', (.1, .07, .045), .95, var=.4, dirt=0); leafmat('leafA', (.05, .085, .018)); leafmat('leafC', (.018, .04, .014)); leafmat('leafP', (.03, .06, .017)); leafmat('leafO', (.1, .115, .06)); leafmat('lav', (.17, .09, .36)); leafmat('dry', (.24, .19, .07))
