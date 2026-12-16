import {T,Relief,PI,TAU,V,cos,sin,polar,rand,group,detail,mount,mesh,glass,beam,spike,unitRock,oct,tube,cloth,glowTexture,particles} from './prismari-craft.js';

// The little spires and the central hall share the same architecture.
// Cobalt schist grows in diagonals, the galleries and the bronze corbels
// are cut to it, and the outermost roof course sits on those corbels.
function stoneMap(){
  const c=document.createElement('canvas'),W=512,H=512;
  c.width=W;c.height=H;
  const f=c.getContext('2d'),r=rand(579);
  f.fillStyle='#202240';f.fillRect(0,0,W,H);
  for(let i=0;i<1800;i++){
    const x=r()*W,y=r()*H,len=9+r()*130,h=(1+r()*9)*(i<180?3:.56),a=1+r()*1.8;
    f.fillStyle=['#2d385e','#63527d','#191626','#41588b','#151428','#6b435a','#343b68'][i%7];
    f.globalAlpha=.17+r()*.59;
    for(let dx=0;dx>=-W;dx-=W)for(let dy=0;dy<=H;dy+=H){
      const u=x+dx,v=y+dy;
      f.beginPath();f.moveTo(u,v);f.lineTo(u+len*.23,v-len*.13-h*a*.4);
      f.lineTo(u+len,v-len*.69);f.lineTo(u+len*.45,v-len*.34+h);f.closePath();f.fill();
    }
  }
  const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=3;return t;
}
function tileMap(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=512;
  const f=canvas.getContext('2d'),r=rand(404);
  f.fillStyle='#4c3333';f.fillRect(0,0,256,512);
  for(let row=0;row<16;row++)for(let i=-1;i<6;i++){
    const x=(i+.5*(row%2))*51.2,y=32*row;
    const light=Math.floor(184+68*r());
    const g=f.createLinearGradient(0,y,0,y+32);
    g.addColorStop(0,'#9e7875');g.addColorStop(.43,'rgb('+light+','+(light-16)+','+light+')');
    g.addColorStop(1,'#ffe3cb');f.fillStyle=g;
    f.fillRect(x+1,y+1,49,30.6);
  }
  for(let i=0;i<9000;i++){
    f.fillStyle=r()>.5?'#6c3e3747':'#ffd6844f';f.fillRect(r()*256,r()*512,r()*4,.8+r()*3);
  }
  const m=new T.CanvasTexture(canvas);m.wrapS=m.wrapT=T.RepeatWrapping;
  m.colorSpace=T.SRGBColorSpace;m.anisotropy=4;return m;
}
function carve(batch,c,x,y,z,profile,n=40,angle=0){
  const lathe=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),n);
  batch.put(lathe,c,x,y,z,1,1,1,0,angle);
}
// A solid theatrical arch, with the depth and spring line shared by both faces.
function arch(batch,c,x,y,z,w,h,d,th,angle=0,n=10){
  const shape=new T.Shape(),a=w*.5;
  shape.moveTo(-a,0);shape.lineTo(-a,h);
  shape.quadraticCurveTo(-a,h+a*.68,0,h+a*1.24);
  shape.quadraticCurveTo(a,h+a*.68,a,h);
  shape.lineTo(a,0);shape.lineTo(a-th,0);shape.lineTo(a-th,h-.1);
  shape.quadraticCurveTo(a-th,h+a*.65-th,0,h+a*1.24-th*1.41);
  shape.quadraticCurveTo(-a+th,h+a*.65-th,-a+th,h-.1);
  shape.lineTo(-a+th,0);shape.closePath();
  const geo=new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false,curveSegments:n}).translate(0,0,-d*.5);
  batch.put(geo,c,x,y,z,1,1,1,0,angle);
}
function roof(scale,b,x,z,y){
  const {slate,bronze,tiles,glassLight,fine}=b;
  const level=y+16*scale;
  const rim=0xd08e49;
  const P=(a,r,h)=>polar(a,r*scale,level+h*scale,x,z);
  const profile=[[0,-1],[16,-2],[41,-2.9],[64,-2.44],[78,-1.25],[84,0],[80,.95],[70,2],[51,5.4],[32,11.6],[20,18.8],[17,19],[0,19]];
  const N=28;
  const r=rand(56);
  for(let j=0;j<N;j++){
    const a=j*TAU/N;
    // Each wedge shares the exact same eave and cap. The tile colours
    // alternate by just a shade to keep the roof legible at map distance.
    const pane=new T.LatheGeometry(profile.map(([rad,h])=>new T.Vector2(rad*scale,h*scale)),2,a,TAU/N);
    tiles.put(pane,[0x843037,0x9f3333,0xab3526,0x902631,0xad3826][j%5],x,level,z);
    for(const [[r0,h0],[r1,h1]] of [
      [[82,.52],[55,5.3]],[[55,5.3],[31,12.4]],[[31,12.4],[19,19.2]]])
      bronze.rod(j%2===0?0xc48446:0x692f29,P(a,r0,h0),P(a,r1,h1),scale*(j%2?.36:.56),5);
    if(j%2===0)bronze.gem(0xd9a259,...P(a,84,-.22),scale*1.24,scale*1.6,scale*1.24);
    const mid=a+TAU/N*.5;
    // Folded ornaments sit over the last course, above the bronze ribs.
    if(!(j%2)){
      const gold=j%4===0?0xd09a5a:0x995538;
      for(const side of [-1,1]){
        const A=P(mid,76,2.25),B=P(mid+side*.058,68,3.3),C=P(mid,54,5.95);
        fine.rod(gold,A,B,.37*scale,4);fine.rod(gold,B,C,.32*scale,4);
      }
      fine.gem(0xe5c17d,...P(mid,68,3.48),1.64*scale,.62*scale,2.9*scale,mid);
    }
    for(const [rad,h] of [[38,-5],[52,-4.6]]){
      if(rad===38||scale>.7)glassLight.block(0xffc56c,...P(mid,rad,h),scale*(rad*.108),scale*1.78,scale*1.48,0,mid);
    }
    const rc=r()>.4?0x804731:0xc39050;
    if(scale>.7)fine.rod(rc,P(mid,60,4.64),P(mid,72,2.33),.17,4);
  }
  for(const [rad,h,th,c] of [[83,0,.89,0x75392a],[80,-.9,.49,rim],[69,-2,.83,0x973f27],[39,-4,1,rim],[30,-13,1.68,0x654030],[30,-15,.62,rim],[18.5,19.8,1.74,rim],[16.5,22,.62,0xeda04c]]){
    bronze.ring(c,x,level+h*scale,z,scale*rad,scale*th,'y',48);
  }
  if(scale>.7)for(const [rad,h] of [[32,11.87],[41.5,8.77],[51,5.81],[60,4.13],[70,2.33],[79,1.3]]){
    fine.ring(0x80261a,x,level+h,z,rad,.23,'y',64);
  }
  const ribs=scale>.7?16:12;
  for(let j=0;j<ribs;j++){
    const a=j*TAU/ribs;
    let prev=P(a,28,-24);
    for(const [rad,h,w] of [[32,-17,2.46],[41,-11,1.82],[59,-6.45,1.29],[78,-1.9,.94]]){
      const next=P(a,rad,h);beam(bronze,0x985b37,prev,next,2*w*scale,w*scale);prev=next;
    }
    for(const side of [-1,1]){
      const u=a+side*PI/ribs;
      bronze.rod(0x975c39,P(a,34,-14),P(u,40,-4.8),scale*.95);
      bronze.rod(0x704732,P(a,48,-9),P(u,61,-2.9),scale*.69);
    }
    const width=2*43*sin(PI/ribs);
    arch(slate,0x423448,...P(a+PI/ribs,42,-13),width*scale,1*scale,2.8*scale,1.6*scale,a+PI/ribs,4);
    glassLight.gem(0xffba57,...P(a,50,-8),.91*scale,1.96*scale,.91*scale);
  }
  bronze.drum(0x862c1b,x,level+19*scale,z,18.95*scale,4.2*scale,24);
  glassLight.drum(0xffb152,x,level+21*scale,z,16*scale,1.67*scale,24);
  // Double-curved petals cradle the flame. There is no opaque flame mesh.
  const sides=8;
  for(let j=0;j<sides;j++){
    const a=TAU*j/sides,odd=j%2,coords=[],indices=[];
    for(let k=0;k<=7;k++){
      const t=k/7,width=(1-t*t)*.33,r=13+14*t*t+(odd?4:0)*t,h=20+(odd?19:24)*t;
      for(const ss of [-1,0,1])coords.push(...P(a+ss*width+t*.18,r+(ss?0:3.6)*sin(PI*t),h));
      const d=k*3;if(k>0)indices.push(d-3,d,d+1,d-3,d+1,d-2,d-2,d+1,d+2,d-2,d+2,d-1);
    }
    const panel=new T.BufferGeometry();panel.setAttribute('position',new T.Float32BufferAttribute(coords,3));panel.setIndex(indices);panel.computeVertexNormals();
    tiles.put(panel,odd?0xbd4221:0xcb4f23,0,0,0);
    const seq=k=>coords.slice(k*9+3,k*9+6);
    for(let t=0;t<7;t++)bronze.rod(0xe69b4a,seq(t),seq(t+1),scale*.53,4);
  }
  return level+20*scale;
}


