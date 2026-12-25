# the shared sheet of leaves, blades and bark: 2048 x 1024, drawn at three times the size and brought down
import os;MAP=os.path.dirname(os.path.abspath(__file__))+'/../../'
import numpy as np,math
from PIL import Image,ImageDraw,ImageFilter
R=np.random.default_rng(8);K=3
def cell(w,h):return Image.new('RGBA',(w*K,h*K),(0,0,0,0))
def shade(c,f):return tuple(int(max(0,min(255,v*f))) for v in c)
def leaf(img,x,y,a,l,w,col,kind='oval',f=1.):
    """one leaf from its stalk at x,y, pointing along a; a light half, a darker half and a rib"""
    d=ImageDraw.Draw(img);c,s=math.cos(a),math.sin(a);n=9;L=[];Q=[]
    for i in range(n+1):
        t=i/n
        if kind=='oval':v=math.sin(math.pi*t**.85)*(1-.25*t)
        elif kind=='lance':v=math.sin(math.pi*t**.7)**1.1*(1-.35*t)
        elif kind=='oak':v=math.sin(math.pi*t**.8)*(1-.15*t)*(1+.28*math.sin(t*22))
        elif kind=='fan':v=(t**1.4)*(1 if t<.93 else .8)
        L.append((x+c*l*t-s*w*v,y+s*l*t+c*w*v));Q.append((x+c*l*t+s*w*v,y+s*l*t-c*w*v))
    mid=[(x+c*l*i/n,y+s*l*i/n) for i in range(n+1)]
    up=-c>0
    d.polygon(L+mid[::-1],fill=shade(col,f*(1.12))+(255,));d.polygon(Q+mid[::-1],fill=shade(col,f*.86)+(255,));d.line(mid,fill=shade(col,f*1.32)+(255,),width=max(1,int(K*.8)))
def stem(img,p,w,col):
    d=ImageDraw.Draw(img)
    for i in range(len(p)-1):d.line([p[i],p[i+1]],fill=col+(255,),width=max(1,int(w*K*(1-i/len(p)*.7))))
def cluster(w,h,n,cols,kind,ln,wd,round_=.92,twigs=9,bark=(70,52,38)):
    im=cell(w,h);W,H=w*K,h*K;cx,cy=W/2,H/2
    for k in range(twigs):
        a=R.uniform(0,2*math.pi);r=R.uniform(.5,.85);stem(im,[(cx+math.cos(a)*W*.5*r*t+R.normal()*K*2,cy+math.sin(a)*H*.5*r*t+R.normal()*K*2) for t in np.linspace(0,1,6)],3,bark)
    P=[]
    for i in range(n):
        a=R.uniform(0,2*math.pi);r=round_*math.sqrt(R.random());P.append((a,r,i/n))
    for a,r,d in P:
        x,y=cx+math.cos(a)*W*.5*(r-.12),cy+math.sin(a)*H*.5*(r-.12);l=ln*K*R.uniform(.75,1.2)*(1-.2*r);b=a+R.normal()*.75
        x=min(max(x,l*.6),W-l*.6);y=min(max(y,l*.6),H-l*.6)
        leaf(im,x-math.cos(b)*l*.5,y-math.sin(b)*l*.5,b,l,wd*K*R.uniform(.8,1.15),cols[R.integers(len(cols))],kind,(.45+.62*d)*(1.08-.22*(y/H)))
    return im
