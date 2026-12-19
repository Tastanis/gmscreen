import {T,Garden,seed,TAU,pi,sin,cos,lerp,between,shade,closeWork,finish,halos} from './marsh-craft.js';

export const rock={ochre:0xb38457,earth:0x704533,brick:0x96402b,red:0xc05433,marble:0xe3cba9,ash:0x947969,
  ivory:0xffedc9,gold:0xd79843,light:0xffda86,bronze:0x986036,green:0x3e7267,oxide:0x30504e,
  iron:0x353134,shadow:0x21191d,oak:0x573224,cedar:0x96522a,sand:0xd4ab74};
const l=rock;
export const atR=(a,r,y,x=0,z=0)=>[x+sin(a)*r,y,z+cos(a)*r];

// The ten colossi share a single body, a layer of fine relief, and a few
// slivers of amber under the visor. A duplicate has only a transform.
export function repeatCarving(k,places,hit=true){
 const src=k.mount();if(!src)return;
 const g=src.parent;
 const instances=new T.InstancedMesh(src.geometry,src.material,places.length);
 const M=new T.Matrix4(),S=new T.Vector3();
 for(const [i,[x,y,z,angle=0,size=1,tilt=0,roll=0]]of places.entries()){
   M.makeRotationFromEuler(new T.Euler(tilt,angle,roll,'YXZ')).scale(S.setScalar(size)).setPosition(x,y,z);
   instances.setMatrixAt(i,M);
 }
 instances.name=src.name;
 Object.assign(instances.userData,src.userData);
 instances.instanceMatrix.needsUpdate=true;
 if(!hit)instances.raycast=()=>{};
 g.remove(src);g.add(instances);
 return instances;
}

const bronze={shell:0x82634a,lacquer:0x803327,deep:0x2a2426,trim:0xcc9758,
              ribs:0x4c6b66,crest:0x782624,cloth:0x792d25,skin:0xa07852,blade:0x8d9a96};
const marble={shell:0xe3cfae,lacquer:0xb89168,deep:0x6a4a37,trim:0xd59d55,
              ribs:0xb5aea1,crest:0x9f5134,cloth:0xba8965,skin:0xe7d9c1,blade:0xece0cc};

