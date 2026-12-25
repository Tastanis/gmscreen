// What six of Silverquill's buildings were missing, after their pictures: black wings and a crescent over the judgment seat, spires, gargoyles
// and wyverns on Ashgrave Manor, horns and lit windows on the Whispertube Tenements, a carved rose on the back of the Rose Stage, a dome and
// masks on the Dramatorium, and organ pipes, metronomes and fire on the Meterworks Stage. Nothing here replaces a model: it is set on it.
// Everything is in campus units, measured from the building's own centre, front towards +z.
import * as T from 'three';
import {workshop,lights,nearby,night,tau} from './campus-craft.js';

const {sin,cos,PI,abs,sqrt,min,max}=Math;
const OBS=0x1b1826,SLATE=0x3a3447,ROOF=0x2b2738,GILT=0xc1995a,SILVER=0xaeb2c6,PEARL=0xf2e7cf,VIOLET=0x5b2f9c,PLUM=0x3c1f63,AMBER=0xffc67a,GLASS=0x9a6be0,BRASS=0xb98645,TAN=0xcfae8f,SAND=0xb8967a,RUBY=0x9c1d31,LEAF=0x65603c;
const V=(x,y,z)=>new T.Vector3(x,y,z),mix=(a,b,t)=>a+(b-a)*t;
const seeded=s=>()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};

// ---- shapes that more than one of them uses, each made once
const made=new Map(),once=(k,f)=>{if(!made.has(k))made.set(k,f());return made.get(k)};
function sheet(points,faces,both){   // flat-shaded, and seen from behind too where asked
 const p=[];for(const q of faces)for(let i=2;i<q.length;i++){const t=[q[0],q[i-1],q[i]];for(const k of t)p.push(...points[k]);if(both)for(const k of t.reverse())p.push(...points[k])}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.computeVertexNormals();return g;
}
function cloth(nu,nv,at){   // a hanging, smooth on both sides
 const p=[],q=[],id=[],n=(nu+1)*(nv+1);
 for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++)p.push(...at(i/nu,j/nv));
 for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*(nu+1)+i,b=a+1,c=a+nu+1,d=c+1;id.push(a,c,b,b,c,d);q.push(a+n,b+n,c+n,b+n,d+n,c+n)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([...p,...p],3));g.setIndex([...id,...q]);g.computeVertexNormals();return g;
}
// a feather or a blade of black glass: one unit long, up +y, with a ridge down both faces
const blade=()=>once('blade',()=>{const W=[[0,.10],[.10,.30],[.32,.48],[.58,.46],[.82,.27],[1,0]],p=[],f=[];for(const [y,w] of W)p.push([-w,y,.0],[w*.9,y,.0],[.05*w,y,.5*w],[.05*w,y,-.5*w]);
 for(let i=0;i<5;i++){const a=i*4,b=a+4;f.push([a,a+2,b+2,b],[a+2,a+1,b+1,b+2],[a+1,a+3,b+3,b+1],[a+3,a,b,b+3])}return sheet(p,f)});
const outline=(w,h,s)=>{const o=s||new T.Shape(),y=h-w*1.35;o.moveTo(-w,0);o.lineTo(w,0);o.lineTo(w,y);o.quadraticCurveTo(w*.97,h-w*.42,0,h);o.quadraticCurveTo(-w*.97,h-w*.42,-w,y);o.closePath();return o};
const archFrame=()=>once('frame',()=>{const s=outline(.5,1.9);s.holes.push(outline(.375,1.70,new T.Path()));const g=new T.ExtrudeGeometry(s,{depth:.16,bevelEnabled:false,curveSegments:5});return g});
const archPane=()=>once('pane',()=>new T.ShapeGeometry(outline(.40,1.76),5));
const swag=()=>once('swag',()=>cloth(14,7,(u,v)=>{const x=u-.5,k=1-4*x*x,top=-.16*k;return [x,top-v*(.10+.40*k),.10*sin(PI*v)+.035*sin(v*19+k*2)]}));
const drape=()=>once('drape',()=>cloth(12,12,(u,v)=>{const tie=1-.62*Math.exp(-(((v-.62)/.16)**2)),w=v<.62?mix(1,tie,Math.min(1,v/.62)):mix(tie,.62,(v-.62)/.38);return [(u-.5)*w-.5+.5*w,-v,.055*sin(u*tau*3.5)]}));
const flag=()=>once('flag',()=>{const g=cloth(4,8,(u,v)=>[(u-.5),-v*(1-.12*(v>.99?1-abs(2*u-1):0)),.05*sin(v*5)*v]);return g});
const trumpet=()=>once('trumpet',()=>new T.LatheGeometry([[.075,0],[.085,.30],[.12,.52],[.20,.72],[.36,.88],[.60,.985],[.63,1],[.57,.985],[.33,.86],[.17,.68],[.09,.45],[0,.40]].map(([r,y])=>new T.Vector2(r,y)),16));
const robe=()=>once('robe',()=>new T.LatheGeometry([[.0,0],[.30,0],[.27,.12],[.20,.36],[.165,.55],[.20,.70],[.175,.79],[.085,.835],[.0,.84]].map(([r,y])=>new T.Vector2(r,y)),10));
const arc=()=>once('arc',()=>new T.TorusGeometry(1,.17,5,14,PI));
const half=()=>once('dome',()=>new T.SphereGeometry(1,24,9,0,tau,0,PI/2));
const crescent=()=>once('crescent',()=>{const s=new T.Shape();const a=.62*PI,x=cos(a),y=sin(a);s.moveTo(x,-y);s.absarc(0,0,1,-a,a,false);const c=-.42,r=Math.hypot(x-c,y),b=Math.atan2(y,x-c);s.absarc(c,0,r,b,-b,true);return new T.ExtrudeGeometry(s,{depth:.16,bevelEnabled:true,bevelSize:.02,bevelThickness:.03,bevelSegments:1,curveSegments:26})});
const petal=()=>once('petal',()=>{const n=8,m=5,p=[],f=[];for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){const u=i/n*2-1,v=j/m,w=sin(PI*min(1,.20+.62*v))*(1-.0*v);p.push([u*w*.62,v,.30*v*v+.16*u*u*w-.02])}for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i;f.push([a,a+1,a+n+2,a+n+1])}return sheet(p,f,true)});
const quat=(dir,face)=>{const y=dir.clone().normalize(),x=V().crossVectors(y,face).normalize(),z=V().crossVectors(x,y);return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))};

