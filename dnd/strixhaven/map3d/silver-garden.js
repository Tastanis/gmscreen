import * as T from 'three';
import {workshop,lights,pools,nearby,tau,night} from './campus-craft.js';
import {miniature} from './student-sculpt.js';
import {rng} from './civic-plan.js';

const stone=0xd7c6ae,marble=0xece0c6,gilt=0xc1995d,dark=0x494253;
const {sin,cos,PI}=Math;
const at=(r,y,a)=>[r*sin(a),y,r*cos(a)];
const ringRadii=[24,44,64,84];
// Retain four walks, four concentric hedge rings and the central fountain.
// Build the gravel, radial pavers, bronze borders and planting beds as a
// single disk. The tiled pattern is anchored at the fountain, not the hex.
function gravel(parent,renderer){
 const c=document.createElement('canvas');c.width=c.height=Math.min(1536,renderer.capabilities.maxTextureSize);
 const g=c.getContext('2d'),rnd=rng(769);g.scale(c.width/190,c.height/190);g.translate(95,95);
 function circle(r,w,col,i=0,j=tau){
   g.lineWidth=w;g.strokeStyle=col;g.beginPath();g.arc(0,0,r,i,j);g.stroke();
 }
 function line(x,z,u,v,w,col){
   g.lineWidth=w;g.strokeStyle=col;g.beginPath();g.moveTo(x,z);g.lineTo(u,v);g.stroke();
 }
 const edge='#9e794c',slate='#544b54',ivory='#eee6d4';
 g.fillStyle='#d3c7ae';g.fillRect(-95,-95,190,190);
 for(let i=0;i<31500;i++){
   g.fillStyle=rnd()<.5?'rgba(68,42,32,.087)':'rgba(255,255,254,.27)';
   g.fillRect(190*rnd()-95,190*rnd()-95,rnd()*.43+.12,rnd()*.28+.1);
 }
 const tiles=['#eee3cb','#e7dfcf','#f8f2e0','#e9e2cb','#d8d3c5'];
 for(const r of ringRadii){
   const b=r-9;
   circle(b,8.9,slate);
   circle(b,8.4,edge);
   circle(b,7.7,slate);
   for(let k=-1;k<=1;k++){
     const n=Math.round(tau*(b+2.49*k)/3.4);
     for(let j=0;j<n;j++){
       const a=tau*(j+.5*k)/n;
       circle(b+2.45*k,2.35,tiles[Math.floor(rnd()*5)],a,a+tau/n-.108/b);
     }
   }
   for(let side=0;side<4;side++){
     const l=PI/2*side+8.6/r,h=PI/2*(side+1)-8.6/r;
     circle(r,10.9,'#6e705b',l,h);
     circle(r,10.5,'#916e48',l,h);
     circle(r,9.7,'#354e36',l,h);
     for(let d of [-1,1]){
       circle(r+d*3.7,2.14,'#687543',l,h);
       for(let i=0;i<(h-l)*r*4;i++){
         const a=l+rnd()*(h-l),rr=r+d*(3.2+rnd()*1.28);
         g.fillStyle=['#588049','#8d8749','#b6877c','#d2919d','#fcf3d8','#909f59'][Math.floor(rnd()*6)];
         g.fillRect(cos(a)*rr,sin(a)*rr,.25+rnd()*.56,.33+rnd()*.42);
       }
     }
   }
 }
 circle(91.5,4.18,'#65595b');circle(91.5,3.64,ivory);
 circle(91.5,.66,edge);circle(93.77,.39,edge);
 for(let i=0;i<4;i++){
   g.rotate(PI/2);
   for(const [w,col] of [[14.6,edge],[13.7,slate],[12.44,ivory],[5.37,edge],[4.86,slate]])line(0,11,0,94,w,col);
   for(let j=13;j<94;j+=3.8){
     for(let d of [-1,1])line(d*2.67,j,d*6.48,j,.15,'#a99e8b');
   }
   for(let j=16;j<90;j+=6){
     g.save();g.translate(0,j);g.rotate(PI/4);g.fillStyle='#e3c686';g.fillRect(-1.24,-1.24,2.48,2.48);
     g.fillStyle=slate;g.fillRect(-.92,-.92,1.84,1.84);g.restore();
   }
   g.fillStyle='#eadbc6';g.beginPath();g.arc(0,54,6.9,0,tau);g.fill();g.strokeStyle=edge;g.lineWidth=.52;g.stroke();
 }
 const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
 texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const disk=new T.Mesh(new T.CircleGeometry(94,104).rotateX(-PI/2),new T.MeshStandardMaterial({map:texture,roughness:.845}));
 disk.name='Ewfall • four ivory walks';disk.receiveShadow=true;disk.position.y=.658;parent.add(disk);
}

