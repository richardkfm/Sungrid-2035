import json, os
out = os.path.join(os.environ.get('OUT', os.path.join(HERE, 'out')), ''); os.makedirs(out, exist_ok=True); D = bpy.context.evaluated_depsgraph_get(); D.update()
LINKS = [('hq', [(0, .5), (0, 9)]), ('works', [(-13.5, -10), (-28, -10)]), ('hydrogen', [(13.5, -10), (27.5, -10)]), ('solar', [(-13.5, -4), (-24, -4), (-24, 20), (-31, 26)]), ('battery', [(13.5, -4), (26, -4), (26, 22), (32, 26)]), ('hydrogen-gasplant', [(68.5, -6), (76, 4), (82, 11)]), ('gasplant-laser3', [(89, 9), (85.5, -22)]), ('battery-gasplant', [(66.5, 34), (77.5, 31)]), ('laser1', [(-9, -20.5), (-20, -31)]), ('laser2', [(9, -20.5), (24, -31)])]
skip = ('ground', 'haze', 'smoke', 'Cube', 'Plane', 'ducts', 'fx', 'flare', 'far'); groups = {}; names = {}
for o in S.objects:
    if o.type != 'MESH' or o.data.name.startswith(skip) or o.name.startswith(skip): continue
    groups.setdefault(o.data.name, []).append(o)
ex = bpy.data.scenes.new('ex'); layout = {'items': [], 'links': LINKS, 'fossil': [*FOS, H(*FOS)], 'road': road_pts, 'mats': {k: [*[round(c, 4) for c in m.diffuse_color[:3]], m.get('kind', ''), round(m.get('rough', .6), 2), round(m.get('metal', 0), 2), m.get('emit', 0)] for k, m in MATS.items()}}; ex.collection
def put(me, name):
    o = bpy.data.objects.new(name, me); ex.collection.objects.link(o)
    if me.get('bevel', 0) >= .03 and len(me.polygons) < 14000: b_ = o.modifiers.new('b', 'BEVEL'); b_.width = me['bevel'] * 1.3; b_.segments = 1; b_.limit_method = 'ANGLE'; b_.angle_limit = .7
for i, (k, os_) in enumerate(groups.items()): put(os_[0].data, f'm{i}'); layout['items'].append({'m': f'm{i}', 'k': k.split('.')[0], 'at': [[round(v, 3) for v in (*o.location, *o.rotation_euler, o.scale[0])] for o in os_]})
bpy.context.window.scene = ex
bpy.ops.export_scene.gltf(filepath=out + which + '_raw.glb', export_format='GLB', use_active_scene=True, export_apply=True, export_yup=True, export_texcoords=False, export_tangents=False, export_animations=False, export_materials='EXPORT', export_image_format='NONE', export_vertex_color='NONE')
hn = 200; hx = np.linspace(-330, 330, hn); hy = np.linspace(-150, 460, hn); layout['height'] = [round(float(np.float32(H(x, y))), 2) for y in hy for x in hx]; json.dump(layout, open(out + which + '.json', 'w'), separators=(',', ':'))
bpy.context.window.scene = S
for o in S.objects:
    if o.type == 'MESH' and not o.name.startswith('ground'): o.hide_render = True
em = N_ = g.node_tree; e = em.nodes.new('ShaderNodeEmission'); em.links.new(col, e.inputs[0]); em.links.new(e.outputs[0], em.nodes['Material Output'].inputs[0]); cd.type = 'ORTHO'; cd.ortho_scale = 660; co.location = (0, 155, 400); co.rotation_euler = (0, 0, 0); S.world.node_tree.nodes['Background'].inputs[1].default_value = 0
S.render.engine = 'CYCLES'; S.cycles.samples = 4; S.cycles.use_denoising = False; S.render.resolution_x = 3072; S.render.resolution_y = 2839; S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'; S.view_settings.exposure = 0; S.render.image_settings.file_format = 'JPEG'; S.render.image_settings.quality = 88; S.render.filepath = out + which + '.jpg'; bpy.ops.render.render(write_still=True)
