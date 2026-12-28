import {seedVeins} from './prismari-glass.js';
import * as T from 'three';
import {night} from './campus-craft.js';

const {min,max,floor,sin,cos,abs,pow,sqrt,hypot,PI,ceil}=Math;
const tau=2*PI, sat=x=>min(1,max(0,x)),smooth=x=>{x=sat(x);return x*x*(3-2*x)};

// Vertex attributes: shadow in the joints, local mineral family, heat,
// and the height of the exposed face. All the bedding is in world space
// so it crosses a split face instead of restarting at each polygon.
// afloat: for stone that rises and sinks. Its grain goes by the height on the
// piece itself, so the bands ride along instead of running through it.
function stoneMaterial(noise,time,afloat=false){
  const m=new T.MeshStandardMaterial({roughness:.76,metalness:.045,side:T.DoubleSide});
  m.name='Prismari · fluted porphyry, ash and veins of violet glass';
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{uAeolian:noise,uAfterglow:night,uDrift:time});
    s.vertexShader='attribute vec4 aStrata; varying vec4 vStrata;\n'+(afloat?'varying float vRise;\n':'')+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vStrata=aStrata;'+(afloat?' vRise=transformed.y+60.;':''));
    s.fragmentShader=(afloat?'varying float vRise; ':'')+'varying vec4 vStrata; uniform sampler2D uAeolian; uniform float uAfterglow, uDrift;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 p=${afloat?'vec3(vSxW.x,vRise,vSxW.z)':'vSxW'};
        float nightfall=smoothstep(.61,1.,uAfterglow);
        vec2 wind=vec2(dot(p.xz,vec2(.878,.479)),dot(p.xz,vec2(.479,-.878)));
        vec2 face=vec2(wind.x,p.y)+wind.y*vec2(.48,.24);
        float broad=texture2D(uAeolian,(face+wind.y*.19)/460.).r;
        float grain=texture2D(uAeolian,vec2(wind.y,p.y+.31*wind.x)/97.).r;
        vec3 chips=texture2D(uAeolian,(face+grain*2.9)/28.).rgb;
        float facing=abs(dot(normalize(vNormal),normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz)));
        float warp=texture2D(uAeolian,(face+wind*vec2(.09,.07))/130.).r;
        float floorY=p.y-.42*wind.x+.14*wind.y+17.*(broad-.5)+grain*1.42+warp*4.9;
        vec3 shear=texture2D(uAeolian,vec2(wind.x+.22*wind.y,floorY)/vec2(233.,27.)).rgb;
        float layer=floorY*.153+shear.r*.39;
        float aa=clamp(.41*fwidth(layer),.001,.5);
        float alive=1.-smoothstep(.11,.45,aa);
        float split=abs(fract(layer)-.5);
        float fissure=(1.-smoothstep(.016,.071+aa,split))*alive;
        float edge=(1.-smoothstep(.019,.071+aa,abs(fract(layer+.126)-.5)))*alive;
        float pane=smoothstep(.48,.88,.58*broad+.24*grain+.4*shear.r+.11*vStrata.w);
        float sand=smoothstep(.26,.76,grain*.53+vStrata.y*.62);
        vec3 core=mix(vec3(.012,.011,.035),vec3(.042,.015,.047),sand);
        vec3 ash=mix(vec3(.111,.099,.231),vec3(.209,.102,.202),sand);
        vec3 bed=mix(core,ash,pane);
        float slope=smoothstep(.58,.97,facing);
        bed=mix(bed,vec3(.246,.175,.298),slope*(.17+.51*vStrata.w)*(.58+grain*.48));
        bed*=vStrata.x*(.34+.57*shear.r+.40*chips.r+.29*grain+.33*edge-.31*fissure);
        float quartz=smoothstep(.64,.88,shear.r+.13*chips.r+.078*grain)*smoothstep(.38,.73,broad);
        float joint=abs(fract(wind.x*.065-wind.y*.048+.87*warp+.22*chips.g)-.5);
        float cleft=(1.-smoothstep(.012,.043+aa,joint))*smoothstep(.32,.68,grain)*alive;
        bed*=1.-.72*cleft;
        ${afloat?'bed=bed*vec3(1.55,1.50,1.38)+vec3(.036,.019,.043)*(.45+.9*grain)*vStrata.x*(1.-.7*cleft);':''}
        vec3 opal=mix(vec3(.21,.32,.56),vec3(.58,.245,.401),sand);
        float vein=abs(fract(floorY*.053+.24*shear.r+.1*grain)-.48);
        float cut=(1.-smoothstep(.006,.025+aa*.24,vein))*(.12+.88*pane)*alive;
        diffuseColor.rgb=bed+opal*(.14*quartz+.23*cut);
        float heat=vStrata.z*(1.-.68*vStrata.w);
        vec3 ember=vec3(.54,.093,.012)*heat*heat*(.41+.62*grain+cut);
        float pulse=.83+.17*sin(.37*uDrift+wind.x*.071+p.y*.023);
        vec3 gleam=opal*(cut*.55+quartz*.16+edge*.045)*(.28+1.56*nightfall)*pulse;
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(.79-.31*quartz-.17*cut,.21,.91);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 rough=mat3(viewMatrix)*vec3(chips.g-.5,1.2*(shear.b-.5)+.43*(edge-fissure),chips.b-.5);
        normal=normalize(normal+(.82-.5*slope)*(rough-dot(rough,normal)*normal));
      `)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance+=ember+gleam;`);
  };
  m.customProgramCacheKey=()=> afloat?'prismari-afloat-v1':'prismari-fluting-v1';
  return m;
}

