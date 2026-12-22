import {T,Garden,TAU,sin,cos,lerp,shade,group} from './marsh-craft.js';
import {ward,contact,flightStart,strikeTime,flightEnd,replayLength,wardPose} from './ward-flight.js';

const dark=0x21171a,umber=0x523126,russet=0x8e5833,buff=0xca9551,
      ivory=0xfffae2,pearl=0xd4d5ce,slate=0x878587,horn=0x160f17,ochre=0xe9830a;
const clamp=x=>Math.max(0,Math.min(1,x));
// +X is the bill, Y is up. Shared cross sections keep the keel, throat
// and beak continuous. A darker underside gives the bird a readable profile.
function loft(dst,profile,sides=16){
 dst.patch(sides,profile.length-1,(u,v,i,j)=>{
   const [x,y,h,w,c]=profile[j],a=TAU*u;
   return [x,y+h*cos(a),w*sin(a),shade(c,dark,.27*(1-cos(a)))];
 });
}
// Quill and two vanes, with a narrow pale margin and cupped trailing edge.
// These follow the whole bent wing, including the feathers spanning the wrist.
function quill(dst,x,y,z,dx,dy,dz,w,c,tip,camber=0,steps=6){
 const l=Math.hypot(dx,dz),nx=-dz/l,nz=dx/l;
 dst.patch(4,steps,(u,v,i)=>{
   // Map the shaft and fine barbs in the moving feather's own frame.
   (dst.barbs??=[])[dst.positions.length/3]=[u,v];
   const k=2*u-1,s=Math.pow(Math.max(0,sin(Math.PI*(.11+.89*v))),.46);
   const b=k*w*s*(1-.17*k),h=v*dy+(camber+.22*w*(1-Math.abs(k)))*sin(v*Math.PI);
   let hue=shade(c,tip,Math.min(1,v*v+.05));
   if(i===0||i===4)hue=shade(hue,dark,.34);
   if(i===2)hue=shade(hue,buff,.067);
   return [x+dx*v+b*nx,y+h,z+dz*v+b*nz,hue];
 });
}
function chest(root){
 const a=new Garden(root,'Bronze mantle and breast','feathers');
 loft(a,[[-26,1,.1,.1,dark],[-21,1,4.3,5.1,dark],[-11,.8,7,8.2,umber],
    [-2,0,9.35,10.2,umber],[7,.1,10.15,10,0x643423],[13,1.2,8.9,8.6,umber],
    [18,2,5.7,6.8,umber],[20,3,.25,.25,dark]],24);
 for(let j=0;j<4;j++)for(let i=0;i<20;i++){
   const a0=(i+.5*(j%2))*TAU/20,r=10.3-j*.55;
   const y=cos(a0),z=sin(a0),down=.5-.5*y;
   const hue=shade(0x875137,0x402422,.27*down+.19+.18*sin(i*34+j*14));
   a.patch(3,4,(u,t)=>{
     const angle=a0+.223*(u-.5)*2*Math.sqrt(1-t*t),f=r-t*(j*.67)+.76*sin(t*3.14);
     return [10-j*6-t*9,cos(angle)*f+.65,sin(angle)*f,
       shade(dark,hue,t*(.65+.35*sin(u*Math.PI)))];
   },true);
 }
 return a.mount();
}
function face(root){
 const pivot=group(root,'White hood',13,2.7,0);
 const h=new Garden(pivot,'Hooked bill, brow and hackles','feathers');
 loft(h,[[-5,-.7,6.1,6.4,slate],[-.5,.3,7.7,7.6,pearl],[4,.45,7.45,7,ivory],
    [11,1.3,6.65,6.15,ivory],[15,1.1,5.7,5.2,ivory],[18,.8,3.8,3.65,pearl],
    [19,.2,2.6,3.5,0x9a7862]],24);
 for(let j=0;j<2;j++)for(let i=0;i<21;i++){
   const a=(i+.5*j)*TAU/21;
   h.patch(4,5,(u,v)=>{
      const w=a+.203*(2*u-1)*Math.sqrt(1-v*v);
      const r=6.15+1.3*j+(1.43+.77*cos(14*a+j))*v+.5*sin(Math.PI*v);
      return [11-j*8-(10.5+2*sin(37*a))*v,.95-j*.32+cos(w)*r,sin(w)*r,
        shade(slate,ivory,clamp(.62+.23*sin(Math.PI*u)+.21*cos(w)-.35*v))];
   });
 }
 loft(h,[[14,.4,2.25,3.97,0xcb7313],[18,.2,3.12,3.7,0xffad11],[21,.36,2.43,3,0xffd034],
  [24.5,-.41,1.98,2.05,0xfcb51c],[26,-1.61,1.53,1.16,ochre],[26.63,-3.58,.1,.14,0x814212]]);
 loft(h,[[14,-1.79,2.4,3.48,0xcc5811],[18,-2.18,1.67,3.31,ochre],[23.94,-2.14,.39,1.74,0xe89814]]);
 for(const s of [-1,1]){
   h.cane(0x512c12,[[15.4,-.72,4.2*s],[17,-1.4,3.7*s],[21,-1.8,2.8*s],[25,-2.12,1.26*s]],.32,.12,8);
   h.oval(0x733716,19.85,1.14,3.31*s,.94,.4,.26,.24*s,true);
   h.oval(0x6d4330,13.37,2.33,5.4*s,2.6,1.72,.8,.28*s,true);
   h.oval(0xffc82c,14,2.5,5.66*s,1.29,1.17,.92,.19*s,true);
   h.oval(horn,14.46,2.51,6.05*s,.71,.78,.64,.23*s,true);
   h.oval(0xffffff,14.65,2.86,6.51*s,.21,.2,.18);
   h.cane(ivory,[[7,4.16,s*5.37],[11,4.36,s*5.68],[15,3.63,s*5.64],[17.5,2.67,s*4.74]],1.18,.54,9,7);
 }
 h.mount();
 return pivot;
}
function foot(root,s){
 const leg=group(root,'Haunch',-1,-4.5,3.93*s);
 const a=new Garden(leg,'Feathered breeches','feathers');
 a.oval(umber,0,-3.86,0,4.15,7.04,3.75,0,true);
 for(let j=0;j<9;j++){
   const b=TAU*j/9;
   a.cane(shade(umber,russet,j%2?.23:.54),
    [[3.28*cos(b),-4,3.27*sin(b)],[3.14*cos(b),-7.61,3.15*sin(b)],[1.84*cos(b),-11.32,1.84*sin(b)]],1.36,.09,4);
 }
 a.mount();
 const ankle=group(leg,'Tarsus',0,-9.58,0);
 const b=new Garden(ankle,'Scaled ankles','feathers');
 b.cane(ochre,[[0,.4,0],[0,-4,0],[.22,-13.7,0]],1.69,1.02,6,9);
 for(let i=0;i<6;i++)b.oval(i%2?0xffb416:0xcb660f,1,-3-i*1.52,0,.6,.73,1.07);
 b.mount();
 const toes=group(ankle,'Grasp',.22,-13.41,0);
 const f=new Garden(toes,'Four hooked talons','feathers');
 f.oval(ochre,0,0,0,2.25,1.72,1.72,0,true);
 for(const j of [-1,0,1,2]){
   const d=j===2?-1:1,z=j===2?0:j*3.49,L=j===0?7.4:j===2?4.7:5.7;
   f.cane(0xffb422,[[0,0,0],[d*L*.52,-.5,.56*z],[d*L,-2,z]],1.14,.73,5,7);
   f.cane(horn,[[d*L,-1.8,z],[d*(L+.3),-3.5,z],[d*(L-.41),-4.71,z],[d*(L-2.03),-5.9,z]],.93,.015,7,6);
 }
 f.mount();
 return (thrust,brake)=>{
   leg.rotation.z=lerp(-1.17,.52,thrust)+.06*s*brake;
   ankle.rotation.z=lerp(-.54,.05,thrust);
   toes.rotation.z=lerp(.23,-1.18,thrust);
   leg.rotation.x=-s*(.04+brake*.15);
 };
}

