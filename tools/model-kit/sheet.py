import bpy,os,sys,time;HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,HERE);OUT=os.environ.get('OUT',os.path.join(HERE,'out'));os.makedirs(OUT,exist_ok=True)
from kit import *
bpy.ops.wm.read_factory_settings(use_empty=True);palette();greenery()
items=[(hq,0,0),(works,58,0),(battery,108,0),(switchyard,0,-50),(hydrogen,50,-50),(gasplant,105,-48),(rig,160,-40),(solar,155,10)]
for f,x,y in items: place(f().mesh(f.__name__),x,y)
for i,f in enumerate((tank,ifv,truck,laser,drone,pumpjack)): place(f().mesh(f.__name__,.02),-10+i*12,-78,1 if f is drone else 0,.6)
for i,k in enumerate(('broad','cypress','pine','poplar','olive')): place(tree(k,i).mesh(k,0),70+i*14,-82)
place(house().mesh('h'),146,-85,0,.4)
bpy.ops.mesh.primitive_plane_add(size=900);bpy.context.object.data.materials.append(MATS['gravel'])
s=bpy.context.scene;w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;N=w.node_tree.nodes;k=N.new('ShaderNodeTexSky');k.sky_type='MULTIPLE_SCATTERING';k.sun_elevation=.5;k.sun_rotation=2.4;w.node_tree.links.new(k.outputs[0],N['Background'].inputs[0]);N['Background'].inputs[1].default_value=.12
c=bpy.data.cameras.new('c');o=bpy.data.objects.new('c',c);s.collection.objects.link(o);s.camera=o;c.lens=42;o.location=(76,-235,150);o.rotation_euler=(Vector((76,-36,0))-o.location).to_track_quat('-Z','Y').to_euler();c.clip_end=5000
s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.use_denoising=True;s.render.resolution_x=2000;s.render.resolution_y=1100;s.view_settings.view_transform='AgX';s.render.image_settings.file_format='JPEG';s.render.filepath=os.path.join(OUT,'sheet.jpg');t=time.time();bpy.ops.render.render(write_still=True);print('sec',time.time()-t)
