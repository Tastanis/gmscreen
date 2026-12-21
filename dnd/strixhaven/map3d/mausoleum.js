import * as T from 'three';
import {Carving,lamps,halos,seed,pi,TAU,cos,sin} from './deep-relief.js';

// Hold 75. Respect the school plan, the knocked-aside lids and the existing
// ghost paths. All additions share two batches plus soft lamp halos.
export function memorials(root,FY,scale){
  const chisel=new Carving(root,'75 • funerary reliefs and college furnishings');
  const shine=lamps(root,'75 • memorial lights',1.65);
  const brass=0xbd8742,trim=0x896745,bone=0xdacaad,slate=0x3a4249,
        bronze=0x744326,stone=0xa39486,teal=0x205157,ink=0x211a17;
  const rnd=seed(751),spots=[];
  const stoneBall=new T.SphereGeometry(1,9,6);
  const at=(x,z,turn=0)=>chisel.at(x,FY,z,turn);

  function cornice(axis,fixed,a,b,h){
    const len=b-a;
    if(len<1)return;
    const t=axis==='x',mid=(a+b)*.5,f=t?at(mid,fixed):at(fixed,mid,pi/2);
    const n=Math.ceil(len/14);
    f.block(0x685343,0,h+.76,0,len,.18,2.78);
    for(const side of [-1,1])f.block(trim,0,h+.83,side*1.26,len,.18,.29);
    for(let k=0;k<n;k++){
      const x=(k+.5)*len/n-len*.5;
      f.block(k%3?0x3d3632:0x54433b,x,h+.86,0,len/n-.12,.19,1.98);
      if(k%3===0){
        f.block(0x74604b,x,h+.33,0,2.5,1.52,4.13);
        f.block(trim,x,h+1.17,0,2.94,.23,4.4);
        f.block(0x382d2a,x,h+1.37,0,2.31,.26,3.72);
        f.gem(brass,x,h+1.59,0,.85,.44,1.29);
      }
    }
  }
  // Each memorial carries its own border, feet, nameplate and folded arms.
  function slab(x,z,ry,lid,eff){
    const t=at(x,z,ry),a=ry+lid*.12;
    const q=at(x+cos(ry)*lid*1.2,z-sin(ry)*lid*1.2,a);
    for(const sign of [-1,1]){
      for(const s of [-1,1]){
        t.block(0x775d4e,1.73*sign,1.83,3.78*s,.62,2.47,.77);
        t.block(trim,1.73*sign,2.79,3.78*s,.8,.33,.92);
      }
      q.block(0x986d39,sign*1.91,3.61,0,.13,.085,7.95);
      q.block(0x986d39,0,3.61,sign*3.93,3.77,.085,.14);
      q.block(brass,0,3.24,sign*4.2,1.64,.3,.09);
      t.block(slate,0,1.8,sign*4.04,2.41,1.29,.14);
      t.gem(brass,0,1.9,4.17*sign,.43,.52,.13);
    }
    if(!eff)return;
    q.block(stone,0,3.79,-2.9,1.68,.46,1.55);
    q.block(0xd1bd99,0,4.12,2.64,1.5,.52,1.01);
    q.block(trim,0,4.48,.21,1.58,.15,.27);
    for(const side of [-1,1]){
      q.beam(0xc3b39a,[side*.69,4.18,-1.97],[side*.87,4.48,-.62],.44,.45);
      q.beam(0xe1d2b7,[side*.88,4.49,-.64],[side*.08,4.77,-1.39],.33,.38);
      q.beam(stone,[side*.23,4.56,.53],[side*.37,4.38,2.26],.16,.17);
    }
    q.gem(0xc18e49,0,4.9,-1.36,.24,.14,.32);
  }

  function scholar(x,z,s,y0,turn){
    const q=at(x,z,turn),l=shine.at(x,FY,z,turn);
    const p=(u,y,w)=>q.p(u*s,y0+y*s,w*s);
    const profile=[[.01,0],[1.74,0],[1.58,.34],[1.17,3.42],[.97,4.52],[1.11,5.16],[1.34,5.65],[1.22,6.17],[.73,6.73],[.31,6.85],[.01,6.85]];
    chisel.put(new T.LatheGeometry(profile.map(v=>new T.Vector2(...v)),16),stone,...p(0,0,0),s,s,s,0,turn);
    for(let i=0;i<15;i++){
      const a=TAU*i/15;
      chisel.rod(i%2?0xa69684:0xb3a58e,p(sin(a)*1.54,.32,cos(a)*1.54),p(sin(a)*.92,4.54,cos(a)*.92),.13*s,5);
    }
    for(const [r,y,h,col] of [[2.52,-.25,.48,trim],[2.13,.02,.19,brass],[1.11,4.46,.36,trim],[1.42,5.96,.3,bone]])q.post(col,0,y0+y*s,0,r*s,h*s,12);
    // A deep cowl and a book held open to the last page.
    chisel.put(stoneBall,stone,...p(0,7.24,-.03),1.08*s,1.43*s,1.12*s,0,turn);
    chisel.put(stoneBall,0x413737,...p(0,7.1,.64),.82*s,1.08*s,.69*s,0,turn);
    chisel.put(stoneBall,0xa79a87,...p(0,7.01,.98),.63*s,.81*s,.53*s,0,turn);
    q.gem(bone,0,y0+7.02*s,1.47*s,.14*s,.28*s,.14*s);
    for(const side of [-1,1]){
      chisel.beam(bone,p(.59*side,7.37,1.01),p(side*.88,5.76,.73),.41*s,.37*s);
      chisel.beam(0xb1a48e,p(1.23*side,5.74,0),p(side*1.51,4.28,.75),.92*s,.86*s);
      chisel.beam(0x9c8a77,p(1.51*side,4.32,.75),p(side*1.07,4.78,1.74),.73*s,.69*s);
      chisel.put(stoneBall,bone,...p(side,4.93,1.8),.38*s,.31*s,.37*s,0,turn);
      q.block(ink,.64*side*s,y0+5.13*s,1.68*s,1.3*s,.16*s,1.29*s,.19*side,.32);
      q.block(bone,.64*side*s,y0+5.26*s,1.68*s,1.19*s,.17*s,1.22*s,.19*side,.32);
      l.gem(0x94e1ed,side*.25*s,y0+7.16*s,1.47*s,.093*s,.044*s,.057*s);
    }
    q.gem(brass,0,y0+5.91*s,1.45*s,.29*s,.47*s,.16*s);
    spots.push([...p(0,5.66,1.84),4.3*s,0x79eafa,.6]);
  }

  // Refectory. The sunburst on the old dais repeats on the memorial walk.
  function refectory(){
    const h=at(0,-137.65),e=shine.at(0,FY,-137.65);
    h.block(slate,0,7.8,.21,19,12.7,.75);
    h.block(teal,0,8,.63,14.3,12.7,.28);
    h.arch(0x876047,0,9.13,.9,6.93,1.32,1.75,17,0xd0a660);
    h.wheel(brass,0,9.99,1,4.2,.18,36);
    for(let k=0;k<24;k++){
      const a=k*TAU/24,l=k%2?.86:1.4;
      e.block(0xffb558,3.57*cos(a),9.99+3.57*sin(a),1.08,l,.14,.11,a);
    }
    for(const s of [-1,1]){
      h.post(0x826b5a,s*6.96,5.45,1,1.11,8.15,10);
      h.post(brass,s*6.96,9.5,1,1.36,.45,10);
      h.post(trim,s*6.96,2.11,1,1.42,.99,10);
      for(const u of [15,26,35]){
        const x=u*s;
        h.block(0x2c2728,x,7,.36,6.5,10.8,.85);
        h.arch(0xaa8965,x,10.21,1,3.42,.83,1.3,11,brass);
        for(const k of [-1,0,1]){
          const height=k?5.8:7.23;
          h.block(0x7a5234,x+k*1.52,5.5+height*.34,1,1.25,height+.52,.5);
          e.block(0xffba68,x+k*1.52,5.5+height*.34,1.31,.84,height,.16);
        }
        h.block(0x947751,x,3.12,1.12,7.4,.84,2);
        spots.push([...h.p(x,7.2,2.81),14,0xff9036,.91]);
      }
      const aisle=at(0,-98.5);
      for(const dx of [3,4.92,24.23,25.38]){
        aisle.block(0x956431,s*dx,.116,0,.23,.09,60.1);
      }
      for(let k=0;k<17;k++){
        chisel.block(0x855c32,s*4,FY+.13,-69-k*3.65,.84,.11,.84,0,pi/4);
      }
      for(const x of [8,19])for(let k=0;k<4;k++){
        const z=-76-k*15;
        chisel.block(0x453934,x*s,FY+.065,z,7,.13,11.25);
        for(const t of [-1,1]){
          chisel.block(0x976e3e,x*s+t*3.27,FY+.17,z,.17,.1,10.91);
          chisel.block(trim,x*s,FY+.17,z+t*5.4,6.65,.1,.17);
        }
      }
    }
    h.block(0x7e6350,0,2.28,3.47,5.85,1.67,5);
    scholar(0,-134.41,1.17,3.56,0);
    for(const s of [-1,1]){
      chisel.block(slate,s*10,FY+.74,-10,4.6,1.48,4.6);
      scholar(s*10,-10,.95,1.89,-s*.74);
    }
    chisel.drum(0x3a4144,0,FY+.23,-98.5,3.63,.18,24);
    chisel.hoop(brass,0,FY+.39,-98.5,2.95,.13,0,pi/2,28);
    for(let i=0;i<8;i++){
      const a=i*pi/4;
      chisel.gem(brass,1.65*sin(a),FY+.34,-98.5+1.65*cos(a),.44,.12,1.18,a);
    }
    shine.gem(0xfecf74,0,FY+.45,-98.5,.54,.39,.54);
    spots.push([0,FY+.89,-98.5,9,0xffb854,.92]);
  }

  function school(){
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      const x=68+j*12,z=-64-i*10,f=at(x,z);
      if(rnd()<.69){
        chisel.rod(0xb6986d,[x+1.1,FY+3.31,z-.5],[x+1.52,FY+4.4,z-.29],.035,4);
        f.gem(0xe0d2b7,1.49,4.26,-.31,.14,.43,.08);
      }
      if(rnd()<.6){
        f.block(0xd5c096,.16,3.3,.28,1.15,.05,1.34);
        for(let r=0;r<4;r++)f.block(0x67503d,.14,3.334,-.13+r*.19,.84-rnd()*.33,.014,.06);
      }
    }
    for(const x of [71,107]){
      const q=at(x,-109.8);
      q.block(0x771f20,0,8.8,.54,5.14,8.95,.29);
      q.wheel(brass,0,10.11,.8,1.54,.14,16);
      q.gem(bone,0,9.74,.89,.56,1.64,.24);
      q.block(brass,0,4.93,.75,5.18,.25,.18);
      q.block(trim,0,13.27,.66,6.25,.33,.75);
    }
    // The grille and the old four columns remain visible from above.
    const altar=at(0,-211.6);
    altar.block(0x314653,0,9.9,.36,20,9.5,.84);
    altar.arch(0x836d58,0,8.63,1,8.39,1.1,1.4,19,brass);
    altar.wheel(brass,0,10.64,1.31,4.19,.31,32);
    for(let i=0;i<12;i++){
      const a=i*TAU/12;
      shine.gem(0x84d6de,3.44*sin(a),FY+10.64+3.44*cos(a),-210.05,.45,.46,.24);
    }
    for(const s of [-1,1]){
      chisel.block(brass,s*4.57,FY+.13,-172,.17,.12,31);
      for(const z of [-188.5,-203.5]){
        const p=at(s*6,z);
        p.post(0x855733,0,4,0,.49,6.8,6);
        p.post(brass,0,7.6,0,.76,.52,8);
        shine.gem(0x91d5d9,s*6,FY+8.75,z,.52,1.05,.52);
        spots.push([s*6,FY+8.75,z,10,0x6eddec,.9]);
      }
      for(const z of [-165,-203]){
        const q=at(s*30,z);
        for(const h of [1.7,11.73,13.1])q.post(brass,0,h,0,2.08,.56,10);
        shine.drum(0xffbc6d,s*30,FY+12.33,z,1.93,.78,10);
        spots.push([s*30,FY+12.43,z+1,14,0xffad56,.67]);
      }
    }
    spots.push([0,FY+11,-208,21,0x66dbe7,.62]);
  }

  function surround(){
    const geom=new T.DodecahedronGeometry(1);
    function course(x,z,yaw,len){
      const f=at(x,z,yaw);
      for(let k=0;k<len;k+=3+rnd()*4){
        const w=3+rnd()*6,depth=3.6+rnd()*4.8;
        chisel.put(geom,rnd()<.5?0x474244:0x39363c,...f.p(k,13.53+rnd()*.77,-depth-2.6),
          w,1.1+rnd()*3.36,depth,.12*(rnd()-.5),yaw+rnd()*.36,.17*(rnd()-.5));
        chisel.put(geom,0x373238,...f.p(k,13,-depth*2.4-5),w*1.3,1.25+rnd()*3.9,depth,.2*rnd(),yaw+.23,.18);
      }
    }
    course(-124,-214,0,248);course(-124,-46,pi/2,168);course(124,-214,-pi/2,168);
    course(-16,-46,pi,108);course(124,-46,pi,108);
    course(-16,0,pi/2,43);course(16,-46,-pi/2,43);
  }
  return {cornice,slab,finish(){
    refectory();school();surround();
    chisel.mount();shine.mount();halos(root,'75 • votives',spots,scale);
  }};
}
