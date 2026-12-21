import * as T from 'three';
import {Carving, lamps, group, seed, pi, sin, cos, TAU, halos} from './deep-relief.js';

// Project the extremely fine suspension cables as soft ribbons. A hard
// subpixel box breaks into rows of isolated dots on non-MSAA displays.
// The projected normal accounts for the cable receding into the shaft.
export function cableMaterial(pixels){
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{pixels},
    vertexShader:`
      uniform float pixels;
      varying float across, opacity;
      void main(){
        mat4 mv=modelViewMatrix*instanceMatrix;
        vec4 c=mv*vec4(position.x,0.,0.,1.);
        vec3 dir=mv[0].xyz;
        vec2 d=normalize(dir.xy*c.z-c.xy*dir.z+vec2(.00001));
        float z=max(1.,-c.z);
        float width=length(mv[1].xyz)*pixels/z;
        float span=max(1.95,width+.9);
        c.xy+=vec2(-d.y,d.x)*position.y*span*z/pixels;
        across=2.*position.y;
        opacity=(1.-smoothstep(85.,280.,z))*min(.92,width/max(1.,span-1.));
        gl_Position=projectionMatrix*c;
      }`,
    fragmentShader:`
      varying float across, opacity;
      void main(){
        float edge=1.-smoothstep(.18,1.,abs(across));
        gl_FragColor=vec4(.195,.145,.104,opacity*edge);
      }`
  });
  m.forceSinglePass=true;
  return m;
}

