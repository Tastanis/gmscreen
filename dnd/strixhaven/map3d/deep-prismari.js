import * as T from 'three';
import {Carving,lamps,group,halos,seed,sin,cos,pi,TAU} from './deep-relief.js';

const dark=0x272436,slate=0x414058,ash=0x817f8d,pale=0xbfb5ac,black=0x191727,
      brass=0xba834b,rim=0xf0c687,bronz=0x805236,ink=0x202542,copper=0x398286,
      ice=0x74d8ff,flame=0xff803a,violet=0xaa74fa,blue=0x517bff,salt=0xdafaff;
const signs=[-1,1];

// Water, storm and the enchanted pools all follow the actual contours of a
// pocket. A world-space ripple crosses the join between two excavated cells.
export function springs(U){
  function pool(base,deep,light,roughness=.29){
    const m=new T.MeshStandardMaterial({color:base,emissive:deep,emissiveIntensity:.71,roughness,
      metalness:.09,side:T.DoubleSide});
    m.onBeforeCompile=s=>{
      s.uniforms.waterClock=U.uTime;s.uniforms.fieldNoise=U.uNoise;
      s.uniforms.foamColour={value:new T.Color(light)};
      s.vertexShader='varying vec2 vGround;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvGround=(modelMatrix*vec4(position,1.)).xz;');
      s.fragmentShader=`uniform sampler2D fieldNoise;
        uniform float waterClock; uniform vec3 foamColour;varying vec2 vGround;
      `+s.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 p=.018*vGround;
        vec2 fb=texture2D(fieldNoise,.58*p-vec2(.011,.005)*waterClock).rg-.5;
        vec2 uv=p+.36*fb;
        vec2 book=texture2D(fieldNoise,uv*.29+.008*waterClock).rg;
        float q=texture2D(fieldNoise,uv*1.68-vec2(.017,-.035)*waterClock).r;
        float w=sin(uv.x*23.+uv.y*7.-2.1*waterClock+4.*book.y);
        float z=sin(uv.y*32.-uv.x*3.+1.31*waterClock+6.*q);
        float glint=smoothstep(.72,.99,.57*z+.43*w)*smoothstep(.32,.62,q);
        diffuseColor.rgb*=.23+.95*book.x+.36*fb.y+.32*q+.10*z;
        normal=normalize(normal+mat3(viewMatrix)*vec3(.14*fb.x+.052*w,0.,.17*fb.y+.039*z));
        totalEmissiveRadiance*=.20+book.y+.86*fb.y+.32*w;
        float spill=smoothstep(.007,.37,1.-abs((vec4(normal,0.)*viewMatrix).y));
        totalEmissiveRadiance+=foamColour*spill*(.08+.19*q+.12*glint+.047*z);
        totalEmissiveRadiance+=foamColour*(.048+.018*z+.34*glint+.045*q*q);
      `);
    };return m;
  }
  return {water:pool(0x256d84,0x075265,0x95e3f2),spore:pool(0x24665c,0x126050,0x85dfbb),
    ecto:pool(0x382544,0x542386,0xe08bfc),storm:pool(0x372752,0x4e298f,0xb996ff)};
}

// Each recess and metal rib belongs to a specific stone. No projected plane
// over the entrance. The insignia and the two halves are separately recessed.
export function arcana(parent,K,ctx){
  const {scale,animate,active}=ctx;
  const g=group(parent,'The Archive'),stone=new Carving(g,'Archive stone'),
        metal=new Carving(g,'Tarnished ornaments'),fire=lamps(g,'Incomplete spells',1.98),
        spots=[],rng=seed(347),lit=(where,d,col,str=1)=>spots.push([...where,d,col,str]);
  function entry(path){
    const {x,y,z}=path[0],forward=path[Math.min(path.length-1,4)];
    const angle=Math.atan2(forward.x-x,forward.z-z),m=metal.at(x,y,z,angle),
          p=stone.at(x,y,z,angle),h=fire.at(x,y,z,angle);
    for(let i=0;i<6;i++){
      p.block(i%2?slate:ash,0,-6.6-i*.85,1.57+i*1.75,38-i*3.1,21.2-i*.04,15.3);
      m.block(i%2?bronz:ash,0,3.8-i*.85,9.28+i*1.75,37.6-i*3.1,.51,.35);
    }
    // Sink the plinth through the ledge and continue it into the basalt.
    p.block(dark,0,13,-4.62,28,26,9);
    for(const side of signs){
      for(let i=0;i<4;i++){
        const u=side*(15.7-i*4.13),w=-5.7+i*.37;
        const ht=34+10*i/4+(i%2?1:-1)*1.71;
        p.post(i%2?slate:dark,u,(ht-49)/2,w,4.23,ht+49,6);
        p.cap(slate,u,ht+1,w,4.16,5.46,6,.18);
        m.post(bronz,u,ht-3.24,w,4.34,1.1,6);
      }
      const rx=side*15.78;
      p.block(slate,rx,-22,3.1,7.98,48,8.98);
      m.block(bronz,rx,-6.6,4.8,8.33,1.14,7.14);
      p.beam(dark,[rx,-34,-1],[rx,-2,9],5.5);
      m.block(brass,rx,12.4,-10.1,1.04,32,.9);
      h.gem(ice,rx,23,-11.12,1.07,3.14,1.03);
      lit(p.p(rx,23,-11.67),13,ice,.7);
    }
    p.block(dark,0,-20,4.7,22,39,15);
    p.block(slate,0,14,-9.51,20,28,2.79);
    m.arch(bronz,0,17,-11.2,9.86,1.3,2.12,13,rim);
    m.wheel(brass,0,17,-11.34,7.11,.56,18);
    m.wheel(copper,0,17,-11.38,4.73,.72,18);
    h.gem(ice,0,17,-11.52,2.43,4.33,1.45);
    lit(m.p(0,17,-12),18,ice,.86);
    K.mark('inner-seal',...p.p(0,18,74));
    for(let i=-14;i<=14;i++){
      const ht=24.4+Math.sqrt(Math.max(0,196-i*i));
      p.block(i<0?ink:dark,i,ht/2,0,1.03,ht,2.28);
      if(!(i%2))m.block(black,i,ht*.5,1.23,.22,ht-.32,.34);
    }
    p.arch(slate,0,23.4,.1,16,5.5,7.65,19,pale);
    m.arch(bronz,0,23.4,4,16.4,1.02,.68,25,rim);
    m.wheel(ash,0,23.4,3.2,13.27,.88,36,pi);
    m.wheel(brass,0,23.4,3.8,18.26,.36,36,pi);
    h.wheel(blue,0,23.4,3.33,13.36,.2,32,pi);
    for(const side of signs){
      const u=16.1*side;
      p.block(slate,u,7.4,.05,6.98,32.1,7.92);
      p.block(ash,u,15,3.82,5.4,20.4,1.82);
      p.block(dark,u,15,4.83,3.86,19.04,.45);
      for(const v of [4.64,8.5,23,28.4]){
        p.block(ash,u,v,0,8.1,2.01,9.1);
        m.block(brass,u,v-.8,0,8.43,.53,9.31);
      }
      for(const q of signs)m.block(bronz,u+q*1.62,15,5.29,.43,18,.67);
      p.cap(ink,u,33.4,0,4.63,10,5,.46);
      m.post(brass,u,38.24,0,2.23,.88);
      h.gem(violet,u,41.21,0,1.79,3.02,1.79);
      lit(p.p(u,41.17,1.32),22,violet);
      for(const v of [11,25]){
        m.block(brass,u,v,5.83,2.8,.61,3.31);
        m.cap(bronz,u,v-.92,7.2,1.82,-2.66,7,.34);
        h.gem(ice,u,v+1.93,7.2,1.23,2.27,1.23);
        lit(p.p(u,v+1.72,8),17,ice,1.25);
      }
      m.block(brass,side*.46,19.59,1.54,.36,36.1,.44);
      for(let i=0;i<5;i++){
        const a=i*1.15/4-.49;
        m.beam(bronz,[side*8*cos(a),19+8*sin(a),1.98],[side*13,19+15*sin(a),1.98],.47);
      }
      for(let j=0;j<2;j++)m.beam(brass,[side*17,32+j*2.2,2.6],[0,46+j*2,2.4],.89);
      p.beam(slate,[side*16,31,0],[0,45,0],3.3,5.9);
    }
    m.wheel(brass,0,19,1.85,9,.55,30);
    m.wheel(ash,0,19,2.16,7,.72,24);
    h.wheel(ice,0,19,2.62,6.1,.22,28);
    for(let i=0;i<12;i++){
      const a=i*TAU/12;
      m.block(i%3?copper:rim,7.57*cos(a),19+7.57*sin(a),2.45,1.64,1.37,.64,a+.61);
    }
    m.block(bronz,0,19,2.61,6.63,6.63,1.2,pi*.25);
    h.gem(salt,0,19,3.53,2.73,4.03,1.54);
    h.gem(ice,0,37.16,4,1.98,3.62,1.52);
    lit(p.p(0,19,5),27,ice,1.63);lit(p.p(0,37,6),16,ice,1.1);
    const [px,py,pz]=p.p(0,20,18);
    K.light(px,py,pz,0x84bcff,2.7,102,.075);
  }


  function stacks(plot,r,style){
    const {x,y,z}=plot;
    if(style===0)return; // wind carries this library
    const stonework=style===4?0x728696:style===5?dark:style===1?0x405243:0x50414a;
    const h=style===3?2.63:.07,width=r+7.41;
    stone.drum(stonework,x,y-10+h*.5,z,width,19.7+h,16);
    stone.cone(stonework,x,y-41,z,width-.62,-43.18,16,.82);
    for(let j=0;j<16;j++){
      const a=j*pi/8,s=stone.at(x,y,z,a),b=metal.at(x,y,z,a);
      for(const v of [-1,-6.67]){
        s.block(slate,0,v+h,width-.13,width*.39,1.11,2.55);
        b.block(j%3?bronz:brass,0,v+h-.48,width+.28,width*.39,.46,2.04);
      }
      if(!(j%2)){
        s.block(stonework,0,-13,width-.4,2.23,24,3.46);
        s.beam(slate,[0,-25,width-2.2],[0,-3,width+1.21],2.08);
      }
    }
  }
  function ivy(x,y,z,angle,len){
    const s=stone.at(x,y,z,angle),f=metal.at(x,y,z,angle);
    for(let q=0;q<11;q++){
      const u=(rng()-.5)*len,v=27.7+rng()*.44,w=2.31*(rng()>.5?1:-1);
      s.gem(q%2?0x294527:0x3f6134,u,v,w,.94+1.47*rng(),.74+1.1*rng(),1.14);
      if(q%3)continue;
      const low=v-2.81-9*rng(),front=w*1.37;
      f.beam(0x406042,[u,v,w],[u-.34,low,front],.29);
      for(let i=0;i<5;i++)f.gem(i%2?0x638247:0x336945,u+(i%2?.49:-.63),v+(low-v)*(i+.51)/5,front,.81,1.03,.51);
    }
  }
  function bridge(x,y,z,ry,L){
    const m=metal.at(x,y,z,ry),s=stone.at(x,y,z,ry),h=fire.at(x,y,z,ry);
    for(const side of signs){
      m.block(brass,0,1.42,side*4.26,L,.23,.26);
      for(let i=0,n=Math.ceil(L/16);i<=n;i++){
        const u=L*(i/n-.5);
        s.block(slate,u,2.32,side*3.71,1.61,2.5,1.86);
        m.block(brass,u,3.59,side*3.71,1.8,.54,2);
        if(i===0||i===n){
          m.post(bronz,u,5.1,side*3.71,.6,3);
          h.gem(ice,u,6.75,side*3.71,.77,1.52,.77);
          lit(m.p(u,6.6,side*3.71),10,ice,.78);
        }
        if(i)m.rod(bronz,[u-L/n,3.31,side*3.71],[u,3.31,side*3.71],.19);
      }
      m.block(bronz,0,-1.01,side*4.3,3.74,3.44,.65,.785);
      h.gem(ice,0,-1.01,side*4.72,1.11,1.39,.48);
    }
  }
  function forge(x,y,z){
    const m=metal.at(x,y,z,-pi/2),p=stone.at(x,y,z,-pi/2),h=fire.at(x,y,z,-pi/2);
    p.arch(slate,0,9,9.7,5.78,3.27,4.14,13,rim);
    m.wheel(brass,0,9,12,4.79,.4,16,pi);
    for(const s of signs){
      p.block(ash,s*5.66,4.47,10.12,2.81,9.38,3.79);
      p.block(dark,s*7.61,8,0,3.47,20.14,20.72);
      p.cap(slate,s*7.61,21,6.72,2.36,6.38,4,.2);
      for(const v of [2,14.6,17.65]){
        m.block(bronz,s*7.61,v,0,3.98,1.06,21.27);
        m.block(brass,s*7.61,v+.68,0,4,.36,21.36);
      }
      for(let j=0;j<3;j++){
        m.beam(bronz,[s*8.62,15.4,-5+4*j],[s*2.82,27+j*4,-2],1.57);
        m.post(brass,s*(1.65+j*1.1),4.53,11.55,.24,7.9,6);
      }
    }
    p.cap(slate,0,22,-2,10.13,8.02,8,.34);
    for(const yy of [18,27,29,42,47]){
      m.post(bronz,0,yy,-2,yy===18?10.51:3.97,1.41,10);
      m.post(brass,0,yy+.81,-2,yy===18?10.76:4.19,.46,10);
    }
    for(let i=0;i<8;i++){
      const t=i*pi*.25;
      m.post(bronz,3.34*sin(t),35.45,-2+3.34*cos(t),.36,14,6);
      h.gem(flame,2.04*sin(t),48.12,-2+2.04*cos(t),.49,1.7+rng()*1.7,.49);
    }
    lit(p.p(0,8,13.91),24,flame,1.21);lit(p.p(0,49,-2),24,flame,1.17);
  }
  function dial(x,y,z){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=768;
    const q=canvas.getContext('2d');q.translate(384,384);
    q.fillStyle='#181629';q.fillRect(-384,-384,768,768);
    const line=(a,b,c,d,w,color)=>{
      q.beginPath();q.moveTo(a,b);q.lineTo(c,d);q.lineWidth=w;q.strokeStyle=color;q.stroke();
    };
    const circle=(r,w,c,u=0,v=0)=>{
      q.beginPath();q.arc(u,v,r,0,TAU);q.strokeStyle=c;q.lineWidth=w;q.stroke();
    };
    for(let j=0;j<2200;j++){
      const t=rng()*TAU,r=Math.sqrt(rng())*384;
      q.beginPath();q.arc(0,0,r,t,t+rng()*.4);q.lineWidth=.3+rng()*7;q.strokeStyle='rgba(164,124,170,.053)';q.stroke();
    }
    for(let i=0;i<48;i++){
      q.save();q.rotate(i*TAU/48);
      line(332,0,379,0,3,'#110f1a');line(340,2,378,2,1,'#6b5672');
      line(197,0,251,0,2,'#392946');
      if(i%4===0){
        line(98,0,241,0,2,'#79563b');
        line(237,0,121,83,2,'#80614d');line(237,0,121,-83,2,'#80614d');
        circle(28,3,'#b68b5d',299);circle(24,1,'#6f61a5',299);
        q.translate(299,0);
        const c=i%8?'#a6dfff':'#efc3ff';
        line(-16,0,16,0,2.43,c);
        for(let l=-1;l<=1;l++){
          line(8*l-4,0,8*l+6,12*(rng()>.5?1:-1),2.2,c);
        }
        q.translate(-299,0);
      }else for(let j=0;j<4;j++)line(294,-11+j*7.2,304+(j%2)*7,-11+j*7.2,1.6,'#bba0e2');
      q.restore();
    }
    for(const r of [82,89,110,222,251,261,333,338,370,377])circle(r,r===251?4:2,'#c79761');
    for(let i=0;i<144;i++){q.rotate(TAU/144);line(352,0,i%6?357:364,0,2,'#ae83bd');}
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    const floor=new T.Mesh(new T.CircleGeometry(69.94,72).rotateX(-pi/2),
      new T.MeshStandardMaterial({color:0xcfc1bf,map:tex,emissiveMap:tex,emissive:0x9694c1,roughness:.51,metalness:.17}));
    floor.position.set(x,y+.09,z);floor.raycast=()=>{};floor.name='Inscribed obsidian';g.add(floor);
  }
  function sanctum(x,y,z,fx){
    const p=stone.at(x,y,z),m=metal.at(x,y,z),h=fire.at(x,y,z);
    dial(x,y,z);
    for(const rad of [68,60.6,47,21,15.9])metal.hoop(rad===68?brass:bronz,x,y+.19,z,rad,rad===68?1.11:.49,0,pi/2,64);
    for(let i=0;i<48;i++){
      const a=i*pi/24,b=stone.at(x,y,z,a);
      b.block(i%2?dark:slate,0,-1.44,69.59,9.01,4.36,6.1);
      if(i%4===2)b.block(ash,0,.71,69.1,9.1,.78,4.92);
      if(i%4===0){
        const q=metal.at(x,y,z,a);
        q.block(brass,0,.39,61,1.01,.56,3.04);
        q.block(brass,0,.32,47,1.08,.68,3.69);
        q.block(copper,0,.34,34.1,1.14,.51,14.55);
        fire.gem(i%8?violet:ice,...q.p(0,.63,37.3),1.62,.77,1.62);
      }
    }
    for(const sx of signs)for(const sz of signs){
      const a=Math.atan2(sx,sz),px=x+64*sx,pz=z+64*sz;
      const col=stone.at(px,y,pz,a),u=metal.at(px,y,pz,a);
      col.block(slate,0,-3.23,-12.83,13.66,6.66,35.4);
      col.post(dark,0,-11,0,10.05,19,8);
      for(const v of [1,6,28,35,39]){
        col.post(slate,0,v,0,v<8?7.44:5.13,2.82);
        u.post(v===39?rim:brass,0,v+1.34,0,v<8?7.64:5.54,.6);
      }
      for(const sd of signs){
        col.beam(slate,[sd*4,3,-20],[sd*2.86,25,0],3.14);
        u.beam(brass,[sd*4,4,-20],[sd*3.35,28,0],.69);
        col.cap(dark,sd*3.45,44,0,2.23,16.1,5,.17);
        u.beam(copper,[sd*3.45,49,0],[sd,41,0],.81);
      }
      fire.gem(violet,px,y+46,pz,2.14,5.14,2.14);
      lit([px,y+46,pz],26,violet);
    }
    // The existing seat and its high back face the same centre as the array.
    const throne=metal.at(x+fx*30,y,z,-fx*pi/2);
    for(const sign of signs){
      throne.block(bronz,sign*5.3,7.42,0,1.52,5.62,14.4);
      throne.beam(brass,[sign*5.33,9.6,5.43],[sign*5.33,30.13,-6],.71);
    }
    for(let j=-3;j<=3;j++){
      const height=28+10*(1-Math.abs(j)/3);
      throne.post(j%2?brass:bronz,j*1.62,height*.5,-4.34,.71,height,5);
      throne.cap(pale,j*1.62,height+.6,-4.34,.62,2.48,5);
    }
    m.cap(bronz,0,1.85,0,14,3.61,16,.77);p.post(dark,0,4.6,0,11.08,2.2,16);
    m.post(brass,0,5.71,0,11.12,.4,16);h.post(violet,0,5.97,0,7.87,.23,24);
    m.cap(copper,0,7.3,0,6.3,-2.5,12,.62);
    lit([x,y+19,z],29,0xb86dff,1.65);lit([x,y+11,z],21,ice,.84);


    const drums=[],signals=[0xb682ff,0xff8c4e,0x8adfff,0x99de9a];
    for(let i=0;i<3;i++){
      const part=group(g,'Draft Coil | '+(i+1),x,y+19,z),rad=20+i*2.91;
      const shell=new Carving(part,'Engraved ring'),spark=lamps(part,'Runic spill',2.4);
      // Separate arched vanes leave gaps for the four orbiting elements.
      for(let q=0;q<4;q++){
        const t=q*pi*.5,arm=shell.at(0,0,0,t);
        for(let j=0;j<6;j++){
          const b=t+j*.219,w=shell.at(0,0,0,b),a=spark.at(0,0,0,b);
          w.block(j%2?brass:bronz,0,0,rad,rad*.219,1.77,.87);
          w.block(copper,0,.98,rad,rad*.219,.28,.96);
          a.block(signals[q],0,0,rad+.47,j%3?.47:1.14,1.22,.19,.47);
        }
        arm.gem(rim,0,0,rad,1.53,1.53,1.49);
        spark.gem(signals[q],...arm.p(0,0,rad+.7),1.03,1.03,1.11);
      }
      shell.mount();spark.mount();drums.push(part);
    }
    const pages=new T.InstancedMesh(new T.PlaneGeometry(2.04,2.73),ctx.page,37);
    pages.name='Leaves caught in the draft';pages.position.set(x,y,z);
    pages.frustumCulled=false;pages.raycast=()=>{};g.add(pages);
    const leaf=new T.Object3D();
    function turn(t){
      drums[0].rotation.set(.48+.14*sin(.45*t),t*.38,.45,'XZY');
      drums[1].rotation.set(1.18,-t*.31,.08+.3*sin(t*.24),'XZY');
      drums[2].rotation.set(.31,t*.19,1.23+.17*sin(t*.28),'ZXY');
      for(let i=0;i<pages.count;i++){
        const h=(t*.082+i*.382)%1,a=i*2.39996+t*.87+h*3.4,R=45-30*h+2.65*sin(3*a);
        leaf.position.set(cos(a)*R,4.6+39*h+2*sin(7*a),sin(a)*R);
        leaf.rotation.set(a*.44,a,a*1.1+i);
        leaf.scale.setScalar(Math.min(1,12*h,11*(1-h)));leaf.updateMatrix();pages.setMatrixAt(i,leaf.matrix);
      }
      pages.instanceMatrix.needsUpdate=true;
    }
    turn(0);animate.push(t=>{if(active())turn(t)});
  }
  function finish(){
    stone.mount();metal.mount();fire.mount();
    halos(g,'Archive lanterns',spots,scale);
  }
  return {bridge,entry,sanctum,finish,forge,ivy,stacks};
}