// Local +Z is the front. Separate footprints, braced knees and a fluted
// mantle make the weight of the shield visible even from behind.
function sentinel(body,relief,fire,p,kind,flame){
 const {shell,lacquer,trim,deep,crest,skin,ribs,cloth,blade}=p;
 const shield=kind==='guard',axe=kind==='smith';
 const L=shield?-1:1;
 const g=body,f=relief;
 for(const s of [-1,1]){
    const foot=[3.13*s,1.11,s*2.21],knee=[s*3.09,9.79,s*2.03+.74],hip=[2.16*s,18.4,0];
    const base=g.at(...foot,s*.125);
    base.block(deep,0,-.59,.65,3.79,1.36,5.73);
    base.block(ribs,0,.32,.51,3.62,1.74,5.08);
    base.block(shell,0,.53,2.28,3.35,1.38,2.04);
    g.rod(ribs,foot,knee,1.7,6);g.rod(deep,knee,hip,2.21,7);
    g.oval(shell,...knee,2.15,2.34,2.32,0);
    f.gem(trim,knee[0],knee[1],knee[2]+2.11,1.11,1.61,.41);
    const ankle=between(foot,knee,.23);
    for(const t of [.24,.8]){
       const a=between(foot,knee,t),b=between(foot,knee,t+.076);
       f.rod(trim,a,b,1.88,8);
    }
    f.beam(shell,[ankle[0],ankle[1],ankle[2]+1.53],[knee[0],knee[1]-.21,knee[2]+1.63],1.08,.49);
 }
 // The cuirass is oval in section and pinched at the waist.
 const profile=[[14.1,5.6,4,deep],[18.6,4.44,3.15,lacquer],[19.43,4.17,3.37,trim],[20.3,4.12,3.27,deep],
     [23.91,5.15,3.26,ribs],[25.9,6.01,3.6,shell],[28.24,5.58,3.31,shell],[29.6,3.62,2.39,deep]];
 g.patch(16,profile.length-1,(u,v,i,j)=>{
   const [h,w,d,c]=profile[j],a=u*TAU;
   return [w*sin(a),h,cos(a)*d,shade(c,deep,.094*(i%2))];
 });
 for(let j=0;j<12;j++){
   const a=j*TAU/12,w=2.69,r=5.1;
   const q=g.at(sin(a)*r,16.27,cos(a)*4,a);
   q.block(j%2?lacquer:shell,0,0,0,w,5.6,.78,0,-.23);
   const fine=f.at(sin(a)*r,16.27,cos(a)*4,a);
   fine.block(trim,0,-2.43,1.02,w,.44,.33,0,-.23);
 }
 g.drum(trim,0,19.37,0,4.51,1.07,10);
 g.gem(trim,0,26.36,3.57,1.81,2.28,.61);
 f.gem(ribs,0,26.33,4.01,1.08,1.47,.42);
 for(const s of [-1,1])for(let j=0;j<3;j++){
   f.beam(trim,[s*.43,25.76+j*.58,3.78],[s*(3.6+j*.77),26.45+j*.81,2.21],.335,.44);
 }


 g.patch(19,6,(u,v)=>{
   const a=(u-.5)*2.54,r=6.76+.63*sin(u*35);
   return [sin(a)*r*(.8+.41*v)+2.22*L*v*v,28.54-22.1*v+2.21*v*v*cos(4*a),
           -2.41-cos(a)*(1.42+4.24*v)-.63*cos(u*35)-1.03*v,shade(cloth,deep,.25+.2*cos(u*35))];
 });
 // Visor, cheek guards, neck trim and a ridge of individually cut feathers.
 g.drum(deep,0,30,0,2.57,2.75,9);
 g.drum(trim,0,29.67,0,3.27,.65,10);
 g.cone(skin,0,33.2,.09,2.68,5.48,9,1.05);
 g.oval(shell,0,35.51,.09,3.51,3.69,3.48,.21);
 g.drum(trim,0,35.07,.09,3.56,1.04,12);
 g.block(deep,0,33.54,2.61,4.92,2.25,1.48);
 for(const s of [-1,1]){
   g.block(shell,s*2.23,32.61,2.19,1.71,4.36,1.75,0,s*.37,-s*.112);
   g.block(trim,s*1.35,34.71,3.16,3.21,.73,.81,0,s*.22,s*.18);
   g.drum(trim,s*3,33.73,.08,1.26,.97,8,0,0,pi/2);
   fire.block(flame,s*1.09,33.86,3.37,1.36,.395,.28,0,s*.13,s*.15);
 }
 g.gem(shell,0,32.89,3.52,.626,2.11,.57);
 f.block(trim,0,31.4,2.74,1.31,.56,.83);
 if(!axe){
   g.hoop(trim,0,34.61,-.24,4,.79,pi/2,0,16,pi);
   const width=shield?1.15:.84;
   // A continuous crest under the comb hides the gaps between the vanes.
   const fan=(u,v,w)=>{
      const a=pi*u+v*(.15*u+.047),r=4.05+v*(2.62+1.14*sin(a)+u*1.23);
      return [w*width*(1.09-.25*v),34.51+sin(a)*r,-.19+cos(a)*r-.74*v];
   };
   for(const side of [-1,1]){
      g.patch(22,2,(u,v,i)=>[...fan(u,v,side),shade(crest,deep,.37*(1-v)+(i%2?.12:0))],side>0);
      for(let j=0;j<19;j++){
        const a=(j+.48)/19;
        f.beam(j%4?shade(crest,deep,.41):shade(crest,trim,.26),fan(a,.16,side),fan(a,1,side),j%4?.152:.256,.17);
      }
   }
   g.patch(22,1,(u,v)=>[...fan(u,1,2*v-1),shade(crest,trim,.16)]);
   for(const a of [0,1])g.patch(1,2,(u,v)=>[...fan(a,v,2*u-1),crest]);
   for(const s of [-1,1]){
      f.rod(trim,[s*2.74,34.49,1.61],[s*3.14,34.83,-2.35],.26,5);
      f.gem(ribs,s*3.62,33.71,.21,.37,.77,.75);
      f.block(deep,s*.98,31.68,2.96,.16,.91,.29,0,s*.16);
   }
 }else{
   g.cone(trim,0,38,0,1.62,3.34,6,.15);
   for(const s of [-1,1])g.rod(trim,[2*s,35,0],[4.95*s,37,-.42],.71);
 }
 for(const s of [-1,1]){
   const joint=[s*5.56,27.9,0],arm=[s*7.18,21.76,.37];
   const hand=s<0?[-7.29,24.72,5.61]:shield?[5.41,20.07,5.64]:[2.93,24,4.76];
   g.rod(skin,joint,arm,1.98,7);
   g.oval(shell,...joint,3.51,2.92,4.02,.17);
   for(let i=0;i<3;i++)g.cone(i===2?trim:shell,joint[0]+s*(.2+.4*i),27.73-i*.97,0,3.52-.13*i,1.32,8,.91);
   g.oval(deep,...arm,2.15,2.04,2.08,0);
   g.rod(ribs,arm,hand,1.71,7);
   for(const t of [.12,.78])f.rod(trim,between(arm,hand,t),between(arm,hand,t+.097),1.87,8);
   g.oval(skin,...hand,1.84,1.77,1.88,0);
   if(s<0)for(let i=-1;i<2;i++)f.block(shell,hand[0]-.31,hand[1]+i*.646,hand[2]+1.39,1.79,.58,.64,0,-.35);
 }


 if(shield){
   // A dished shield. Both sides have rims, with a rolled edge and a star boss.
   const cx=5.41,cy=20.06,r=8.13;
   g.patch(20,4,(u,v)=>{
     const d=r*v,a=TAU*u;
     return [cx+cos(a)*d,cy+sin(a)*d,9.03-2.14*v*v,v===1?lacquer:ribs];
   });
   g.hoop(trim,cx,cy,6.91,r,.664,0,0,20);
   g.drum(deep,cx,cy,6.86,8.05,.59,18,pi/2);
   f.hoop(shell,cx,cy,6.54,5.94,.286,0,0,18);
   f.hoop(trim,cx,cy,6.53,3.49,.198,0,0,14);
   f.block(lacquer,cx,cy,6.23,1.39,9.56,.53);
   f.hoop(trim,cx,cy,7.64,r*.81,.281,0,0,20);
   g.oval(shell,cx,cy,9,2.68,2.68,1.26);
   for(let j=0;j<12;j++){
     const a=j*TAU/12;
     f.beam(trim,[cx+cos(a)*2.38,cy+sin(a)*2.38,8.89],[cx+cos(a)*5.85,cy+sin(a)*5.85,7.98],j%3?.28:.72,.42);
     f.gem(trim,cx+cos(a)*7.29,cy+sin(a)*7.29,7.62,.37,.37,.35);
   }
   fire.gem(flame,cx,cy,10.14,.88,1.33,.21);
 }else if(axe){
   g.block(ribs,4.29,22.81,5.21,6.15,4.41,4.01,0,.145,-.36);
   g.block(trim,4.21,22.81,5.39,1.56,4.47,4.21,0,.145,-.36);
   g.rod(deep,[.69,15.41,5.61],[4.49,22.9,5.21],.69);
 }else{
   g.block(ribs,2.71,23.24,5.26,7.39,8.8,1.12,-.29,-.19,.11);
   for(let i=0;i<5;i++)f.block(trim,2.74-i*.14,20.86+i*1.38,6.59-i*.41,i===4?3.52:5.67,.39,.21,-.29,-.19,.11);
 }
 const x=-7.29,z=5.61;
 g.drum(deep,x,21.66,z,.52,43.34,7);
 g.drum(trim,x,42.73,z,.85,1.7,7);
 for(const y of [1.16,21.63,26.84,40.92])f.drum(trim,x,y,z,.88,1.13,7);
 if(shield){
   g.gem(blade,x,46.28,z,1.92,4.68,.91);
   f.beam(trim,[x,43.19,z+.83],[x,50.69,z+.03],.21);
 }else{
   g.cone(trim,x,42.42,z,2.65,-3.81,7,.26);
   fire.gem(flame,x,46.19,z,1.91,4.26,1.98);
 }
}


