import * as THREE from 'three';

// All distances are in board squares. Model-local anchors are transformed by
// the actual mini, including its facing, height, base, growing and shaking.
export const LINK = { length:.056, width:.035, bar:.0062 };
const PITCH = LINK.length - 4 * LINK.bar + .0006;
const STEP = .07, GRAVITY = 9, DAMP = .965, PASSES = 16, REST_AFTER = 300;
const MAX_LINKS = 6000, MAX_SEGMENTS = 320, FLOOR_GAP = LINK.bar * 1.6;

export function chainLength(distance, { slack=.30, spare=.06, fixed=0 } = {}) {
  return fixed ? Math.max(fixed, distance * 1.01) : distance * (1 + spare) + slack;
}

// Change the number of points as links feed out or retract. Resampling the
// previous positions too preserves the swing during a fast drag.
function spread(points, count) {
  const at = [0], out = [];
  for (let i=1; i<points.length; i++) at.push(at[i-1] + points[i].distanceTo(points[i-1]));
  const total = at.at(-1) || 1;
  for (let i=0, k=0; i<count; i++) {
    const want = total*i/(count-1);
    while (k<points.length-2 && at[k+1]<want) k++;
    const span = at[k+1]-at[k] || 1;
    out.push(points[k].clone().lerp(points[k+1], THREE.MathUtils.clamp((want-at[k])/span, 0, 1)));
  }
  return out;
}

export function createRope() {
  let p=[], old=[], n=0, rest=STEP, still=0, age=0, last='', lastFrom=null;
  const attach=new THREE.Vector3(), v=new THREE.Vector3(), end=new THREE.Vector3(), shift=new THREE.Vector3();

  // The last ring slides around the collar towards the pull of the chain.
  function hook(collar) {
    v.copy(p.length>4 ? p[p.length-4] : p[0]).sub(collar.center);
    v.addScaledVector(collar.axis, -v.dot(collar.axis));
    if (v.lengthSq()<1e-8) v.set(0,0,1);
    v.normalize();
    if (attach.lengthSq()<.5) attach.copy(v);
    else attach.lerp(v,.18).normalize();
    end.copy(collar.center).addScaledVector(attach,collar.radius);
  }

  function step(from, collar, bodies, floor) {
    hook(collar);
    let moved=0;
    for (let i=1; i<n; i++) {
      const q=p[i], o=old[i];
      v.copy(q).sub(o).multiplyScalar(DAMP*Math.max(0,1-age/REST_AFTER));
      if (v.lengthSq()>.09*.09) v.setLength(.09);
      o.copy(q); q.add(v); q.y-=GRAVITY/3600;
    }
    p[0].copy(from); p[n].copy(end); old[0].copy(from); old[n].copy(end);
    for (let k=0; k<PASSES; k++) {
      // Alternate direction so neither anchor drifts. Let the rope bunch more
      // easily than it stretches, and keep it outside both miniature bodies.
      for (let j=0; j<n; j++) {
        const i=k%2 ? n-1-j : j, a=p[i], b=p[i+1];
        v.copy(b).sub(a);
        const d=v.length() || 1e-6, off=d-rest, give=off>0?1:.25;
        v.multiplyScalar(off*give/d/(i===0 || i+1===n ? 1 : 2));
        if (i>0) a.add(v);
        if (i+1<n) b.sub(v);
      }
      for (let i=1; i<n; i++) {
        const q=p[i];
        let far=i*rest;
        v.copy(q).sub(from);
        if (v.lengthSq()>far*far) q.copy(from).add(v.setLength(far));
        far=(n-i)*rest;
        v.copy(q).sub(end);
        if (v.lengthSq()>far*far) q.copy(end).add(v.setLength(far));
        if (i<=2 || i>=n-2) continue;
        for (const b of bodies) {
          if (q.y>b.top) continue;
          const dx=q.x-b.x, dz=q.z-b.z, d2=dx*dx+dz*dz;
          if (d2>=b.radius*b.radius) continue;
          const scale=b.radius/(Math.sqrt(d2) || 1);
          q.x=b.x+(d2?dx:1)*scale; q.z=b.z+dz*scale;
        }
      }
    }
    for (let i=1; i<n; i++) {
      const q=p[i], y=floor(q.x,q.z,q.y)+FLOOR_GAP;
      q.floor=q.y<=y+.004;
      if (q.y<y) {
        q.y=y; old[i].x+=(q.x-old[i].x)*.6; old[i].z+=(q.z-old[i].z)*.6; old[i].y=y;
      }
      moved=Math.max(moved,q.distanceToSquared(old[i]));
    }
    return Math.sqrt(moved);
  }

  function wake() { still=0; age=0; }
  function update(from, collar, bodies, floor, options={}, dt=1/60) {
    // A pose snapshot is immutable until the next sync. When a different
    // pair moves, do not wake all the stationary ropes in the same batch.
    if (from!==lastFrom) {
      lastFrom=from;
      const key=[from.x,from.y,from.z,collar.center.x,collar.center.y,collar.center.z,
        collar.axis.x,collar.axis.y,collar.axis.z,collar.radius,
        ...bodies.flatMap(b=>[b.x,b.z,b.radius,b.top])].map(x=>x.toFixed(5)).join();
      if (key!==last) { last=key; wake(); }
    }
    if (still>30 || age>=REST_AFTER) return false;
    const far=from.distanceTo(collar.center), length=chainLength(far,options);
    const count=THREE.MathUtils.clamp(Math.round(length/STEP),8,MAX_SEGMENTS);
    if (!p.length || far>2*(n*rest)+2) {
      n=count; rest=length/n;
      const sag=Math.sqrt(Math.max(0,.375*far*(length-far)));
      p=Array.from({length:n+1},(_,i)=>{
        const f=i/n, q=from.clone().lerp(collar.center,f);
        q.y-=4*sag*f*(1-f);
        if (i && i<n) q.y=Math.max(q.y,floor(q.x,q.z,q.y)+FLOOR_GAP);
        return q;
      });
      p=spread(p,n+1); old=p.map(q=>q.clone()); attach.set(0,0,0);
      // Start close to the final shape, with bounded work for the first frame.
      for (let i=0,k=Math.max(4,Math.round(2200/n)); i<k; i++) step(from,collar,bodies,floor);
      return true;
    }
    if (count!==n) { p=spread(p,count+1); old=spread(old,count+1); n=count; }
    rest=length/n;
    // Carry both current and previous positions with a moving hand or collar.
    v.copy(from).sub(p[0]);
    shift.copy(collar.center).addScaledVector(attach,collar.radius).sub(p[n]);
    if (v.lengthSq()+shift.lengthSq()>1e-10) {
      for (let i=1; i<n; i++) {
        end.copy(v).lerp(shift,i/n).multiplyScalar(.85);
        p[i].add(end); old[i].add(end);
      }
    }
    let most=0;
    for (let i=0,k=THREE.MathUtils.clamp(Math.round(dt*60),1,3); i<k; i++,age++) {
      most=Math.max(most,step(from,collar,bodies,floor));
    }
    still=most<1.2e-4 ? still+1 : 0;
    return true;
  }
  return { update, wake, points:()=>p, ring:()=>attach };
}

