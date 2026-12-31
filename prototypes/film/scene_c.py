import bpy,math,sys,os,random,time
from mathutils import Vector
A=os.path.abspath('a')+'/'
args=sys.argv[1:]; W,H,SPP=int(args[0]),int(args[1]),int(args[2]); FR=[int(x) for x in args[3].split(',')] if ',' in args[3] or args[3].isdigit() else list(range(*[int(x) for x in args[3].split(':')])); OUT=args[4]; NF=int(args[5]) if len(args)>5 else 160
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; random.seed(4)
def cx(y):
    k=min(1,max(0,y/45)); k=k*k*(3-2*k); return k*(7*math.sin(y/31)+4*math.sin(y/17+1))
def ang(y): return math.atan2(cx(y+.5)-cx(y-.5),1)
def side(y,o):
    a=ang(y); return Vector((cx(y)+o*math.cos(a), y-o*math.sin(a)))
def mat(n): m=bpy.data.materials.new(n); m.use_nodes=True; return m,m.node_tree,m.node_tree.nodes['Principled BSDF']
def img(nt,p,data=False):
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(A+p,check_existing=True)
    if data: t.image.colorspace_settings.name='Non-Color'
    return t
def tex(name,base,scale,wet=False,tint=1):
    m,nt,b=mat(name); L=nt.links.new; co=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(scale,)*3; L(co.outputs['Object'],mp.inputs[0])
    d=img(nt,base+'_diff.jpg'); r=img(nt,base+'_rough.jpg',1); n=img(nt,base+'_nor.jpg',1)
    for t in(d,r,n): L(mp.outputs[0],t.inputs[0])
    hs=nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Value'].default_value=tint; L(d.outputs[0],hs.inputs['Color']); L(hs.outputs[0],b.inputs['Base Color'])
    nm=nt.nodes.new('ShaderNodeNormalMap'); nm.inputs[0].default_value=.8; L(n.outputs[0],nm.inputs[1]); L(nm.outputs[0],b.inputs['Normal'])
    if wet:
        no=nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=.32; no.inputs['Detail'].default_value=5; L(co.outputs['Object'],no.inputs['Vector'])
        cr=nt.nodes.new('ShaderNodeMapRange'); cr.inputs[1].default_value=.42; cr.inputs[2].default_value=.62; cr.inputs[3].default_value=.05; cr.inputs[4].default_value=.36; L(no.outputs[0],cr.inputs[0]); L(cr.outputs[0],b.inputs['Roughness'])
        ns=nt.nodes.new('ShaderNodeMapRange'); ns.inputs[1].default_value=.42; ns.inputs[2].default_value=.62; ns.inputs[3].default_value=.06; ns.inputs[4].default_value=.7; L(no.outputs[0],ns.inputs[0]); L(ns.outputs[0],nm.inputs[0])
        b.inputs['Specular IOR Level'].default_value=.6
    else: L(r.outputs[0],b.inputs['Roughness'])
    return m
def mesh(n,v,f,m,smooth=False):
    me=bpy.data.meshes.new(n); me.from_pydata(v,[],f); me.materials.append(m); o=bpy.data.objects.new(n,me); S.collection.objects.link(o)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def sweep(n,prof,m,y0=-12,y1=330,st=1.0,smooth=True):
    v=[];f=[];k=len(prof);N=int((y1-y0)/st)
    for i in range(N):
        y=y0+i*st
        for o,z in prof: p=side(y,o); v.append((p.x,p.y,z))
        if i:
            for j in range(k-1): a=(i-1)*k+j; f.append((a,a+1,a+k+1,a+k))
    return mesh(n,v,f,m,smooth)
def box(n,c,s,m,rz=0,bev=.02):
    bpy.ops.mesh.primitive_cube_add(size=1,location=c,rotation=(0,0,rz)); o=bpy.context.object; o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(m)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=2
    return o
def emis(n,col,st,p=None):
    m,nt,b=mat(n); b.inputs['Base Color'].default_value=(0.01,.01,.01,1); b.inputs['Roughness'].default_value=.25
    if p: t=img(nt,p); nt.links.new(t.outputs[0],b.inputs['Emission Color'])
    else: b.inputs['Emission Color'].default_value=(*col,1)
    b.inputs['Emission Strength'].default_value=st; return m