// Bind a rest mesh to an arc measured in wing lengths. Integrating slope
// preserves span. It also lets the wrist lag the shoulder without opening
// a joint or forcing all the long primaries to move like one board.
function plumage(a){
 const mesh=a.mount(),g=mesh.geometry,uv=new Float32Array(2*g.attributes.position.count);
 a.barbs.forEach((p,i)=>uv.set(p,i*2));
 g.setAttribute('vane',new T.BufferAttribute(uv,2));
 return mesh;
}
function wing(root,side){
 const pivot=group(root,side>0?'Right wing':'Left wing',0,2,side*4);
 pivot.scale.z=side;
 const a=new Garden(pivot,'Scapulars, coverts and flight feathers','feathers');
 // Rounded leading edge, with the elbow back and the wrist forward.
 const spine=[[0,15,-14,4.7],[10,14,-15,5.4],[25,10,-15,4.6],
              [39,10,-12,3.4],[51,17,-7,2.45],[60,18,-2,1.71],
              [70,15,4,.95],[78,9,8,.1]];
 a.patch(16,spine.length-1,(u,v,i,j)=>{
   const [z,X,x,h]=spine[j],b=u*TAU;
   return [lerp(x,X,.5+.5*cos(b)),h*.77*sin(b),z,shade(umber,russet,.24+.20*sin(b))];
 });
 // The shorter, broad secondaries overlap behind the forearm.
 for(let i=0;i<17;i++){
   const t=i/16,z=3.45+i*2.95,H=1.39*sin(t*3.1);
   const x=-26-5.5*sin(t*2.79);
   quill(a,2,H,z,x,-3-H,4.2-5*t,3.65,dark,0x523d39,.6);
 }
 // Separated, trailing fingertips. Each vane runs into the hand,
 // and a second fan of shorter feathers covers the joints.
 const end=[[-31,52],[-32,58],[-35,65],[-39,73],[-41,82],[-40,92],
       [-32,101],[-20,107],[-8,108],[3.4,103],[10.3,94],[14.2,82]];
 for(let i=0;i<end.length;i++){
   const [x,z]=end[i],f=i/(end.length-1),sx=3+11*f,sz=42+18*f;
   quill(a,sx,.82,sz,x-sx,-3.13+f*1.85,z-sz,5.3-.92*f,0x48342b,0x181720,1.4,9);
 }
 for(let row=0;row<3;row++)for(let j=0;j<=24;j++){
   const b=j/24,z=3+b*(60+row*3);
   const lead=11.8-3.68*sin(b*5.4),dy=4.54-1.91*b+.24*row+.2*sin(j*1.31);
   const arch=1.83-.65*b-.18*row;
   const stop=-20+row*8.49+5.6*b*b+1.24*cos(31.88*j+row);
   quill(a,lead,dy,z,stop-lead,-dy*(.77-.17*row)-.75,3.25+10*b**4,3.34,
         shade(umber,russet,.11+.14*cos(3*j)),shade(0x67402d,buff,.088+.067*sin(j*47)),arch,5);
 }
 // Pale underside bars and the small alula on the thumb.
 for(let i=0;i<17;i++){
   const b=i/16,z=2.7+i*3.46;
   quill(a,6,-4.69+2.58*b,z,-24+6*b,1.9-1.5*b,3.4,3.1,0x452822,0x76523e,-.99,4);
 }
 for(let i=0;i<3;i++)quill(a,13,1,49+3*i,4-i,-1,20+i,2.84,russet,umber,1.1,5);
 const m=plumage(a),g=m.geometry;
 const rest=g.attributes.position.array.slice(),orig=g.attributes.normal.array;
 const pos=g.attributes.position.setUsage(T.DynamicDrawUsage);
 // Keep a high precision working normal for the skin. Packed byte normals
 // would require renormalising and packing every frame.
 const normal=new T.BufferAttribute(new Float32Array(orig.length),3).setUsage(T.DynamicDrawUsage);
 g.setAttribute('normal',normal);
 g.boundingSphere=new T.Sphere(new T.Vector3(0,0,18),124);
 const M=114,frames=new Float32Array(9*M);
 const signs=new Uint8Array(pos.count);
 for(let i=0;i<signs.length;i++)signs[i]=Math.max(0,Math.min(M-1,Math.round(rest[i*3+2])));
 return p=>{
  let x=0,y=0,z=0;
  for(let j=0;j<M;j++){
    const f=j/108,t=p.beat-1.47*f*f-.27*f;
    const wrist=clamp((f-.34)/.41);
    const upstroke=Math.max(0,cos(t));
    const flap=p.lift*(.69*sin(t)+wrist*(.36*sin(t-.44)-.34*upstroke));
    const height=(.143+.19*sin(f*3.1)-.32*f)+flap
      +p.brake*(.76-.43*wrist)+p.turn*.41*side-.17*p.fold;
    const sweep=.018+.068*wrist+.46*p.fold+.34*wrist*p.brake+.37*wrist*p.lift*upstroke
      +p.tuck*(.16+.53*clamp(f*3.74)+.51*wrist);
    const c=cos(height),s=sin(height),k=cos(sweep),l=sin(sweep);
    // A normal frame and the offset from the straight rest wing.
    const X=-l*c,Y=s,Z=k*c,h=j*9;
    frames[h]=x-X*j;frames[h+1]=y-Y*j;frames[h+2]=z-Z*j;
    frames[h+3]=k;frames[h+4]=l;frames[h+5]=s;frames[h+6]=c;
    frames[h+7]=X;frames[h+8]=Z;
    x+=X;y+=Y;z+=Z;
  }
  const dst=pos.array,n=normal.array;
  for(let i=0,j=0;i<rest.length;i+=3,j++){
    const h=signs[j]*9,k=frames[h+3],l=frames[h+4],s=frames[h+5],c=frames[h+6],X=frames[h+7],Z=frames[h+8];
    const u=rest[i],v=rest[i+1],w=rest[i+2];
    dst[i]=frames[h]+k*u+l*s*v+X*w;
    dst[i+1]=frames[h+1]+c*v+s*w;
    dst[i+2]=frames[h+2]+l*u-k*s*v+Z*w;
    const a=orig[i]/127,b=orig[i+1]/127,d=orig[i+2]/127;
    n[i]=k*a+l*s*b+X*d;n[i+1]=c*b+s*d;n[i+2]=l*a-k*s*b+Z*d;
  }
  pos.needsUpdate=normal.needsUpdate=true;
 };
}
function fan(root){
 const tail=group(root,'Ivory tail fan',-16,.29,0);
 const a=new Garden(tail,'Rectrices','feathers');
 for(let i=-6;i<=6;i++){
   const u=i/6;
   quill(a,0,1.3-1.5*u*u,u*5,-37+8*u*u,-2.4,u*20,4.67,pearl,ivory,.93,7);
   quill(a,4,3.07-1.25*u*u,u*4,-16+u*u,-2.93,u*8,2.64,umber,dark,.73,4);
 }
 plumage(a);
 return p=>{
    tail.scale.z=.51+.64*p.fan;
    tail.rotation.z=.017+.076*p.lift*cos(p.beat-.6)+.22*p.brake;
    tail.rotation.x=-.46*p.bank;
    tail.rotation.y=-.13*p.turn;
 };
}