// ---- pieces built from them
function lancet(w,x,y,z,az,wide,high,glow,trim=SLATE){
 const s=sin(az),c=cos(az);w.emit(archFrame(),trim,[x,y,z],[wide,high/1.9,wide*1.3],az);w.emit(archPane(),glow,[x+s*.06,y,z+c*.06],[wide,high/1.9,1],az,'lamp');
 w.box(OBS,x+s*.14,y+high*.40,z+c*.14,.10*wide/2,high*.80,.12,az);for(const k of [.24,.50])w.box(OBS,x+s*.14,y+high*k,z+c*.14,wide*.78,.09*wide/2,.12,az);w.box(trim,x+s*wide*.12,y-.12*wide,z+c*wide*.12,wide*1.22,.22*wide,wide*.42,az);
}
function pinnacle(w,x,y,z,r,h,c=SLATE,n=6){w.cyl(c,x,y+h*.19,z,r,r*.86,h*.38,n);w.cyl(GILT,x,y+h*.39,z,r*1.22,r*1.22,h*.035,n,0,'metal');w.cyl(ROOF,x,y+h*.68,z,r*1.12,.05,h*.55,n);w.bead(GILT,x,y+h*.97,z,r*.26,r*.42,r*.26,0,'metal')}
function horn(w,pts,r,c=OBS,n=7,f){for(let i=1;i<pts.length;i++){const a=1-(i-1)/(pts.length-1),b=1-i/(pts.length-1);w.bar(c,pts[i-1],pts[i],r*(.12+.88*a),r*(.12+.88*b)*.98,n,f)}}
function curl(x,y,z,az,side,k){const s=sin(az),c=cos(az),o=[];for(let i=0;i<=6;i++){const t=i/6,out=k*(.55*sin(t*2.5)),up=k*(1.15*t);o.push([x+side*c*out,y+up,z-side*s*out])}return o}
function wing(w,x,y,z,side,k,{n=9,face=V(0,0,1),c=OBS,edge=SILVER,spread=1.15,lean=.12,lift=0,under=SLATE}={}){   // fanned feathers, longest near the top
 for(let row=0;row<2;row++)for(let i=0;i<n;i++){
   const t=i/(n-1),a=lift+lean+spread*t**1.12,len=k*(row?.58:1)*(1-.52*t**1.3)*(t<.08?.95:1),d=V(side*sin(a),cos(a),0),along=k*.30*t;
   const p=[x+side*along*.82,y+along*.34-(row?0:0),z+(row?.55:0)*face.z-.10*i*.22*face.z];
   w.emit(blade(),row?under:c,p,[k*.135*(1-.25*t),len,k*.05],quat(V(d.x,d.y,-.10*face.z),face));
   if(!row)for(const e of [1,-1])w.bar(edge,[p[0],p[1],p[2]+e*k*.013*face.z],[p[0]+d.x*len*.93,p[1]+d.y*len*.93,p[2]+e*k*.004*face.z-.093*len*face.z],k*.0065,k*.002,4,'metal');
 }
 horn(w,[0,.2,.45,.7,.95].map(t=>[x+side*k*(.04+.33*t),y+k*(.02+.20*sin(t*2.2)),z+k*.03*face.z]),k*.05,c);
}
function chain(w,a,b,sag,r,c=0x4a4553){const L=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])*1.08,n=max(6,Math.round(L/(r*5)));let q=null;for(let i=0;i<=n;i++){const t=i/n,p=[mix(a[0],b[0],t),mix(a[1],b[1],t)-sag*4*t*(1-t),mix(a[2],b[2],t)];if(q){const m=[0,1,2].map(k=>(p[k]+q[k])/2),d=V(p[0]-q[0],p[1]-q[1],p[2]-q[2]),l=d.length(),o=quat(d,i%2?V(0,.3,1):V(1,.3,0));w.emit(once('link',()=>new T.TorusGeometry(1,.27,4,8)),c,m,[r*1.25,l*.66,r*1.25],o,'metal')}q=p}}
function gargoyle(w,x,y,z,az,k,lamps){   // crouched on its plinth, wings half open, a bowl of fire before it
 const s=sin(az),c=cos(az),at=(u,v,d)=>[x+(u*c+d*s)*k,y+v*k,z+(-u*s+d*c)*k],B=0x39353f,D=0x2a2731;
 w.box(SLATE,...at(0,-.62,0),1.9*k,1.24*k,2.5*k,az);w.box(D,...at(0,-.02,0),2.15*k,.16*k,2.75*k,az);w.box(D,...at(0,-1.2,0),2.2*k,.2*k,2.8*k,az);
 w.bead(B,...at(0,.62,-.45),.62*k,.58*k,.66*k,az,'stone',1);w.bead(B,...at(0,1.10,.08),.54*k,.70*k,.50*k,[0,az,0],'stone',1);w.bead(B,...at(0,1.72,.34),.30*k,.36*k,.34*k,az,'stone',1);
 w.bead(B,...at(0,2.02,.62),.27*k,.25*k,.36*k,az,'stone',1);w.bead(D,...at(0,1.93,.98),.16*k,.13*k,.24*k,az,'stone',1);
 for(const d of [-1,1]){
   w.bead(B,...at(d*.55,.40,-.20),.30*k,.42*k,.52*k,az,'stone',1);w.bar(B,at(d*.62,.30,.10),at(d*.66,.08,.62),.17*k,.13*k,6);w.bar(B,at(d*.42,1.30,.30),at(d*.50,.66,.72),.17*k,.13*k,6);w.bar(B,at(d*.50,.66,.72),at(d*.46,.06,.92),.13*k,.15*k,6);
   w.bead(0xff5a2a,...at(d*.12,2.09,.93),.045*k,.035*k,.03*k,az,'lamp');horn(w,[0,.2,.4,.6,.8,1].map(t=>at(d*(.14+.34*sin(t*2.3)),2.16+.62*t,.50-.42*t)),.085*k,D,5);
   const face=V(s,0,c),side=V(c*d,0,-s*d),root=at(d*.30,1.42,-.28);for(let i=0;i<5;i++){const a=.22+.36*i,L=(1.95-.22*i)*k,q=V(side.x*sin(a),cos(a),side.z*sin(a)).addScaledVector(face,-.42);w.emit(blade(),i%2?D:0x322d3a,root,[.44*k,L,.10*k],quat(q,face))}
 }
 horn(w,[0,.25,.5,.75,1].map(t=>at(.75*sin(t*2.8),.30-.10*t,-1.0-.45*t)),.15*k,B,5);
 w.cyl(D,...at(0,-.30,1.75),.12*k,.34*k,.66*k,7);w.cyl(BRASS,...at(0,.05,1.75),.36*k,.42*k,.12*k,9,0,'metal');w.bead(0xffa24d,...at(0,.32,1.75),.22*k,.36*k,.22*k,0,'lamp',1);lamps.push([...at(0,.36,1.75),5.2*k,0xff9a4c,1.5]);
}
function figure(w,x,y,z,az,k,c,{horns,prop,crown}={}){   // a robed statue
 const s=sin(az),o=cos(az),at=(u,v,d)=>[x+(u*o+d*s)*k,y+v*k,z+(-u*s+d*o)*k];w.box(SLATE===c?OBS:c,...at(0,-.06,0),.74*k,.13*k,.74*k,az);
 w.emit(robe(),c,at(0,0,0),[k,k,k*.82],az);w.bead(c,...at(0,.91,.03),.082*k,.105*k,.092*k,az,'stone',1);w.bead(c,...at(0,.93,-.035),.105*k,.12*k,.085*k,az,'stone',1);
 for(const d of [-1,1]){const up=prop==='torch'&&d>0;w.bar(c,at(d*.16,.75,.02),up?at(d*.27,.90,.10):at(d*.20,.55,.14),.052*k,.042*k,6);w.bar(c,up?at(d*.27,.90,.10):at(d*.20,.55,.14),up?at(d*.24,1.10,.13):at(d*.05,.57,.24),.042*k,.034*k,6);if(horns)horn(w,[0,.33,.66,1].map(t=>at(d*(.06+.13*sin(t*2.4)),.98+.22*t,.02)),.03*k,c,5)}
 if(prop==='scroll'){w.box(PEARL,...at(0,.52,.27),.23*k,.33*k,.02*k,[-.35,az,0,'YXZ']);w.cyl(GILT,...at(0,.68,.21),.018*k,.018*k,.30*k,6,[0,az,PI/2,'YXZ'],'metal')}
 if(prop==='book'){for(const d of [-1,1])w.box(PEARL,...at(d*.07,.60,.27),.14*k,.02*k,.19*k,[.5,az,d*.25,'YXZ'])}
 if(prop==='lyre'){for(const d of [-1,1])horn(w,[0,.33,.66,1].map(t=>at(d*(.04+.12*sin(t*2.5)),.52+.34*t,.26)),.022*k,GILT,5,'metal');w.bar(GILT,at(-.1,.82,.26),at(.1,.82,.26),.012*k,.012*k,5,'metal')}
 if(crown)w.cyl(GILT,...at(0,1.02,0),.075*k,.10*k,.06*k,8,0,'metal');
}
// a player's mask, laughing or weeping: a carved shell, and the dark openings of eyes and mouth laid on its curve with a gilded lip
const faceOf=glad=>once('face'+glad,()=>{
 const bump=(x,y,a,b)=>Math.exp(-((x/a)**2)-((y/b)**2)),deep=(u,v)=>.40*Math.sqrt(max(0,1.02-(u/.78)**2-(v/1.06)**2))+.20*Math.exp(-((u/(.055+.09*max(0,.30-v)))**2))*max(0,min(1,(.40-v)/.42))*max(0,min(1,(v+.16)/.07))
   +.075*bump(abs(u)-.30,v-(glad?.47+.10*(1-abs(u)*2.4):.44+.26*(.42-abs(u))),.24,.085)+(glad?.11*bump(abs(u)-.40,v+.12,.15,.17):.05*bump(abs(u)-.34,v+.02,.12,.24))+.07*bump(u,v+.86,.16,.12);
 const p=[],id=[],n=36,m=13;for(let j=0;j<=m;j++)for(let i=0;i<n;i++){const a=i/n*tau,r=j/m,q=sin(a),u=r*cos(a)*(.68+.09*q-(glad?0:.03)),v=r*q*(q<0&&!glad?1.08:1);p.push(u,v,j===m?-.06:deep(u,v))}
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;id.push(a,a+n,b,b,a+n,b+n)}const skin=new T.BufferGeometry();skin.setAttribute('position',new T.Float32BufferAttribute(p,3));skin.setIndex(id);skin.computeVertexNormals();
 const N=14,cuts=[];for(const d of [-1,1])cuts.push(t=>{const u=t*2-1,h=Math.sqrt(max(0,1-u*u)),x=d*.30+.165*u,y=glad?.20+.10*(1-u*u):.21-.085*u*d;return [x,y+(glad?.075:.055)*h,y-(glad?.012:.085)*h]});
 cuts.push(t=>{const u=t*2-1,h=Math.sqrt(max(0,1-u*u)),x=u*(glad?.40:.31);return glad?[x,-.36+.15*u*u+.02*h,-.36+.15*u*u-.30*h]:[x,-.42-.17*u*u+.13*h,-.42-.17*u*u-.10*h]});
 const q=[],k=[],loops=[];for(const cut of cuts){const top=[],low=[],o=q.length/3;for(let i=0;i<=N;i++){const [x,a,b]=cut(.5-.5*cos(i/N*PI));for(let s=0;s<=4;s++){const y=mix(a,b,s/4);q.push(x,y,deep(x,y)+.014)}top.push(V(x,a,deep(x,a)+.012));low.push(V(x,b,deep(x,b)+.012))}
  for(let i=0;i<N;i++)for(let s=0;s<4;s++){const a=o+i*5+s,b=a+5;k.push(a,a+1,b,b,a+1,b+1)}loops.push(new T.TubeGeometry(new T.CatmullRomCurve3([...top,...low.slice(1,-1).reverse()],true),36,.017,4,true))}
 const holes=new T.BufferGeometry();holes.setAttribute('position',new T.Float32BufferAttribute(q,3));holes.setIndex(k);holes.computeVertexNormals();
 const tears=glad?[]:[[-.37,-.06],[-.40,-.24],[.37,-.02]].map(([x,y])=>[x,y,deep(x,y)]);return {skin,holes,loops,tears};
});
function mask(w,x,y,z,az,k,c,glad){
 const s=sin(az),o=cos(az),at=(u,v,d)=>[x+(u*o+d*s)*k,y+v*k,z+(-u*s+d*o)*k],f=faceOf(glad),K=[k,k,k];
 w.emit(f.skin,c,at(0,0,0),K,az);w.emit(f.holes,0x08060c,at(0,0,0),K,az);for(const l of f.loops)w.emit(l,GILT,at(0,0,0),K,az,'metal');for(const [u,v,d] of f.tears)w.bead(0xbfe0ff,...at(u,v,d),.045*k,.075*k,.04*k,az,'metal',1);
 for(const d of [-1,1])for(let i=0;i<4;i++)w.emit(blade(),i%2?0xd8a85e:GILT,at(d*(.18+.15*i),.93-.10*i*i*.55,.10-.05*i),[.15*k,(.46-.04*i)*k,.06*k],quat(V(d*(.35+.33*i)*o,1,-d*(.35+.33*i)*s),V(s,0,o)),'metal');
}

