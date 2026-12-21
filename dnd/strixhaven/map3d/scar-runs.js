import {pace} from './scar-gait.js';
const {hypot,sin,cos,min,max,round,abs,floor}=Math,TAU=2*Math.PI;
const clamp=t=>max(0,min(1,t));
const smooth=t=>{const u=clamp(t);return u*u*(3-2*u)};
export function burrows(path,random,height=()=>0){
  const mouths=[];
  for(let i=0;i<15;i++){
    const t=2.1+i*(path.length-5.2)/14+(random()-.5)*.92;
    const j=Math.floor(t),u=t-j,a=path[j],b=path[j+1];
    const dx=b.x-a.x,dz=b.z-a.z, l=Math.hypot(dx,dz);
    const s=((i%2?1:-1)*(3+random()*6)+2*Math.sin(i*1.84))/l;
    const x=a.x+u*dx-dz*s,z=a.z+u*dz+dx*s,r=2.72+random()*1.25;
    // A circular tunnel on the cliff face projects to an ellipse on the
    // map. Use the same local metric for its rim and the dive into it.
    const h=.48*r;
    const gx=(height(x+h,z)-height(x-h,z))/(2*h);
    const gz=(height(x,z+h)-height(x,z-h))/(2*h);
    mouths.push({x,z,r,t,gx,gz});
  }
  return mouths;
}
export function rimDistance(m,x,z){
  const dx=x-m.x,dz=z-m.z,rise=dx*m.gx+dz*m.gz;
  return Math.sqrt(dx*dx+dz*dz+rise*rise);
}

// A route can cross the bed, double back to its own den or bypass one
// mouth entirely. Distances between waypoints are measured on the terrain.
function way(path,t,r){
  t=max(.01,min(path.length-1.01,t));
  const j=floor(t),p=path[j],q=path[j+1],dx=q.x-p.x,dz=q.z-p.z;
  const u=t-j,s=r/hypot(dx,dz);
  return {x:p.x+dx*u-dz*s,z:p.z+dz*u+dx*s};
}
// A cubic B-spline rounds off tight reversals at the edge of a rock.
// Extrapolated end controls keep both ends in the centre of their den.
const curve=(a,b,c,d,u)=>(a+4*b+c+u*(3*(c-a)+u*(3*(a-2*b+c)+u*(3*(b-c)+d-a))))/6;
const tangent=(a,b,c,d,u)=>.5*(c-a+u*(2*(a-2*b+c)+u*(3*(b-c)+d-a)));

