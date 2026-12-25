import json,numpy as np,sys
from PIL import Image
def shade(h,c,s=1.0):
    gx=np.gradient(h,axis=1)/c;gz=np.gradient(h,axis=0)/c;l=np.array([-.55,.65,-.52]);l/=np.linalg.norm(l);n=1/np.sqrt(gx*gx+gz*gz+1);return np.clip((-gx*l[0]+l[1]-gz*l[2])*n,0.05,1)
if __name__=='__main__':
    m=json.load(open('grown.json'));z=np.fromfile('grown.f32','f4').reshape(m['nj'],m['ni']);s=shade(z,m['cell']);c=np.clip(z/260,0,1)
    rgb=np.stack([(120+120*c)*s*1.3,(75+110*c)*s*1.3,(50+90*c)*s*1.3],2)
    Image.fromarray(np.clip(rgb,0,255).astype('uint8')).resize((m['ni']*5,m['nj']*5)).crop((0,480,1075,1550)).save(sys.argv[1] if len(sys.argv)>1 else 'grown.png')