// One link is an oval metal tube. Use a coarser mesh at a distance, and
// instance the whole set of chains together so five ropes take one draw.
function linkGeometry(round, sides) {
  const g=new THREE.BufferGeometry(), pos=[], col=[], index=[], way=[];
  const hl=LINK.length/2-LINK.bar, hw=LINK.width/2-LINK.bar;
  for (let i=0; i<round; i++) {
    const a=i/round*Math.PI*2, c=Math.cos(a);
    way.push(new THREE.Vector3(c*hw+Math.sign(c)*(hl-hw)*Math.min(Math.abs(c)*3.2,1),Math.sin(a)*hw,0));
  }
  for (let i=0; i<round; i++) {
    const t=way[(i+1)%round].clone().sub(way[(i+round-1)%round]).normalize();
    for (let j=0; j<sides; j++) {
      const b=j/sides*Math.PI*2, c=Math.cos(b), s=Math.sin(b);
      pos.push(way[i].x+t.y*c*LINK.bar,way[i].y-t.x*c*LINK.bar,s*LINK.bar);
      const worn=.62+.38*Math.max(0,c)**.7;
      col.push(worn,worn*(.97+.03*c),worn*(.94+.06*c));
      const i2=(i+1)%round,j2=(j+1)%sides;
      index.push(i*sides+j,i2*sides+j,i2*sides+j2,i*sides+j,i2*sides+j2,i*sides+j2);
    }
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

export function createChains(parent) {
  const ropes=new Map(), near=linkGeometry(16,7), far=linkGeometry(8,4);
  const material=new THREE.MeshStandardMaterial({color:'#b08a62',roughness:.42,metalness:.12,vertexColors:true});
  material.name='captive-chain';
  const mesh=new THREE.InstancedMesh(near,material,MAX_LINKS);
  mesh.name='vtt-captive-chains';
  mesh.count=0; mesh.castShadow=true; mesh.receiveShadow=true; mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(mesh);

  const m=new THREE.Matrix4(), t=new THREE.Vector3(), nrm=new THREE.Vector3(), side=new THREE.Vector3();
  const at=new THREE.Vector3(), a=new THREE.Vector3(), b=new THREE.Vector3(), carry=new THREE.Vector3();
  const tint=new THREE.Color(), turn=new THREE.Quaternion(), before=new THREE.Vector3();
  let wide=false, list=[], dirty=false;
  function put(k, place, along, across, big, shade) {
    side.crossVectors(along,across).normalize();
    m.makeBasis(a.copy(along).multiplyScalar(big),b.copy(across).multiplyScalar(big),side.multiplyScalar(big));
    m.setPosition(place);
    mesh.setMatrixAt(k,m); mesh.setColorAt(k,tint.setScalar(shade));
  }
  function draw() {
    let k=0;
    for (const c of list) {
      const p=c.rope.points();
      let i=0,along=0,length=0;
      for (let j=1; j<p.length; j++) length+=p[j].distanceTo(p[j-1]);
      // Bound both GPU memory and long-distance work without chopping off
      // another captive's end when the group spans a very large map.
      const budget=Math.max(2,Math.floor(MAX_LINKS/list.length)-1);
      const big=Math.max((c.options?.size||1)*(wide?1.5:1), length/(PITCH*budget));
      const count=Math.max(2,Math.round(length/(PITCH*big))),gap=length/count;
      carry.set(0,0,0);
      for (let j=0; j<count && k<MAX_LINKS; j++) {
        const want=(j+.5)*gap;
        while (i<p.length-2 && along+p[i+1].distanceTo(p[i])<want) {
          along+=p[i+1].distanceTo(p[i]); i++;
        }
        const span=p[i+1].distanceTo(p[i])||1e-6,f=Math.min(1,(want-along)/span);
        at.copy(p[i]).lerp(p[i+1],f);
        t.copy(p[Math.min(i+2,p.length-1)]).sub(p[i]).multiplyScalar(f)
          .add(nrm.copy(p[i+1]).sub(p[Math.max(0,i-1)]).multiplyScalar(1-f)).normalize();
        if (carry.lengthSq()<.5) {
          carry.set(t.z,0,-t.x);
          if (carry.lengthSq()<.01) carry.set(1,0,0);
          carry.normalize();
        } else {
          turn.setFromUnitVectors(before,t); carry.applyQuaternion(turn);
        }
        before.copy(t); carry.addScaledVector(t,-carry.dot(t)).normalize();
        const lies=(p[i].floor?1-f:0)+(p[i+1].floor?f:0);
        if (lies>.5) {
          nrm.set(t.z,0,-t.x);
          if (nrm.dot(carry)<0) nrm.negate();
          if (nrm.lengthSq()>.05) carry.lerp(nrm.normalize(),.35).normalize();
        }
        const roll=(j%2 ? (lies>.5?1.05:Math.PI/2) : (lies>.5?-.18:0))+Math.sin(j*12.9898)*.09;
        nrm.copy(carry).applyAxisAngle(t,roll);
        put(k++,at,t,nrm,big,.86+.22*Math.abs(Math.sin(j*78.233)));
      }
      const ring=c.rope.ring();
      if (k<MAX_LINKS && ring.lengthSq()>.5) {
        at.copy(c.collar.center).addScaledVector(ring,c.collar.radius);
        put(k++,at,ring,c.collar.axis,big*1.05,.8);
      }
    }
    mesh.count=k;
    for (const buffer of [mesh.instanceMatrix,mesh.instanceColor]) if (buffer) {
      buffer.clearUpdateRanges();
      if (k) buffer.addUpdateRange(0,k*buffer.itemSize);
      buffer.needsUpdate=true;
    }
  }

  function sync(next,groundChanged=false) {
    const live=new Set();
    for (const c of next) {
      live.add(c.key);
      if (!ropes.has(c.key)) ropes.set(c.key,createRope());
      c.rope=ropes.get(c.key);
      if (groundChanged) c.rope.wake();
    }
    for (const key of ropes.keys()) if (!live.has(key)) ropes.delete(key);
    list=next; dirty=true;
  }
  function update(dt=1/60,camera=null) {
    let awake=false;
    for (const c of list) {
      if (c.rope.update(c.from,c.collar,c.bodies,c.floor,c.options,dt)) awake=true;
    }
    if (camera && list.length) {
      let d=Infinity;
      for (const c of list) d=Math.min(d,camera.position.distanceTo(c.from),camera.position.distanceTo(c.collar.center));
      const next=d>(wide?7:7.6);
      if (next!==wide) { wide=next; mesh.geometry=wide?far:near; dirty=true; }
    }
    const redraw=dirty || awake;
    if (redraw) draw();
    dirty=false;
    return { redraw, awake };
  }
  function dispose() {
    parent.remove(mesh);
    near.dispose(); far.dispose(); material.dispose(); mesh.dispose();
    ropes.clear(); list=[];
  }
  return { mesh, ropes, sync, update, dispose };
}

const vector = v => Array.isArray(v) && v.length===3 && v.every(x => Number.isFinite(x) && Math.abs(x)<=100);
const grip = g => vector(g?.at) && vector(g.along);
const validBody = b => !b || (Number.isFinite(b.x??0) && Number.isFinite(b.z??0) &&
  Number.isFinite(b.top) && b.radius>0 && Number.isFinite(b.radius));
function valid(role, spec) {
  if (!spec || !validBody(spec.body)) return false;
  if (role==='holder') {
    return grip(spec.hands?.left) && grip(spec.hands?.right) &&
      ['slack','spare','fixed','size'].every(k=>spec[k]===undefined ||
        (Number.isFinite(spec[k]) && spec[k]>=0 && spec[k]<=100));
  }
  return role==='captive' && ['left','right'].includes(spec.hand) && vector(spec.center) &&
    vector(spec.axis) && Math.hypot(...spec.axis)>1e-6 && Number.isFinite(spec.radius) && spec.radius>0;
}

const offsets=[0,1,-1,.5,-.5];
// This receives just one effect group. Resolve the nearest visible holder,
// with a dead band so the grip doesn't repeatedly swap sides at the centre.
export function chainList(members, { groundAt, memory=new Map() }={}) {
  const holders=[], captives=[], result=[], used=new Map(), live=new Set(), v=new THREE.Vector3();
  for (const part of members.values()) {
    if (!valid(part.role,part.params)) continue;
    part.mini.updateWorldMatrix(true,false);
    (part.role==='holder'?holders:captives).push(part);
  }
  function body(mini,b) {
    if (!b) return null;
    v.set(b.x||0,0,b.z||0).applyMatrix4(mini.matrixWorld);
    return { x:v.x, z:v.z, radius:b.radius*mini.scale.x, top:mini.position.y+b.top*mini.scale.x };
  }
  for (const captive of captives) {
    const { record:r, mini, params:collar }=captive;
    let best=null, distance=Infinity;
    for (const h of holders) {
      const d=Math.hypot(h.record.x-r.x,h.record.y-r.y);
      if (d<distance || (d===distance && h.id<best?.id)) { best=h; distance=d; }
    }
    if (!best) continue;
    const { record:h, mini:held, params:spec }=best;
    const key=JSON.stringify([best.id,captive.id]);
    const side=(Math.cos(held.rotation.y)*(r.x-h.x)-Math.sin(held.rotation.y)*(r.y-h.y))/(distance||1);
    let hand=memory.get(key)||collar.hand;
    if (side>.35) hand='left';
    else if (side<-.35) hand='right';
    memory.set(key,hand); live.add(key);
    const grip=spec.hands[hand];
    // The same model can stand more than once. Each copy has its own fists.
    if (!used.has(best)) used.set(best,{left:0,right:0});
    const slot=used.get(best)[hand]++;
    const from=new THREE.Vector3(...grip.at).addScaledVector(v.set(...grip.along),offsets[slot%offsets.length])
      .applyMatrix4(held.matrixWorld);
    const near=[[h,held.position.y],[r,mini.position.y]];
    const lowest=Math.min(h.z,r.z), level=Math.abs(h.z-r.z)<.5 ? lowest : -Infinity;
    function floor(x,z,y) {
      const land=groundAt?.(x,z);
      let g=Math.max(Number.isFinite(land)?land:lowest,level);
      for (const [token,top] of near) {
        if (y>token.z-.1 && Math.hypot(x-token.x,z-token.y)<.44*Math.max(token.width||1,token.height||1)) g=Math.max(g,top);
      }
      return g;
    }
    result.push({
      key, from,
      collar:{
        center:new THREE.Vector3(...collar.center).applyMatrix4(mini.matrixWorld),
        axis:new THREE.Vector3(...collar.axis).transformDirection(mini.matrixWorld),
        radius:collar.radius*mini.scale.x,
      },
      bodies:[body(held,spec.body),body(mini,collar.body)].filter(Boolean),
      floor, options:spec,
    });
  }
  for (const key of memory.keys()) if (!live.has(key)) memory.delete(key);
  return result;
}

// One lightweight instance for each matching group. Allocate GPU objects only
// after finding a pair with usable anchors, and drop them with the last pair.
export function createEffect(parent,{groundAt}={}) {
  const memory=new Map();
  let chains=null, removed=false;
  return {
    sync(members, groundChanged) {
      const list=chainList(members,{groundAt,memory});
      if (!list.length) {
        if (chains) { chains.dispose(); chains=null; removed=true; }
        return;
      }
      chains??=createChains(parent);
      chains.sync(list,groundChanged);
    },
    update(dt,camera) {
      if (chains) return chains.update(dt,camera);
      const redraw=removed; removed=false;
      return {redraw, awake:false};
    },
    dispose() { chains?.dispose(); chains=null; memory.clear(); },
  };
}