export function crucible(g,ctx,lift){
 const close=closeWork(g,ctx,545),rng=seed(726);
 const m=new Garden(g,'Sandstone amphitheatre','stone',true),
   edge=new Garden(close,'Steps and chisel marks','stone'),
   fire=new Garden(g,'Embers of the Crucible','light'),
   guard=new Garden(g,'The silent phalanx','stone',true),
   detail=new Garden(close,'Repoussé and greaves','stone'),
   gaze=new Garden(g,'Eyes in the bronze','light');
 guard.material.metalness=.21;guard.material.roughness=.55;
 detail.material.metalness=.19;detail.material.roughness=.46;
 sentinel(guard,detail,gaze,bronze,'guard',0xffc864);
 const spots=[],places=[];
 const R=50;
 const course=[[39,17.88,l.earth],[39.33,22.51,l.earth],[40.07,23.11,l.sand],[41.13,23.11,l.bronze],[42.08,22.99,l.sand],[58.39,22.94,l.ochre],[59.02,23.02,l.bronze],[60.17,22.96,l.sand],[60.42,21.47,l.earth]];
 m.patch(80,course.length-1,(u,v,i,j)=>{
   const [r,h,c]=course[j];
   return [...atR(u*TAU,r,h),shade(c,l.earth,i%2?.14:0)];
 });
 for(let i=0;i<40;i++){
   const a=pi/2-.3+(i+.5)*TAU/40;
   edge.block(l.earth,...atR(a,50,23.046),.19,.125,17.66,0,a);
 }
 m.drum(l.earth,0,-.1,0,20.84,1.41,36);
 m.drum(0xc68a58,0,.56,0,18.79,.52,36);
 for(const r of [4.86,10.56,16.94,18.01]){
    m.hoop(l.iron,0,.77,0,r,.48,0,pi*.5,40);
    fire.hoop(l.light,0,1.091,0,r,.261,0,pi*.5,40);
 }
 for(let i=0;i<20;i++){
    const a=i*TAU/20;
    const r=m.at(0,0,0,a);
    r.block(l.earth,0,.852,12.87,.291,.12,7.64);
    const ray=fire.at(0,0,0,a);
    ray.gem(l.light,0,.976,7.64,i%2?.44:.88,.27,2.16);
 }
 // Ten runs of stepped seating follow the slope. Each aisle lines up
 // with a break between the pedestals all the way to the arena floor.
 for(let j=0;j<10;j++){
   const a=pi/2-.3+j*TAU/10;
   const angle=a+pi;
   const pos=atR(a,R,lift);
   const base=m.at(...pos,angle);
   base.block(l.earth,0,-.53,0,18.61,4.43,16);
   base.block(l.sand,0,1.44,0,17.63,1.26,15.87);
   base.block(l.oxide,0,3.17,0,15.81,2.34,14.67);
   base.block(l.gold,0,4.62,0,17.3,.674,15.47);
   base.block(l.marble,0,5.37,0,18.32,1.27,16.97);
   const marker=fire.at(...pos,angle);
   for(const s of [-1,1])for(let k=-1;k<=1;k++){
      marker.gem(l.light,k*4.36,3.27,s*7.371,.65,.89,.17);
   }
   places.push([...atR(a,R,lift+6.01),angle]);
   for(let k=0;k<7;k++){
     const t=k/7,r=19.48+(41.51-19.48)*t,y=lift*(t+.18);
     const colour=shade(l.earth,l.sand,.41+.41*rng());
     m.patch(7,3,(u,v,i,h)=>{
       const dy=[-5.31,-.45,0,0][h],d=[0,0,.27,3.46][h];
       return [...atR(a+(u-.5)*(.628-4.23/r),r+d,y+dy),h===0?l.earth:h===1?l.ochre:colour];
     });
     const walk=edge.at(...atR(a+pi/10,r,y),a+pi/10);
     walk.block(l.ash,0,-3.81,1.65,5.17,4.18,3.69);
     walk.block(l.marble,0,-.994,2.54,5.36,1.86,1.76);
   }
 }
 for(let i=0;i<4;i++){
    const a=pi/2-i*pi/2-.8;
    const p=atR(a,14,1.13),b=m.at(...p,a),fl=fire.at(...p,a);
    b.cap(l.iron,0,2.47,0,2.41,5.47,8,.63);
    b.post(l.gold,0,4.72,0,2.08,.88,8);
    b.cap(l.earth,0,6.16,0,3.32,-2.75,8,.5);
    for(const s of [-1,0,1])fl.gem(s?0xfa721d:l.light,1.11*s,7.56,0,1.37,s?2.55:3.94,1.36);
    spots.push([...atR(a,14,9.18),15,l.light,.91]);
 }
 repeatCarving(guard,places);repeatCarving(detail,places,false);repeatCarving(gaze,places,false);
 finish(close,m,edge,fire);halos(g,'Arena firelight',spots,ctx.scale,.85);
}