function parterres(parent,base,detail,lamps){
 const pos=[],colors=[],indices=[],rnd=rng(961),leaf=new T.Color();
 const value=(c,w)=>{leaf.set(c).multiplyScalar(w);colors.push(leaf.r,leaf.g,leaf.b)};
 const section=[[-1.87,.7,.48],[-1.96,2.1,.88],[-1.84,4.1,1.03],[-1.36,4.67,1.36],[.05,4.86,1.42],[1.43,4.58,1.22],[1.88,4.2,1.06],[1.94,1.15,.7],[1.84,.65,.5]];
 for(const [i,r] of ringRadii.entries())for(let q=0;q<4;q++){
   const a=q*PI/2+8.67/r,b=(q+1)*PI/2-8.67/r,L=b-a;
   const steps=Math.ceil(L*r/1.88),n=section.length,begin=pos.length/3;
   const c=[0x315733,0x30563e,0x244b35,0x32533a][i];
   for(let j=0;j<=steps;j++){
     const u=j/steps,wind=a+L*u,round=j===0||j===steps;
     for(let k=0;k<n;k++){
       const [dr,y,sh]=section[k],h=round?Math.max(0,y-1)*.28:0;
       pos.push(...at(r+dr*(round?.73:1)+.27*(rnd()-.5),y-h+.39*(rnd()-.5),wind));
       value(c,sh*(.83+.41*rnd()));
       const ox=begin+j*n+k;
       if(k&&j)indices.push(ox-n-1,ox,ox-1,ox-n-1,ox-n,ox);
     }
   }
   for(let d of [-1,1]){
     const end=d>0?b:a;
     const [x,,z]=at(r,0,end-2.41*d/r);
     for(const [y,bot,top,h,paint] of [[1.02,3.01,3.01,.81,stone],[1.52,2.44,2.67,.49,gilt],[2.38,2.21,2.68,1.41,marble],[3.12,2.88,2.88,.31,stone],[3.35,2.78,2.78,.21,dark]]){
       base.cyl(paint,x,y,z,bot,top,h,8,end);
     }
     const tall=8.06+i*1.43;
     base.cyl(0x52392c,x,4.4,z,.48,.34,2.1,6);
     for(let k=0;k<3;k++){
       const w=2.48-.55*k;
       base.bead(k===0?0x19442d:k===1?0x275535:0x517044,x,3.56+tall*(.304+.219*k),z,w,tall*(.306+.036*k),w,end,'matte',1);
     }
     detail.band(gilt,x,3.35,z,2.86,.138,[PI/2,0,0],'metal',12);
     if(i>1){
       base.bead(0xffe0a3,x,3.82+1.105*tall,z,.365,.612,.365,0,'lamp');
       lamps.push([x,3.82+1.105*tall,z,9,0xffca88,1.13]);
     }
   }
   const blooms=[0xf1dca8,0xda957f,0xc492ae,0xdcccff,0xcebff4,0xf3ebe3];
   for(let j=0;j<steps;j++){
     const angle=a+L*(j+.5)/steps,sign=j%2?1:-1;
     for(let d of [-1,1]){
       const radius=r+d*(3.51+rnd()*.56);
       const [x,,z]=at(radius,1,angle);
       detail.bead([0x4c7442,0x355035,0x516b36][j%3],x,1.18,z,1.29,.84+rnd()*.66,1.45,angle,'matte');
       if(j%3!==0)for(let f=0;f<2;f++)
         detail.bead(blooms[(i*2+q+f+j%2)%6],x+(rnd()-.5)*1.29,2.07+rnd()*.48,z+(rnd()-.5)*1.31,.48,.61,.48,j,'matte');
     }
     if(j%3===0)detail.bead(c,...at(r+sign*1.27,4.33,angle),.8,.72,.88,angle,'matte');
   }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setIndex(indices);g.computeVertexNormals();
 const hedge=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.95}));
 hedge.castShadow=hedge.receiveShadow=true;hedge.name='Clipped boxwood';parent.add(hedge);
}

