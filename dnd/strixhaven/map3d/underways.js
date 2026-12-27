import * as T from 'three';
import {Carving,lamps,halos,cos,sin,pi,TAU,seed,group} from './deep-relief.js';

const iron=0x262831,slate=0x474552,basalt=0x575263,grit=0x82736d,lime=0xb3a48d,
      brass=0xb68350,edge=0xd7ad70,patina=0x487266,oak=0x865031,black=0x20191c,
      wood=0x63422e,cream=0xf4d39a,torch=0xffaf52,cold=0x78cce1;
const two=[-1,1];

// All the little channel pieces sample the same current in world coordinates.
// The moving sky streak is deliberately broken across ripples by the view vector.
export function undercurrent(U){
  return new T.ShaderMaterial({uniforms:{time:U.uTime,grain:U.uNoise},
    vertexShader:`varying vec3 world;
    void main(){vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`uniform sampler2D grain;uniform float time;varying vec3 world;
    void main(){
      vec2 p=world.xz;
      vec2 v=vec2(-time*.036,time*.008);
      vec3 a=texture2D(grain,p*.016+v).rgb;
      vec3 b=texture2D(grain,p*vec2(.032,.082)+a.rg*.083+v*1.61).rgb;
      float striation=sin(p.y*.69+a.g*10.1+b.b*2.7+time*.63);
      vec3 eye=normalize(cameraPosition-world);
      float glint=smoothstep(.78,.99,b.g*.54+a.r*.32+striation*.183+.084);
      float sky=pow(1.-abs(eye.y),2.);
      float glimmer=smoothstep(.72,.94,.37*striation+b.g*.48+a.r*.32);
      vec3 tint=mix(vec3(.004,.012,.015),vec3(.017,.079,.064),a.r*b.r*1.77);
      tint+=vec3(.062,.126,.113)*(glint*.79+glimmer*.47+sky*.38);
      tint+=vec3(.061,.031,.013)*smoothstep(.62,.9,b.r*.49+a.g*.41+.26*striation);
      gl_FragColor=vec4(tint,1.);
    }`});
}

// Light bounced by the market settles into the neighbouring masonry. Build
// a low-frequency irradiance field once, without adding lights to the renderer.
function reflectedLight(K,sources,materials,U){
  const w=K.x1-K.x0,h=K.z1-K.z0;
  const texture=K.tex(512,512,(c,W,H)=>{
    c.fillStyle='#000';c.fillRect(0,0,W,H);
    c.globalCompositeOperation='lighter';
    for(const [x,z,r,tint] of sources){
      const cx=(x-K.x0)*W/w,cy=(K.z1-z)*H/h,rd=r*W/w;
      const s=c.createRadialGradient(cx,cy,0,cx,cy,rd);
      s.addColorStop(0,tint);s.addColorStop(1,'#00000000');c.fillStyle=s;c.fillRect(cx-rd,cy-rd,rd*2,rd*2);
    }
  });
  texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping;texture.colorSpace=T.NoColorSpace;
  const bounds=new T.Vector4(K.x0,K.z0,1/w,1/h);
  for(const mat of materials){
    mat.onBeforeCompile=sh=>{
      sh.uniforms.cityLight={value:texture};sh.uniforms.cityBox={value:bounds};sh.uniforms.dirt=U.uNoise;
      sh.vertexShader='varying vec3 stoneP;\n'+sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nstoneP=(modelMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader=`varying vec3 stoneP;uniform sampler2D cityLight,dirt;uniform vec4 cityBox;
      `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 bronze=texture2D(cityLight,(stoneP.xz-cityBox.xy)*cityBox.zw).rgb;
        float soil=texture2D(dirt,stoneP.xz*.025+stoneP.y*.018).r;
        float tide=(1.-smoothstep(-27.,-20.,stoneP.y+soil*2.7));
        float speck=texture2D(dirt,stoneP.xz*.11+stoneP.y*.092).g;
        float stains=smoothstep(.24,.71,soil*.71+speck*.33);
        diffuseColor.rgb*=mix(vec3(.89,.92,1.08),vec3(.53,.83,.71),tide)*(.52+.32*soil+.68*stains);
        totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.039,.069,.098)+bronze*vec3(1.31,1.07,1.24))*(.43+.28*soil);`);
    };
    mat.customProgramCacheKey=()=> 'underways-wet-stone-v2';
  }
}

