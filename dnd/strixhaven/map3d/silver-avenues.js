import * as T from 'three';
import {YAW,GRADE,walks,rng} from './civic-plan.js';
import {workshop,lights,pools,night,tau} from './campus-craft.js';

// Pavement, street furniture, the dark runnels and the walking lanes all
// use the same metre marks. There are no independent moving lantern props.
const brass=0xb98a4a,gold=0xedc778,iron=0x2d2837,pale=0xe7dcc5;
const standards=[168,190,212,256,279,299,331];
const crossings=[[220,244],[307,327]];
function paving(length,width,mid,dark,renderer){
 const canvas=document.createElement('canvas');
 canvas.width=Math.min(2048,renderer.capabilities.maxTextureSize);
 canvas.height=Math.round(width/length*canvas.width);
 const ctx=canvas.getContext('2d',{alpha:false}),rand=rng(dark?89:17);
 ctx.scale(canvas.width/length,canvas.height/width);
 ctx.translate(-mid+length/2,width/2);
 ctx.fillStyle=dark?'#251f30':'#9a7757';
 ctx.fillRect(mid-length/2,-width/2,length,width);
 const low=mid-length/2,high=mid+length/2;
 const colors=dark?['#524960','#453e56','#4f495e','#494559','#524758']:['#ece2ca','#e6d8c1','#e2d3ba','#f2e6cc','#f7ead4'];
 ctx.lineJoin='round';
 for(let j=-4;j<=4;j++){
   const z=j*3.2-1.6;
   for(let i=low-5.45+(Math.abs(j)%2)*2.725;i<=high;i+=5.45){
     const g=ctx.createLinearGradient(i,z,i+4.3,z+3.2);
     g.addColorStop(0,colors[Math.floor(rand()*colors.length)]);
     g.addColorStop(1,colors[Math.floor(rand()*colors.length)]);
     ctx.fillStyle=g;ctx.fillRect(i+.047,z+.047,5.36,3.11);
     ctx.fillStyle='rgba(255,250,220,.26)';ctx.fillRect(i+.11,z+.08,.072,3.01);
   }
 }
 // A grain of ground stone and hairline calcite veins.
 for(let i=0;i<8000;i++){
   ctx.fillStyle=rand()>.6?'rgba(255,245,221,.12)':'rgba(20,9,15,.10)';
   ctx.fillRect(low+rand()*length,(rand()-.5)*width,.05+.13*rand(),.085);
 }
 ctx.lineWidth=.043;
 for(let i=0;i<185;i++){
   const x=low+rand()*length,z=(rand()-.5)*width;
   ctx.strokeStyle=rand()>.32?'rgba(90,62,60,.22)':'rgba(255,246,223,.26)';
   ctx.beginPath();ctx.moveTo(x,z);
   for(let j=1;j<9;j++)ctx.lineTo(x+j*.56+(rand()-.5)*.54,z+j*.42+rand()*.56);
   ctx.stroke();
 }
 ctx.fillStyle=dark?'#cbbbd4':'#b18646';
 for(let d of [-1,1])for(const [z,w] of [[6.53,.15],[6.08,.07],[11.98,.26]])ctx.fillRect(low,d*z-w/2,length,w);
 function star(x,z,r,N=8){
   ctx.save();ctx.translate(x,z);
   ctx.strokeStyle=dark?'#bba9ca':'#b89050';ctx.lineWidth=.098;
   ctx.fillStyle=dark?'#312c46':'#efdebd';
   ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fill();ctx.stroke();
   ctx.beginPath();ctx.arc(0,0,r*.86,0,tau);ctx.stroke();
   for(let j=0;j<N;j++){
     ctx.rotate(tau/N);
     const tip=r*(j%2?.61:.85);
     ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-r*.109,r*.18);ctx.lineTo(0,tip);ctx.lineTo(r*.115,r*.18);ctx.closePath();
     ctx.fillStyle=dark?'#b099c0':'#aa8039';ctx.fill();
     ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,tip);ctx.lineTo(r*.115,r*.18);ctx.fillStyle=dark?'#796fa0':'#f9d998';ctx.fill();
   }
   ctx.restore();
 }
 for(let m=162;m<334;m+=11){
    if(!crossings.some(([a,b])=>m>=a-2&&m<=b+2))star(dark?-m:m,0,.76,8);
 }
 for(const x of [232,317])star(dark?-x:x,0,5.5,16);
 for(let d of [-1,1])for(const x of standards){
    const q=dark?-x:x;
    const shadow=ctx.createRadialGradient(q,d*11,0,q,d*11,14);
    shadow.addColorStop(0,dark?'rgba(15,7,27,.98)':'rgba(255,247,216,.61)');
    shadow.addColorStop(1,dark?'rgba(27,12,42,0)':'rgba(255,231,164,0)');
    ctx.fillStyle=shadow;ctx.fillRect(q-14,d*11-14,28,28);
 }
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.userData.still=true;
 map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const floor=new T.Mesh(new T.PlaneGeometry(length,width).rotateX(-Math.PI/2),
   new T.MeshStandardMaterial({map,roughness:.65}));
 floor.name=dark?'Slate and pearl pavement':'Ivory and gold pavement';
 floor.receiveShadow=true;return floor;
}