// Four stone scholars, each carved from a different pose of the student
// mesh. Only the selected hairstyle and props enter the static statue.
function memorials(base,detail){
 const template=miniature(false),a=template.attributes,back=new T.Vector3(),axis=new T.Vector3(1,0,0);
 for(let q=0;q<4;q++){
   const pos=[],ids=[],match=new Map();
   for(const index of template.index.array){
     const j=a.jointTone.getX(index);
     const include=j<=10||j===10+q||j===25||j===26||j===27||j===28||j===29||
       (j===20&&q===0)||(j===23&&q!==0);
     if(!include)continue;
     if(!match.has(index)){
       const id=pos.length/3;
       match.set(index,id);
       back.fromBufferAttribute(a.position,index);
       const side=j===3||j===4||j===26?-1:j===7||j===8||j===27?1:0;
       if(side){
          const lift=side===1?(q===1?-1.93:q===2?-.72:-.243):q===3?-1.51:-.05;
          if(j===4||j===8||j>=26){
            const elbow=new T.Vector3(side*.27,1.102,.012);
            back.sub(elbow).applyAxisAngle(axis,side===1?-.86:-.56).add(elbow);
          }
          const shoulder=new T.Vector3(side*.212,1.396,0);
          back.sub(shoulder).applyAxisAngle(axis,lift).add(shoulder);
       }
       pos.push(...back.toArray());
     }
     ids.push(match.get(index));
   }
   const shape=new T.BufferGeometry();shape.setAttribute('position',new T.Float32BufferAttribute(pos,3));
   shape.setIndex(ids);shape.computeVertexNormals();
   const az=q*PI/2,x=54*sin(az),z=54*cos(az);
   base.cyl(dark,x,1,z,4.86,4.86,.86,12);
   base.cyl(stone,x,1.69,z,4.37,3.75,.69,12);
   base.cyl(marble,x,3.21,z,3.43,3.29,2.49,8);
   base.cyl(gilt,x,4.52,z,3.85,3.85,.32,12);
   base.cyl(stone,x,5,z,3.66,3.66,.72,12);
   base.emit(shape,marble,[x,5.34,z],[7.09,7.09,7.09],az+PI+.19);
   for(const d of [-1,1]){
     const [bx,,bz]=at(54,0,az+d*.1);
     detail.cyl(dark,bx,1.73,bz,.69,.46,2.1,6);
     detail.cyl(gilt,bx,2.88,bz,.68,.84,.26,6);
     detail.bead(0xffdfaf,bx,3.83,bz,.49,.87,.49,0,'lamp');
   }
 }
}