export function underways(g,K,ctx){
  const {u,at,ci,cj,open,rooms,materials,U,fx,animate,running}=ctx;
  const anchors=[],fireflies=[],rnd=seed(410);
  const root=group(g,'Grandloft Underways');
  const stone=new Carving(root,'Ribbed cistern and vaulted stalls'),fittings=new Carving(root,'Rivets, pipes and black-market wares'),
    paper=new Carving(root,'Spines, scrolls and silk'),ember=lamps(root,'Reflected lamplight',2.3);
  const key=(i,j)=>1000*i+j,kind=(i,j)=>open.get(key(i,j));
  function candle(p,size=1,tint=torch){
    const [x,y,z]=p;
    ember.gem(tint,x,y,z,.53*size,.95*size,.53*size);
    fireflies.push([x,y,z,10.8*size,tint,.92]);
  }
  const [cx,cz]=at(ci,cj),radius=3.1*u*.86;
  const point=(a,r,y)=>[cx+cos(a)*r,y,cz+sin(a)*r];
  anchors.push([cx,cz,128,'#4f9898cf']);
  for(let i=0;i<8;i++){
    const a=.2+i*pi/4,m=a+pi/8;
    const [x,,z]=point(a,radius,0);
    const pier=stone.at(x,0,z,-a), metal=fittings.at(x,0,z,-a);
    for(const [offset,size,height] of [[2.43,8.1,3.7],[5.21,6.8,1.7],[22.42,6.4,1.15],[24.74,7.3,2.4]]){
      pier.block(grit,0,offset,0,size,height,size);
      metal.block(brass,0,offset+height*.47,0,size+.44,.44,size+.44);
    }
    for(const e of two)pier.post(basalt,-2.66,14,e*1.77,.87,16,8);
    const [mx,,mz]=point(m,radius*cos(pi/8),0),width=radius*sin(pi/8),yaw=-m+pi/2;
    const stoneRib=stone.at(mx,0,mz,yaw);
    stoneRib.arch(i%2?grit:basalt,0,23,0,width,3.98,5.35,15,lime);
    for(const e of two){
      const chain=fittings.at(mx,0,mz,yaw);
      chain.wheel(brass,0,23,e*2.77,width,.53,24,pi);
      if(i%2){
        const tx=e*width*.59;
        for(const q of two){
          chain.rod(iron,[tx+q*1.71,36.57,0],[tx+q*1.71,43.87,0],.18);
          chain.block(brass,tx+q*1.92,30.37,0,.25,13.88,.49);
        }
        chain.block(patina,tx,30.37,0,3.86,13.77,.57);
        chain.block(brass,tx,36.71,0,5.13,.64,.83);
        chain.block(brass,tx,24,0,4.62,.41,.84);
        chain.wheel(edge,tx,32.89,.38,1.34,.21,12);
        chain.gem(edge,tx,30.47,.51,.88,2.41,.39);
      }
    }
    const s=stoneRib.p(0,44.9,0),q=stoneRib.p(0,29.5,0);
    fittings.rod(iron,s,q,.25);
    fittings.drum(brass,...q,2.32,.89,8);
    fittings.cone(iron,q[0],26,q[2],2.29,1.83,8,.47);
    candle([q[0],27.77,q[2]],2.63,i%2?torch:cold);
  }
  // A cast-iron spiral descends from the broken iris of the Hall.
  for(let j=0;j<34;j++){
    const a=j*.42,y=2+j*2;
    const base=point(a,14.58,y),top=point(a,14.58,y+4.78);
    fittings.rod(iron,base,top,.27,5);
    if(j<33)fittings.rod(brass,top,point(a+.42,14.58,y+6.78),.37,6);
    if(j%6===2)candle(top,1.1);
  }
  for(const [r,y,t] of [[5.44,5,.82],[6,65,.97],[16,70,1.17],[20,71,.91],[12.66,73,.38],[41.8,3.69,.55]])
    fittings.hoop(r===16||r===41.8?brass:iron,cx,y,cz,r,t,0,pi/2,44);
  for(let i=0;i<24;i++){
    const a=TAU*i/24;
    fittings.beam(patina,point(a,16,70),point(a,20,71),1.26);
    if(i%3===0){
      fittings.beam(iron,point(a,5,66),point(a,16,70),1.23);
      fittings.drum(iron,...point(a,18,73),.83,5.17,6);
      candle(point(a,18,76),1.44,cold);
    }
  }
  // Paired copper pipes follow the trunk. Every support has two collars.
  const trunk=[];
  anchors.push(...ctx.bounce||[]);
  for(const [id,what] of open){
    const i=Math.floor(id/1000),j=id%1000,[x,z]=at(i,j);
    if(what==='trunk'&&j===cj)trunk.push([x,z]);
    if(what!=='sewer')continue;
    const routes=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>kind(i+a,j+b));
    if(routes.length>=3)anchors.push([x,z,42,rnd()<.4?'#509593bb':'#d4782697']);
    if(routes.length!==2||rnd()>.24)continue;
    const dir=[[1,0],[-1,0],[0,1],[0,-1]].find(([a,b])=>!kind(i+a,j+b));
    if(!dir)continue;
    const [a,b]=dir,sign=fittings.at(x+10.62*a,1.1,z+b*10.62,Math.atan2(-a,-b));
    const col=rnd()<.45?0x505e72:patina;
    sign.block(iron,0,6.8,.48,7.44,11.26,.84);
    for(let l=-2;l<=2;l++)sign.block(col,l*1.45,6.82,1.22,1.06,10.6,.63);
    sign.arch(grit,0,11.87,.86,4.61,1.74,2.41,9,brass);
    for(const e of two)sign.block(grit,e*4.61,6.13,.85,1.79,11.96,2.63);
    for(const h of [3.3,8.1])sign.block(iron,0,h,1.63,8.38,.85,.58);
    sign.wheel(brass,0,6.68,1.83,1.62,.31,10);
    sign.gem(edge,0,5.74,2.18,.46,.85,.4);
  }
  trunk.sort((a,b)=>a[0]-b[0]);
  for(const [n,[x,z]] of trunk.entries()){
    const q=fittings.at(x,0,z);
    for(const e of two){
      if(ctx.clear?.(x,e))continue;   // here the trunk opens out, or something stands on its bank
      q.rod(patina,[-u*.5,3.19,e*16.72],[u*.5,3.19,e*16.72],.81,8);
      for(const side of [-7.7,7.7])q.rod(brass,[side-.45,3.19,e*16.72],[side+.45,3.19,e*16.72],1.05,8);
    }
    if(n%2===0&&!ctx.openRoof?.(x)){
      const k=stone.at(x,0,z,pi/2);
      k.arch(grit,0,4,0,u*1.45,3.61,4.15,19,lime);
      for(const e of two)fittings.at(x,0,z,pi/2).wheel(brass,0,4,2.2*e,u*1.45,.51,28,pi);
      const h=n%4?16.6:19;
      q.rod(iron,[0,h,0],[0,36,0],.22);
      q.cap(brass,0,h,0,2.51,2.36,6,.25);
      q.cap(iron,0,h-4,0,1,-1.3,6,.29);
      candle([x,h-2.41,z],2.33,n%4?0xffb651:0x68d4db);
      anchors.push([x,z,49,n%4?'#bd682ebc':'#49aebb9d']);
    }
  }


  // Where each trunk comes through the cistern wall, carry it right to
  // the rim of the pool instead of letting both curb and water end on tile seams.
  for(const dir of two){
    const end=trunk.filter(([x])=>(x-cx)*dir>0).sort(([x],[b])=>Math.abs(x-cx)-Math.abs(b-cx))[0];
    if(!end)continue;
    const extent=Math.abs(end[0]-cx)-u*.5;
    if(extent<42)continue;
    const dx=extent-37,z=cz;
    K.B(dx,.65,u*1.25,ctx.water,cx+dir*(extent-dx*.5),1.18,z);
    for(const e of two){
      const v=z+e*u*.66;
      K.B(dx-2,1.6,1.4,materials[4],cx+dir*(extent-(dx-2)*.5),1.8,v);
      const A=[cx+dir*extent,3.19,z+16.72*e],B=[cx+dir*42,3.19,z+16.72*e];
      fittings.rod(patina,A,B,.81,8);
      fittings.rod(brass,B,[B[0]-dir*2,B[1],B[2]],1.28,8);
    }
  }
  for(const rm of rooms){
    const [x,z]=at(rm.i0+1,rm.j0+1),name=rm.name;
    const candidates=[[1,0],[-1,0],[0,1],[0,-1]];
    const back=candidates.filter(([a,b])=>!kind(rm.i0+1+2*a,rm.j0+1+2*b));
    const [a,b]=(back.length?back:candidates).sort(([a,b],[c,d])=>(c-a)*(x-cx)+(d-b)*(z-cz))[0];
    let yaw=Math.atan2(a,b);
    if(rm.facing!=null)yaw=rm.facing;
    const p=stone.at(x,0,z,yaw),m=fittings.at(x,0,z,yaw),v=paper.at(x,0,z,yaw);
    if(name==='sealed'){
      // The door is still sealed. Only a few shafts of light escape past the bolts.
      for(const e of two){
        p.block(slate,e*14.36,12.36,20.13,4.51,23.72,6.86);
        p.block(grit,e*14.36,2.92,18.57,6.64,3.51,8.46);
        p.block(grit,e*14.36,21.61,18.57,6.64,3.02,8.46);
        m.block(brass,e*14.36,12.58,16.41,1.17,14.31,1.28);
        m.gem(edge,e*14.36,17.34,15.72,1.19,2.18,.52);
        p.block(slate,e*22.14,8.71,23.5,12.92,16.42,5.16);
        for(let i=0;i<4;i++){
          const ux=e*(18.96+i*2.81);
          p.block(basalt,ux,8.75,20.84,1.83,14.77,.72);
          p.block(grit,ux,2.73,20.27,2.33,2.62,1.11);
        }
        p.block(grit,e*22.14,16.93,23.5,13,1.5,6);
        p.block(grit,e*22.14,4,23.5,13,1.1,6);
        p.block(basalt,e*22.14,16.93,28,13,1.4,8.57);
        p.block(slate,e*22.14,8.71,28,12.92,16.4,8.57);
        for(const j of [-1,1]){
          const A=[e*13,8+j*5,15.7],B=[e*1.74,7.61,16.2];
          m.beam(iron,A,B,.48);
          for(let k=0;k<11;k++){
            const t=k/10;
            m.wheel(k%4?iron:brass,A[0]*(1-t)+B[0]*t,A[1]*(1-t)+B[1]*t,15.7+.5*t,.68,.15,8);
          }
        }
      }
      p.arch(basalt,0,14.87,19.26,12.12,3.2,5.75,15,brass);
      m.wheel(brass,0,14.9,16.2,10.68,.36,24,pi);
      m.wheel(edge,0,7.4,15.49,2.4,.32,12);
      for(const j of [-1,0,1])m.block(brass,0,1.39,12+j*2.83,20.4,.25,.37);
      const gold=ember.at(x,0,z,yaw);
      gold.block(0xffdb7b,0,1.64,16.9,12.72,.27,.47);
      gold.block(0xffd995,0,11.55,17.53,.25,6.1,.52);
      anchors.push([x,z,62,'#968248c7']);
      fireflies.push([...p.p(0,2,15.41),18,0xffc372,.68]);
      continue;
    }
    if(!['market','exchange','wharf'].includes(name))continue;
    const market=name==='market',dock=name==='wharf',silk=dock?0x2c4347:market?0x6d364c:0x705127;
    anchors.push([x,z,68,dock?'#508790d9':market?'#db854fd9':'#ba9773d8']);
    // A two-level counting house, pigeonholes of notarised scrolls and a narrow stair.
    p.block(slate,0,14,26.61,54,25.6,8.43);
    for(let j=-2;j<=2;j++){
      const u=10.5*j;
      m.block(black,u,12,21.84,9.5,21.43,1.3);
      for(let row=0;row<5;row++){
        const sy=3.45+row*4.16;
        m.block(wood,u,sy,20.25,9.81,.59,3.92);
        for(let q=0;q<6;q++){
          const tone=[cream,0x743434,0x6a4b31,0xaca17b,0x32575b][(rnd()*5)|0];
          if(rnd()<.27)continue;
          const ht=1.89+rnd()*1.58;
          v.block(tone,u-3.72+1.48*q,sy+ht*.5+.32,20.87,1.32,ht,2.96);
          if(q%3===0)v.block(edge,u-3.72+1.48*q,sy+.89,19.29,1,.21,.18);
        }
      }
      p.arch(grit,u,22.56,21.36,4.96,1.23,3,9,lime);
      const lantern=m.p(u,18.31,14.96);
      m.rod(brass,[u,22.61,14.96],[u,18.91,14.96],.18);
      m.cap(brass,u,19.71,14.96,1.56,1.37,6,.32);
      candle(lantern,1.66);
    }
    for(let j=-2;j<=3;j++){
      const u=(j-.5)*10.5;
      p.block(grit,u,13.48,19.76,1.62,24.34,4.6);
      m.block(oak,u,18.3,15.03,.96,12,.96);
      m.beam(wood,[u,15.42,15.03],[u,22.5,11.92],.89);
    }
    m.block(oak,0,12.07,17.4,55,1.03,6.46);
    m.block(brass,0,14.39,14.4,54,.61,.58);
    m.block(silk,0,23.93,16.74,55,1.48,10.9,0,-.18);
    m.block(edge,0,22.97,11.4,55,.52,.58);
    for(let i=0;i<11;i++)m.block(oak,25.6,1.65+i,1.46+1.41*i,5.7,.85,1.49);
    if(!dock){
      for(const e of two){
        // A signboard, lanterns and maps mark the goods under each awning.
        m.block(silk,e*14,10.97,-6.06,16.74,2.6,.36);
        m.block(edge,e*14,9.87,-6.36,16.5,.41,.52);
        m.wheel(brass,e*14,8.54,-6.62,2.13,.42,9);
        m.gem(cream,e*14,8.54,-6.74,1.74,1.74,.38);
        candle(m.p(e*20.83,9.31,-5.5),1.43);
        for(let k=0;k<4;k++){
          m.block(k%2?wood:oak,e*(13+(k%2)*6.2),3.42+4.34*(k>>1),-14.73,6,4.27,4.9);
          for(const a of [-1.7,1.7])m.block(brass,e*(13+k%2*6.2)+a,3.44+4.34*(k>>1),-14.73,.42,4.38,5.04);
        }
        m.block(cream,e*13.8,8.75,-14.73,4.57,.24,3.27);
      }
    }else{
      m.wheel(brass,7,15.96,1,3.54,.43,15);
      for(const e of two){
        m.beam(wood,[7,14,12],[7+e*8,1.35,12],1.03);
        candle(m.p(7+e*8,5.6,12),1.6,cold);
      }
    }
  }
  const wall=stone.mount(),details=fittings.mount();
  paper.mount();ember.mount();halos(root,'Smugglers’ lamps',fireflies,fx);
  reflectedLight(K,anchors,[...materials,wall.material,details.material],U);
  // The landing keeps turning gently in the water below the spiral stair.
  const barge=group(root,'Ferry under the record stair'),hull=new Carving(barge,'Pitch-sealed hull');
  hull.block(wood,0,0,0,6,.68,14.7);
  for(const e of two){
    hull.block(oak,e*2.93,.66,0,.68,1.71,15.5);
    for(const end of two)hull.beam(wood,[e*2.96,.78,end*7.56],[0,1.34,end*10.47],1.61,.77);
    hull.block(brass,0,1.25,e*4.1,6.21,.52,1.53);
  }
  hull.block(black,0,1,0,3,1.46,4);
  hull.drum(iron,0,3.5,6,.3,6.77,6);
  hull.cone(brass,0,7.2,6,1.58,1.77,5,.21);
  hull.mount();const lamp=lamps(barge,'Lantern in the stern');lamp.gem(torch,0,5.66,6,1.11,1.61,1.11);lamp.mount();
  const move=t=>{
    const a=-pi*.51+.23*sin(t*.11),r=32;
    barge.position.set(cx+r*cos(a),2.23+.27*sin(t*1.34),cz+r*sin(a));
    barge.rotation.set(.024*cos(t),-a,.05*sin(t*1.1));
  };
  move(0);animate.push(t=>{if(running()&&g.visible)move(t);});
}
