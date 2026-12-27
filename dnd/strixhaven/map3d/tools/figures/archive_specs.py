g=lambda n:dict(parts=[dict(f=f'arch-g{n}-{p}',hull=None if p.startswith('head') else f'g-{p}',faces=f,room=r,h=.0045 if p.startswith('head') else None) for p,f,r in(('hips',1700,.8),('chest',3200,1.05),('arm',1000,1),('fore',1700,1),('thigh',520,.8),('shin',850,.9),('foot',650,.8),(f'head{n}',2700,2.2))],tex=1536,push=.012)
H=(('hips',2100,.8),('chest',5200,1.1),('head',2400,2.0),('arm0',900,.9),('arm1',800,.9),('fore1',1500,1),('thigh0',480,.7),('thigh1',800,.7),('shin0',700,.8),('shin1',700,.7),('foot0',600,.7),('foot1',500,.6),('lantern',1500,1.4))
FIG={f'g{n}':g(n) for n in range(4)}
FIG['half']=dict(parts=[dict(f='arch-h-'+p,faces=f,room=r,h=.0042 if p!='lantern' else .0034) for p,f,r in H],tex=1536,push=.012)
L=(('skull',1900,3.2,.0026),('crown',1100,2.4,.0024),('ribs',2300,1.5,.0032),('hands',1800,2.2,.0028),('throne',4200,.62,.0065),('staff',1000,1.1,.0036),('robes',5200,.95,.0045),('mantle',900,1.1,.0036),('chain',1000,1.6,.0022),('girdle',600,1.1,.0036))
FIG['lich']=dict(parts=[dict(f='arch-l-'+p,faces=f,room=r,h=h) for p,f,r,h in L],tex=1536,push=.010)