function shaft(b,x,z,base,H,k){
  const {slate,bronze,glassLight,stone,fine}=b;
  const profile=[[-16,47],[0,46],[4,45],[7,41],[11,39],[17,37],[.24*H,34],[.72*H,30],[H-11,29.5],[H-5,32],[H+1,32]];
  carve(stone,0xefedff,x,base,z,profile.map(([y,r])=>[r*k,y]),40);
  const p=(a,r,h)=>polar(a,r*k,base+h,x,z);
  const cordRadius=t=>t<.23?38-16*t:34-7.4*(t-.23);
  // Wind-cut channels and blue crystal inclusions in the tower itself.
  const r=rand(Math.floor(H*569));
  for(let j=0;j<14;j++){
    const phase=TAU*j/14;
    let last;
    for(let i=0;i<=10;i++){
      const t=.14+i*.08,pt=p(phase+t*5.1,cordRadius(t)+.55,t*H);
      if(i)slate.rod(j%2?0x454574:0x272444,last,pt,k*(j%2?1.35:1.2),5);
      if(j%3===0&&i%4===2)fine.gem(0x69adca,...pt,.65*k,2.3*k,1.3*k,phase);
      last=pt;
    }
  }
  for(const [y,rad,th] of [[2,45,2.1],[5,43,.9],[13,38.7,1.24],[H-4,31,1.31],[H-2,32,.68]]){
    bronze.ring(0xb77940,x,y+base,z,rad*k,th*k,'y',36);
  }
  for(let j=0;j<14;j++){
    const a=TAU*j/14;
    const floor=H*.81+(j%2)*k*2.35;
    const span=H*.107;
    const win=p(a,31.6,floor);
    bronze.block(0x201725,...win,4.9*k,span*k*.34+span,2.3*k,0,a);
    glassLight.block(0xffc262,...p(a,32.85,floor),2.45*k,span*.82,.55*k,0,a);
    fine.block(0x553526,...p(a,33.16,floor),.34*k,span*.9,.6*k,0,a);
    fine.block(0x9c753b,...p(a,33.19,floor+span*.07),3.2*k,.54*k,.46*k,0,a);
    bronze.gem(0xce9351,...p(a,32.57,floor+span*.52),2.38*k,3.61*k,1.06*k,a);
    for(let i=0;i<2;i++){
      const t=.21+r()*.49,rr=cordRadius(t);
      const pp=p(a+i*.22,rr,t*H);
      fine.put(oct,i?0x41577c:0x714f79,...pp,k*(1.5+r()*3),k*(3+r()*8),k*(.82+r()),0,a,-.27);
    }
    const v=p(a,40,10);
    spike(slate,j%2?0x312c49:0x282743,p(a,46,-10),p(a+.088,30,H*.38),7.2*k);
    bronze.gem(0x975733,...v,3.42*k,6.2*k,3*k);
  }
  return roof(k,b,x,z,base+H);
}