road=tex('road','asphalt_02',.28,True,.42); sand=tex('sand','aerial_sand',.09,False,.8)
def paint(n,c,e):
    m,nt,b=mat(n); b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=.35; b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=e; return m
yel=paint('yel',(.97,.64,.016),.55); whi=paint('whi',(.8,.8,.78),.06)
steel,_,b=mat('steel'); b.inputs['Base Color'].default_value=(.5,.52,.54,1); b.inputs['Metallic'].default_value=1; b.inputs['Roughness'].default_value=.38
blk,_,b=mat('blk'); b.inputs['Base Color'].default_value=(.012,.012,.013,1); b.inputs['Metallic'].default_value=.6; b.inputs['Roughness'].default_value=.3
sweep('road',[(-5.2+i*.4,0.0) for i in range(27)],road,smooth=False)
for o in(-4.55,4.55): sweep('edge',[(o-.08,.006),(o+.08,.006)],whi)
y=2.0
while y<172:
    v=[];f=[]
    for i in range(6):
        for o in(-.13,.13): p=side(y+i*.5,o); v.append((p.x,p.y,.008))
        if i: f.append((2*i-2,2*i-1,2*i+1,2*i))
    mesh('d',v,f,yel); y+=5.2
# أرض رملية بكثبان خفيفة
v=[];f=[];nx,ny=150,170
for j in range(ny):
    Y=-14+j*2.6
    for i in range(nx):
        u=(i/(nx-1)-.5)*2; X=cx(min(Y,320))+math.copysign(abs(u)**1.7,u)*170; d=abs(X-cx(min(Y,320))); k=min(1,max(0,(d-7)/60)); k=k*k*(3-2*k)
        z=-.05+k*(5.5+4*math.sin(X*.05+Y*.021)+2.6*math.sin(Y*.047-X*.02))+min(1,max(0,(d-6)/4))*.12*math.sin(X*1.1+Y*.7); v.append((X,Y,z))
for j in range(ny-1):
    for i in range(nx-1): a=j*nx+i; f.append((a,a+1,a+nx+1,a+nx))
mesh('sand',v,f,sand,True)
# سياج معدني
prof=[(0,.42),(.05,.47),(.05,.52),(-.03,.58),(-.03,.62),(.05,.68),(.05,.73),(0,.78)]
for s in(-1,1):
    sweep('rail',[(s*5.75+(o*-s),z) for o,z in prof],steel,st=.8)
    y=-8
    while y<230: p=side(y,s*5.9); box('p',(p.x,p.y,.38),(.1,.14,.8),steel,-ang(y),0); y+=4
# أعمدة إنارة
lamp=emis('lamp',(1,.66,.34),170)
for i,y in enumerate(range(12,250,26)):
    s=1 if i%2 else -1; p=side(y,s*6.7); a=-ang(y)
    bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=.11,radius2=.055,depth=9,location=(p.x,p.y,4.5)); bpy.context.object.data.materials.append(blk)
    q=side(y,s*5.6); box('arm',((p.x+q.x)/2,(p.y+q.y)/2,8.95),(2.3,.07,.07),blk,a); q=side(y,s*4.9); box('head',(q.x,q.y,8.95),(.9,.26,.09),blk,a); box('led',(q.x,q.y,8.89),(.75,.18,.02),lamp,a,0)
# لوحات الطريق
BY=[21,43,66,89,113,137]
for i,y in enumerate(BY):
    s=1 if i%2==0 else -1; o=s*4.35; p=side(y,o); a=-ang(y)-s*.30; w,h,z0=4.7,7.05,2.5
    box('fr',(p.x,p.y,z0+h/2),(w+.26,.32,h+.26),blk,a,.05)
    st={0:.95,1:1.9,2:.8,3:1.4,4:.95,5:1}[i]
    Yl=(.982,.672,.018); m=emis('bd%d'%i,{2:(.9,.88,.8),5:(.012,.012,.012)}.get(i,Yl),st,'b%ds.png'%(i+1) if i in(1,3) else None); bpy.ops.mesh.primitive_plane_add(size=1,rotation=(math.pi/2,0,a)); q=bpy.context.object; q.scale=(w,h,1); q.location=(p.x+math.sin(a)*.17,p.y-math.cos(a)*.17,z0+h/2); q.data.materials.append(m)
    q=side(y+.35,s*6.25); box('leg',(q.x,q.y,(z0+h)/2),(.34,.34,z0+h),blk,-ang(y))