// A family of chipped sections rather than many individual rock meshes.
// Culling works at grove scale. Nothing is animated on the CPU.
class Quarry{
  constructor(){this.xyz=[];this.a=[];this.tri=[]}
  point(x,y,z,shade,pigment,fire,h){
    this.xyz.push(x,y,z);this.a.push(shade,pigment,fire,h);
  }
  link(start,rows,n){
    for(let j=0;j<rows-1;j++)for(let k=0;k<n;k++){
      const i=start+j*n,a=i+k,b=i+(k+1)%n;
      this.tri.push(a,a+n,b,b,a+n,b+n);
    }
  }
  finish(parent,mat,name,shadows=true){
    if(!this.tri.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('aStrata',new T.Float32BufferAttribute(this.a,4));
    g.setIndex(this.tri);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new T.Mesh(g,mat);m.name=name;m.castShadow=shadows;m.receiveShadow=true;
    m.raycast=()=>{};parent.add(m);
    return m;
  }
}

// Continuous sweep test. Each disk encloses one section of the bounding
// rectangle including crest, undercut, widened foot and downwind nose.
function clearSpan(clearance,x,z,c,s,lo,hi,w){
  const n=max(1,ceil((hi-lo)/6)),radius=hypot(w,(hi-lo)*.5/n);
  for(let j=0;j<n;j++){
    const t=lo+(hi-lo)*(j+.5)/n;
    if(clearance(x+t*c,z+t*s)<radius)return false;
  }
  return true;
}

// The foot is individually keyed into the heightfield around its whole
// rim. Compact shards on steep banks cannot leave a hanging lower edge.
function flute(q,ctx,x,z,ang,h,r,w,sweep,rng,kind=0) {
  const {clearance,heightAt,heatAt,low}=ctx,c=cos(ang),s=sin(ang);
  const small=h<20;
  if(!clearSpan(clearance,x,z,c,s,-r,r+sweep,w))return false;
  let high=-1e6,lowY=1e6;
  for(let j=0;j<10;j++){
    const t=tau*j/10,u=r*.91*cos(t),v=w*.91*sin(t);
    const y=heightAt(x+c*u-s*v,z+s*u+c*v);
    high=max(high,y);lowY=min(lowY,y);
  }
  if(high-lowY>h*.81+min(w,7))return false;
  const base=heightAt(x,z),fire=heatAt(x,z);
  const start=q.xyz.length/3,face=rng()*tau,pigment=rng();
  const n=small?7:low?10:h<47?12:17,rows=small?5:low?11:h<47?13:23;
  const phase=tau*rng(),terraces=1.5+rng()*3.9;
  const trim=.51+.52*rng(),head=kind===2?.35:kind===1?.168:.018;
  const tilt=(rng()-.47)*.58;
  for(let j=0;j<=rows;j++){
    const t=max(0,(j-1)/(rows-1)),chisel=smooth((t-.78)/.22);
    const slip=sin(t*tau*terraces+phase);
    const offset=sweep*(.065*t+.935*pow(t,2.24));
    const rib=(.91+.081*slip+.049*sin(27*t+face));
    const profile=min(1,(.13+.695*pow(1-t,.89)+.28*(1-t)**4+head*t*t+.087*sin(t*11+phase)*t)*rib);
    for(let k=0;k<n;k++){
      const a=tau*k/n+.095*sin(t*4+phase)+t*tilt;
      const flaw=sin(3*a+face)*.14+.092*cos(a*7+phase)+.105*(rng()-.5);
      const across=sin(a),along=cos(a);
      const u=r*Math.sign(along)*pow(abs(along),.67)*min(1,max(.045,profile*(1+flaw)))*(1-.55*chisel);
      const v=w*Math.sign(across)*pow(abs(across),.81)*min(.90,max(.043,profile*(.95-flaw)))*(1-.57*chisel)
        +.068*w*sin(phase+t*3.7);
      const X=x+c*(offset+u)-s*v,Z=z+s*(offset+u)+c*v;
      const root=t<.3?heightAt(X,Z):base;
      const facet=.049*along+.058*sin(3*a+phase)+.121*across;
      const core=base+h*(t*(1.21-.21*t)+min(1,5*t)*(.107*facet+.022*flaw)+trim*facet*t**3);
      const fit=smooth(t*3.4),lip=.64*(high-base);
      const y=j===0?min(lowY,root)-3:core+(1-fit)*(root-base)+t*lip;
      const shade=.89+.19*sin(3*a+phase)+flaw+.065*slip+.065*rng();
      q.point(X,y,Z,shade*(.62+.38*smooth(t*5)),pigment,fire,t);
    }
  }
  q.link(start,rows+1,n);
  const end=start+rows*n;
  for(let i=1;i<n-1;i++)q.tri.push(end,end+i+1,end+i);
  return true;
}

// A hole scoured through a ridge. The two toes meet their own ground
// heights; the tilted lintel is thinner on the lee side.
function windowRock(q,ctx,x,z,ang,span,h,r,rng) {
  const {clearance,heightAt,heatAt,low}=ctx,c=cos(ang),s=sin(ang);
  if(!clearSpan(clearance,x,z,c,s,-span*.5-r,span*.5+r,r))return false;
  const start=q.xyz.length/3,phase=rng()*tau,fire=heatAt(x,z);
  const rows=low?20:34,n=low?10:15;
  const y0=heightAt(x-c*span*.5,z-s*span*.5),y1=heightAt(x+c*span*.5,z+s*span*.5);
  if(abs(y0-y1)>h*.64)return false;
  for(let j=0;j<=rows;j++){
    const t=j/rows,a=t*PI,f=sin(a),p=cos(a);
    const u=-span*.5*(p-.46*f*f),curve=f*(.94-.28*p)+.065*sin(4*a)*f;
    const v=.11*r*sin(4*a+phase);
    const cy=y0+(y1-y0)*t+curve*h,slip=sin(t*62+phase);
    const radius=.98-.51*f+.17*sin(a*3.2+phase)*f+.055*slip;
    for(let k=0;k<n;k++){
      const b=tau*k/n+.04*cos(a*8)+t*.359;
      const chip=sin(3*b+phase)*.08+.05*cos(7*b+t*5)+.09*(rng()-.5);
      const band=r*min(1,radius+chip)*cos(b),side=r*min(.87,radius-chip)*sin(b);
      const U=u-p*band,V=v+side;
      const X=x+c*U-s*V,Z=z+s*U+c*V;
      const Y=j===0||j===rows?min(heightAt(X,Z),cy)-r*.71:cy+f*band;
      q.point(X,Y,Z,.77+.12*cos(b)+.12*slip+chip,.24,fire,f);
    }
  }
  q.link(start,rows+1,n);
  return true;
}

// Polygonal basalt that has cooled at the margins of the vents. Different
// lengths, chipped upper faces and burial depths on each individual stone.
function basalt(q,ctx,x,z,r,h,rng){
  if(ctx.clearance(x,z)<r*1.17)return;
  const {heightAt,heatAt}=ctx,y=heightAt(x,z),n=5+floor(2.7*rng()),a=rng()*tau;
  const start=q.xyz.length/3,fire=heatAt(x,z),slope=rng()-.5;
  for(let j=0;j<4;j++)for(let k=0;k<n;k++){
    const angle=tau*k/n+a,scale=[1.07,1,.9,.76][j]*(.92+.12*sin(3*angle));
    const X=x+r*cos(angle)*scale,Z=z+r*sin(angle)*scale;
    const H=heightAt(X,Z),top=y+h+r*slope*cos(angle)+r*.15*rng();
    const Y=j===0?min(H,y)-2.5:j===1?min(y,H)+.28*h:top-(j===2?.24*r:0);
    q.point(X,Y,Z,[.38,.55,.77,1.03][j]*(.96+.16*cos(angle*3)),.24,fire,j*.22);
  }
  q.link(start,4,n);
  const end=start+3*n;
  for(let k=1;k<n-1;k++)q.tri.push(end,end+k+1,end+k);
}

// What a floating island is made of: the same stone, hanging. `rings` are its
// outline from the lip down, [x,y,z] points going round; between them the face
// is fluted like the crags in the valley. fang() is one tooth of it.
export class IslandStone{
  constructor(noise,time,random){this.q=new Quarry();this.mat=stoneMaterial(noise,time,true);this.rng=random}
  body(rings,wide,rows,flat=.0){
    const q=this.q,n=rings[0].length,start=q.xyz.length/3,m=rings.length-1,phase=this.rng()*tau;
    const deep=rings[m][0][1],seeds=Array.from({length:wide},()=>this.rng());
    for(let j=0;j<=rows;j++){
      const t=j/rows,f=min(m-1e-6,m*t),a=floor(f),v=f-a;
      let cx=0,cz=0;
      for(let i=0;i<n;i++){cx+=(rings[a][i][0]*(1-v)+rings[a+1][i][0]*v)/n;cz+=(rings[a][i][2]*(1-v)+rings[a+1][i][2]*v)/n}
      for(let k=0;k<wide;k++){
        const s=k/wide*n,b=floor(s)%n,u=smooth(s-floor(s)),d=(b+1)%n;
        const p=[0,1,2].map(e=>(rings[a][b][e]*(1-u)+rings[a][d][e]*u)*(1-v)+(rings[a+1][b][e]*(1-u)+rings[a+1][d][e]*u)*v);
        const w=tau*k/wide,grow=smooth(t*9);
        const rib=.022*sin(w*13+phase+2.3*sin(t*5))+.030*sin(w*7-phase+t*3.1)+.024*(k%2?-1:1)*(.4+seeds[k])+.012*sin(t*41+3*sin(w*3+phase))-.04;
        const g=1+rib*grow;
        q.point(cx+(p[0]-cx)*g,p[1]+(j&&j<rows?.018*deep*sin(w*5+phase)*grow:0),cz+(p[2]-cz)*g,
          (1.10+rib*4.6+.10*(seeds[(k*7+j)%wide]-.5))*(1-.42*t),.2+.6*seeds[k],0,max(.06,1-t*1.12)*(1-flat));
      }
    }
    q.link(start,rows+1,wide);
  }
  fang(x,y,z,r,h,lean=[0,0],tone=1){
    const q=this.q,rng=this.rng,n=6,start=q.xyz.length/3,phase=rng()*tau,pigment=rng();
    const R=[.55,1,.86,.5,.12],Y=[.42,.16,-.18,-.58,-1];
    for(let j=0;j<5;j++)for(let k=0;k<n;k++){
      const a=phase-tau*k/n,g=r*R[j]*(.86+.3*rng());
      q.point(x+g*cos(a)+lean[0]*Y[j],y+h*Y[j]+.12*r*(rng()-.5),z+g*sin(a)+lean[1]*Y[j],
        tone*(.80+.30*rng())*(1-.09*j),pigment,0,.62-.13*j);
    }
    q.link(start,5,n);
  }
  mount(g,name){
    const m=this.q.finish(g,this.mat,name);if(!m)return;
    m.userData.localFinish=true;m.userData.keepSep=true;m.raycast=T.Mesh.prototype.raycast;return m;
  }
}

// Outline all the high silhouettes by hand, leaving broad, low shelves
// in front of the glass, the theatre of storms and the river crossings.
// [world X,Z, wind angle, relief, half-length, half-width, leeward rake]
const ridges=[
  [-1696,828,.32,117,29,19,45],[-1605,886,.68,41,24,15,31],
  [-1430,763,.66,107,27,17,47],[-1417,808,1.07,58,21,14,34],
  [-1572,450,.38,53,20,12,24],[-1428,533,.12,24,10,6,16],
  [-1809,996,.39,32,27,18,34],[-1564,1145,.56,24,24,14,32],
  [-1288,951,.27,16,10,6,13],[-979,1056,.49,29,26,15,37],
  [-1374,1225,.15,18,12,7,24],[-730,781,.23,17,12,7,15],
  [-572,883,.32,57,37,17,65],[-523,805,.48,36,21,15,31],
  [-500,706,.6,29,19,12,27],[-547,431,.41,23,15,7,16],
  [-1526,1554,.24,34,28,17,37],[-1395,1608,.59,35,26,16,37],
  [-1393,1704,.58,28,24,11,27],[-1104,1573,.23,34,30,16,47],
  [-1143,1698,.33,29,21,11,25],[-931,1754,.44,30,16,10,29],
  [-675,1355,.38,42,34,16,46],[-711,1551,.62,63,39,20,54],
  [-700,1606,.44,46,38,19,47],[-654,1655,.66,23,19,14,33],
  [-543,1243,.11,34,26,20,35],[-610,1804,.58,32,22,12,21],
];
const windows=[
  [-1644,863,.39,86,55,19],[-1428,1548,-.04,92,44,21],
  [-1098,1651,-.53,109,47,18],[-624,1273,-.41,128,66,26],
];
function raiseRidge(q,ctx,entry,rng){
  const [x,z,a,h,r,w,reach]=entry,c=cos(a),s=sin(a);
  let scale=1;
  while(scale>.55&&!flute(q,ctx,x,z,a,h*scale,r*scale,w*scale,reach*scale,rng,rng()>.4?1:2))scale*=.85;
  if(scale<=.55)return 0;
  for(let i=0;i<5;i++){
    const size=(i<2?.4+rng()*.32:.14+rng()*.25)*scale;
    const u=(rng()-.5)*r*2.74*scale,v=(i%2?1:-1)*w*(.37+rng()*.78)*scale;
    flute(q,ctx,x+c*u-s*v,z+s*u+c*v,a+(rng()-.5)*.53,
      h*size,r*size*(.78+.66*rng()),w*size,reach*size*(.78+rng()*.59),rng,i%3);
  }
  return 1;
}
function talus(q,ctx,x,z,size,rng,count){
  for(let j=0;j<count;j++){
    const d=sqrt(rng())*size,a=tau*rng(),u=d*cos(a),v=d*sin(a)*.6;
    const X=x+.878*u-.479*v,Z=z+.479*u+.878*v;
    const radius=1.7+(1-d/size)*min(11,size/4)*(.62+.59*rng());
    basalt(q,ctx,X,Z,radius,radius*(.34+1.12*rng()),rng);
  }
}

export function raisePrismari(scene,ctx) {
  const {low,noise,time,random}=ctx;
  const root=new T.Group();root.name='Prismari · wind-carved stone';scene.add(root);
  const mat=stoneMaterial(noise,time),tiles=new Map();
  function quarry(x,z){
    const id=floor((x+1900)/520)+'-'+floor((z-270)/510);
    if(!tiles.has(id))tiles.set(id,new Quarry());
    return tiles.get(id);
  }
  let count=0;
  ridges.forEach((entry,i)=>{
    const [x,z,,,r]=entry,q=quarry(x,z);
    const ok=raiseRidge(q,ctx,entry,random(3704+i*37));
    if(ok)talus(q,ctx,x,z,r*2.7,random(685+i*71),low?9:18);
    count+=ok;
  });
  windows.forEach((entry,i)=>{
    const [x,z,a,len]=entry,q=quarry(x,z);
    if(!windowRock(q,ctx,...entry,random(799+i)))return;
    for(const sign of [-1,1])talus(q,ctx,x+sign*.5*len*cos(a),z+sign*.5*len*sin(a),34,random(992+i+sign*42),low?9:18);
  });
  // Stepped cooling fronts, not more peaks. Keep their broken ends clear
  // of the incandescent section, the Wanderer's track and steam plumes.
  const rand=random(9032);
  for(let i=0;i<1950;i++){
    const x=-1510+1030*rand(),z=412+748*rand();
    if(ctx.clearance(x,z)<12||ctx.heatAt(x,z)<.23||rand()>.54)continue;
    const q=quarry(x,z),r=3+rand()*4,angle=rand()*tau;
    for(let k=0;k<9;k++){
      const u=(k%3-1)*r*1.48,v=(floor(k/3)-1)*r*1.64;
      basalt(q,ctx,x+u*cos(angle)-v*sin(angle),z+u*sin(angle)+v*cos(angle),
        r*(.74+rand()*.41),r*(.81+rand()*1.62-k*.045),rand);
    }
  }
  for(const [id,q] of tiles)q.finish(root,mat,'Raked shelves · '+id);
  seedVeins(root,ctx,ridges);
  return {count,mat};
}

export function bridgeStone(g,HL,deckY,material,random){
  // Seated in the four stone cutwaters. Even the widest point clears the
  // parapet, and all crests lean away from the walkway.
  const q=new Quarry(),rng=random(741);
  for(const end of [-1,1])for(const side of [-1,1]){
    const x=end*(HL-11),a=side*(PI*.5+end*.49);
    const pad={low:false,heightAt:()=>deckY(x)-7,clearance:()=>40,heatAt:()=>0};
    flute(q,pad,x,side*20,a,29,7.2,5,9,rng,2);
    flute(q,pad,x-end*4,side*19,a+end*.28,21,6,4,7,rng,1);
    flute(q,pad,x+end*6,side*20,a-end*.18,17,5.5,4,5,rng,1);
  }
  // Keep the shader when addThing prepares selectable materials. Its
  // hover colour must never bleed onto the rest of the valley.
  const mt=material.clone();
  mt.onBeforeCompile=material.onBeforeCompile;
  mt.customProgramCacheKey=material.customProgramCacheKey;
  const rock=q.finish(g,mt,'Canted stone on the four abutments');
  rock.userData.localFinish=true;
  rock.raycast=T.Mesh.prototype.raycast;
}
