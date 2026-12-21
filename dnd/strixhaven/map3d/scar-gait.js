// The campaign sculpt faces +X after import. Its right knee is much
// further back and the left palm crosses the chin. Use measured joints
// on both sides, including the offset ankles and the root of each hand.
const limbs=[
 [[.07,2.01,.66],[.17,1.12,.971],[.672,.224,.854],[.934,.06,.91]],
 [[.13,1.97,-.54],[.48,1.067,-.621],[.936,.237,-.229],[1.207,.054,-.163]],
 [[-1.047,1.067,.346],[-.442,1.074,.91],[-1.256,.472,.444],[-.968,.123,.761]],
 [[-.988,1.051,-.273],[-.031,1.096,-.687],[-.721,.417,-.93],[-.342,.086,-1.014]]
];
const {min,max,cos,sin,sqrt,PI}=Math,TAU=2*PI;
const clamp=(v,a=0,b=1)=>max(a,min(b,v));
const smooth=t=>{const u=clamp(t);return u*u*(3-2*u)};
const add=(a,b,f=1)=>[a[0]+f*b[0],a[1]+f*b[1],a[2]+f*b[2]];
const sub=(a,b)=>add(a,b,-1);
const scale=(a,t)=>[t*a[0],t*a[1],t*a[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=a=>sqrt(dot(a,a)),unit=a=>scale(a,1/max(.000001,len(a)));
// The palms sit next to the raised knees. Trace the connected surface
// below each joint so the arm and leg cannot inherit one another's bones.
export function bindRig(points,index){
  const n=points.length,links=points.map(()=>new Set());
  for(let j=0;j<index.length;j+=3)for(let k=0;k<3;k++){
    const a=index[j+k],b=index[j+(k+1)%3];links[a].add(b);links[b].add(a);
  }
  const arms=new Uint8Array(n),feet=new Uint8Array(n);
  function flood(tags,cut,front){
    const open=[];
    for(let i=0;i<n;i++){
      const [x,y,z]=points[i];
      if(y>.23 || (front ? x<.48 : x>-.23))continue;
      tags[i]=(front?1:3)+(z>(front?.44:0)?0:1);open.push(i);
    }
    for(let i=0;i<open.length;i++){
      const j=open[i];
      for(const k of links[j])if(!tags[k]&&points[k][1]<cut) {
        tags[k]=tags[j];open.push(k);
      }
    }
  }
  flood(arms,1.58,true);flood(feet,.776,false);
  const bind=points.map(([x,y,z],i)=>{
    const side=z>0?1:-1;
    if(arms[i]||y>=1.58&&x>-.465&&Math.abs(z)>.388){
      let id=arms[i]|| (z>0?1:2),bone=2+(id-1)*3;
      const [a,b,c]=limbs[id-1];
      if(y<.62)return [bone+1,bone+2,smooth((c[1]+.15-y)/.30),id];
      if(y<1.321)return [bone,bone+1,smooth((b[1]+.23-y)/.46),id];
      const shoulder=smooth((2.24-y)*1.55)*smooth((Math.abs(z)-.275+max(0,1.84-y)*.76)*2.67)*smooth((x+.48)*2.35);
      if(shoulder>.01)return [0,bone,shoulder,id];
    }
    if(y>1.46){
      const head=smooth((x-.202+(y-1.89)*.26)*3.7)*smooth((y-1.45)*3.8);
      return [0,1,head,0];
    }
    const id=feet[i]||(side>0?3:4),bone=id===3?8:11,[a,b,c]=limbs[id-1];
    if(feet[i]&&y<.721){
      const v=(c[1]+.105-y)*3.65+(x-c[0])*.64;
      return [bone+1,bone+2,smooth(v),id];
    }
    // The folded calf is distinct from the belly even where both run
    // through the same horizontal slice.
    const s=Math.abs(z),thigh=smooth((s-.267)*2.62)*smooth((1.489-y)*3.59);
    const calf=feet[i]?1:smooth((1.103-y)*3.22)*smooth((s-.38)*3.17);
    if(calf>.11)return [bone,bone+1,calf,id];
    return [0,bone,thigh,id];
  });
  // Blur the weights over the surface, not across gaps between limbs.
  let weights=new Float32Array(n*14),swap=new Float32Array(n*14);
  const lock=new Float32Array(n);
  for(let i=0;i<n;i++){
    const [a,b,u]=bind[i],y=points[i][1];
    weights[i*14+a]=1-u;weights[i*14+b]=u;
    lock[i]=y<.33||y>2.34?1:arms[i]&&y<1.27?.63:feet[i]&&y<.66?.73:.11;
  }
  const iterations=n>300?5:2;
  for(let pass=0;pass<iterations;pass++){
    for(let i=0;i<n;i++){
      const base=14*i,scale=(1-lock[i])/max(1,links[i].size);
      for(let k=0;k<14;k++)swap[base+k]=weights[base+k]*lock[i];
      for(const q of links[i])for(let k=0;k<14;k++)swap[base+k]+=weights[q*14+k]*scale;
    }
    [weights,swap]=[swap,weights];
  }
  return bind.map((bones,i)=>{
    let a=0,b=1,c=2;
    const v=k=>weights[14*i+k];
    if(v(b)>v(a))[a,b]=[b,a];
    if(v(c)>v(b))[b,c]=[c,b];
    if(v(b)>v(a))[a,b]=[b,a];
    for(let k=3;k<14;k++){
      if(v(k)>v(a)){c=b;b=a;a=k}
      else if(v(k)>v(b)){c=b;b=k}
      else if(v(k)>v(c))c=k;
    }
    // Keep a third influence at the folded knees and shoulders. Nibbles
    // leave two full bytes for weights without increasing the vertex size.
    const f=255/max(.0001,v(a)+v(b)+v(c));
    return [a+16*b,c+16*bones[3],Math.round(v(b)*f),Math.round(v(c)*f)];
  });
}
const fixed=(r,p,q)=>{
  // r is in row order.
  return r.map((row,i)=>[...row,q[i]-dot(row,p)]);
};
const apply=(r,p)=>r.map(v=>dot(v,p)+v[3]);
function rigid(p,q,yaw,pitch,roll){
  const y=cos(yaw),s=sin(yaw),a=cos(pitch),b=sin(pitch),c=cos(roll),t=sin(roll);
  return fixed([[y*a,-y*b*c+s*t,y*b*t+s*c],
    [b,a*c,-a*t],[-s*a,s*b*c+y*t,-s*b*t+y*c]],p,q);
}
function segment(a,b,start,end){
  const u=sub(b,a),v=sub(end,start);
  const x=unit(u),y=unit(v),n=cross(x,y);
  const k=1/max(.001,1+dot(x,y)),stretch=len(v)/len(u)-1;
  const cols=[[1,0,0],[0,1,0],[0,0,1]].map(e=>{
    const d=cross(n,e);
    return add(add(add(e,d),cross(n,d),k),y,stretch*dot(e,x));
  });
  return fixed([0,1,2].map(i=>cols.map(c=>c[i])),a,start);
}
// Two-link pole-vector IK keeps a planted wrist or ankle stationary while
// the weight passes over it. Use the same links when reaching up a cliff.
function bend(shoulder,hand,pole,u,v){
  const delta=sub(hand,shoulder),axis=unit(delta),d=len(delta);
  const reach=min(1.025,max(.98,d/(u+v)));
  const run=(d*d+(u*u-v*v)*reach*reach)/(2*d);
  const tangent=unit(add(pole,axis,-dot(axis,pole)));
  return add(add(shoulder,axis,run),tangent,sqrt(max(0,u*u*reach*reach-run*run)));
}
export const pace=2.72;
// Use these very same planted palm and toe positions when sampling the
// terrain in the live scene. The out parameter is reused for all paws.
export function pawAt(i,phase,slope,out){
  const arm=i<2,side=i%2?-1:1,pull=max(0,slope),steep=Math.abs(slope);
  const u=(phase+(side<0?.5:0)+(arm?0:.585+.091*pull))%1;
  const plant=.515+.097*steep+(arm?.028:0);
  const t=clamp((u-plant)/(1-plant)),swing=sin(t*PI);
  const step=pace*(.5*plant-u+smooth(t));
  out.x=(arm?.798+.19*pull:-.90+.173*pull)+step;
  out.z=side*((arm?.682:.774)+.106*swing+.04*steep);
  out.y=limbs[i][3][1]+swing*swing*(arm?.49+.095*steep:.341);
  out.t=t;out.swing=swing;
  return out;
}
export function poseAt(phase,slope){
  const angle=phase*TAU,pull=max(0,slope),drop=max(0,-slope),steep=Math.abs(slope);
  const weight=sin(angle+.12),double=sin(2*angle-.45);
  const pivot=[-.43,1.42,0];
  const center=add(pivot,[.067*double+.075*pull,-.074-.22*steep+.088*double+.044*pull*cos(2*angle),-.131*weight]);
  const trunk=rigid(pivot,center,.15*weight,-.045-.123*pull+.087*drop+.083*sin(angle*2+.81),-.102*cos(angle+.17));
  const neck=[.38,2.033,.034];
  const head=rigid(neck,apply(trunk,neck),.054*cos(angle),.055+.135*steep-.067*sin(angle*2+.35),-.074*cos(angle));
  const mat=[trunk,head];
  for(let i=0;i<4;i++){
    const arm=i<2,side=i%2?-1:1,[a,b,c,d]=limbs[i];
    const {x,y,z,t,swing}=pawAt(i,phase,slope,{});
    const anchor=[x,y,z];
    const paw=rigid(d,anchor,side*(arm?-.12:.11),-.33*sin(2*PI*t),side*.06*swing);
    const start=apply(trunk,a),end=apply(paw,c);
    const pole=arm?[-.74,.04,side*.72]:[1,.54,side*.87];
    const elbow=bend(start,end,pole,len(sub(b,a)),len(sub(c,b)));
    mat.push(segment(a,b,start,elbow),segment(b,c,elbow,end),paw);
  }
  return mat;
}
// 33 columns include the wrap frame. Adjacent rows share a matrix row for
// descent, level and ascent. One filtered lookup blends both phase and grade.
export function strideData(){
  const width=33,height=14*9,data=new Float32Array(width*height*4);
  for(let x=0;x<width;x++)for(let g=-1;g<=1;g++){
    const matrices=poseAt(x/(width-1),g);
    matrices.forEach((m,i)=>m.forEach((r,j)=>data.set(r,4*(x+width*(i*9+j*3+g+1)))));
  }
  return {width,height,data};
}