// A scaffold must leave the centre empty. The platforms in each storey
// stop at the trestles instead of cutting through the carving.
function scaffold(frame,small,x,z,h,bay,back){
 const r=bay?8.51:7.34;
 const v=frame.at(x,0,z,0),f=small.at(x,0,z,0);
 for(const s of [-1,1])for(const t of [-1,1]){
   v.block(l.oak,r*s,h*.49,r*t,.71,h+1.54,.72);
   v.block(l.iron,r*s,.76,r*t,1.24,1.81,1.24);
   for(const j of [1,2,3])f.block(l.bronze,r*s,h*j/3+.44,r*t,1.06,.46,1.06);
 }
 const dy=h/3;
 for(let j=1;j<=3;j++){
   for(const s of [-1,1]){
      const y=dy*j,sign=j%2===0?1:-1;
      v.block(l.oak,s*r,y-.49,0,1.13,.87,2*r+1);
      v.block(l.oak,0,y-.49,s*r,2*r+1,.87,1.13);
      v.beam(l.cedar,[r*s,y-dy,-sign*r],[r*s,y,sign*r],.64);
      if(s===back)f.beam(l.oak,[-sign*r,y-dy,r*s],[sign*r,y,r*s],.54);
      for(let i=0;i<3;i++){
         const c=shade(l.cedar,l.sand,.11+i*.116);
         v.block(c,s*(r+.81+i*.6),y+.045,0,.553,.36,2*r+2.51);
      }
   }
 }
 for(let i=0;i<13;i++)f.block(l.sand,-r-1.17,i*(h/13)+.8,r+.76,2.24,.26,.37);
 for(const s of [-1,1])v.block(l.cedar,-r-1.17+s,h*.515,r+.76,.31,h*1.07,.41);
}

