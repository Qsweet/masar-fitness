import sys,glob,os,numpy as np
from PIL import Image,ImageFilter
src,dst=sys.argv[1:3]; os.makedirs(dst,exist_ok=True)
for p in sorted(glob.glob(src+'/*.png')):
    o=dst+'/'+os.path.basename(p)[:-4]+'.png'
    if os.path.exists(o): continue
    im=Image.open(p).convert('RGB'); a=np.asarray(im,np.float32)/255; h,w=a.shape[:2]
    b=np.clip(a-.62,0,1)*1.6; B=Image.fromarray((np.clip(b,0,1)*255).astype('uint8')); g=0
    for k,m in((.012,.45),(.04,.4),(.11,.35)): g=g+np.asarray(B.filter(ImageFilter.GaussianBlur(k*h)),np.float32)/255*m
    a=1-(1-np.clip(a,0,1))*(1-np.clip(g,0,1)); a=np.clip((a-.012)*1.03,0,1)**1.04
    y,x=np.mgrid[0:h,0:w]; v=1-.38*np.clip((((x/w-.5)*1.1)**2+((y/h-.5)*1.05)**2)*2.1,0,1); a*=v[...,None]
    n=np.random.default_rng(int(os.path.basename(p)[:4])).normal(0,.008,(h,w,1)); Image.fromarray((np.clip(a+n,0,1)*255).astype('uint8')).save(o)