function splinters(scene){
 // Short spray of refracted light flies back off the barrier.
 const geo=new T.OctahedronGeometry(1);
 const m=new T.InstancedMesh(geo,new T.MeshBasicMaterial({color:0xacfaff,
   transparent:true,blending:T.AdditiveBlending,depthWrite:false}),36);
 m.name='Splinters of force';m.visible=false;m.raycast=()=>{};
 m.position.set(ward.x+ward.radius*contact[0],ward.base+ward.height*contact[1],ward.z+ward.radius*contact[2]);
 m.boundingSphere=new T.Sphere(new T.Vector3(),154);
 m.renderOrder=62;scene.add(m);
 const tmp=new T.Object3D(),up=new T.Vector3(0,1,0),axis=new T.Vector3();
 return t=>{
    m.visible=t>=0&&t<.77;
    if(!m.visible)return;
    m.material.opacity=Math.min(1,(.77-t)*2.19);
    for(let j=0;j<m.count;j++){
      const a=j*2.39996,h=t*(96+52*cos(39*j))*(1-.39*t);
      tmp.position.set(-t*(87+45*sin(4*j))-.28*h*cos(a),h*cos(a)-42*t*t,h*sin(a));
      tmp.quaternion.setFromUnitVectors(up,axis.copy(tmp.position).normalize());
      const r=.88+.34*sin(9*j);
      tmp.scale.set(r,3.1*r*(2-t),r);tmp.updateMatrix();m.setMatrixAt(j,tmp.matrix);
    }
    m.instanceMatrix.needsUpdate=true;
 };
}