def fir(w,h):
    """a bough seen from above: a stalk, side twigs with gaps between them, needles all round each"""
    im=cell(w,h);W,H=w*K,h*K;d=ImageDraw.Draw(im)
    for lay in range(2):
        f=.6 if lay==0 else 1
        for k in range(15):
            t=k/14;y=H*(.96-.86*t)
            for sg in(-1,1):
                l=W*.47*(1-t)**.62*R.uniform(.8,1.06)*(.62+.38*min(1,t*5))+K*8;a=-math.pi/2+sg*(1.0-.38*t)+R.normal()*.05;x0=W/2;n=int(l/(K*2.4))+3;yy0=y+(0 if lay else K*9)
                pts=[(x0+math.cos(a)*l*u,yy0+math.sin(a)*l*u*.86+(l*.10*u*u)) for u in np.linspace(0,1,n)]
                d.line(pts,fill=shade((96,74,50),f)+(255,),width=int(K*1.6))
                for i,(x,yy) in enumerate(pts):
                    u=i/n;nl=K*(17-8*u)*R.uniform(.75,1.15)
                    for q in(-1,1):
                        b=a+q*R.uniform(.5,1.0);g=f*R.uniform(.7,1.25)*(.8+.4*u);col=shade((72,112,66) if R.random()<.65 else (98,138,82),g);d.line([(x,yy),(x+math.cos(b)*nl,yy+math.sin(b)*nl)],fill=col+(255,),width=int(K*2.3))
    d.line([(W/2,H),(W/2,H*.05)],fill=(92,70,48,255),width=K*3);return im
def feather(w,h):
    """bald cypress: soft flat sprays, each a stalk with close rows of tiny leaves"""
    im=cell(w,h);W,H=w*K,h*K;d=ImageDraw.Draw(im)
    for k in range(150):
        a=R.uniform(0,2*math.pi);r=.66*math.sqrt(R.random());x,y=W/2+math.cos(a)*W*.5*r,H/2+math.sin(a)*H*.5*r;b=a+R.normal()*.5;l=W*R.uniform(.13,.2);f=.5+.62*k/150
        n=17;bend=R.normal()*.4
        for i in range(n):
            t=i/n;px,py=x+math.cos(b+bend*t)*l*t,y+math.sin(b+bend*t)*l*t+l*.16*t*t;nl=K*13*math.sin(math.pi*min(1,t*.9+.12))
            for q in(-1,1):
                c=b+bend*t+q*1.05;col=shade([(96,120,62),(116,138,70),(82,104,60)][R.integers(3)],f*R.uniform(.85,1.2));d.line([(px,py),(px+math.cos(c)*nl,py+math.sin(c)*nl)],fill=col+(255,),width=int(K*2.6))
    return im
def strands(w,h,cols,n=34):
    im=cell(w,h);W,H=w*K,h*K;d=ImageDraw.Draw(im)
    for k in range(n):
        x=W*(.12+.76*(k+R.random())/n);L=H*R.uniform(.45,.99)*(1-.35*abs(x/W-.5)*2);p=[(x+math.sin(i*.5+k)*K*3*(i/20)+R.normal()*K*.7,L*i/20) for i in range(21)];f=R.uniform(.55,1.15);c=cols[R.integers(len(cols))]
        for i in range(20):
            wd=K*(4.2-2.9*i/20);d.line([p[i],p[i+1]],fill=shade(c,f*(.75+.4*i/20))+(255,),width=int(max(K,wd)))
            for q in range(2):
                a=math.pi/2+R.normal()*.9;l=K*R.uniform(4,11);d.line([p[i],(p[i][0]+math.cos(a)*l,p[i][1]+math.sin(a)*l)],fill=shade(c,f*R.uniform(.8,1.3))+(255,),width=K)
    return im
