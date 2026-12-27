# the people, the ratfolk and the beasts of the Underloft's trade (floating market, toll gate).   faces and hands get more of the picture and stay finer
import json,os,numpy as np
A=np.array;H=os.path.dirname(os.path.abspath(__file__));J=json.load(open(H+'/loft-joints.json')) if os.path.exists(H+'/loft-joints.json') else {}
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def care(n,face=2.2,hand=1.5,r=.125,at=(0,.055,.07),skip=()):   # room and keep per corner: 1 far from face and hands
    def go(parts):
        j=J[n];f=A(j['head'])+A(at)
        for p in parts:
            z=dict(np.load(p['hull']));V=z['V'];d=np.linalg.norm((V-f)*[1,.85,1],axis=1);k=1-ss(r*.75,r*1.35,d);h=np.zeros(len(V))
            for s in 'LR':h=np.maximum(h,1-ss(.07,.13,np.linalg.norm(V-A(j['hand.'+s])-(A(j['hand.'+s])-A(j['fore.'+s]))/3.4,axis=1)))
            z['room']=(1+(face-1)*k+(hand-1)*h*(1-k)).astype('f');np.savez(p['hull'],**z)
    return go
def fig(n,parts,tex=896,push=.014,k=40,**o):return dict(parts=[dict(f=f'loft-{a}',faces=f,room=r,h=h) for a,f,r,h in parts],tex=tex,push=push,k=k,cells=560,**{**({'after':care(n)} if n in J else {}),**o})
FIG=dict(
 seller=fig('seller',(('seller-skin',1500,1.25,.0045),('seller-robe',1050,.8,.0055),('seller-cape',1100,1,.0045),('seller-cage',560,.9,.0022),('seller-bits',110,1,.0024))),
 blades=fig('blades',(('blades-head',1250,1.2,.0042),('blades-arms',900,1,.0045),('blades-robe',900,.8,.0052),('blades-apron',560,1,.0042),('blades-sword',190,1.1,.0024))),
 cook=fig('cook',(('cook-head',1300,1.2,.004),('cook-arms',900,1,.0045),('cook-robe',1000,.85,.005),('cook-gear',820,1,.0032))),
 oils=fig('oils',(('oils-head',1700,1.15,.0042),('oils-robe',1300,.9,.005),('oils-sash',330,1,.0034),('oils-jar',360,1.2,.0026))),
 masks=fig('masks',(('masks-face',1300,1.15,.0042),('masks-robe',900,.8,.0052),('masks-cloak',1350,.8,.0045),('masks-gear',900,1.2,.003))),
 pusher=fig('pusher',(('pusher-skin',1250,1.2,.004),('pusher-legs',760,1,.0042),('pusher-robe',1000,.85,.0048),('pusher-belt',240,1,.003),('pusher-cape',900,1,.0044),('pusher-pole',90,.8,.0034),('spy',110,1.,.0032))),
 guard=fig('guard',(('guard-face',1450,1.1,.0045),('guard-arms',1150,.9,.0048),('guard-legs',800,.8,.0052),('guard-robe',800,.8,.0052),('guard-mail',700,1,.0052),('guard-gear',560,1,.0036),('guard-pole',330,.9,.0036),('bow',620,1.,.0034),('lamp',380,1.,.0032)),after=care('guard',face=2.,at=(0,.05,.10),r=.15)),
 taker=fig('taker',(('taker-face',1350,1.1,.0042),('taker-robe',1050,.85,.0045),('taker-limbs',1050,.85,.0046),('taker-gear',900,1.1,.0032)),after=care('taker',face=2.,at=(0,.05,.09),r=.14)),
 thing=dict(parts=[dict(f='loft-thing-'+a,faces=f,room=r,h=h) for a,f,r,h in(('head',2300,1.5,.0085),('arms1',2500,.9,.0085),('arms2',2500,.9,.0085),('grab',1500,1,.0085))],tex=1024,push=.03,cells=560),
 beasts=dict(parts=[dict(f='loft-'+a,faces=f,room=r,h=h) for a,f,r,h in(('eel-body',2300,1.15,.0036),('bird-body',1900,1.3,.0034),('moth',420,.9,.0052))],tex=1024,push=.012,k=36,cells=560))