export function buildEagle(scene){
 const root=group(scene,'Great eagle of the Beastward');
 const p={},presence={value:1};
 chest(root);
 const head=face(root),tail=fan(root),wings=[wing(root,-1),wing(root,1)],feet=[foot(root,-1),foot(root,1)];
 root.traverse(m=>{
   if(!m.isMesh)return;
   m.castShadow=true;m.raycast=()=>{};
   const mat=m.material,prior=mat.onBeforeCompile;
   // Materialise in light, rather than shrinking a full-grown eagle.
   mat.onBeforeCompile=function(shader,renderer){
     prior.call(this,shader,renderer);
     shader.uniforms.appear=presence;
     if(m.geometry.attributes.vane){
       shader.vertexShader='attribute vec2 vane;varying vec2 vf;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vf=vane;');
       shader.fragmentShader='varying vec2 vf;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
         #include <color_fragment>
         if (vf.x+vf.y>0.) {
           float d=abs(vf.x-.5), barbs=vf.y*28.-d*5.;
           float rachis=1.-smoothstep(.006,.018+fwidth(d)*.6,d);
           float grain=sin(barbs*6.28)*(1.-smoothstep(.05,.53,fwidth(barbs)));
           float line=1.-smoothstep(.42,.5,d);
           diffuseColor.rgb*=.75+.25*line+.117*grain+.32*rachis;
           diffuseColor.rgb+=vec3(.034,.026,.02)*rachis*(1.-vf.y);
         }
       `);
     }
     shader.fragmentShader='uniform float appear;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
       if(appear<.999){
         float edge=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00583))));
         if(edge>appear)discard;
         outgoingLight+=vec3(.34,1.41,1.61)*(1.-appear);
       }
       #include <opaque_fragment>
     `);
   };
   mat.customProgramCacheKey=()=>m.geometry.attributes.vane?'ward-primaries':'ward-feathers';
 });
 root.visible=false;
 return {object:root,pose(t){
   wardPose(t,p);root.visible=p.presence>.001;
   if(!root.visible)return;
   presence.value=p.presence;
   root.position.set(p.x,p.y,p.z);root.rotation.set(p.bank,p.yaw,p.pitch,'YZX');
   head.rotation.set(-.72*p.bank,.55*p.turn,-p.pitch*.89-.085-.14*p.brake,'YXZ');
   tail(p);for(const f of feet)f(p.thrust,p.brake);
   for(const f of wings)f(p);
 }};
}