// Route planning is a one-time operation. Keep the paths clear of salt
// spires, the wreck, and burrows the creature is not entering.
function plot(path,a,b,random,floorAt,obstacles){
  const via=[a],sign=random()<.5?-1:1,drift=()=>random()*2-1;
  if(a===b){
    const flank=random()<.5?-1:1,run=1+random()*1.47;
    via.push(way(path,a.t+.23*sign,(14+random()*10)*flank));
    via.push(way(path,a.t+run*sign,(9+random()*10)*flank));
    via.push(way(path,a.t+run*sign*(.52+random()*.65),-(6+random()*17)*flank));
    if(random()<.6)via.push(way(path,a.t+.072*sign,-(9+random()*11)*flank));
  }else{
    const n=min(5,1+floor(abs(a.t-b.t)*.58+random()*1.74));
    const offset=drift()*14;
    for(let k=1;k<=n;k++){
      const t=a.t+(b.t-a.t)*(k+drift()*.31)/(n+1);
      const wander=offset+drift()*15+sign*cos(k*2.22)*7.9;
      via.push(way(path,t,min(24,max(-24,wander))));
    }
  }
  via.push(b);
  const pts=[{x:a.x,z:a.z}];
  for(let j=1;j<via.length;j++){
    const p=via[j-1],q=via[j],steps=max(1,Math.ceil(hypot(q.x-p.x,q.z-p.z)/3.4));
    for(let s=1;s<=steps;s++){
      const w=s/steps;
      pts.push({x:p.x+(q.x-p.x)*w,z:p.z+(q.z-p.z)*w});
    }
  }
  const last=pts.length-1;
  const blockers=obstacles.filter(p=>p!==a&&p!==b&&abs(p.x-(a.x+b.x)*.5)<abs(b.x-a.x)*.5+64);
  for(let pass=0;pass<4;pass++){
    for(let i=1;i<last;i++){
      const p=pts[i],l=pts[i-1],r=pts[i+1];
      p.x+=.29*(l.x+r.x-2*p.x);p.z+=.29*(l.z+r.z-2*p.z);
      for(const q of blockers){
        let x=p.x-q.x,z=p.z-q.z,d=q.r+1.37;
        if(abs(x)>d||abs(z)>d)continue;
        let dist=hypot(x,z);
        if(dist>=d)continue;
        let f=(d-dist)/max(.1,dist);p.x+=x*f;p.z+=z*f;
      }
    }
  }
  // Parameterise by distance along the rock. Charging up a steep face
  // takes longer than sprinting the same horizontal distance on the flat.
  let x=a.x,z=a.z,y=floorAt(x,z),length=0,cost=0;
  const slow=1+random()*(last-2),hunt=random()<.39?2.9:0;
  for(let j=0;j<=last;j++){
    const p=pts[j],h=floorAt(p.x,p.z);
    const dx=p.x-x,dz=p.z-z,dy=h-y,step=hypot(dx,dy,dz);
    length+=step;
    const face=abs(dy)/max(.01,step);
    const linger=hunt*smooth(1-abs(j-slow)*.44);
    cost+=step*(1+face*face*(dy>0?1.42:.97)+linger);
    p.dist=length;p.cost=cost;
    x=p.x;z=p.z;y=h;
  }
  const n=max(10,Math.ceil(cost/3.18));
  // Only three short values per knot survive. The first and last are
  // repeated once for boundary tangents. Origin is always local to a mouth.
  const knots=new Int16Array(3*(n+3));
  let j=1;
  for(let i=0;i<=n;i++){
    const t=cost*i/n;
    while(j<last&&t>pts[j].cost)j++;
    const p=pts[j-1],q=pts[j],mix=clamp((t-p.cost)/max(.00001,q.cost-p.cost));
    const k=i*3+3;
    knots[k]=round((p.x+(q.x-p.x)*mix-a.x)*96);
    knots[k+1]=round((p.z+(q.z-p.z)*mix-a.z)*96);
    knots[k+2]=round((p.dist+(q.dist-p.dist)*mix)*64);
  }
  for(let i=0;i<3;i++){
    const at=n*3+3+i;
    knots[i]=2*knots[3+i]-knots[6+i];
    knots[at+3]=2*knots[at]-knots[at-3];
  }
  // Match footfall distance to the rounded curve, including elevation
  // changes after rounding a corner. This costs nothing during playback.
  x=a.x;z=a.z;y=floorAt(x,z);length=0;
  for(let i=1;i<=n;i++){
    const k=3*(i+1);
    const px=a.x+(knots[k-3]+4*knots[k]+knots[k+3])/576;
    const pz=a.z+(knots[k-2]+4*knots[k+1]+knots[k+4])/576;
    const py=floorAt(px,pz);
    length+=hypot(px-x,py-y,pz-z);
    knots[k+2]=round(length*64);
    x=px;y=py;z=pz;
  }
  knots[2]=-knots[8];knots[n*3+8]=2*knots[n*3+5]-knots[n*3+2];
  return {n,knots,cost,length};
}

export function trails(path,mouths,random,floorAt=()=>0,obstacles=[]){
  const tracks=[],last=mouths.length-1,blockers=mouths.concat(obstacles);
  for(let i=0;i<=last;i++){
    const a=mouths[i];
    const count=round(26+random()*12);
    for(let j=0;j<count;j++){
      let sign=random()<.5?-1:1;
      if(i===0||i===last)sign=i===0?1:-1;
      const range=random()<.26?0:random()<.34?2:1;
      const b=mouths[min(last,max(0,i+sign*range))];
      const route=plot(path,a,b,random,floorAt,blockers);
      const size=.67+.42*random()+(random()<.125?.21:0);
      const speed=(4.51+random()*3.91)*(.6+.4*size);
      const phase=TAU*random(),cycles=speed/route.cost;
      tracks.push({a,b,...route,phase,cycles,offset:(j+random())/count,size,
        tint:random()});
    }
  }
  return tracks;
}

export function sample(track,time,out){
  const {knots:p,n,a,b,cycles,offset,size,phase}=track;
  const loop=time*cycles+offset,t=loop-floor(loop);
  const f=t*TAU;
  // Independent bouts of hesitation and acceleration. This never reverses
  // time, even for the slowest creature.
  const u=clamp(t+.026*(sin(f*2+phase)-sin(phase))+.008*(sin(f*5+phase)-sin(phase)));
  const g=u*n,j=min(n-1,floor(g)),m=g-j,k=3*j;
  const x=a.x+curve(p[k],p[k+3],p[k+6],p[k+9],m)/96;
  const z=a.z+curve(p[k+1],p[k+4],p[k+7],p[k+10],m)/96;
  const dx=tangent(p[k],p[k+3],p[k+6],p[k+9],m);
  const dz=tangent(p[k+1],p[k+4],p[k+7],p[k+10],m);
  const dist=curve(p[k+2],p[k+5],p[k+8],p[k+11],m)/64;
  const len=hypot(dx,dz);
  out.x=x;out.z=z;out.hx=len>.001?dx/len:1;out.hz=len>.001?dz/len:0;
  const from=rimDistance(a,x,z),to=rimDistance(b,x,z);
  const enter=max(smooth((dist-5)/6),smooth((from-.25)/(a.r+.61)));
  const leave=max(smooth((track.length-dist-5)/6),smooth((to-.25)/(b.r+.61)));
  out.lift=enter*leave;
  out.pitch=(leave-enter)*.83;
  out.stride=dist/(pace*size)+phase/TAU;
  out.rise=smooth(1-min(abs(from-1.046*a.r),abs(to-1.046*b.r))/1.91);
  return out;
}