function approach(root,b,ctx,x,z,amount){
  const {bronze,slate,glassLight,fine}=b;
  const angle=Math.atan2(x,z),len=Math.hypot(x,z)-amount;
  const p=(s,h,w=0)=>[s*sin(angle)+w*cos(angle),h,s*cos(angle)-w*sin(angle)];
  const start=33,end=len;
  const foot=V(...p(end,0));
  root.localToWorld(foot);
  const floor=ctx.heightAt(foot.x,foot.z)-root.position.y;
  const road=s=>18+(floor+5-18)*(s-start)/(end-start)+4*sin(PI*(s-start)/(end-start));
  const N=3;
  for(let j=0;j<N;j++){
    const s=start+(end-start)*(j+.5)/N,n=(end-start)/N,level=road(s);
    const shape=new T.Shape();
    shape.moveTo(-n*.5,-33);shape.lineTo(-n*.5,0);shape.lineTo(n*.5,0);shape.lineTo(n*.5,-33);
    shape.lineTo(n*.45,-33);shape.lineTo(n*.45,-17);shape.bezierCurveTo(n*.45,3,-n*.45,3,-n*.45,-17);shape.lineTo(-n*.45,-33);shape.closePath();
    const geo=new T.ExtrudeGeometry(shape,{depth:10,bevelEnabled:false,curveSegments:10}).translate(0,0,-5);
    const pitch=Math.atan2(road(s+n*.5)-road(s-n*.5),n);
    slate.put(geo,0x3c354a,...p(s,level),1.03,1,1,0,angle-PI/2,pitch);
    for(const side of [-1,1]){
      const w=side*5.2;
      for(let i=0;i<=5;i++){
        const h=s-n*.5+n*i/5;
        if(i<5)bronze.rod(0xcb9058,p(h,road(h)+1.55,w),p(h+n/5,road(h+n/5)+1.55,w),.27,5);
        if(i<5)slate.drum(0x403451,...p(h,road(h)-.05,w),.37,3.8,5);
        if(!i)glassLight.gem(0xffedbf,...p(h,road(h)+2.1,w),.82,1.42,.82);
      }
    }
    for(let u=0;u<5;u++){
      const s0=s-n*.5+n*(u+.5)/5;
      fine.block(0x77616a,...p(s0,road(s0)+.42),10.65,.71,n*.2-.08,-pitch,angle);
    }
  }
  for(const a of [angle]){
    const q=(radius,h)=>polar(a,radius,h);
    slate.block(0x211c32,...q(38,24),15,18,5,0,a);
    arch(bronze,0xc98745,...q(41,18),14,10,2.2,1.55,a);
    glassLight.block(0xffba5e,...q(40.56,22),6.5,10.5,.35,0,a);
  }
}