// ---- things that move, one draw each, and only while somebody is near enough to see them
const LIT='uniform float uDark;';
function drift(parent,time,{n,at,radius,rise,fall,size,colour,seed=3,geo}){   // quills or petals in the air
 const g=new T.InstancedBufferGeometry();const b=geo;g.index=b.index;g.setAttribute('position',b.attributes.position);g.setAttribute('normal',b.attributes.normal);const R=seeded(seed),a=new Float32Array(n*4);for(let i=0;i<n;i++)a.set([R(),R(),R(),R()],i*4);g.setAttribute('aSeed',new T.InstancedBufferAttribute(a,4));g.instanceCount=n;
 const m=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{uTime:time,uDark:night,uHue:{value:new T.Color(colour)},uBox:{value:new T.Vector4(radius,rise,fall,size)}},
  vertexShader:`attribute vec4 aSeed;uniform float uTime;uniform vec4 uBox;varying vec3 vN;varying float vA;
   mat3 turn(vec3 a){vec3 s=sin(a),c=cos(a);return mat3(c.y,0.,-s.y,0.,1.,0.,s.y,0.,c.y)*mat3(1.,0.,0.,0.,c.x,s.x,0.,-s.x,c.x)*mat3(c.z,s.z,0.,-s.z,c.z,0.,0.,0.,1.);}
   void main(){float t=uTime*uBox.z*(.7+.6*aSeed.x)+aSeed.y;float f=fract(t),k=floor(t);float r=uBox.x*sqrt(fract(aSeed.z+k*.37)),a=6.2832*aSeed.w+k*2.4+uTime*.10*(aSeed.x-.3);
    mat3 q=turn(vec3(uTime*(.5+aSeed.x)+aSeed.y*6.,uTime*.4*(aSeed.z-.5)+aSeed.w*6.,.8*sin(uTime*1.3+aSeed.z*9.)));vA=smoothstep(0.,.08,f)*(1.-smoothstep(.90,1.,f));
    vec3 p=q*(position-vec3(0.,.5,0.))*uBox.w*(.7+.6*aSeed.y)*vA;p+=vec3(r*cos(a)+2.*sin(uTime*.7+aSeed.x*9.),uBox.y*(1.-f),r*sin(a)+2.*cos(uTime*.6+aSeed.y*9.));vN=normalize(mat3(modelMatrix)*q*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader:LIT+`uniform vec3 uHue;varying vec3 vN;varying float vA;void main(){float l=.42+.58*abs(dot(normalize(vN),normalize(vec3(.4,.8,.45))));gl_FragColor=vec4(uHue*l*mix(1.,.38,uDark),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`});
 const o=new T.Mesh(g,m);o.position.set(...at);o.frustumCulled=false;o.raycast=()=>{};o.name='Drifting';parent.add(o);return o;
}
function flames(parent,time,list){   // [x,y,z,width,height,colour]: tongues that always face you
 const g=new T.InstancedBufferGeometry(),q=new T.PlaneGeometry(1,1);g.index=q.index;g.setAttribute('position',q.attributes.position);g.setAttribute('uv',q.attributes.uv);const a=[],c=[];for(const [x,y,z,w,h,k] of list){a.push(x,y,z,w,h);const t=new T.Color(k);c.push(t.r,t.g,t.b)}
 const ib=new T.InstancedInterleavedBuffer(new Float32Array(a),5);g.setAttribute('aAt',new T.InterleavedBufferAttribute(ib,3,0));g.setAttribute('aSize',new T.InterleavedBufferAttribute(ib,2,3));g.setAttribute('aHue',new T.InstancedBufferAttribute(new Float32Array(c),3));g.instanceCount=list.length;
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{uTime:time,uDark:night},
  vertexShader:`attribute vec3 aAt,aHue;attribute vec2 aSize;varying vec2 vU;varying vec3 vC;varying float vP;void main(){vU=uv;vC=aHue;vP=aAt.x*.7+aAt.z*1.3;vec4 e=modelViewMatrix*vec4(aAt,1.);vec3 up=normalize((modelViewMatrix*vec4(0.,1.,0.,0.)).xyz);float k=length((modelViewMatrix*vec4(0.,1.,0.,0.)).xyz);vec3 r=normalize(cross(up,e.xyz));
   e.xyz+=(r*position.x*aSize.x+up*(position.y+.5)*aSize.y)*k;gl_Position=projectionMatrix*e;}`,
  fragmentShader:`uniform float uTime,uDark;varying vec2 vU;varying vec3 vC;varying float vP;float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
   void main(){vec2 p=vec2(vU.x*2.-1.,vU.y);float t=uTime*2.6+vP;float w=n(vec2(p.x*2.6+vP,p.y*3.-t))*.6+n(vec2(p.x*6.-vP,p.y*7.-t*1.7))*.4;p.x+=(w-.5)*1.1*p.y;float tall=.62+.38*n(vec2(vP,t*.6));float y=p.y/tall;float b=(1.-smoothstep(.0,1.,abs(p.x)/(.72*pow(max(0.,1.-y),.72)+.02)))*step(y,1.);b*=.55+.75*w;
    vec3 c=mix(vC,vec3(1.,.97,.93),smoothstep(.45,1.,b)*.8);gl_FragColor=vec4(c*b*mix(.75,1.25,uDark),1.);}`});
 const o=new T.Mesh(g,m);o.frustumCulled=false;o.raycast=()=>{};o.renderOrder=4;o.name='Tongues of fire';parent.add(o);return o;
}
function bolts(parent,time,strands,colour){   // violet lightning strung between two points, struck afresh several times a second
 const p=[],s=[],id=[];for(const [a,b,sag,r] of strands){const n=22,base=p.length/3,seed=p.length*.137;for(let i=0;i<=n;i++){const t=i/n;for(const d of [-1,1]){p.push(mix(a[0],b[0],t),mix(a[1],b[1],t)-sag*4*t*(1-t),mix(a[2],b[2],t));s.push(t,d*r,seed)}if(i){const k=base+i*2;id.push(k-2,k-1,k,k,k-1,k+1)}}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('aRun',new T.Float32BufferAttribute(s,3));g.setIndex(id);
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,uniforms:{uTime:time,uDark:night,uHue:{value:new T.Color(colour)}},
  vertexShader:`attribute vec3 aRun;uniform float uTime;varying float vD,vS;float h(float x){return fract(sin(x*91.7)*4375.5)*2.-1.;}void main(){float k=floor(uTime*9.+aRun.z*3.),e=sin(3.1416*aRun.x),i=aRun.x*22.;vec3 q=position+vec3(h(i+k*7.1+aRun.z),h(i*1.7+k*3.3+aRun.z),h(i*2.3+k*5.9+aRun.z))*1.35*e;vec4 v=modelViewMatrix*vec4(q,1.);v.xy+=vec2(.6,.8)*aRun.y;vD=sign(aRun.y);vS=.55+.45*h(k+aRun.z);gl_Position=projectionMatrix*v;}`,
  fragmentShader:`uniform vec3 uHue;uniform float uDark;varying float vD,vS;void main(){float a=1.-abs(vD);gl_FragColor=vec4((uHue*a*1.3+vec3(1.)*pow(a,5.))*vS*mix(.7,1.2,uDark),1.);}`});
 const o=new T.Mesh(g,m);o.frustumCulled=false;o.raycast=()=>{};o.renderOrder=4;o.name='Lightning';parent.add(o);return o;
}
function wyverns(parent,time,list){   // [radius, height, speed, size, phase, tilt]
 const p=[],f=[],put=(a,b,c,k)=>{for(const q of [a,b,c,c,b,a]){p.push(...q);f.push(k*abs(q[0]))}},ring=(z,r,y)=>[0,1,2,3,4,5].map(i=>[r*.8*cos(i*PI/3),y+r*sin(i*PI/3),z]);
 const S=[[2.35,.05,.42],[2.0,.16,.40],[1.7,.15,.30],[1.3,.13,.16],[.8,.24,.02],[.2,.30,0],[-.5,.22,.0],[-1.3,.12,.06],[-2.2,.06,.02],[-3.1,.02,.10]].map(([z,r,y])=>ring(z,r,y));
 for(let i=1;i<S.length;i++)for(let j=0;j<6;j++){const k=(j+1)%6;for(const t of [[S[i-1][j],S[i][j],S[i][k]],[S[i-1][j],S[i][k],S[i-1][k]]]){p.push(...t[0],...t[1],...t[2]);f.push(0,0,0)}}
 for(const d of [-1,1]){const a=[d*.18,.12,.65],e=[d*1.25,.30,1.0],t=[d*3.1,.10,.35],u=[[d*2.55,.0,-.75],[d*1.75,.0,-1.05],[d*.95,.0,-1.0],[d*.16,.05,-.55]];put(a,e,u[3],1);put(e,u[2],u[3],1);put(e,u[1],u[2],1);put(e,u[0],u[1],1);put(e,t,u[0],1);put([d*.08,.52,1.98],[d*.10,.44,1.85],[d*.26,.82,1.55],0);put([0,.10,-3.0],[d*.30,.10,-3.35],[0,.10,-3.7],0)}
 const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('aFlap',new T.Float32BufferAttribute(f,1));const a=new Float32Array(list.length*4),b=new Float32Array(list.length*2);list.forEach(([r,h,s,k,q,t],i)=>{a.set([r,h,s,k],i*4);b.set([q,t],i*2)});g.setAttribute('aFly',new T.InstancedBufferAttribute(a,4));g.setAttribute('aFly2',new T.InstancedBufferAttribute(b,2));g.instanceCount=list.length;
 const m=new T.ShaderMaterial({uniforms:{uTime:time,uDark:night},vertexShader:`attribute float aFlap;attribute vec4 aFly;attribute vec2 aFly2;uniform float uTime;varying vec3 vW;
   void main(){float t=uTime*aFly.z+aFly2.x,beat=uTime*(4.2+aFly2.y)+aFly2.x*3.,glide=smoothstep(-.2,.5,sin(uTime*.45+aFly2.x*2.));vec3 p=position;p.y+=aFlap*(.10+mix(.10,.62,glide)*sin(beat-aFlap*.55));p.y-=.10*glide*sin(beat);
    float bank=.38,cb=cos(bank),sb=sin(bank);p.xy=mat2(cb,sb,-sb,cb)*p.xy;p*=aFly.w;vec3 c=vec3(sin(t)*aFly.x,aFly.y+3.*sin(t*2.3+aFly2.x),cos(t)*aFly.x*.82);float y=t+1.5708;p.xz=mat2(cos(y),-sin(y),sin(y),cos(y))*p.xz;vec4 w=modelMatrix*vec4(c+p,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:LIT+`varying vec3 vW;void main(){vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));float l=.35+.65*max(0.,dot(n,normalize(vec3(.4,.8,.45))));gl_FragColor=vec4(vec3(.070,.058,.090)*l*mix(1.6,.55,uDark),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`});
 const o=new T.Mesh(g,m);o.frustumCulled=false;o.raycast=()=>{};o.name='Ashgrave wyverns';parent.add(o);return o;
}

// ==== Arbitration Steps: the devils' court. D stretches the stair to the length of its site.
function court({w,f,lamps,D,fine,time}){
 const back=-80*D,side=22.9,mid=-65.5*D;
 // the bare block under the judgment seat becomes a chapel front
 for(const x of [-15,0,15])lancet(w,x,x?5:4,back-.7,PI,x?8.4:10,x?25:29,x?GLASS:0xb894ff);
 for(const d of [-1,1])for(const z of [-58.5,-72.5])lancet(w,d*(side+.7),5,z*D,d*PI/2,8.2,24,GLASS);
 for(const d of [-1,1])for(const [x,z] of [[side-.4,back+.4],[7.6,back-.6],[side+.6,mid],[side-.2,-51.6*D]]){const y=43;w.box(SLATE,d*x,y*.47,z,3.4,y*.94,3.4);w.box(OBS,d*x,2.2,z,4.8,4.4,4.8);w.box(SLATE,d*x,y*.60,z,4.1,1.1,4.1);if(z!==back-.6)pinnacle(w,d*x,y-2.4,z,1.75,17)}
 w.box(OBS,0,41.6,back-.5,2*side+2.6,2.2,2.2);w.box(GILT,0,43.0,back-.7,2*side+3,.5,2.2,0,'metal');for(const d of [-1,1]){w.box(OBS,d*(side+.5),41.6,mid,2.2,2.2,29*D);w.box(GILT,d*(side+.7),43.0,mid,2.2,.5,29*D+1,0,'metal')}
 // the scales, hung on the back wall
 {const y=38.6,z=back-1.1;w.bar(GILT,[0,34.6,z],[0,41.2,z],.36,.2,6,'metal');w.bar(GILT,[-6,y+.9,z],[6,y+.9,z],.26,.26,6,'metal');for(const d of [-1,1]){for(const u of [-1.4,1.4])w.bar(GILT,[d*6,y+.9,z],[d*6+u,y-3.2,z],.07,.07,4,'metal');w.emit(half(),GILT,[d*6,y-3.2,z],[1.9,-1.1,1.0],0,'metal')}}
 // black wings behind the seat, and the crescent between their tips
 for(const d of [-1,1])wing(w,d*5.2,48,back+3.2,d,56,{n:10,lean:.30,spread:.92});
 w.emit(blade(),OBS,[0,50,back+4],[8.6,34,3],0);w.bar(SILVER,[0,52,back+5.1],[0,80,back+4.6],.3,.08,5,'metal');
 w.emit(crescent(),0xe8ecff,[0,101,back+3],[8.4,8.4,8.4],[0,0,2.45],'lamp');lamps.push([0,101,back+4,58,0xc9d2ff,.95]);
 // a tribune before the seat, and the drapes over it
 const dz=-59.5*D;w.box(OBS,0,54.4,dz,10.4,4.6,3.4);w.box(SLATE,0,57.0,dz,11.8,.7,4.3);w.box(GILT,0,52.2,dz,11.2,.4,4,0,'metal');for(const d of [-1,1])w.box(GILT,d*4.7,54.5,dz+1.75,.4,4.1,.3,0,'metal');w.emit(crescent(),GILT,[.5,54.6,dz+1.8],[1.35,1.35,.9],[0,0,2.45],'metal');
 for(const d of [-1,1]){f.emit(swag(),PLUM,[d*19.6,62.5,mid],[18*D,13,4],PI/2);f.emit(swag(),VIOLET,[d*9.7,65.5,-75*D+1.2],[19,13,4],0);f.emit(drape(),PLUM,[d*17.6,61,-75*D+1.4],[-d*6,17,2.4],0)}
 // white fire on every landing
 for(let i=0;i<5;i++){const y=(i+1)*8.63,z=(83.08-i*28.52-12*1.736-1.5)*D;if(i===4)continue;for(const d of [-1,1]){w.cyl(OBS,d*12.4,y+1.9,z,.95,.6,3.7,8);w.cyl(SILVER,d*12.4,y+4.1,z,.7,1.6,1.1,10,0,'metal');fine.fire.push([d*12.4,y+4.3,z,3.6,7.4,0xc9ccff]);lamps.push([d*12.4,y+6.2,z,15,0xd6d8ff,1.25])}}
 // two horned advocates at the foot
 for(const d of [-1,1]){w.box(OBS,d*26.6,3,77*D,7.6,6,7.6);w.box(GILT,d*26.6,6.1,77*D,8.2,.4,8.2,0,'metal');figure(w,d*26.6,7,77*D,-d*.25,17,0x4b4657,{horns:true,prop:'scroll'})}
 fine.drift={n:26,at:[0,44,-62*D],radius:36,rise:52,fall:.045,size:3.1,colour:0xf3f4ff,geo:blade()};
}

// ==== Ashgrave Manor
function manor({w,f,lamps,fine}){
 // the keep between the horns: a brow of spikes, two red eyes, and the tallest spire on this side of the river
 const kz=-5;w.box(SLATE,0,115,kz,21,60,21);for(const d of [-1,1]){w.box(OBS,d*10.6,116,kz+10.6,2.8,64,2.8);w.box(OBS,d*10.6,116,kz-10.6,2.8,64,2.8);for(const z of [kz+10.6,kz-10.6])pinnacle(w,d*10.6,146,z,1.9,20)}
 w.box(OBS,0,145.6,kz,24,2.4,24);w.box(GILT,0,147.1,kz,24.6,.6,24.6,0,'metal');w.cyl(ROOF,0,166,kz,13.4,.4,38,8,PI/8);for(let i=0;i<8;i++){const a=i*PI/4+PI/8;w.bar(GILT,[13.2*sin(a),147.4,kz+13.2*cos(a)],[.4*sin(a),185,kz+.4*cos(a)],.26,.12,4,'metal')}w.bead(GILT,0,186,kz,1.1,2.2,1.1,0,'metal');horn(w,[[0,187,kz],[0,191,kz],[0,196,kz]],.6,OBS);
 for(const s of [1,-1]){for(const d of [-1,1]){w.emit(blade(),0xff3b22,[d*1.8,132.6,kz+s*10.75],[2.7,7.4,.6],[0,0,-d*1.12],'lamp');lamps.push([d*4.8,134.2,kz+s*11.6,17,0xff4426,1.3]);horn(w,[0,.25,.5,.75,1].map(t=>[d*(1.4+9*t),136.6+3.4*t*t+.6*t,kz+s*(11.3+1.2*sin(t*3))]),.95,OBS)}lancet(w,0,117.5,kz+s*10.6,s>0?0:PI,7,12.6,AMBER)}
 // crests along the ridge and up the gables
 for(let i=0;i<=24;i++){const z=31-i*2.95;if(abs(z-kz)<12)continue;w.cyl(OBS,0,117+(i%4?1.6:3),z,.62,.03,i%4?3.6:7,4)}
 for(const [z,s] of [[32.6,1],[-40.6,-1]])for(const d of [-1,1]){for(let i=0;i<8;i++){const t=(i+.5)/8,x=d*mix(40,1.5,t),y=mix(74.2,116.2,t);horn(w,curl(x,y,z,0,d,4.6),.62,OBS,5)}pinnacle(w,d*40,66,z,2.5,33);w.box(SLATE,d*40,36,z,4.6,62,4.6);w.box(OBS,d*40,7,z+s*.6,6.4,8,6.4)}
 for(const [z,s] of [[32.4,1],[-40.4,-1]])for(const d of [-1,1]){w.box(SLATE,d*20.6,38,z,3.2,68,3);pinnacle(w,d*20.6,70,z+s*.4,1.6,16);for(const x of [19.4])pinnacle(w,d*x,35,s>0?50.6:-59,2,22);w.box(SLATE,d*19.4,21,s>0?50.6:-59,3.4,32,3.4)}
 // dormers in the great roof
 for(const d of [-1,1])for(const z of [18.5,-25]){const x=d*27;w.box(SLATE,d*22,88,z,13,13,10.6);for(const s of [-1,1])w.box(ROOF,d*22.5,97.6,z+s*3.1,15,.9,8.8,[s*.86,0,0]);w.bar(GILT,[d*14.5,100.9,z],[d*30.2,100.9,z],.3,.3,5,'metal');lancet(w,d*28.6,82.6,z,d*PI/2,6.2,11.4,AMBER);pinnacle(w,d*29.6,96,z,.9,10)}
 for(const [x,z] of [[-31,-7],[31,-3]]){for(const o of [-2,2])w.cyl(SLATE,x,96+o,z+o,1.5,1.3,32,7);w.box(OBS,x,86,z,6,14,8);lamps.push([x,113,z,13,0xff9a55,.5])}
 // a crown of small horns on every tower, and a gallery under it
 for(const [z,y,r] of [[20,61,13],[-28.5,73.5,13.2]])for(const d of [-1,1]){const x=d*50.5;for(let i=0;i<8;i++){const a=(i+.5)*PI/4,p=[];for(let k=0;k<=5;k++){const t=k/5;p.push([x+sin(a)*(r+2.6*sin(t*2.7)),y+7.2*t,z+cos(a)*(r+2.6*sin(t*2.7))])}horn(w,p,.8,OBS,5)}
  w.cyl(OBS,x,y-17,z,11.8,14,2.2,16);w.band(GILT,x,y-15.6,z,14,.22,undefined,'metal',28);for(let i=0;i<16;i++){const a=i*tau/16;f.bar(0x4a4553,[x+13.4*sin(a),y-16,z+13.4*cos(a)],[x+13.4*sin(a),y-12.4,z+13.4*cos(a)],.16,.05,4,'metal')}f.band(0x4a4553,x,y-13,z,13.4,.16,undefined,'metal',28);w.cyl(OBS,x,y+42,z,.6,.05,11,5)}
 // keepers on the drive, their bowls, and the chains
 for(const d of [-1,1]){gargoyle(w,d*25,10.8,51.5,-d*.12,5.2,lamps);chain(w,[d*25,15,49],[d*18.6,31,51.5],4,.42);chain(w,[d*50,58,31.5],[d*15,92,33.6],13,.62);chain(w,[d*50,72,-40],[d*15,92,-41.6],13,.62)}
 // the railings, with the two gates left open
 for(let i=0;i<120;i++){const a=i*tau/120,gate=q=>{const u=abs(((q+PI)%tau)-PI);return u<.62||abs(q%tau-PI)<.36};if(gate(a))continue;const x=64.4*sin(a),z=64.4*cos(a),big=i%6===0;f.bar(OBS,[x,4,z],[x,big?13.4:11,z],big?.5:.2,big?.4:.16,5,'metal');f.cyl(big?GILT:OBS,x,big?14.4:11.9,z,big?.75:.4,.02,big?2.4:1.8,4,0,'metal');
  const b=a+tau/120;if(!gate(b))for(const y of [5.6,9.9])f.bar(OBS,[x,y,z],[64.4*sin(b),y,64.4*cos(b)],.17,.17,4,'metal')}
 for(const d of [-1,1])for(const s of [1,-1]){const a=s>0?.61:.35,x=d*64.4*sin(a),z=s*64.4*cos(a);w.box(SLATE,x,10,z,4,14,4);w.box(GILT,x,17.2,z,4.8,.5,4.8,0,'metal');w.bead(AMBER,x,19.4,z,1.2,1.9,1.2,0,'lamp',1);lamps.push([x,19.4,z,17,0xffb06a,1.2])}
 fine.wyverns=[[88,150,.20,6.4,0,.3],[66,172,-.0,5.2,2.2,.9],[104,122,.16,5.0,4.1,.6]].map(q=>(q[2]=q[2]||.25,q));
}

// ==== Whispertube Tenements: [x of the ridge, half width, eaves, ridge, z from, z to]
function tenements({w,f,lamps,fine}){
 const B=[[31,15,35,48.2,17.5,49],[31,15,35,48.2,-49,-18],[33.5,15,46.6,59.6,-15.3,15.4],[-31,15,30.5,43.8,17.5,49],[-31,15,30.5,43.8,-49,-18],[-33.7,15,42,55,-15.3,15.4]],R=seeded(77);
 const tube=(pts,r,c=BRASS)=>{for(let i=1;i<pts.length;i++){w.bar(c,pts[i-1],pts[i],r,r,7,'metal');w.bead(c,...pts[i],r*1.04,r*1.04,r*1.04,0,'metal',1)}},bell=(x,y,z,dir,k,c=BRASS)=>w.emit(trumpet(),c,[x,y,z],[k,k,k],quat(dir,abs(dir.y)>.9?V(0,0,1):V(0,1,0)),'metal');
 B.forEach(([cx,hw,eave,ridge,z0,z1],b)=>{
  const d=Math.sign(cx),x=cx+d*hw+d*.25,mid=(z0+z1)/2,tall=b%3===2,floors=tall?3:2,end=z0>0?1:-1;
  // three lit windows to a floor on the street side, tubes climbing between them, and papers pinned beside
  for(let k=0;k<floors;k++){const y=5.4+k*(tall?14.2:eave*.5-1.5);for(let i=0;i<3;i++){const z=mid+(i-1)*9.4;if(tall&&k===1&&i===1)continue;lancet(w,x,y,z,d*PI/2,4.5,8.6,R()<.62?AMBER:GLASS)}}
  for(const i of [-1,1]){const z=mid+i*4.7,top=eave-3+R()*2;tube([[x+d*.7,3,z],[x+d*.7,top,z],[x+d*2.6,top+2.2,z]],.62);bell(x+d*2.4,top+2.0,z,V(d,.18,0),4.6);for(const h of [8,17,26])if(h<top)w.box(OBS,x+d*.5,h,z,1.0,.5,1.9);
   for(let j=0;j<(tall?4:3);j++){const y=6+j*8.6+R()*2,k=2.2+R()*2.2;if(y>top-3)continue;const s=R()<.5?-1:1;tube([[x+d*.7,y,z],[x+d*.9,y,z+s*1.3]],.34);bell(x+d*.5,y,z+s*1.5,V(d,.05,s*.12),k,[0xc79045,0xa8743c,0xd6a75c][j%3])}}
  for(let i=0;i<13;i++){let z=0;do z=(R()-.5)*(z1-z0-3);while(abs(z)<3.3||abs(abs(z)-9.4)<3.3);f.box([PEARL,0xe2cfa8,0xf6efdd][i%3],x+d*.16,4+R()*(eave-9),mid+z,.07,1.7+R(),1.15+R()*.5,[R()*.36-.18,0,0])}
  // the great listening horns on the roof, a dormer each side, chimneys
  const k=tall?14:11.5,zz=tall?0:mid+end*4;w.cyl(OBS,cx,ridge+.6,zz,2.6,2.1,4.2,10);w.band(BRASS,cx,ridge+2.6,zz,2.3,.34,undefined,'metal',16);tube([[cx,ridge+1,zz],[cx,ridge+5,zz],[cx+d*1.6,ridge+7.4,zz+end*1.2]],1.05);bell(cx+d*1.2,ridge+7,zz+end*.9,V(d*.86,.42,tall?0:end*.55),k);if(tall)bell(cx-d*.2,ridge+6.4,zz,V(-d*.8,.5,.25),11);
  for(const s of [-1,1]){const u=cx+s*hw*.56,y=mix(ridge,eave,.56);for(const z of tall?[mid-8,mid+8]:[mid-end*7]){w.box(SLATE,u-s*1.2,y+1.6,z,6.6,6.6,5.6);for(const q of [-1,1])w.box(ROOF,u-s*.6,y+6.2,z+q*1.7,8.4,.55,4.9,[q*.80,0,0]);lancet(w,u+s*2.2,y-.7,z,s*PI/2,3.3,5.6,AMBER)}}
  for(const z of [mid-end*12]){w.box(SLATE,cx+d*3,ridge+2.4,z,3.4,9,3);w.box(OBS,cx+d*3,ridge+7.1,z,4.1,.9,3.7);for(const o of [-.8,.8])w.cyl(0x7a4a38,cx+d*3+o,ridge+8.6,z,.55,.45,2.6,7)}
  // the street fronts
  if(!tall)for(const o of [-9.6,9.6]){lancet(w,cx+o,5.5,end*49.3,end>0?0:PI,4.3,9.2,AMBER);lancet(w,cx+o,eave*.56,end*49.3,end>0?0:PI,4.3,9.2,o*d>0?AMBER:GLASS);}
  if(!tall){w.band(BRASS,cx,ridge-6.6,end*49.7,2.9,.34,[0,0,0],'metal',22);w.bead(AMBER,cx,ridge-6.6,end*49.5,2.6,2.6,.2,0,'lamp',1);if(end<0)lancet(w,cx,5,end*49.3,PI,6,12,AMBER)}
  if(!tall)for(const s of [-1,1])horn(w,curl(cx,ridge,end*50.4,0,s,5.4),.55,OBS,5);
 });
 // a curved gallery hung on each of the tall middle blocks, where people come out to listen
 for(const d of [-1,1]){const x=d*48.8,y=17.6;for(let i=0;i<=12;i++){const a=(i/12-.5)*PI,u=[x+d*5.4*cos(a),y,7.2*sin(a)];w.bar(OBS,[u[0],y,u[2]],[u[0],y+3.3,u[2]],.18,.14,4,'metal');if(i){const b=((i-1)/12-.5)*PI;for(const h of [.3,3.3])w.bar(h>1?BRASS:OBS,[x+d*5.4*cos(b),y+h,7.2*sin(b)],[u[0],y+h,u[2]],.2,.2,4,'metal')}}
  w.emit(once('shelf',()=>new T.CylinderGeometry(1,.55,1,20,1,false,0,PI)),SLATE,[x-d*.2,y-.7,0],[7.4,1.5,5.6],d>0?0:PI);lancet(w,x-d*.4,18.4,0,d*PI/2,5.6,11,0xffdca0);w.bead(AMBER,x+d*1.6,31.6,0,.7,1.1,.7,0,'lamp',1);lamps.push([x+d*1.8,31.4,0,19,0xffc27c,1.2])}
 for(const d of [-1,1])for(const z of [-33,0,33])lamps.push([d*50,z?14:12,z,24,0xffbe78,.55]);
 // letters on lines across the lanes at either end
 for(const [z,y0,y1] of [[45,29,33],[30,29.5,34],[-32,29.5,34],[-46,29,33]]){const n=13;let q=null;for(let i=0;i<=n;i++){const t=i/n,p=[mix(-16,16,t),mix(y0,y1,t)-3.2*4*t*(1-t),z];if(q){f.bar(OBS,q,p,.07,.07,3);f.box([PEARL,0xe8d3ae,0xd9c4ff][i%3],(p[0]+q[0])/2,(p[1]+q[1])/2-1.05,z,1.35,1.9,.06,[.12*sin(i*2),.2*sin(i),.10*sin(i*3)])}q=p}}
}

// ==== Rose Stage
function rose({w,f,lamps,fine}){
 const z=-49.2,cy=55,top=x=>99.2-12.4*(x/66)**2;
 // the rose, opened petal by petal on the back of its wall, as it is on the front
 for(const [n,r,L,open,c] of [[9,13,17.6,.10,0x7c1326],[8,10,17,.20,0x8e1a2e],[7,7,14,.36,0xa22338],[6,4.2,11,.58,0xb42d42],[5,2,8,.86,0xc13a4d],[4,.6,5.2,1.15,0xa42236]])for(let i=0;i<n;i++){const a=(i+(n%2)*.5)*tau/n+r*.11,d=V(sin(a)*cos(open),cos(a)*cos(open),-sin(open));w.emit(petal(),i%2?c:new T.Color(c).multiplyScalar(.88).getHex(),[sin(a)*r,cy+cos(a)*r,z-1.0-(13-r)*.16],[L*1.04,L,L*.9],quat(d,V(-sin(a)*.0,0,-1)))}
 w.bead(0x6f1022,0,cy,z-5.4,2.4,2.4,3.2,0,'stone',1);
 for(const s of [-1,1]){const q=s<0?z-.6:-40.6;w.band(TAN,0,cy,q,33.6,2.1,[0,0,0],'stone',56);w.band(GILT,0,cy,q+s*1.4,31.4,.5,[0,0,0],'metal',56);
  // a carved wreath about it, leaf and bud
  for(let i=0;i<34;i++){const a=i*tau/34;if(cy+36.8*cos(a)<41)continue;for(const e of [-1,1]){const d=V(sin(a+e*.9),cos(a+e*.9),s*.25);w.emit(blade(),e>0?SAND:TAN,[36.6*sin(a),cy+36.6*cos(a),q+s*.2],[3.0,6.2,2.2],quat(d,V(0,0,s)))}if(i%2)w.bead(0xa83243,37*sin(a),cy+37*cos(a),q+s*.8,1.25,1.25,1.1,0,'stone',1)}}
 // piers and a cornice give the long wall its bones
 for(const x of [-60,-44,44,60]){const h=top(x);w.box(TAN,x,h*.5,z-1.6,4.6,h-1,4.2);w.box(SAND,x,h*.62,z-1.8,5.6,1.4,5);w.box(SAND,x,h*.30,z-2.2,6.2,1.4,6);w.box(TAN,x,h*.15,z-2.6,5.8,h*.3,6);w.cyl(GILT,x,h+3.4,z+3.6,1.9,1.9,.5,8,0,'metal');w.bead(0xa83243,x,h+5.6,z+3.6,2.1,2.0,2.1,0,'stone',1);w.box(TAN,x,h+1.4,z+3.6,4.6,3.4,7)}
 for(const x of [-52,52]){lancet(w,x,48,z-.3,PI,7.6,25,0xe9a08f,TAN)}
 for(let i=0;i<22;i++){const a=mix(-66,66,i/22),b=mix(-66,66,(i+1)/22),y0=top(a),y1=top(b),m=(a+b)/2,l=Math.hypot(b-a,y1-y0);w.box(SAND,m,(y0+y1)/2+.5,-44.9,l+.3,1.9,11.4,[0,0,Math.atan2(y1-y0,b-a)]);w.box(GILT,m,(y0+y1)/2+1.6,-44.9,l+.3,.4,10.4,[0,0,Math.atan2(y1-y0,b-a)],'metal')}
 // the crown over the middle: a gilded rose between two curling leaves
 {const y=101.4;for(const s of [-1,1])for(let i=0;i<4;i++)w.emit(blade(),GILT,[s*(2+i*3.1),y-.2,-44.9],[3.6,11.5-2.1*i,2.6],quat(V(s*(.35+.28*i),1,0),V(0,0,1)),'metal');for(let i=0;i<7;i++){const a=i*tau/7;w.emit(petal(),0xb22a3e,[1.4*sin(a),y+5.2,-44.9+1.4*cos(a)],[5.4,6,4.6],quat(V(sin(a)*.8,.75,cos(a)*.8),V(sin(a),0,cos(a))))}w.bead(0x8c172b,0,y+7.2,-44.9,2.2,3,2.2,0,'stone',1)}
 // thirty bays: long ruby hangings in every other one, a garland over each
 for(let i=0;i<30;i++){const a=i*tau/30,x=sin(a),q=cos(a);
  if(i%2&&i!==15)f.emit(flag(),i%4===1?RUBY:0x74152a,[100.8*x,33.4,100.8*q],[8.2,23,3],a);if(i%2&&i!==15){w.bar(GILT,[100.9*x-4.8*q,33.6,100.9*q+4.8*x],[100.9*x+4.8*q,33.6,100.9*q-4.8*x],.32,.32,5,'metal');f.emit(crescent(),GILT,[101.4*x,24,101.4*q],[1.9,1.9,1.2],[0,a,2.45,'YXZ'],'metal')}
  const b=a+tau/60;for(let k=0;k<9;k++){const t=k/8,u=a-tau/60+t*tau/30,y=38.2-3.1*4*t*(1-t);f.bead(k%2?LEAF:0x4c4a30,102.4*sin(u),y,102.4*cos(u),1.7,1.1,1.1,u,'matte');if(k%4===0||k===2||k===6)f.bead(k%4?0xb98a78:0x8f1f33,103.2*sin(u),y+.3,103.2*cos(u),k%4?.8:1.5,k%4?.8:1.35,k%4?.8:1.3,u,'matte',1)}}
 // the muses on the rim
 const P=['lyre','book','scroll','torch'];for(let i=0;i<12;i++){const a=(i+.5)*tau/12;w.cyl(SAND,91.5*sin(a),41.4,91.5*cos(a),3.4,3,6.4,10);w.cyl(GILT,91.5*sin(a),44.7,91.5*cos(a),3.3,3.3,.4,10,0,'metal');figure(w,91.5*sin(a),45.6,91.5*cos(a),a+PI,15,0xb89c82,{prop:P[i%4],crown:i%3===0})}
 fine.drift={n:70,at:[0,22,-6],radius:62,rise:70,fall:.030,size:1.7,colour:0xb3263b,geo:petal(),seed:9};
}

// ==== Dramatorium: the opera house
function opera({w,f,lamps,fine}){
 const dz=-32.5,bone=0xf4ecdc;
 // a drum and a ribbed dome over the stage, so that it is known from any side
 w.cyl(SLATE,0,50.4,dz,18.4,17.2,8.4,16);w.cyl(GILT,0,54.9,dz,18.2,18.2,.6,16,0,'metal');w.cyl(SLATE,0,60.6,dz,15.6,15.6,11,16);
 for(let i=0;i<8;i++){const a=(i+.5)*PI/4;lancet(w,15.5*sin(a),56.2,dz+15.5*cos(a),a,5.4,9.2,i%2?GLASS:AMBER);const b=i*PI/4;w.box(SLATE,16.2*sin(b),60.4,dz+16.2*cos(b),2,11.4,2.2,b);pinnacle(w,16.8*sin(b),64.6,dz+16.8*cos(b),1.1,10)}
 w.cyl(OBS,0,66.8,dz,17.4,17.4,1.5,16);w.cyl(GILT,0,67.8,dz,17,17,.5,16,0,'metal');w.emit(half(),0x37204f,[0,68,dz],[15.8,17,15.8]);
 for(let i=0;i<16;i++){const a=i*PI/8;let q=null;for(let k=0;k<=7;k++){const t=k/7*1.44,p=[16*cos(t)*sin(a),68+17.2*sin(t),dz+16*cos(t)*cos(a)];if(q)w.bar(GILT,q,p,i%2?.17:.34,i%2?.17:.34,4,'metal');q=p}}
 w.cyl(SLATE,0,87.4,dz,3.6,3.2,5.6,8);for(let i=0;i<8;i++){const a=i*PI/4;w.box(0xffd9ff,3.3*sin(a),87.6,dz+3.3*cos(a),1.5,3.8,.3,a,'lamp')}w.cyl(ROOF,0,94,dz,4.2,.1,8,8);w.bead(GILT,0,99,dz,.8,1.6,.8,0,'metal');lamps.push([0,87.6,dz,34,0xd9a2ff,1.1]);
 // the proscenium at the street end: gilded arch, violet curtains, and the two masks
 const R=26.5,ay=25.5,z=48.6;let q=null;for(let i=0;i<=24;i++){const t=i/24*PI,p=[-R*cos(t),ay+(27)*sin(t)**.86,z];if(q){w.bar(GILT,q,p,1.15,1.15,8,'metal');w.bar(OBS,[q[0]*1.075,q[1]+(q[1]>ay+1?1.7:0),z-1],[p[0]*1.075,p[1]+(p[1]>ay+1?1.7:0),z-1],1.9,1.9,6)}q=p;if(i%2&&i>1&&i<23)w.bead(0xfff0ce,p[0]*.955,p[1]-.9,z+.9,.55,.55,.55,0,'lamp',1)}
 for(const d of [-1,1]){f.emit(drape(),VIOLET,[d*19.6,45.4,z-1.3],[-d*9,34,5],0);f.emit(swag(),PLUM,[d*8.4,49.4,z-.9],[17,13,5],0);w.band(GILT,d*22.4,24.4,z-1.3,2.0,.4,[PI/2,0,0],'metal',14)}f.emit(swag(),VIOLET,[0,50.6,z-.4],[15,11,5],0);
 mask(w,-6.6,60.2,z+.6,.16,6.6,bone,true);mask(w,6.6,59.2,z+1.2,-.16,6.6,0x8d86b8,false);for(const d of [-1,1])for(let i=0;i<4;i++)w.emit(blade(),i%2?0xd8a85e:GILT,[d*(10+i*2.1),56.4-i*1.4,z-.6],[3,11-1.6*i,1.6],quat(V(d*(.5+.24*i),1,0),V(0,0,1)),'metal');
 // the winged star that hangs over the stage
 const e=[0,33,-17];w.emit(blade(),0xf4e6ff,[e[0],e[1]-9,e[2]],[2.6,19,1.6],0,'lamp');w.emit(blade(),0xf4e6ff,[e[0]-6.4,e[1],e[2]],[2.2,12.8,1.4],[0,0,-PI/2],'lamp');for(const d of [-1,1])for(let i=0;i<6;i++)w.emit(blade(),i%2?0xc99bff:0xe9d4ff,[d*(1.4+i*.5),e[1]-.6-i*.75,e[2]-.3],[1.9,13.5-1.5*i,.9],quat(V(d,.62-.23*i,0),V(0,0,1)),'lamp');lamps.push([e[0],e[1],e[2]+1.5,38,0xb478ff,1.4]);
 // the blank back wall: seven blind arches rising to the middle, a great mask over them
 for(let i=-3;i<=3;i++)lancet(w,i*6.6,4.4,-49.7,PI,5.0,25-2.2*abs(i),i%2?GLASS:0xc9a2ff);for(let i=-3;i<=4;i++)w.box(SLATE,(i-.5)*6.6,14,-50.2,1.2,28-abs(i-.5)*1.4,1.8);w.box(GILT,0,31.6,-50.3,40,.6,1.2,0,'metal');mask(w,-4.6,38.4,-50.4,PI,4.6,bone,true);mask(w,4.6,37.6,-50.8,PI,4.6,0x8d86b8,false);
 // lit busts along the side walls
 for(const d of [-1,1])for(const u of [-32.6,-16.4,0,16.4,32.6])pinnacle(w,d*30.4,24,u,1.2,12.5);
 fine.bolts=[];for(const d of [-1,1])for(const [a,b] of [[-14,14],[14,44]])fine.bolts.push([[d*26,34,a],[d*26,34,b],3,.34],[[d*24,22,a+4],[d*24,22,b-4],2,.26]);
}

// ==== Meterworks Stage: where verse is kept in time
function meter({w,f,lamps,fine}){
 // organ pipes over the blank back wall, under the arch of the roof
 for(let i=-13;i<=13;i++){const x=i*2.42,h=54-33*(abs(x)/36)**1.7,z=-70.8-(i%2?0:1.3),r=i%2?1.02:1.16;w.cyl(OBS,x,5.4,z,1.35,1.35,3,8);w.cyl(GILT,x,7.6,z,.42,r,2.4,9,0,'metal');w.cyl(i%2?0xd0a765:0xb98a4c,x,8.8+h/2,z,r,r,h,10,0,'metal');w.cyl(OBS,x,8.9+h,z,r*.8,r*.8,.2,9);w.box(OBS,x,12.4,z-r*.92,r*1.1,1.5,.5)}
 for(const y of [20,33])w.box(OBS,0,y,-72.6,y<25?66:58,1.5,1.4);for(const y of [20,33])w.box(GILT,0,y,-73.4,y<25?66.4:58.4,.5,.3,0,'metal');
 // four metronomes stand on the flanks and keep the beat
 fine.pendulums=[];for(const d of [-1,1])for(const [k,z] of [[0,33],[1,-33]]){const x=d*37.5,y=55;w.box(OBS,x,y+1.6,z,17,3.6,17);w.box(GILT,x,y+3.7,z,17.6,.6,17.6,0,'metal');w.cyl(0x4a2c26,x,y+22,z,10.6,4.6,36,4,PI/4);w.cyl(GILT,x,y+40.4,z,5.2,5.2,.8,4,PI/4,'metal');w.cyl(ROOF,x,y+44.6,z,5.4,.2,8,4,PI/4);w.bead(GILT,x,y+49.6,z,.9,1.5,.9,0,'metal');
  for(let e=0;e<4;e++){const a=PI/4+e*PI/2;w.bar(GILT,[x+10.7*sin(a),y+4,z+10.7*cos(a)],[x+4.7*sin(a),y+40,z+4.7*cos(a)],.42,.34,5,'metal')}
  const lean=.118,out=7.65;w.box(0xf1dfb9,x+d*(out-2.0),y+21,z,.4,25,5.6,[0,0,d*lean]);for(let i=0;i<9;i++)w.box(OBS,x+d*(out-1.72-(i-4)*2.6*lean),y+21+(i-4)*2.6,z,.2,.26,i%2?2.2:4.2,[0,0,d*lean]);fine.pendulums.push([x+d*(out+1.0),y+7.5,z,d,k*PI])}
 // the stave: five gilded lines over the middle of the roof, with a phrase written on it
 const arcAt=(t,r)=>[-r*cos(t)*.0+44*-cos(t)*r/71,31+40.6*sin(t)*r/71,0];const at=(t,r=71.9)=>{const p=arcAt(t,r);return [p[0],p[1]]};
 for(const z of [-7.2,-3.6,0,3.6,7.2]){let q=null;for(let i=0;i<=26;i++){const [x,y]=at(mix(.16,PI-.16,i/26));if(q)w.bar(GILT,q,[x,y,z],.24,.24,4,'metal');q=[x,y,z]}}
 [[.42,3.6],[.62,0],[.80,-1.8],[1.02,1.8],[1.24,5.4],[1.50,0],[1.72,-3.6],[1.94,1.8],[2.16,3.6],[2.40,-1.8],[2.66,0]].forEach(([t,z],i)=>{const [x,y]=at(t,72.6),n=Math.atan2(sin(t)*44,-cos(t)*40.6*-1);w.bead(i%3?PEARL:0xe4c3ff,x,y,z,1.5,1.25,1.9,[0,0,t-PI/2],'stone',1);const [u,v]=at(t,73.2);w.box(PEARL,u,v,z-4.4,.5,.5,9,0);if(i%2)w.box(PEARL,u+1.6*sin(t),v-1.6*cos(t)*-1*.4,z-8.7,3.2,.5,1.1,[0,0,t-PI/2])});
 // the winged heart over the door
 const hy=80,hz=66;for(const d of [-1,1]){wing(w,d*3.0,hy-3,hz,d,33,{n:8,lean:.62,spread:.80,c:0xdccbf6,under:0xb892e8,edge:GILT});w.bead(0xff6ec7,d*2.0,hy+2.0,hz+1.2,2.7,2.7,1.7,0,'lamp',1);w.bar(GILT,[d*4.5,70,hz],[d*2.4,hy-3,hz],.9,.6,6,'metal')}w.emit(once('point',()=>new T.ConeGeometry(1,1,4)),0xff6ec7,[0,hy-1.7,hz+1.2],[4.6,-6.4,1.7],0,'lamp');w.box(OBS,0,71.6,hz,15,2.4,3.6);w.box(GILT,0,73,hz,15.6,.5,4.1,0,'metal');lamps.push([0,hy,hz+3,44,0xff8fdc,1.2]);
 for(const d of [-1,1]){f.emit(drape(),VIOLET,[d*31.8,57.5,68.4],[-d*10,49,5],0);f.emit(swag(),PLUM,[d*12.4,64,68.8],[25,15,5],0);w.band(GILT,d*34.9,27.2,68.4,2.3,.42,[PI/2,0,0],'metal',14)}
 // fire down both sides of the glass, silver on the one and gold on the other
 for(let i=0;i<14;i++)for(const d of [-1,1]){const z=-53.6+i*8.557;fine.fire.push([d*11.6,5.2,z,3.4,8.6+2.4*sin(i*1.7+d),d<0?0xb48aff:0xffa64e])}
}

const PLANS={'Arbitration Steps':[court,102],'Ashgrave Mannor':[manor,196],'Whispertube Tenements':[tenements,74],'Rose Stage':[rose,110],'Dramatorium':[opera,99],'Meterworks Stage':[meter,106]};
export const crowned=name=>PLANS[name]?.[1]||0;
export function crown(name,{group,scale,depth=1,time,camera,anim,shown}){
 const plan=PLANS[name];if(!plan)return null;
 const g=new T.Group(),lamps=[],fine={fire:[]};g.name=name+' • crown';g.scale.setScalar(1/scale);group.add(g);
 const w=workshop(g,'Crown'),f=workshop(g,'Hangings and fittings');plan[0]({w,f,lamps,fine,D:depth,time});w.finish();
 const near=new T.Group();near.name=name+' • moving';g.add(near);const close=f.finish();nearby(close,camera,anim,110,760);
 if(lamps.length)lights(g,lamps,time,.42,1500);
 if(fine.drift)drift(near,time,fine.drift);if(fine.fire.length)flames(near,time,fine.fire);if(fine.bolts)bolts(near,time,fine.bolts,0xa463ff);if(fine.wyverns)wyverns(near,time,fine.wyverns);
 const arms=[];if(fine.pendulums){const p=workshop(near,'Pendulum');p.bar(SILVER,[0,0,0],[0,25,0],.34,.24,6,'metal');p.box(GILT,0,17,0,.9,3.2,3.4,0,'metal');p.bead(GILT,0,0,0,.9,.9,.9,0,'metal',1);const one=p.finish();fine.pendulums.forEach(([x,y,z,d,q],i)=>{const o=i?one.clone():one;o.position.set(x,y,z);near.add(o);arms.push([o,d,q])})}
 for(const [o,d] of arms)o.rotation.set(0,0,d*.118);
 nearby(near,camera,anim,110,900,arms.length?t=>{for(const [o,d,q] of arms)o.rotation.set(.42*sin(t*1.9+q),0,d*.118)}:undefined);
 // not before the building itself is there to carry it (silverquill.js names the copy that is drawn)
 g.visible=false;anim.push(()=>{if(g.visible||!group.userData.pickTier)return;g.visible=true;shown?.()});
 return g;
}