export function wardFlight(scene,uniforms,camera,requestShadow){
 const eagle=buildEagle(scene),shards=splinters(scene),aim=new T.Vector3(),offset=new T.Vector3();
 const mark={},span=t=>t-Math.floor(t/replayLength)*replayLength;
 let follow=false,phase=0,since=0,casting=false;
 const actor=eagle.object;
 actor.boundingSphere=new T.Sphere(new T.Vector3(),124);
 actor.castShadow=true;
 const parts=[];
 actor.traverse(m=>{if(m.isMesh){m.castShadow=false;parts.push(m)}});

 uniforms.uHit.value.set(...contact);
 const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
 const observer={title:'the Beastward eagle',min:50,get following(){return follow},
   replay(t){since=t},
   place(t){
     phase=span(t-since);
     wardPose(phase,mark);
     const near=ease((phase-.18)/2.7)*(1-ease((phase-flightEnd+1.41)/3.8));
     const turn=ease((phase-9.4)/2.15)*(1-ease((phase-13.3)/2.78));
     const rise=ease((phase-12.05)/1.5)*(1-ease((phase-14.65)/1.19));
     const last=ease((phase-14.63)/.61)*(1-ease((phase-15.73)/.71));
     // Move outside the first arc. Looking inward keeps the cliffs behind
     // the bird rather than between it and the camera as it passes Deathfall.
     const arc=.82+5.98*ease((phase-.51)/8.5);
     const side=ease((phase-7.8)/1.25);
     const x=lerp(350*sin(arc),148-305*turn,side);
     const away=ease((phase-15.24)/.96)*(1-ease((phase-16.82)/1.32));
     const z=lerp(350*cos(arc),260+35*turn+rise*74+last*67+94*away,side);
     aim.set(lerp(ward.x,mark.x+19*cos(mark.yaw),near),lerp(185,mark.y,near),lerp(ward.z,mark.z,near));
     offset.set(lerp(117,x,near),lerp(355,86+rise*126,near),
       lerp(1070,z,near)).multiplyScalar(Math.max(1,1.45/camera.aspect));
   },anchor:()=>({aim,offset}),start(){follow=true},stop(){follow=false}};
 return {observer,clock(t,now){
    return follow?phase:location.hash==='#beastward-dome'?span(t):now-180*Math.floor(now/180);
 },show(e,lit=true){
    // Subtracting the replay start can put the same frame a fraction
    // of a nanosecond on opposite sides of the contact on successive laps.
    if(Math.abs(e-strikeTime)<1e-8)e=strikeTime;
    eagle.pose(e);const age=e-strikeTime;
    const now=lit&&actor.visible&&e>flightStart+.28&&e<flightEnd-.27&&camera.position.distanceToSquared(actor.position)<1680**2;
    if(now!==casting)for(const part of parts)part.castShadow=now;
    // Refresh the cached depth once more when it disappears.
    if(now||casting)requestShadow?.(actor);
    casting=now;
    uniforms.uHitT.value=age<0?99:age;
    shards(age);
 }};
}