function windGate(b,landing){
  const {slate,glassLight,bronze,fine}=b;
  const angle=.48,q=(z,y,x=0)=>[z*sin(angle)+x*cos(angle),y,z*cos(angle)-x*sin(angle)];
  for(let j=0;j<13;j++){
    const z=52+j*3.6,y=13+(landing-12.63)*j/12;
    const tint=j%2?0x57648d:0x526183;
    slate.block(tint,...q(z,y),16,.61,2.85,0,angle);
    for(const d of [-1,1])glassLight.block(0xfbc373,...q(z,y+.18,7.9*d),.3,.3,2,0,angle);
  }
  slate.block(0x1d1b34,...q(42,23),25,27,10,0,angle);
  slate.block(0x14101c,...q(47.1,22),15.7,19,.6,0,angle);
  bronze.block(0x96633f,...q(46,13),28,2.25,13,0,angle);
  for(const d of [-1,1]){
    const u=12.5*d;
    slate.drum(0x393753,...q(49,24,u),3.42,33,8);bronze.drum(0xae7547,...q(49,36,u),4.3,3.4,8);
    spike(slate,0x343455,q(49,37,u),q(45,54,u),3.86);
    glassLight.gem(0xffc86b,...q(52,26,u),1.02,4.24,1.1);
    fine.block(0x98663c,...q(47.78,22,d*5.8),.69,16,.55,0,angle);
  }
  arch(slate,0x524368,...q(47.5,13),25,16,4.87,3,angle);
  arch(bronze,0xe2a960,...q(50,13),20,15.6,1.9,1,angle);
  arch(glassLight,0xff983c,...q(48.67,13),17.7,14.46,.52,.47,angle);
  glassLight.gem(0xffb742,...q(49.8,34),1.96,3.45,1.4);
}