function fountain(parent,base,detail,time,anim,camera,lamps){
 for(const [y,b,t,h,c] of [[.75,15.7,15.7,.23,dark],[1.05,14.9,14.39,.62,stone],[1.56,13.94,13.63,.52,gilt],
    [2.13,13.41,13.61,1.23,marble],[2.86,13.92,13.92,.47,stone],[3.24,13.42,13.61,.36,marble],
    [3.4,4.32,3.84,1.4,stone],[4.49,3.82,2.62,1.08,gilt],[7.46,2.21,1.52,5.03,marble],
    [10.54,2.39,6.63,1.54,stone],[11.48,6.71,6.77,.54,gilt],[11.94,6.47,6.53,.41,marble],
    [13.41,1.81,1.36,2.48,stone],[15,1.53,3.4,.92,marble],[15.61,3.63,3.63,.46,gilt],
    [16.82,1.01,.51,2.14,marble]]){
   base.cyl(c,0,y,0,b,t,h,36);
 }
 // A dark lip behind the water breaks its boundary against the stone.
 for(const [y,r] of [[3.46,12.15],[12.21,5.83],[15.88,3.173]]){
   base.cyl(0x557884,0,y,0,r,r,.136,48);
   base.band(gilt,0,y,0,r+.34,.18,[PI/2,0,0],'metal',48);
 }
 for(let i=0;i<12;i++){
   const a=i*tau/12;
   detail.bar(stone,at(2.57,4.65,a),at(1.82,10.15,a),.272,.222,6);
   detail.bead(gilt,...at(6.47,11.57,a),.61,.616,.612,0,'metal',1);
   detail.bead(0xccf2f8,...at(10.8,3.64,a),.71,.28,.78,0,'lamp');
 }
 const sprays=[];
 for(const [y,r,h,dst,Y,count] of [[17.7,.31,6.04,2.45,15.93,7],[15.91,2.87,1.6,4.75,12.34,6],[11.83,6.49,1.61,10.81,3.67,12]]){
   for(let i=0;i<count;i++){
     const a=tau*i/count;
     for(let k=0;k<19;k++)sprays.push([a,y,r,h,dst,Y,k/19+i*.31]);
   }
 }
 // Unbroken transparent jets beneath the individual moving droplets.
 // This keeps the falling water readable even on a still frame.
 const arcs=workshop(parent,'Fountain • silk streams');
 for(const [y,r,h,dst,Y,count] of [[17.7,.31,6.04,2.45,15.93,7],[15.91,2.87,1.6,4.75,12.34,6],[11.83,6.49,1.61,10.81,3.67,12]]){
   for(let i=0;i<count;i++){
     const a=tau*i/count;
     const point=t=>at(r+(dst-r)*t,y+(Y-y)*t+(Math.sqrt(h)+Math.sqrt(h+y-Y))**2*t*(1-t),a);
     for(let j=0;j<14;j++)arcs.bar(0x9dd8ea,point(j/14),point((j+1)/14),.12,.12,5,'lamp');
   }
 }
 const streams=arcs.finish();
 for(const o of streams.children){o.material.transparent=true;o.material.depthWrite=false;o.material.opacity=.64}
 nearby(streams,camera,anim,51,850);
 const positions=[],params=[],params2=[];
 for(const [a,y,r,h,dst,Y,t] of sprays){
   positions.push(...at(r,y,a));params.push(y,Y,h,t);params2.push((dst-r)*sin(a),(dst-r)*cos(a));
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('arc',new T.Float32BufferAttribute(params,4));geometry.setAttribute('run',new T.Float32BufferAttribute(params2,2));
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{clock:time,px:{value:500},hour:night},
 vertexShader:`attribute vec4 arc;attribute vec2 run;uniform float clock,px;varying float a;
  void main(){
    float t=fract(arc.w+clock*1.04),f=1.-t;
    vec3 q=position;q.xz+=run*t;
    q.y=mix(arc.x,arc.y,t)+(sqrt(arc.z)+sqrt(arc.z+arc.x-arc.y))*(sqrt(arc.z)+sqrt(arc.z+arc.x-arc.y))*t*f;
    vec4 eye=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*eye;
    gl_PointSize=clamp(px*(.375+.183*f)/max(.1,-eye.z),1.,18.);
    a=.65+.34*cos(t*17.+arc.w*5.);
  }`,
 fragmentShader:`varying float a;uniform float hour;
   void main(){vec2 p=2.*gl_PointCoord-1.;float e=1.-smoothstep(.15,1.,dot(p,p));
     gl_FragColor=vec4(mix(vec3(.76,.89,.94),vec3(.63,.75,.98),hour),a*e);}`});
 const drops=new T.Points(geometry,mat);
 drops.name='Ewfall • three cascades';drops.raycast=()=>{};drops.frustumCulled=false;
 drops.onBeforeRender=r=>{mat.uniforms.px.value=r.domElement.height};parent.add(drops);
 nearby(drops,camera,anim,51,850);
 lamps.push([0,16.75,0,30,0xbfdeff,1.83]);
}

export function formalGarden({things,renderer,anim,camera,time}){
 const place=things.find(t=>t.name==='Ewfall Guardens');
 if(!place)return;
 const garden=place.group;
 const leaves=workshop(garden,'Ewfall • boxwood and statuary'),small=workshop(garden,'Ewfall • flowers and gilding');
 const lamps=[];
 gravel(garden,renderer);
 parterres(garden,leaves,small,lamps);
 memorials(leaves,small);
 fountain(garden,leaves,small,time,anim,camera,lamps);
 const n=96,r=93.5;
 for(let i=0;i<n;i++){
    const a=(i+.5)*tau/n;
    if(Math.min(Math.abs(sin(a)),Math.abs(cos(a)))<.09)continue;
    const [x,,z]=at(r,0,a);
    leaves.box(i%2?stone:marble,x,1.04,z,tau*r/n-.066,1.49,1.98,a);
    if(i%3===1){
      leaves.cyl(dark,x,2.03,z,1.39,1.13,1.53,8);
      leaves.cyl(gilt,x,2.87,z,1.367,1.367,.289,8,0,'metal');
      leaves.bead(0xedddbc,x,3.71,z,.765,1.13,.765,0,'lamp',1);
      lamps.push([x,3.75,z,11,0xffdbab,1.28]);
    }
 }
 leaves.finish();
 nearby(small.finish(),camera,anim,83,426);
 lights(garden,lamps,time,.14,1220);
 pools(garden,[[0,3.62,0,24,24,0x92cfea,.64]],.48);
}
