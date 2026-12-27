# the people of the city under the Sanguine Sluice, cut from their rest sculpts (city_strip.py first), and the big things of its three works
def who(n,faces,hat=0,tool=0,h=.0062,room=1.6,troom=1.5,th=.0036,**k):
    p=dict(f='city-s-'+n,faces=faces,h=h,**{q:k.pop(q) for q in list(k) if q in('push','k','deep')})
    if k.pop('seen',1):p['seen']='city-s-'+n
    return dict(parts=[p]+([dict(f=f'city-s-{n}-hat',faces=hat,h=.0036,room=room)] if hat else [])+([dict(f=f'city-s-{n}-tool',faces=tool,h=th,room=troom)] if tool else []),**{'tex':1024,'push':.016,'k':48,'cells':512,**k})
FIG=dict(worker=who('worker',4700,420,300),waiter=who('waiter',4600,300,620,th=.0028),townsman=who('townsman',4400,420),lord=who('lord',4600,420,380,th=.0022),mummy=who('mummy',4400,0,380,seen=0,k=20,push=.014,th=.0022),
 skeleton=who('skeleton',5600,420,260,h=.0042,seen=0,k=14,push=.010,room=.9),drowned=who('drowned',4200))
FIG['giant']=dict(parts=[dict(f='city-s-giant',faces=8600,h=.0052),dict(f='city-s-giant-belts',faces=1700,h=.0052,room=.8),dict(f='city-s-giant-foot',faces=520,h=.0040)],tex=1536,push=.012,k=20)
FIG['parts']=dict(parts=[dict(f='city-s-p-'+n,faces=f,h=.0040,room=r) for n,f,r in(('head',1500,1.3),('arm',1150,1),('leg',1250,1),('hand',1050,1))],tex=1024,push=.010,k=16)
D=(('neck',2700,1.,None),('back',2400,.9,None),('tail',2500,.8,.0034),('ribsu',2100,.9,None),('ribsd',2500,.7,None),('breast',420,.8,None),('girdles',1000,1.,None),('legsf',2600,1.,None),('legsh',1900,1.,None),('skull',3600,2.4,.0026),('jaw',1500,2.,.0022),('wing',2500,1.1,None),('folded',800,.6,None),('rags',360,.7,None))
FIG['dragon']=dict(parts=[dict(f='city-d-'+n,faces=f,room=r,**({'h':h} if h else {})) for n,f,r,h in D]+[dict(f='city-s-d-hide',faces=3000,room=1.1,h=.0024,k=10)],tex=2048,push=.010,k=14,cells=820)