function fireBowls(g,ctx,centres){
  const xyz=[],flame=[],idx=[],R=15,N=13;
  for(const [x,y,z,s] of centres){
    for(let i=0;i<4;i++){
      const start=xyz.length/3,seed=i*1.58+z*.07;
      for(let u=0;u<=N;u++)for(let v=0;v<=R;v++){
        const t=u/N,angle=v/R*TAU;
        const r=(i?6.6:13.6)*Math.pow(1-t,.82);
        const f=(i?10.7:0)*(1-t*.49);
        xyz.push(x+s*(f*cos(seed+t*4)+cos(angle)*r),y+t*s*(i?41+i*5:61),z+s*(f*sin(seed+t*4)+sin(angle)*r));
        flame.push(v/R,t,seed,s);
        if(v&&u){let a=start+u*(R+1)+v;idx.push(a-R-2,a-1,a,a-R-2,a,a-R-1)}
      }
    }
  }
  const fire=cloth(g,'Braziers · three living flames',ctx,{position:[xyz,3],flame:[flame,4]},idx,`
    uniform float uTime; attribute vec4 flame;varying vec4 v;
    void main(){
      float t=flame.y,f=flame.z,y=t*11.4-uTime*4.18+f;
      vec3 w=vec3(9.3*sin(y)+t*8.,sin(t*17.+uTime*5.+f)*5.7,8.*cos(y*.75+f));
      vec3 p=position+w*t*flame.w;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);v=flame;
    }`,`uniform sampler2D uGrain;uniform float uTime;varying vec4 v;
    void main(){
      float t=v.y;
      vec3 n=texture2D(uGrain,vec2(v.x-.13*t+v.z,t*.51-.42*uTime)).rgb;
      float a=n.r*.53+n.g*.25+n.b*.22;
      float fire=clamp(.91-t*.91+(a-.46)*1.42,0.,1.);
      vec3 rgb=mix(vec3(1.11,.042,.004),vec3(2.11,.48,.026),fire);
      rgb+=vec3(.18,.72,.19)*smoothstep(.73,.997,fire);
      gl_FragColor=vec4(rgb,.62*(1.-smoothstep(.56,1.,t))*smoothstep(.045,.72,fire));
    }`,glowTexture(),{blending:T.AdditiveBlending});
  fire.renderOrder=3;
}
function braids(g,ctx){
  const pos=[],uv=[],idx=[],COLS=6,N=141;
  const debris=[],dust=[],r=rand(517);
  for(let k=0;k<2;k++){
    const start=pos.length/3;
    for(let i=0;i<=N;i++){
      const t=i/N;
      for(let s=0;s<=COLS;s++){
        const u=s/COLS*2-1;pos.push(0,0,0);uv.push(t,u,k);
        if(i&&s){const p=start+i*(COLS+1)+s;idx.push(p-COLS-2,p-COLS-1,p,p-COLS-2,p,p-1)}
      }
    }
    for(let i=0;i<140;i++){debris.push(0,0,0);dust.push(r(),r()*2-1,k,r())}
  }
  const orbit=`
    uniform float uTime;
    vec3 spiral(float t,float u,float k){
      float a=9.96*t+k*3.14159+1.28+uTime*.115+.18*sin(t*9.+uTime*.43);
      float s=sin(t*3.14159),w=(k*.73+6.8+1.19*sin(t*37.+uTime*1.6)+.7*sin(43.*t+uTime*.7))*u*smoothstep(.0,.108,t)*(1.-smoothstep(.91,1.,t));
      float r=33.+21.*s+9.*sin(t*5.8+.37*k)+4.7*cos(t*11.+k*2.4)+3.1*(1.-u*u)*s;
      r+=w*.56+1.91*(1.-u*u)*sin(43.*t+uTime*1.2);
      float y=19.+133.*t+w*.92+sin(29.*t+uTime*.95+k)*.91;
      return vec3(sin(a)*r,y,cos(a)*r);
    }`;
  const m=cloth(g,'Biding fire and frost',ctx,{position:[pos,3],orbit:[uv,3]},idx,orbit+`
    attribute vec3 orbit;varying vec3 v;
    void main(){v=orbit;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(spiral(v.x,v.y,v.z),1.);
    }`,
    `uniform sampler2D uGrain; uniform float uTime; varying vec3 v;
    void main(){
      float t=v.x,x=v.y,k=v.z;
      float phase=t*5.1-uTime*mix(.77,-.37,k);
      vec3 n=texture2D(uGrain,vec2(phase*.47,x*.62)).rgb;
      vec3 detail=texture2D(uGrain,vec2(phase*.63,x*1.3+n.r*.4)).rgb;
      float streak=1.-smoothstep(.0,.13,abs(x-.18*sin(phase*7.+n.g)));
      float a=smoothstep(.16,.76,.5*n.r+.24*n.g+.26*detail.g+.26*streak);
      float edge=abs(x);
      vec3 c=mix(vec3(1.45,.096,.003),vec3(3.81,1.15,.051),a*a)+vec3(.81,.54,.17)*streak;
      if(k>.5){
       float ridge=.52*step(.63,n.r)+.34*smoothstep(.58,.84,detail.r)+.54*smoothstep(.64,.94,edge);
       c=mix(vec3(.034,.155,.46),vec3(.34,.81,1.45),a)+vec3(.85,.82,.78)*ridge;
      }
      float fade=smoothstep(.0,.05,t)*(1.-smoothstep(.97,1.,t));
      float alpha=mix(1.-smoothstep(.16+.56*n.r,1.,edge),.68+.17*n.g,k);
      gl_FragColor=vec4(c,(.64+.36*a)*alpha*fade);
    }`,glowTexture());
  m.geometry.boundingSphere=new T.Sphere(V(0,90,0),108);m.renderOrder=2;
  particles(g,'Cinders and rime shearing away',ctx,{position:[debris,3],a:[dust,4]},orbit+`
    attribute vec4 a; uniform float uScale;varying vec4 c;
    void main(){
     float t=fract(a.x+uTime*mix(.132,-.081,a.z));
     vec3 p=spiral(t,a.y*1.72,a.z);p.xz*=1.+a.w*.16;
     p.y+=a.y*a.w*8.;
     vec4 mv=modelViewMatrix*vec4(p,1.);
     float sz=(.43+1.22*a.w)*uScale/max(-mv.z,1.);
     gl_Position=projectionMatrix*mv;gl_PointSize=clamp(sz,1.1,9.);
     c=vec4(mix(vec3(2.7,.89,.117),vec3(.47,1.2,2.11),a.z),min(1.,sz*.74)*sin(3.14159*t));
    }`,`varying vec4 c;void main(){gl_FragColor=vec4(c.rgb,c.a*(1.-smoothstep(.07,.5,length(gl_PointCoord-.5))));}`,[0,82,0],124,{blending:T.AdditiveBlending});
}