def blades(w,h,n,cols,top=.98,wd=5,lean=.28,heads=0,low=.35):
    im=cell(w,h);W,H=w*K,h*K;d=ImageDraw.Draw(im)
    for k in range(n):
        x=W*(.5+(R.random()-.5)*.62);L=H*R.uniform(low,top);a=(x/W-.5)*1.1*lean*2+R.normal()*lean*.55;f=.5+.65*k/n;c=cols[R.integers(len(cols))];N=12;P=[];cur=R.normal()*.35
        for i in range(N+1):
            t=i/N;P.append((min(W-4,max(4,x+(a*t+cur*t*t*abs(a+.05))*L)),H-L*t*(1-.10*abs(a)*t)))
        for i in range(N):
            q=wd*K*(1-i/N)**.6*.5+K*.4;p0,p1=P[i],P[i+1];d.polygon([(p0[0]-q,p0[1]),(p0[0]+q,p0[1]),(p1[0]+q*.85,p1[1]),(p1[0]-q*.85,p1[1])],fill=shade(c,f*(.55+.6*i/N))+(255,));
        if False:pass
    for k in range(heads):
        x=W*(.5+(R.random()-.5)*.55);L=H*R.uniform(.72,.95);a=(x/W-.5)*.35+R.normal()*.05;e=(x+a*L,H-L);d.line([(x,H),e],fill=(118,122,66,255),width=int(K*2.4));u=math.atan2(e[1]-H,e[0]-x);cx,cy=e;hl=K*46;
        for s in np.linspace(0,1,40):
            px,py=cx-math.cos(u)*hl*s-math.cos(u)*K*12,cy-math.sin(u)*hl*s-math.sin(u)*K*12;r=K*5.6*min(1,math.sin(math.pi*(.06+.88*s))*2.2);d.ellipse((px-r,py-r,px+r,py+r),fill=(98,60,32,255));d.ellipse((px-r*.7,py-r*.6,px-r*.05,py+r*.2),fill=(140,90,50,255))
        d.line([(cx-math.cos(u)*K*12,cy-math.sin(u)*K*12),e],fill=(150,130,80,255),width=K*2)
    return im
def flowers(w,h):
    im=blades(w,h,70,[(104,134,62),(122,150,70),(88,118,58)],.8,3.2,.34);W,H=w*K,h*K;d=ImageDraw.Draw(im)
    for k in range(44):
        x=W*R.uniform(.12,.88);y=H*R.uniform(.12,.62);c=[(240,236,222),(238,206,96),(170,128,206),(226,120,140),(244,240,230)][R.integers(5)];r=K*R.uniform(4.5,8);d.line([(x,y),(W/2+(x-W/2)*.6,H*.98)],fill=(96,124,60,255),width=K)
        for q in range(6):
            a=q*math.pi/3+k;px,py=x+math.cos(a)*r*.75,y+math.sin(a)*r*.6;d.ellipse((px-r*.55,py-r*.45,px+r*.55,py+r*.45),fill=shade(c,R.uniform(.82,1.06))+(255,))
        d.ellipse((x-r*.35,y-r*.3,x+r*.35,y+r*.3),fill=(214,164,54,255))
    return im
def pad(w,h):
    im=cell(w,h);W=w*K;d=ImageDraw.Draw(im);c=W/2;r=W*.47;pts=[(c+math.cos(a)*r*(1+.02*math.sin(a*9)),c+math.sin(a)*r*(1+.02*math.sin(a*7))) for a in np.linspace(.17,2*math.pi-.17,70)]+[(c*1.04,c)];d.polygon(pts,fill=(78,116,54,255))
    for a in np.linspace(.3,2*math.pi-.3,15):d.line([(c,c),(c+math.cos(a)*r*.93,c+math.sin(a)*r*.93)],fill=(112,150,74,255),width=K*2)
    d.line(pts[:-1],fill=(120,98,58,255),width=K*3)
    for k in range(90):
        a,q=R.uniform(.2,6.1),r*math.sqrt(R.random())*.95;x,y=c+math.cos(a)*q,c+math.sin(a)*q;e=K*R.uniform(1,4);d.ellipse((x-e,y-e*.7,x+e,y+e*.7),fill=shade((86,124,58),R.uniform(.92,1.12))+(255,))
    return im