// The fall has no opaque fog disks. Apply the smoky band to the shaded
// stone itself, *before* it fades into the exact clear colour of the scene.
// Preserve the separate torch animation and the landing rail cutouts.
export function depthOfShaft(root){
  const seen=new Set();
  root.traverse(o=>{
    if(!o.material)return;
    for(const m of (Array.isArray(o.material)?o.material:[o.material])){
      if(!m || seen.has(m) || m.isShaderMaterial || !m.fog || m.blending===T.AdditiveBlending)continue;
      seen.add(m);
      const old=m.onBeforeCompile,key=m.customProgramCacheKey();
      m.onBeforeCompile=function(shader,renderer){
        old.call(this,shader,renderer);
        shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
          #if defined(USE_FOG) && !defined(FOG_EXP2)
          if(fogFar<1100.){
            float d=clamp((vFogDepth-fogNear)/(fogFar-fogNear),0.,1.);
            float fall=smoothstep(575.,945.,fogFar);
            float veil=smoothstep(.01,.46,d);
            vec3 shaft=mix(vec3(.188,.134,.092),vec3(.061,.082,.112),smoothstep(.14,.69,d));
            vec3 haze=mix(vec3(.108,.072,.054),shaft,fall);
            vec3 dust=mix(gl_FragColor.rgb,haze,veil*(.47+fall*.451));
            gl_FragColor.rgb=mix(dust,fogColor,smoothstep(.085+.18*fall,1.,d));
          }else{
            #include <fog_fragment>
          }
          #else
            #include <fog_fragment>
          #endif
        `);
      };
      m.customProgramCacheKey=()=>key+'|deep-haze-v2';
    }
  });
}

// A module of twelve courses for each gallery. UV zero sits at the
// walkway, so grime follows the stone ledges rather than camera height.
export function galleryStone(c,w,h){
  const rng=seed(159),row=h/24,bw=w/10;
  c.fillStyle='#352424';c.fillRect(0,0,w,h);
  for(let j=0;j<24;j++){
    const y=j*row,x0=-(j%2)*bw*.5;
    for(let i=-1;i<=10;i++){
      const x=x0+bw*i,hue=18+rng()*11,lit=28+17*rng();
      c.fillStyle=`hsl(${hue},${22+rng()*21}%,${lit}%)`;
      c.fillRect(x+.65,y+.68,bw-1.31,row-1.2);
      const tint=c.createLinearGradient(0,y,0,y+row);
      tint.addColorStop(0,'#f7d18b77');tint.addColorStop(.085,'#f3cc9330');
      tint.addColorStop(.16,'#f7e3c209');tint.addColorStop(.84,'#301f190d');
      tint.addColorStop(1,'#130d15a0');c.fillStyle=tint;c.fillRect(x+.8,y+.6,bw-1.64,row-1.1);
      c.fillStyle='#f7c48f4d';c.fillRect(x+1.2,y+1,1.2,row-3);
      for(let k=0;k<12;k++){
        c.fillStyle=rng()<.5?'#411e191e':'#ffd79821';
        c.fillRect(x+1+rng()*(bw-10),y+1+rng()*(row-2),rng()*9+.7,rng()*2.6+.6);
      }
      if(rng()<.076){
        let ax=x+bw*rng(),az=y;
        c.strokeStyle='#311c1775';c.lineWidth=1.12;c.beginPath();c.moveTo(ax,az);
        for(let k=0;k<6;k++){ax+=(rng()-.46)*14;az+=rng()*row*.4;c.lineTo(ax,az);}
        c.stroke();
      }
    }
  }
  for(let j=0;j<2;j++){
    const y=h*j/2;
    for(const [a,b,stops] of [[0,102,['#160e18cd','#26121657','#0e0b1800']],[h/2-58,h/2,['#13090700','#13090728','#190d1270']]]){
      const mix=c.createLinearGradient(0,y+a,0,y+b);
      stops.forEach((s,i)=>mix.addColorStop(i*.5,s));
      c.fillStyle=mix;c.fillRect(0,y+a,w,b-a);
    }
    for(let i=0;i<29;i++){
      const x=w*rng(),d=9+rng()*129,t=c.createLinearGradient(x,y,x,y+d);
      t.addColorStop(0,'#130d1573');t.addColorStop(1,'#1c101a00');
      c.fillStyle=t;c.fillRect(x,y,1+rng()*12,d);
    }
    for(const dy of [h/2-17,h/2-9]){
      c.fillStyle='#3a211c';c.fillRect(0,y+dy,w,7);
      c.fillStyle='#bd8c51';c.fillRect(0,y+dy+.5,w,2);
      c.fillStyle='#92613b';c.fillRect(0,y+dy+2.5,w,2.4);
    }
  }
  for(let i=0;i<22000;i++){c.fillStyle=i%2?'#29161038':'#f7ce931b';c.fillRect(w*rng(),h*rng(),.4+rng()*2.4,.5+rng()*1.7);}
}

// Vast arches, bronze braces and stair-head emblems follow the same wall
// coordinates as the existing steps. Keep the shafts of working lifts open.
export function carvings(parent,opt){
  const {along,top,rs,levels,step,length,avoid,scale}=opt;
  const cut=new Carving(parent,'Ochre relief galleries'),k=new Carving(parent,'Embossed vault keys'),
        lume=lamps(parent,'Niche lanterns',2.25),spots=[];
  const rng=seed(rs+48),delta=length/Math.round(length/46);
  for(let j=top?1:0;j<levels;j++){
    const y=-j*step;
    for(let i=0;i<length/delta-.5;i++){
      const s=(i+.38)*delta;
      if(avoid(s,j)||rng()<.39)continue;
      const [x,z,nx,nz]=along(s),yaw=Math.atan2(nx,nz);
      const u=cut.at(x,y,z,yaw),m=k.at(x,y,z,yaw),l=lume.at(x,y,z,yaw);
      const col=rng()<.52?0xc2844e:0xb99165;
      const variant=(j+i)%4;
      // Clerestory sunk between two load-bearing corbels.
      if((i+3*j)%7===1){
        // Chain-slung lamps mark the vaulted bays between occupied levels.
        u.block(0x291c19,0,16,.32,9.8,11,.45);
        u.arch(col,0,20.35,1.46,5.31,1.7,2.7,11,0xd99855);
        for(const e of [-1,1]){
          u.block(0x7a4c36,5.33*e,15.48,1.4,2.32,10.18,2.62);
          for(const v of [11.36,19.54])u.block(col,5.33*e,v,1.52,2.95,.91,3.17);
          u.beam(0x493432,[5*e,20.1,2],[0,25.4,5.2],.48);
          m.rod(0x513025,[e*1.38,23.35,4.3],[e*.85,19.62,4.75],.095,4);
        }
        u.block(0x6f4937,0,10.4,1.49,13.15,1.21,2.88);
        const glass=j%4?0xffb052:0x84dde6;
        m.cap(0xb97c44,0,20.25,4.75,1.74,1.5,6,.23);
        m.cap(0x693f2b,0,15.38,4.75,1.57,-1.7,6,.24);
        for(const v of [16.23,19.56])m.post(0xa37144,0,v,4.75,1.58,.34,6);
        l.post(glass,0,17.9,4.75,1.26,3.11,6);
        for(let a=0;a<6;a++){
          m.post(0x634632,1.32*sin(a*pi/3),17.92,4.75+1.32*cos(a*pi/3),.11,3.36,4);
        }
        spots.push([...u.p(0,17.9,6.3),25,glass,1.1]);
      }else if(variant===1||variant===3){
        u.block(0x321f1b,0,16.65,.39,7.53,10.66,.57);
        u.block(0x1d1518,0,16.38,.82,6.63,9.3,.35);
        u.block(0x6c422a,0,11.25,1.2,10.21,1.08,2.64);
        u.block(col,0,11.8,1.5,10.8,.42,2.94);
        u.arch(col,0,20.91,1,4.33,1.23,2,9,0xe9bc78);
        for(const e of [-1,1])u.block(col,e*4.32,16.54,1.07,1.07,9.47,1.94);
        const crystal=rng()<.086,tone=crystal?0x78d8f2:0xff9c36;
        for(const v of [-1.87,0,1.87]){
          const h=6.8-Math.abs(v)*.74;
          m.block(0x934828,v,15.6,1.07,1.5,h+.6,.31);
          l.block(tone,v,15.64,1.25,1.19,h,.2);
        }
        m.block(0x4b3026,0,16.68,1.54,6.12,.46,.42);
        m.gem(0xe6ae5a,0,20.31,1.67,.8,1.55,.34);
        spots.push([...u.p(0,15.7,3),21,tone,.91]);
      }else{
        const cloth=variant===0?0x812525:0x244549;
        for(const e of [-1,1]){
          u.block(col,e*4.7,20.45,1.3,2,15.85,2);
          u.block(0x6a3828,e*4.7,26.91,1.42,3.77,1.42,3.62);
          u.beam(0xb68250,[e*4.7,20.66,1.47],[e*4.7,28.15,5.86],1.7);
          m.block(0xd09856,e*4.7,17.53,1.49,2.42,.75,2.32);
        }
        u.block(0x663c2e,0,26.66,1.69,11.8,1.62,2.04);
        m.block(cloth,0,19.56,2.15,6.84,13.08,.45);
        m.block(0xdeb26a,0,13.72,2.4,6.84,.47,.28);
        m.wheel(0xc49149,0,21.21,2.47,2.22,.21,12);
        m.gem(0xedc987,0,20.09,2.64,1.28,3.79,.32);
      }
    }
  }
  cut.mount();k.mount();lume.mount();halos(parent,'Lamplight along the parapets',spots,scale,.56);
}

export function doorRelief(g,d){
  const k=new Carving(g,'Stepped door jambs'),u=k.at(0,0,0),breath=lamps(g,'Door crystal',1.68);
  // A small projecting landing, spanning the break in the gallery rail.
  u.block(0x634537,0,-9.38,5.17,15.84,.74,5.45);
  u.block(0xb58456,0,-9.23,8.04,16.06,.38,.25);
  for(const e of [-1,1]){
    u.beam(0x543a2c,[e*6.46,-15.42,-.3],[e*6.46,-9.52,7.83],.74);
    for(const z of [4.58,7.68]){
      u.post(0x4f3b36,e*7.39,-7.37,z,.29,3.3);
      u.gem(0xcc8d51,e*7.39,-5.62,z,.41,.55,.41);
    }
    u.block(0xbc8c51,e*7.39,-6.04,6.22,.42,.32,4.11);
  }
  const ink=d.world==='pyramid'?0x893d26:d.world==='mausoleum'?0x324952:0x354241;
  const gleam=d.world==='pyramid'?0xffa54d:d.world==='mausoleum'?0xecc899:0x79e7da;
  for(const e of [-1,1]){
    const x=e*7.36;
    u.block(ink,x,0,1.98,1.67,18.12,.56);
    for(const v of [-.75,.75])u.block(0xca8641,x+v,0,2.32,.23,18.02,.31);
    for(const y of [-8,-6.84,6.8,8.21])u.block(0xbe8f51,x,y,2.24,2.82,.54,1.22);
    for(let j=-2;j<=2;j++){
      u.block(0xe3ae5a,x,j*2.46,2.4,.94,.94,.14,.785);
      u.block(ink,x,j*2.46,2.51,.62,.62,.14,.785);
    }
    u.beam(0x844722,[e*8,5.5,2.86],[e*10,9,3.5],.48);
    u.block(ink,e*10.13,.63,2.81,2.23,14.76,.51);
    u.gem(0xefa950,e*10.13,4.63,3.43,.93,2,.42);
    breath.gem(gleam,e*10.13,4.63,3.76,.48,1.27,.31);
    u.block(0xba8242,0,e*8.93,1.21,12.2,.33,.41);
  }
  u.block(0x513627,0,12.27,2.5,19.66,.73,1.56);
  u.block(0xdeac64,0,12.95,2.55,20.08,.46,1.9);
  for(let i=-3;i<=3;i++)u.gem(0x9a622c,i*2.42,13.85,2.48,.71,1.27,.71);
  // A small crest over each threshold matches the engraving on its tablet.
  const gleamFace=breath.at(0,0,0);
  u.block(ink,0,10.85,2.52,10,2.57,1.01);
  for(const e of [-1,1]){
    u.block(0xb48245,e*3.52,10.86,3.12,2.5,.22,.26);
    u.gem(0xc58a4a,e*2.24,10.86,3.15,.28,.51,.25);
  }
  if(d.world==='pyramid'){
    for(let i=0;i<4;i++)gleamFace.block(gleam,0,11.63-i*.49,3.16,3.3-.83*i,.29,.23);
  }else if(d.world==='mausoleum'){
    u.arch(0xdab16e,0,10.85,3.15,1.07,.27,.26,9);
    for(let i=-1;i<=1;i++)gleamFace.block(gleam,.76*i,10.5,3.23,.29,1.13-.24*Math.abs(i),.22);
    u.block(0xdab16e,0,9.86,3.17,2.94,.22,.39);
  }else{
    u.wheel(0xd29d5b,0,10.85,3.24,1.02,.16,12);
    gleamFace.gem(gleam,0,10.85,3.36,.58,.99,.23);
  }
  k.mount();breath.mount();
}

// A copperplate miniature for each explored threshold. The rows used for
// hit-testing are recorded from the very same layout that paints the tablet.
function engraving(c,world,x,y,scale,selected){
  c.save();c.translate(x,y);c.scale(scale,scale);
  const tone=world==='pyramid'?'#e68c50':world==='mausoleum'?'#91a5d6':'#72cbbd';
  const sky=c.createLinearGradient(0,-102,0,100);
  sky.addColorStop(0,'#0e121e');sky.addColorStop(.6,tone);sky.addColorStop(1,'#191420');
  c.fillStyle=sky;
  c.beginPath();c.moveTo(-99,87);c.lineTo(-99,-6);c.arc(0,-6,99,pi,TAU);
  c.lineTo(99,87);c.closePath();c.fill();c.clip();
  const rng=seed(781);
  function pl(col,...pts){
    c.fillStyle=col;c.beginPath();pts.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));c.closePath();c.fill();
  }
  function bar(x,y,w,h,col='#221923'){c.fillStyle=col;c.fillRect(x,y,w,h);}
  c.fillStyle=selected?'#fff5bb':'#f6d695';
  c.beginPath();c.arc(26,-48,26,0,TAU);c.fill();
  for(let i=0;i<82;i++)bar(-96+192*rng(),-99+rng()*108,1+rng()*1.7,2,'#fff4c68c');
  for(let i=0;i<14;i++){
    const xx=-112+i*16,yy=rng()*29;
    pl('#3b3347ae',[xx-29,89],[xx,-22+yy],[xx+37,89]);
  }
  if(world==='pyramid'){
    pl('#241921',[-70,-52],[0,-33],[0,56]);
    pl('#4a2528',[70,-52],[0,-33],[0,56]);
    for(let i=0;i<6;i++){
      const u=i/7,A=(1-u)*69;
      pl('#bd7647',[-A,-52+108*u],[0,-33+89*u],[A,-52+108*u],[0,-29+89*u]);
    }
    for(const e of [-1,1])for(let j=0;j<3;j++){
      const x=e*(52+j*20);pl('#301922',[x-16,89],[x,-8+j*9],[x+16,89]);
      bar(x-2,7+j*9,4,14,'#efb369');
    }
  }else if(world==='mausoleum'){
    bar(-66,1,132,61);bar(-80,-10,160,15);bar(-80,-8,160,3,'#ca935a');
    pl('#211b29',[-83,-12],[0,-67],[83,-12]);pl('#755242',[-61,-18],[0,-56],[61,-18]);
    pl('#231d2b',[-52,-20],[0,-50],[52,-20]);
    for(let i=-2;i<=2;i++){const v=i*27;bar(v-6,3,12,61,'#a68162');bar(v-10,4,20,6,'#d7ac6d');bar(v-11,50,22,6,'#bd8659');}
    for(let j=0;j<5;j++)bar(-62-j*6,56+j*6,124+j*12,4,'#d29a68');
  }else{
    bar(-74,4,148,55);pl('#1c1921',[-79,4],[-48,-24],[45,-21],[78,4]);
    for(const [u,v,r] of [[-54,-20,16],[45,-34,13],[16,-1,11],[-14,-8,9]]){
      bar(u-r,v,r*2,79);pl('#151721',[u-r-5,v],[u,v-39],[u+r+5,v]);
      for(let k=0;k<2;k++)bar(u-3,v+7+k*19,6,12,'#f5ba69');
    }
    for(const e of [-1,1]){
      pl('#191a21',[e*33,83],[e*68,36],[e*101,22],[e*101,88]);
      for(let k=0;k<6;k++){
        const u=e*(65+k*9);pl('#10151e',[u-8,67],[u,-28+27*rng()],[u+8,63]);
      }
    }
    for(let j=0;j<5;j++)bar(-22-5*j,47+j*8,44+10*j,4,'#789e97');
  }
  c.restore();
}
export function directory(tab,doors,hover){
  const c=tab.cv.getContext('2d'),w=tab.cv.width,h=tab.cv.height;
  const rng=seed(75);
  const text=(str,x,y,px,fill='#ebca89',weight='bold',maxWidth=960)=>{
    c.font=weight+' '+px+'px Georgia, serif';c.textAlign='center';c.textBaseline='middle';
    c.fillStyle='#130b0a';c.fillText(str,x+1.5,y+3,maxWidth);
    c.fillStyle=fill;c.fillText(str,x,y,maxWidth);
  };
  const frame=(x,y,w,h,width,tone)=>{
    c.strokeStyle=tone;c.lineWidth=width;c.strokeRect(x,y,w,h);
  };
  const jewel=(x,y,r,tone)=>{
    c.fillStyle=tone;c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.fill();
  };
  const gold=c.createLinearGradient(0,80,40,h);
  for(const [t,col] of [[0,'#e4b369'],[.16,'#fff0b5'],[.47,'#bd8450'],[.81,'#f1c477'],[1,'#9f633e']])gold.addColorStop(t,col);
  const ground=c.createRadialGradient(w*.5,121,10,w*.5,h*.5,w*.57);
  ground.addColorStop(0,'#493022');ground.addColorStop(.52,'#271b1c');ground.addColorStop(1,'#140f15');
  c.fillStyle=ground;c.fillRect(0,0,w,h);
  for(let i=0;i<11000;i++){
    c.fillStyle=rng()>.5?'#13091330':'#ffc3760c';c.fillRect(w*rng(),h*rng(),rng()*8,2);
  }
  for(const j of [16,28,45])frame(j,j,w-j*2,h-j*2,j===28?5:2,gold);
  for(const ex of [1,-1])for(const ey of [1,-1]){
    const x=w/2+ex*(w*.5-46),y=h/2+ey*(h*.5-46);
    jewel(x,y,22,gold);jewel(x,y,13,'#622419');jewel(x,y,6,'#ffc47c');
  }
  for(const xx of [w*.5-273,w*.5+273]){
    c.fillStyle=gold;c.fillRect(xx-104,94,208,2);
    jewel(xx,95,10,gold);jewel(xx,95,5,'#451a18');
  }
  text('L O R E H O L D',w/2,97,31,'#dda85c');
  text('THE PILLARDROP',w/2,185,74,'#f6dda3');
  const n=doors.length,cols=Math.min(n,4),rows=Math.ceil(n/cols);
  const dx=(w-130)/cols,dy=438/rows;
  tab.rows=[];
  doors.forEach((d,i)=>{
    const active=hover===i,cx=65+dx*(i%cols+.5),top=245+Math.floor(i/cols)*dy;
    const k=Math.min(dy/450,dx/300,1.05),x=cx-dx/2+11,wide=dx-22;
    c.save();c.translate(cx,top);c.scale(k,k);
    const a=wide/k*.5,b=(dy-12)/k;
    c.fillStyle=active?'#59301d':'#201a19';c.fillRect(-a,0,a*2,b);
    frame(-a,0,a*2,b,active?5:2,active?'#ffdf8c':'#916038');frame(7-a,7,a*2-14,b-14,1.5,gold);
    c.strokeStyle=active?'#ffdc85':gold;c.lineWidth=5;
    c.beginPath();c.moveTo(-105,221);c.lineTo(-105,126);c.arc(0,126,105,pi,TAU);c.lineTo(105,221);c.closePath();c.stroke();
    engraving(c,d.world,0,133,1,active);
    c.fillStyle=gold;c.fillRect(-115,222,230,5);jewel(0,224,11,'#ffd791');
    for(const s of [-1,1])jewel(s*97,279,8,active?'#fff5c7':'#a26941');
    text(d.n,0,280,73,active?'#ffffdf':'#f5ce84');
    const parts=d.name.split(' ');let labels=parts.length===1?parts:[parts[0],parts.slice(1).join(' ')];
    if(d.world==='medpilis')labels=['Medpilis','Mansion'];
    labels.forEach((s,j)=>text(s[0].toUpperCase()+s.slice(1),0,labels.length===1?367:346+42*j,36,active?'#fff6d0':'#efdfba','normal',a*2-25));
    c.restore();
    tab.rows.push([top,top+dy-12,x,x+wide]);
  });
  const active=hover===doors.length;
  if(active){c.fillStyle='#7d492d';c.fillRect(w/2-249,684,498,63)}
  frame(w/2-249,684,498,63,2,active?'#ffe4a8':'#946740');
  jewel(w/2-227,715,6,gold);jewel(w/2+227,715,6,gold);
  text('Descend to the excavation',w/2,716,32,active?'#fff1b2':'#eec789','italic',411);
  tab.rows.push([677,755,w/2-260,w/2+260]);
  tab.tex.needsUpdate=true;
}


// Gallery bands are repeated at many depths. Cut the rail *only* at the
// three world-space landings, never at the same point on an unrelated floor.
export function landingRails(mat,doors){
  if(!doors.length)return;
  const coords=doors.map(d=>[d.x,d.y-7.32,d.z]);
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 onGallery;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nonGallery=(modelMatrix*vec4(position,1.)).xyz;');
    const test=coords.map(v=>'if(distance(onGallery,vec3('+v.map(n=>n.toFixed(3)).join(',')+'))<9.32)discard;').join('\n');
    s.fragmentShader='varying vec3 onGallery;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\n'+test+'\n');
  };
  mat.customProgramCacheKey=()=>JSON.stringify(coords);
}