export function monument(g,ctx){
 const close=closeWork(g,ctx,435),random=seed(230),
       m=new Garden(g,'Memorial way','stone',true),
       w=new Garden(g,'Carvers’ gantries and crane','wood',true),
       trim=new Garden(close,'Binding chains and ropes','wood'),
       lamp=new Garden(g,'Plinth seals','light');
 const spots=[],casts={guard:[],smith:[],scribe:[]};
 const incised=[0x7ccff1,0x54f5cf,0xffb75e];
 // A shallow graded street between the original two lines of four.
 m.block(l.earth,0,-2.53,0,88,6.98,47.93);
 // The approach climbs out of the cleft. Sample the slope on both
 // margins so the outside footings are never left hanging in space.
 const sy=sin(g.rotation.y),cy=cos(g.rotation.y),base=g.position;
 const ground=(u,v)=>ctx.heightAt(base.x+cy*u+sy*v,base.z+cy*v-sy*u)-base.y;
  // Sample across the whole tread, including the uphill edge. A short
  // backwards pass keeps the climb continuous where the slope flattens.
  const flight=[];
  for(let k=0;k<20;k++){
     const j=k*.5,x=-44.49-1.64*j,v=(10-j)*.27+5.28;
     let y=1.37-.69*j-.084*j*j,lo=0;
     for(let i=-5;i<=5;i++)for(const dx of [-.411,0,.411]){
        const h=ground(x+dx,v*i/5);
        y=Math.max(y,h+.39);lo=Math.min(lo,h-1.2);
     }
     flight.push({x,y,v,lo});
  }
  for(let i=flight.length-2;i>=0;i--)flight[i].y=Math.max(flight[i].y,flight[i+1].y+.206);
  for(let i=0;i<flight.length;i++){
     const {x,y,v,lo}=flight[i];
     m.block(l.earth,x,(lo+y-.17)*.5,0,.821,y-.17-lo,2*v);
     m.block(i%4<2?l.marble:l.sand,x,y-.085,0,.868,.232,2*v);
  }
 for(const s of [-1,1]){
   for(let i=0;i<19;i++){
     const x=-42.2+4.6*i,z=24.33*s;
     const top=1.08+.16*random(),lo=Math.min(ground(x,z)-2,-.07);
     m.block(shade(l.ash,l.sand,.27+.51*random()),x,(top+lo)/2,z,4.65,top-lo,1.96);
     if(i%5===0){
        m.block(l.marble,x,.46,z,2.46,2.98,2.12);
        m.drum(l.bronze,x,2.12,z,1.31,.53,6);
     }
     for(let k=0;k<3;k++){
       const u=x+2.6*random(),v=z+s*(1.46+random()*3.41),d=.39+1.84*random();
       trim.oval(shade(l.ochre,l.ash,random()),u,ground(u,v)-.21,v,d,d*.72,d*.81,k*1.63);
     }
   }
   for(let k=0;k<20;k++){
      const j=k/2,{x,y,v}=flight[k];
      const z=s*v,lo=Math.min(ground(x-1,z)-1.19,y-3.64);
      m.block(l.earth,x,(lo+y)*.5,z,1.18,y-lo+.92,1.57);
      m.block(l.sand,x,y+.54,z,1.074,.49,1.76);
      if(j===0||j===5||j===9){
        m.drum(l.earth,x,y+2.11,z,1.28,4.89,7);
        w.drum(l.gold,x,y+4.46,z,1.41,.57,8);
        lamp.gem(0xffb449,x,y+5.62,z,1.03,1.96,1.02);
        spots.push([x,y+5.88,z,11.24,0xffad5b,.69]);
      }
   }
   for(let j=0;j<4;j++){
      const z=s*(10.13+j*4.1),lo=Math.min(-2.73,ground(-46,z)-2.37);
      m.block(shade(l.sand,l.ochre,random()),-44.88,(lo+1)*.5,z,3.19,1-lo,4.12);
      m.block(l.marble,-44.81,1.2,z,3.44,.79,4.17);
   }
 }
 for(let j=0;j<22;j++){
   for(let i=-1;i<=1;i++){
     m.block(shade(l.ash,l.sand,random()*.64),j*3.93-41.33,1.02,i*4.74,3.84,.75,4.66);
   }
 }
 for(const s of [-1,1]){
   w.block(l.bronze,0,1.39,6.32*s,87.72,.276,.52);
   w.block(l.gold,0,1.39,5.77*s,87.72,.21,.19);
 }
 for(let i=0;i<4;i++)for(const side of [-1,1]){
   const x=-33+i*22,z=15*side,n=i*2+(side>0?1:0),stage=n%3;
   const a=side>0?pi:0,c=incised[stage];
   const b=m.at(x,0,z,a),p=trim.at(x,0,z,a),lume=lamp.at(x,0,z,a);
   m.drum(l.iron,x,1.02,z,8.91,.94,20);
   for(const [r,h] of [[7.21,.21],[8.32,.19]]){
      lamp.hoop(c,x,1.53,z,r,h,0,pi*.5,32);
   }
   b.block(l.marble,0,1.93,0,12.21,1.17,12.2);
   b.block(l.earth,0,3.94,0,10.81,3.07,10.79);
   b.block(l.gold,0,5.52,0,11.62,.48,11.62);
   b.block(l.sand,0,5.96,0,12.27,.62,12.31);
   for(const s of [-1,1]){
      b.block(l.oxide,0,3.92,s*5.51,5.88,2.51,.31);
      p.block(l.gold,0,3.92,s*5.72,1.99,1.99,.29,pi/4);
      lume.gem(c,0,3.92,s*5.93,1.08,1.06,.36);
      spots.push([x,4.13,z+s*6.03,6.69,c,.42]);
      for(let j=-1;j<=1;j++)p.block(l.bronze,s*4.31,3.96,j*5.44,.526,2.89,.46);
   }
   for(let k=0;k<12;k++){
      const u=k*pi/6;
      trim.block(l.gold,...atR(u,7.78,1.69,x,z),.27,.29,1.35,0,u);
   }
   if(stage===1){
     // A roughed-out torso retains squared chisel guides at each end.
     b.block(l.marble,0,12.61,0,7.27,13.01,6.32);
     b.cap(l.ivory,0,21,0,4.18,6.21,6,.78);
     b.block(l.marble,.14,25.1,-.22,4.07,5.01,4.01);
     b.block(l.ivory,.56,21.65,.28,9.34,2.94,4.77);
     for(let k=0;k<6;k++)p.block(l.ash,(k-2.5)*1.04,13.13,3.18,.11,8.18,.126);
   }else {
     const kind=n===0||n===6?'guard':n===2?'scribe':'smith';
     casts[kind].push([x,6.26,z,a,kind==='guard'?.61:.592]);
   }
   if(stage!==0)scaffold(w,trim,x,z,stage===1?24.61:26.62,stage===2,side);
 }


 for(const [kind,p] of Object.entries(casts)){
   const body=new Garden(g,'Marble '+kind,'stone',true);
   const carving=new Garden(close,'Chiselled '+kind,'stone');
   const gold=new Garden(g,'Bound spirit of the '+kind,'light');
   sentinel(body,carving,gold,marble,kind,0xffd897);
   repeatCarving(body,p);repeatCarving(carving,p,false);repeatCarving(gold,p,false);
 }
 // Slung marble block, double sheave, bracing and hand winch.
 for(const s of [-1,1]){
   const wall=w.at(44.7,1.67,0,0),tie=trim.at(44.7,1.67,0,0);
   wall.block(l.oak,0,15,s*1.04,1.08,30.15,.94);
   wall.beam(l.cedar,[-14.1,29,s*.62],[0,17.13,s*1.02],1.04);
   wall.block(l.cedar,-7.33,29.41,s*.73,25.26,1.09,.71);
   tie.rod(l.iron,[-19.41,30,s*.57],[0,36.35,s*.57],.155);
   tie.rod(l.iron,[0,36.35,s*.57],[4.51,30,s*.57],.155);
   tie.rod(l.iron,[-18.14,29.34,s*.4],[-18.14,15.42,s*.41],.18);
   tie.beam(l.bronze,[-18.14,15.42,s*.41],[-18.14,11.4,s*2.63],.37);
   wall.beam(l.oak,[2.47,.33,s*3.49],[0,10,s*.96],1.42);
   for(let j=0;j<3;j++){
   const x=1.56+j*1.38,z=(17.13+j*1.18)*s;
   m.block(l.ivory,x,1.82,z,1.55,1.66,3.34,0,s*.26);
   m.block(l.sand,x-1.21,1.43,z-3.22*s,1.52,1.56,1.86,0,s*.76);
 }
 }
 w.block(l.oak,44.7,34.72,0,1.16,7.92,1.21);
 for(const x of [26.56,44.7]){
    w.drum(l.iron,x,31,0,1.89,1.09,10,pi/2);
    for(const s of [-1,1])trim.drum(l.gold,x,31,.51*s,1.32,.241,8,pi/2);
 }
 trim.hoop(l.gold,44.81,9.59,1.96,2.89,.356,0,0,12);
 trim.rod(l.iron,[44.81,9.59,-1.5],[44.81,9.59,2.14],.56);
 for(let j=0;j<3;j++)trim.block(l.cedar,44.81,9.59,2.04,.34,5.71,.29,0,0,j*pi/3);
 for(const s of [-1,1])w.block(l.oak,26.56,10.42,2.77*s,.47,5.91,.36);
 w.block(l.oak,26.56,7.66,0,.56,.31,5.89);
 m.block(l.ivory,26.56,10.39,0,7.31,5.23,5.26);
 finish(close,m,w,trim,lamp);
 halos(g,'Spirit binders',spots,ctx.scale,.81);
}