export function conjurot(g,ctx){
  const fine=detail(g,ctx,'Fine roof courses and mullions',1170,123);
  const b={
    stone:new Relief(g,'Grown crystal shafts','',{map:stoneMap(),roughness:.47}),
    tiles:new Relief(g,'Vermilion roof scales','',{map:tileMap(),roughness:.55,metalness:.18,side:T.DoubleSide}),
    bronze:new Relief(g,'Burnished eaves and corbels','',{roughness:.45,metalness:.42}),
    slate:new Relief(g,'Wind bridges and slate arcades','rock',{roughness:.77}),
    glassLight:glass(g,'College lanterns',1.05,0xff8133),
    fine:new Relief(fine,'Wind steps and gold inlay','',{roughness:.36,metalness:.39},false)
  };
  const tips=[];
  for(const [x,z,k,H] of [[0,0,1,163],[-107,28,.50,116],[98,-44,.46,91]]){
    const floor=x?ctx.heightAt(g.position.x+x,g.position.z+z)-g.position.y:0;
    const top=shaft(b,x,z,floor,H,k);
    tips.push([x,top,z,k]);
    if(x)approach(g,b,ctx,x,z,16);
    b.slate.drum(0x353149,x,floor-4,z,49*k,14,20);
    b.bronze.drum(0x865a34,x,floor+2.65,z,47*k,1.07,32);
  }
  const r=rand(889);
  for(let j=0;j<35;j++){
    const a=r()*TAU,d=54+r()*72;
    if(Math.abs(a-.48)<.36||Math.abs(sin(a+1.29))<.24)continue;
    const x=d*sin(a),z=d*cos(a);
    if(x>21 && (Math.hypot(x-51.25,z-98.43)<38 || (x>68&&z>36&&x+z>129)))continue;
    const ground=ctx.heightAt(g.position.x+x,g.position.z+z)-g.position.y;
    const len=(d*.26+22+r()*54)*(cos(a)>.42?.56:1);
    const width=6+r()*11;
    const pts=[],uv=[],ix=[];
    for(let i=0;i<=8;i++)for(let k=0;k<=7;k++){
      const t=i/8,phi=k*TAU/7;
      const R=width*Math.pow(1-t,1.25)*(.9+.24*sin(k*6.1+i*.87));
      pts.push(x+R*sin(phi)+len*.15*t*t,ground-10+(len+10)*t,z+R*cos(phi)-len*.072*t*t);
      if(i&&k){let m=i*8+k;ix.push(m-9,m-8,m,m-9,m,m-1)}
    }
    const shape=new T.BufferGeometry();shape.setAttribute('position',new T.Float32BufferAttribute(pts,3));shape.setIndex(ix);shape.computeVertexNormals();
    b.slate.put(shape,[0x26213d,0x3b3557,0x2a2944][j%3],0,0,0);
    for(let i=0;i<4;i++)b.slate.put(unitRock,0x363249,x+r()*12-6,ground,z+r()*12-6,6+r()*6,r()*10+5,5+r()*5,0,a,.2);
  }
  windGate(b,windCourt(g,b,ctx));mount(...Object.values(b));fireBowls(g,ctx,tips);braids(g,ctx);
  const m=ctx.mist({n:90,seed:593,r0:32,r1:128,y0:3,y1:22,spin:.15,rise:.12,size:25,alpha:.084,col:[.39,.29,.55]});
  m.position.set(0,0,0);g.add(m);
}