function ink(time){
 const m=new T.MeshStandardMaterial({roughness:.25,color:0x211f2a,metalness:.18});
 m.onBeforeCompile=s=>{
   s.uniforms.inkTime=time;
   s.vertexShader='varying vec2 inkPoint;\n'+s.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\ninkPoint=(modelMatrix*vec4(position,1.)).xz;');
   s.fragmentShader='varying vec2 inkPoint;uniform float inkTime;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
     vec2 p=vec2(inkPoint.x+inkPoint.y,inkPoint.y-inkPoint.x)*.70710678;
     float t=inkTime*.77;
     float a=p.x*.76+t+.48*sin(p.y*1.5+t);
     float b=p.y*3.41+1.4*sin(a*.61)+.47*cos(2.3*a-t);
     float f=sin(b+.6*sin(a*1.3+t))*.71+.3*cos(2.8*b+sin(a*2.36));
     normal=normalize(normal+mat3(viewMatrix)*vec3(.12*cos(b+a),0.,.15*f));
     float glint=smoothstep(.67,1.,f)*(.35+.32*sin(a+f));
     diffuseColor.rgb*=.42+.29*f;
     totalEmissiveRadiance+=vec3(.104,.106,.122)*glint;
   `);
 };
 m.customProgramCacheKey=()=> 'duskwalk-black-ink';
 return m;
}

function fittings(group,mid,dark,time){
 const stand=workshop(group,'Fluted standards and cutwork crowns'),glints=[],pool=[];
 const metal=dark?0x302746:0x9d7242,edge=dark?0xb5a0cb:gold;
 const glass=dark?0xac5fff:0xfff1bd,body=dark?0x30233c:pale;
 const color=dark?0xbb60ff:0xffdb83;
 // Cut crystal narrows into a pointed cap. A separate additive glow has no
 // shadow or pick geometry, so it can never occlude the glass or a student.
 for(const side of [-1,1])for(const mark of standards){
   const q=dark?-mark:mark,x=q-mid,z=side*(dark?13.55:14.21);
   const high=mark===168||mark===331,k=high?1.12:.93;
   const column=(y,b,t,h,c=metal,n=8,f='metal')=>stand.cyl(c,x,y*k,z,b*k,t*k,h*k,n,0,f);
   const pt=(a,y,r)=>[x+k*sin(a)*r,y*k,z+k*cos(a)*r];
   column(.2,1.48,1.46,.47,body,8,'stone');column(.58,1.27,1.12,.37);
   column(.81,1.11,1.11,.17,edge);column(1.66,.95,.64,1.6,body,8,'stone');
   column(2.56,.83,.85,.24);column(2.77,.71,.51,.26,edge);
   column(5.56,.486,.326,5.54);
   for(let j=0;j<6;j++){
     const a=tau*j/6;
     stand.bar(dark?0x797289:0xdccda9,pt(a,2.84,.45),pt(a,8.27,.31),.065*k,.038*k,5,'metal');
   }
   column(8.37,.55,.55,.21,edge);column(8.75,.36,.85,.63);
   column(9.24,.83,1.24,.49);column(9.57,1.31,1.3,.14,edge);
   column(9.75,1.14,.91,.32);column(10.59,.8,.935,1.46,glass,8,'lamp');
   column(11.91,.935,.09,1.25,glass,8,'lamp');
   for(let j=0;j<6;j++){
     const a=tau*j/6;
     const arc=(u,y,r,v,h,s,w,c=metal)=>stand.bar(c,pt(u,y,r),pt(v,h,s),w*k,w*k,5,'metal');
     arc(a,9.69,1.03,a,11.33,1.09,.091);
     arc(a,11.33,1.09,a,12.59,.4,.076);
     for(const d of [-1,1])arc(a,10.89,1.09,a+d*Math.PI/6,11.6,.96,.046,edge);
     stand.bead(edge,...pt(a,11.25,1.137),.11*k,.24*k,.11*k,0,'metal');
   }
   column(12.41,.63,.63,.168,edge);column(12.98,.62,.097,1.04);
   column(13.58,.145,.127,.34,edge);column(13.97,.25,.001,.63,edge);
   if(high)for(const d of [-1,1]){
     stand.bar(edge,[x,7.1*k,z],[x+2.08*k*d,9.3*k,z],.112*k,.083*k,6,'metal');
     stand.bar(edge,[x+2.08*k*d,9.3*k,z],[x+1.35*k*d,10.87*k,z],.087*k,.028*k,6,'metal');
     stand.bead(glasstone(dark),x+2.08*k*d,9.3*k,z,.21,.35,.21,0,'lamp');
   }
   glints.push([x,10.8*k,z,11.4*k,color,1.55]);pool.push([x,.068,z,19,23,color,dark?.35:.6]);
 }
 const metalwork=stand.finish();
 for(const o of metalwork.children)if(o.material.isMeshBasicMaterial){
   o.material.onBeforeCompile=s=>{
    s.uniforms.wardNight=night;s.uniforms.wardTime=time;
    s.vertexShader='varying vec3 facet;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
       facet=(modelMatrix*vec4(transformed,1.)).xyz;
       #ifdef USE_INSTANCING
         facet=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
       #endif`);
    s.fragmentShader='varying vec3 facet;uniform float wardNight,wardTime;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
       float rip=.5+.5*sin(facet.x*4.+facet.z*3.+1.2*sin(facet.y*3.+wardTime*1.5));
       diffuseColor.rgb*=.48+.49*rip+.33*wardNight;
       diffuseColor.rgb+=vec3(.64,.42,.28)*pow(rip,6.)*(.31+.47*wardNight);`);
   };
   o.material.customProgramCacheKey=()=> 'avenue-facet';
 }
 lights(group,glints,time,.28,1210,.038);
 pools(group,pool,.14);
}
const {sin,cos}=Math;
const glasstone=dark=>dark?0xd7b8ff:0xffe9ac;

export function avenues(things,renderer,time){
 for(const {name,a,b,width} of walks){
   const t=things.find(v=>v.name===name),dark=b<0,mid=(a+b)/2,len=Math.abs(b-a);
   const g=new T.Group();g.name=name+' • the ceremonial way';
   g.rotation.y=YAW;g.position.y=GRADE+.39-t.group.position.y;t.group.add(g);
   g.add(paving(len,width,mid,dark,renderer));
   const stone=workshop(g,'Carved kerbs and footbridges'),liquid=dark?ink(time):null;
   for(let d of [-1,1]){
     const bank=d*(width/2-.35);
     for(const [low,high] of [[158,220],[244,307],[327,Math.abs(b)]]){
       const dx=(dark?-1:1)*(low+high)*.5-mid;
       const r=high-low;
       stone.box(dark?iron:pale,dx,.083,bank,r,.34,.83);
       stone.box(brass,dx,.268,bank,r,.061,.31,0,'metal');
       stone.box(dark?0x4b4052:0xc5a974,dx,.063,7.19*d,r,.29,.51);
       if(dark){
         const stream=new T.Mesh(new T.PlaneGeometry(r,4.36).rotateX(-Math.PI/2),liquid);
         stream.receiveShadow=true;stream.name='Reflected ink';stream.position.set(dx,.044,d*9.64);g.add(stream);
       }else{
         for(let j=1;j<r/4;j++){
           const x=dx+j*4-r/2;
           stone.box(brass,x,.025,d*9.94,1.22,.055,1.22,.785,'metal');
           stone.box(pale,x,.064,d*9.94,.87,.036,.87,.785);
         }
       }
     }
   }
   stone.finish();fittings(g,mid,dark,time);
 }
}