def fern(w,h):
    im=cell(w,h);W,H=w*K,h*K
    for fr in range(9):
        a=-math.pi/2+(fr-4)*.32+R.normal()*.06;L=H*(.93-.06*abs(fr-4));x,y=W/2,H*.98;n=20;bend=(fr-4)*.12;f=.62+.4*R.random();p=[]
        for i in range(n+1):
            t=i/n;p.append((x+math.cos(a+bend*t)*L*t,y+math.sin(a+bend*t)*L*t+L*.12*t*t*abs(fr-4)/4))
        stem(im,p,2.4,(86,92,48))
        for i in range(2,n):
            t=i/n;l=W*.115*math.sin(math.pi*min(1,t*.86+.1))**.8
            for q in(-1,1):leaf(im,*p[i],a+bend*t+q*1.05,l,K*4.2,[(86,124,60),(104,142,68)][R.integers(2)],'lance',f*(.8+.4*t))
    return im
def bark(w,h):
    im=Image.new('RGBA',(w*K,h*K),(104,92,80,255));d=ImageDraw.Draw(im);W,H=w*K,h*K
    for k in range(1500):
        x,y=R.uniform(-10,W),R.uniform(-60,H);l=R.uniform(20,150)*K/2;f=R.uniform(.55,1.35);p=[(x+math.sin(i*.8+k)*K*2,y+l*i/8) for i in range(9)];d.line(p,fill=shade((112,98,84),f)+(255,),width=int(K*R.uniform(1,4)))
    return im.filter(ImageFilter.GaussianBlur(K*.5))
oak=[(96,128,56),(112,142,62),(84,116,54),(132,152,70)]
S=Image.new('RGBA',(2048,1024),(0,0,0,0))
def put(im,x,y,w,h):
    im=im.resize((w,h),Image.LANCZOS);a=np.array(im).astype(float);al=a[...,3:]/255;rgb=a[...,:3]
    # colour carried out past the leaf's edge so no dark rim shows when it is drawn small
    acc=rgb*al;wt=al.copy();
    for s in(1,2,4,8,16,32):
        A=np.array(Image.fromarray(np.clip(wt[...,0]*255,0,255).astype('u1')).filter(ImageFilter.GaussianBlur(s))).astype(float)/255;C=np.stack([np.array(Image.fromarray(np.clip(acc[...,q],0,255).astype('u1')).filter(ImageFilter.GaussianBlur(s))).astype(float) for q in range(3)],2);m=(wt[...,0]<.02)&(A>.012);acc[m]=C[m]/A[m][:,None];wt[m]=1
    out=np.where(al>.02,rgb,acc);S.paste(Image.fromarray(np.concatenate([np.clip(out,0,255),a[...,3:]],2).astype('u1'),'RGBA'),(x,y))
put(fir(512,512),0,0,512,512)
put(cluster(512,512,330,oak,'oak',46,15),512,0,512,512)
put(feather(512,512),1024,0,512,512)
put(cluster(512,512,300,[(176,176,182),(200,200,204),(150,150,160)],'lance',52,9,bark=(120,116,120)),1536,0,512,512)
put(strands(256,512,[(128,140,98),(108,122,84),(150,156,112)]),0,512,256,512)
put(blades(256,512,46,[(120,134,62),(98,116,54),(146,146,76),(168,150,88)],.93,6,.16,heads=7),256,512,256,512)
put(blades(512,256,190,[(150,164,86),(128,146,74),(172,176,104),(108,128,66)],.97,3.4,.42,low=.3),512,512,512,256)
put(flowers(512,256),512,768,512,256)
put(cluster(256,256,150,[(196,190,96),(210,204,110),(176,180,92)],'fan',34,15,bark=(110,90,60)),1024,512,256,256)
put(fern(256,256),1280,512,256,256)
put(pad(256,256),1024,768,256,256)
put(cluster(256,256,120,[(128,168,150),(148,190,172),(110,150,140)],'oval',30,10,bark=(90,86,80)),1280,768,256,256)
put(bark(512,512),1536,512,512,512)
S.save('woods.png');S.save(MAP+'images/woods-1.webp',quality=78,alpha_quality=85,method=6,exact=True)
bg=Image.new('RGBA',S.size,(60,60,70,255));bg.alpha_composite(S);bg.convert('RGB').save('woods.jpg',quality=88)
import os;print(os.path.getsize(MAP+'images/woods-1.webp'))