// The campus avenue comes in from behind the two eastern spires.
// Sweep round the actual side tower and end on the wind-steps landing.
function windCourt(root,b,ctx){
  const {slate,bronze,glassLight,fine}=b;
  const random=rand(1417);
  const ground=(x,z)=>ctx.heightAt(root.position.x+x,root.position.z+z)-root.position.y;
  const cx=sin(.48)*111,cz=cos(.48)*111;
  const chart=new T.CatmullRomCurve3([[80,-126],[88,-121],[112,-107],[139,-81],
    [145,-43],[139,-6],[123,34],[96,70],[71,91],[cx,cz]].map(([x,z])=>V(x,0,z)));
  const floor=ground(cx,cz)+.85;
  const n=Math.ceil(chart.getLength()/3.2);
  const row=(t,w)=>{
    const mid=chart.getPointAt(t),dir=chart.getTangentAt(t);
    const x=mid.x+w*dir.z,z=mid.z-w*dir.x,base=ground(x,z);
    const fade=T.MathUtils.smoothstep(t,.87,.965);
    return [x,(1-fade)*(base+.73)+floor*fade,z];
  };
  // Individual curved flagstones. Suppress microscopic steps at each
  // edge by sampling the same section for both neighbouring stones.
  const patch=(target,c,a,bb,d,e)=>{
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([...a,...bb,...d,...e],3));
    geo.setIndex([0,1,2,1,3,2]);geo.computeVertexNormals();target.put(geo,c,0,0,0);
  };
  for(let i=0;i<n;i++){
    const ta=i/n,tb=(i+1)/n;
    for(let j=0;j<5;j++){
      const u=[-8.8,-6.84,-2.32,2.32,6.84,8.8],a=u[j],d=u[j+1];
      const tint=j===0||j===4?0x5f5064:([0x958077,0xa18e86,0x9e8270,0x938078])[(random()*4)|0];
      patch(slate,tint,row(ta,a),row(tb,a),row(ta,d),row(tb,d));
    }
    for(const side of [-1,1]){
      const p=row(ta,8.7*side),q=row(tb,8.7*side);
      patch(slate,0x463e49,p,q,[p[0],p[1]-2,p[2]],[q[0],q[1]-2,q[2]]);
      bronze.rod(0xc39254,row(ta,6.77*side),row(tb,6.77*side),.34,4);
      if(i%3===0&&i>0){
        const p=row(ta,7.78*side);fine.gem(0xecc580,p[0],p[1]+.12,p[2],.55,.35,.63);
      }
      if(i%11===7&&tb<.88){
        const [x,y,z]=row(ta,10.57*side);
        slate.drum(0x342d49,x,y+1.56,z,1.91,5.79,7);
        bronze.drum(0xc38e51,x,y+4.38,z,2.1,.66,7);
        glassLight.gem(0xffb864,x,y+5.91,z,1.14,1.74,1.14);
        spike(slate,0x302540,[x,y+7.49,z],[x+1.24,y+10.27,z],1.77);
      }
    }
    if(i%2===1)fine.rod(0x544457,row(tb,-6.7),row(tb,6.7),.13,4);
  }
  slate.drum(0x49465d,cx,floor-2.31,cz,23.73,4.93,32);
  slate.drum(0x363144,cx,floor+.095,cz,19.88,.29,32);
  for(const radius of [13.01,19.42,22.6])bronze.ring(0xcb9756,cx,floor+.27,cz,radius,.37,'y',32);
  for(let i=0;i<16;i++){
    const a=i*PI/8+.48;
    const s=(t,k,up=.34)=>polar(t,k,floor+up,cx,cz);
    bronze.gem(0xe7b749,...s(a,16.27),.88,.29,2.21,a);
    fine.rod(0xa47851,s(a-.07,19.63),s(a,22.43),.184,4);
    fine.rod(0xa47851,s(a,22.43),s(a+.07,19.63),.184,4);
  }
  // Two interlocking sweeps of blue and vermilion enamel.
  for(let side=0;side<2;side++){
    for(let j=0;j<26;j++){
      const tip=t=>{
        const a=side*PI+.48+t*3.5,d=3.56+8.42*t;
        return polar(a,d,floor+.45,cx,cz);
      };
      const f=j/26;
      slate.rod(side?0x77c3e4:0xc95738,tip(f),tip(f+1/26),.45+1.89*sin(PI*f),6);
    }
  }
  bronze.gem(0xe8b863,cx,floor+.74,cz,3.12,.93,3.12,.48);
  return floor+.31;
}