// A small spatial hash lets neighbours brush past one another instead of
// marching through the same patch of salt. Use a symmetric, finite force,
// so changing the frame rate doesn't change their position in a run.
export function crowd(tracks,heightAt=()=>0){
  const heads=new Int16Array(1024),next=new Int16Array(tracks.length);
  const states=tracks.map(()=>({}));
  const key=(x,z)=>((x*73)^(z*163))&1023;
  const stride=.135;
  const slots=Array.from({length:4},()=>({tick:NaN,x:new Float32Array(tracks.length),z:new Float32Array(tracks.length)}));
  // Predict passing offsets on a fixed clock. Interpolate the neighbours'
  // influence, never the contact with the wall. A sharp encounter then
  // becomes a shoulder-width sidestep over several frames.
  function forecast(tick){
    const slot=slots[tick&3];
    if(slot.tick===tick)return slot;
    slot.tick=tick;
    const time=tick*stride;
    heads.fill(-1);
    for(let i=0;i<tracks.length;i++){
      const s=sample(tracks[i],time,states[i]);
      s.sx=s.sz=0;s.y=heightAt(s.x,s.z);s.cx=floor(s.x/4.5);s.cz=floor(s.z/4.5);
      if(s.lift<.05)continue;
      for(let a=s.cx-1;a<=s.cx+1;a++)for(let b=s.cz-1;b<=s.cz+1;b++){
        for(let j=heads[key(a,b)];j!==-1;j=next[j]){
          const q=states[j];
          if(q.cx!==a||q.cz!==b)continue;
          const dx=s.x-q.x,dz=s.z-q.z,dy=s.y-q.y;
          const vx=s.hx-q.hx,vz=s.hz-q.hz;
          // Runners on opposite courses have less time to pass. Begin
          // yielding earlier, while those travelling together stay close.
          const closing=vx*vx+vz*vz;
          const r=min(4.49,(tracks[i].size+tracks[j].size)*(1.61+.096*closing));
          const d2=dx*dx+dz*dz+dy*dy;
          if(d2>=r*r)continue;
          // Meet head-on slightly off-centre. Choose opposite shoulders
          // early and keep to that side as each creature goes past.
          const across=(vx*dz-vz*dx)/Math.sqrt(.04+closing);
          const hand=2*smooth(.74+across*.83)-1;
          const tx=dx-1.28*vz*hand,tz=dz+1.28*vx*hand;
          const f=1.32*smooth(1-Math.sqrt(d2)/r)*s.lift*q.lift/Math.sqrt(.078+tx*tx+tz*tz+dy*dy*.3);
          const x=tx*f,z=tz*f;
          s.sx+=x;s.sz+=z;q.sx-=x;q.sz-=z;
        }
      }
      const id=key(s.cx,s.cz);next[i]=heads[id];heads[id]=i;
    }
    for(let i=0;i<states.length;i++){
      const s=states[i],scale=1/Math.sqrt(1+.41*(s.sx*s.sx+s.sz*s.sz));
      slot.x[i]=s.sx*scale;slot.z[i]=s.sz*scale;
    }
    return slot;
  }
  return time=>{
    const t=time/stride,k=floor(t),u=t-k;
    const a=forecast(k-1),b=forecast(k),c=forecast(k+1),d=forecast(k+2);
    for(let i=0;i<tracks.length;i++){
      const s=sample(tracks[i],time,states[i]);
      s.sx=curve(a.x[i],b.x[i],c.x[i],d.x[i],u)*s.lift;
      s.sz=curve(a.z[i],b.z[i],c.z[i],d.z[i],u)*s.lift;
      if(s.sx||s.sz){
        const vx=tangent(a.x[i],b.x[i],c.x[i],d.x[i],u);
        const vz=tangent(a.z[i],b.z[i],c.z[i],d.z[i],u);
        const lateral=(vz*s.hx-vx*s.hz)*s.lift/stride;
        const turn=.42*lateral/Math.sqrt(28+lateral*lateral);
        const len=1/Math.sqrt(1+turn*turn),hx=s.hx;
        s.stride+=.61*(s.sx*hx+s.sz*s.hz)/(pace*tracks[i].size);
        s.hx=(hx-turn*s.hz)*len;s.hz=(s.hz+turn*hx)*len;
        s.x+=s.sx;s.z+=s.sz;
      }
      s.y=heightAt(s.x,s.z);s.cx=s.cz=0;
    }
    return states;
  };
}