# بوابة الوصول
GY=166; a=-ang(GY); y2=emis('gy',(.97,.66,.018),1.05)
for s in(-1,1): p=side(GY,s*5.0); box('gp',(p.x,p.y,3.6),(.5,.5,7.2),y2,a,.04)
p=side(GY,0); box('gt',(p.x,p.y,7.5),(10.5,.5,2.3),blk,a,.05)
bpy.ops.mesh.primitive_plane_add(size=1,rotation=(math.pi/2,0,a)); q=bpy.context.object; q.scale=(10.2,2.14,1); q.location=(p.x+math.sin(a)*.27,p.y-math.cos(a)*.27,7.5); q.data.materials.append(emis('gs',(.982,.672,.018),1.05))
# نخيل
bark,_,b=mat('bark'); b.inputs['Base Color'].default_value=(.09,.06,.04,1); b.inputs['Roughness'].default_value=.95
leaf,_,b=mat('leaf'); b.inputs['Base Color'].default_value=(.055,.085,.03,1); b.inputs['Roughness'].default_value=.55
def palm():
    V=[];F=[]
    for k in range(64):
        az=k*2.399; el=1.25-1.75*(k/64)**.85; Ln=3.3+random.random()*.7; P=Vector((0,0,7.6)); d=el; prev=[]
        n=34
        for i in range(n):
            t=i/n; dr=Vector((math.cos(az)*math.cos(d),math.sin(az)*math.cos(d),math.sin(d))); P=P+dr*Ln/n; d-=.045+.03*t
            if i<4: continue
            sd=Vector((-math.sin(az),math.cos(az),0)); up=sd.cross(dr); l=(.62*math.sin(math.pi*min(1,t*.92+.1))+.08)
            for q in(-1,1):
                e=P+(sd*q*.8+dr*.75-up*.28*0+Vector((0,0,-.22)))*l; w=dr*.034; b0=len(V); V+= [tuple(P-w),tuple(P+w),tuple(e)]; F.append((b0,b0+1,b0+2))
            w=.02; b0=len(V); V+=[tuple(P-sd*w),tuple(P+sd*w),tuple(P-dr*Ln/n+sd*w),tuple(P-dr*Ln/n-sd*w)]; F.append((b0,b0+1,b0+2,b0+3))
    o=mesh('palm',V,F,leaf); TV=[];TF=[]
    for i in range(60):
        z=i*7.7/59; r=.21+(.05 if i%2 else 0)+max(0,.12-z*.1)
        for j in range(14): TV.append((r*math.cos(j*.4488+i*.3),r*math.sin(j*.4488+i*.3),z))
        if i:
            for j in range(14): a_=(i-1)*14; TF.append((a_+j,a_+(j+1)%14,a_+14+(j+1)%14,a_+14+j))
    t=mesh('trunk',TV,TF,bark); return o,t
PL=[palm() for _ in range(2)]
for o,t in PL: o.location.y=t.location.y=-500
for i in range(46):
    y=8+i*5.4; s=1 if i%2 else -1; o=s*(10.5+random.random()*16); p=side(y,o); sc=.8+random.random()*.5; r=random.random()*6
    for src in PL[i%2]:
        c=src.copy(); c.location=(p.x,p.y,(-.2 if abs(o)<16 else .3)); c.scale=(sc,)*3; c.rotation_euler=(random.uniform(-.06,.06),random.uniform(-.06,.06),r); S.collection.objects.link(c)
