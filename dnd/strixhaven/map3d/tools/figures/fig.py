# python slot.py python fig.py <specs.py> <figure> [figure...] : a sculpt becomes a light model with its pictures: hull, cut, pack, paint
# specs.py holds FIG={'name':dict(parts=[dict(f='arch-lich',faces=6000,room=1,h=.004,rest=0)],tex=1024,push=.012,cells=640,cone=80)}.   f: a file in CLAY_OUT; h: spacing of the closed surface; faces; room: share of the picture against its size
# out: <SMALL>/<name>-cut.npz (V,N,uv,I,part) and <name>-paint.npz.   KEEP=1 keeps the hulls that are there already
import sys,os,json,subprocess,runpy,time
t0=time.time();here=os.path.dirname(os.path.abspath(__file__)).replace('\\','/');C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');S=os.environ.get('SMALL','D:/strixhaven-figure-masters/small');os.makedirs(S,exist_ok=True);G=runpy.run_path(sys.argv[1]);B=os.environ.get('BLENDER','blender')
def run(*a,pick=None):
    r=subprocess.run([str(x) for x in a],capture_output=True,text=True,encoding='utf8',errors='replace');o=(r.stdout+r.stderr).splitlines();print('\n'.join('   '+x[:200] for x in o if (r.returncode or 'Error' in x) or pick and any(p in x for p in pick)),flush=True)
    if r.returncode:sys.exit(f'stopped: {a[1]}')
for n in sys.argv[2:]:
    s=G['FIG'][n];parts=[];ps=[]
    for p in s['parts']:
        h=f"{S}/{p.get('hull') or p['f']+('-rest' if p.get('rest') else '')}-hull.npz"
        if not (os.path.exists(h) and (os.environ.get('KEEP') or p.get('hull'))) and h not in [x['hull'] for x in parts]:
            e=dict(os.environ);e['REST']='1' if p.get('rest') else '';ps.append(subprocess.Popen(['python',here+'/hull.py',f"{C}/{p['f']}.npz",h]+([str(p['h'])] if p.get('h') else []),env=e,stdout=subprocess.PIPE,text=True))
            if len(ps)>=2:print('   '+ps.pop(0).communicate()[0].strip()[:160],flush=True)
        parts.append(dict(hull=h,faces=p['faces'],room=p.get('room',1),name=p['f']))
    for p in s['parts']:   # seen='<posed sculpt>': the same figure as it stood when it was dressed, to tell what lies under its clothes
        if p.get('seen') and not os.path.exists(f"{S}/{p['seen']}-hull.npz"):ps.append(subprocess.Popen(['python',here+'/hull.py',f"{C}/{p['seen']}.npz",f"{S}/{p['seen']}-hull.npz"]+([str(p['h']*.8)] if p.get('h') else []),stdout=subprocess.PIPE,text=True))
    for q in ps:print('   '+q.communicate()[0].strip()[:160],flush=True)
    if s.get('after'):s['after'](parts)   # may write 'keep' or 'room' into a hull
    J=dict(out=f'{S}/{n}-cut.npz',parts=parts,**{k:s[k] for k in('cone','hold','crumb') if k in s});json.dump(J,open(f'{S}/{n}-cut.json','w'));run(B,'-b','--factory-startup','-P',here+'/cut.py','--',f'{S}/{n}-cut.json',pick=['model corners','islands']);run('python',here+'/pack.py',J['out'],s.get('cells',640),pick=['used'])
    P=dict(cut=J['out'],out=f'{S}/{n}',tex=s.get('tex',1024),push=s.get('push',.012),soft=s.get('soft',1.),k=s.get('k',14),parts=[{'in':f"{C}/{p['f']}.npz",'rest':bool(p.get('rest')),**({'seen':[f"{C}/{p['seen']}.npz",f"{S}/{p['seen']}-hull.npz"]} if p.get('seen') else {}),**{q:p[q] for q in('push','k','deep') if q in p}} for p in s['parts']]);json.dump(P,open(f'{S}/{n}-paint.json','w'));run('python',here+'/paint.py',f'{S}/{n}-paint.json',pick=['used']);print(f'{n} done {time.time()-t0:.0f}s',flush=True)