# السماء
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']; e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(A+os.environ.get('SKY','sky2.hdr')); mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value=(0,0,math.radians(float(os.environ.get('ROT','0')))); nt.links.new(tc.outputs[0],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=float(os.environ.get('SK','0.35'))
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera=cam; cam.data.sensor_fit='VERTICAL'; cam.data.sensor_height=24; cam.data.lens=25 if H>W else 24; cam.data.clip_end=2000
def sm(a,b,v): v=min(1,max(0,(v-a)/(b-a))); return v*v*(3-2*v)
def wt(b,y): d=b-y; return sm(25,18.5,d)*sm(8.5,12.2,d) if 0<d<30 else 0
Y0,Y1=-7,GY-13.5
_st=[];_y=Y0
while _y<Y1: _st.append(_y); _y+=.05/(1+1.5*max(wt(b,_y) for b in BY))
def shot(f):
    y=_st[round(f/(NF-1)*(len(_st)-1))]; t=(y-Y0)/(Y1-Y0); p=side(y,0); q=side(y+13,0); base=math.atan2(q.x-p.x,q.y-p.y); g=sm(.86,.97,t)
    G=side(GY,0); base+=(math.atan2(G.x-p.x,G.y-p.y)-base)*g
    yaw=base; W=0
    for i,b in enumerate(BY):
        c=side(b,(1 if i%2==0 else -1)*4.35); w=wt(b,y); yaw+=(math.atan2(c.x-p.x,c.y-p.y)-base)*w*.94; W=max(W,w)
    z=1.6+.2*math.sin(t*9); cam.location=(p.x,p.y,z); pitch=.115+W*.075+g*.115
    cam.rotation_euler=(math.pi/2+pitch,0,-yaw)
BD=[o for o in bpy.data.objects if o.data and getattr(o.data,'materials',None) and o.data.materials and o.data.materials[0] and (o.data.materials[0].name.startswith('bd') or o.data.materials[0].name=='gs')]
if OUT=='cams':
    import json; J=[]; S.render.resolution_x=W; S.render.resolution_y=H
    for f in range(NF):
        shot(f); bpy.context.view_layer.update(); m=cam.matrix_world; q=m.to_quaternion(); p=m.translation
        P=cam.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(),x=W,y=H)
        J.append([round(v,4) for v in p]+[round(v,6) for v in q]+[round(v,4) for v in(P[0][0],P[1][1],P[0][2],P[1][2])])
    json.dump(J,open('cams.json','w'),separators=(',',':')); print(J[0],J[17*2],J[100],J[-1]); sys.exit()
if OUT=='check':
    from bpy_extras.object_utils import world_to_camera_view as wv
    S.render.resolution_x=W; S.render.resolution_y=H; R={}
    for f in range(NF):
        shot(f); bpy.context.view_layer.update()
        for o in BD:
            P=[wv(S,cam,o.matrix_world@v.co) for v in o.data.vertices]; xs=[p.x for p in P]; ys=[p.y for p in P]
            if min(p.z for p in P)>0 and min(xs)>=.015 and max(xs)<=.985 and min(ys)>=0 and max(ys)<=.93: R.setdefault(o.data.materials[0].name,[]).append((f,round(max(xs)-min(xs),2)))
    import json; J=[]
    for f in range(NF):
        shot(f); bpy.context.view_layer.update(); row={}
        for o in BD:
            P=[wv(S,cam,o.matrix_world@v.co) for v in o.data.vertices]
            if min(p.z for p in P)>.4 and max(p.x for p in P)>-.05 and min(p.x for p in P)<1.05: row[o.data.materials[0].name]=[round(v,4) for i in(2,3,1,0) for v in(P[i].x,1-P[i].y)]+[round(sum(p.z for p in P)/4,1)]
        J.append(row)
    json.dump(J,open('corners.json','w'),separators=(',',':'))
    for k in sorted(R): v=[t for t in R[k] if t[1]>.3]; print('SEEN',k,'big full frames',len(v),v[:1],v[-1:],'max',max(R[k],key=lambda t:t[1]))
    sys.exit()
S.render.engine='CYCLES'; c=S.cycles; c.device='CPU'; c.samples=SPP; c.use_adaptive_sampling=True; c.adaptive_threshold=.04; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=5; c.diffuse_bounces=2; c.glossy_bounces=3; c.sample_clamp_indirect=4; c.caustics_reflective=False; c.caustics_refractive=False
S.render.use_persistent_data=True; S.render.resolution_x=W; S.render.resolution_y=H; S.view_settings.view_transform='Khronos PBR Neutral'; S.view_settings.exposure=float(os.environ.get('EX','0')); S.render.image_settings.file_format='PNG'
os.makedirs(OUT,exist_ok=True)
for f in FR:
    fn=os.path.abspath(f'{OUT}/{f:04d}.png')
    if os.path.exists(fn): continue
    shot(f); S.render.filepath=fn; t0=time.time(); bpy.ops.render.render(write_still=True); print('FRAME',f,round(time.time()-t0,1),flush=True)
