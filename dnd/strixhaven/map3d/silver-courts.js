import * as T from 'three';
import {frontages,rng} from './civic-plan.js';
import {workshop,nearby,lights,pools,tau} from './campus-craft.js';

const bronze=0x9a7043,gilt=0xe2b973,walnut=0x58322d,cream=0xf9ebcd,ink=0x2a2133;
// One shared pattern. Curved roof cloth dips between the ribs and folds
// continuously into a scalloped skirt. Each strip has its own woven darts.
function textile(){
 const shelters=[];
 for(let panel=-4;panel<=4;panel++){
   const p=[],col=[],faces=[];
   for(const side of [-1,1]){
     const offset=p.length/3;
     const run=[[0,9.81],[1.1,9.11],[2.8,8.26],[4.46,7.86],[5.32,7.82],[5.44,7.73],[5.47,7.31],[5.48,6.93],[5.46,6.77]];
     for(let j=0;j<run.length;j++)for(let i=0;i<=8;i++){
        const u=i/8,bow=Math.sin(Math.PI*u),[z,y]=run[j];
        const drip=j>=6?Math.min(1,(j-5)/2):0;
        const x=(panel+u-.5)*1.8;
        const shade=.81+.11*Math.cos(u*tau)+.078*Math.cos(j*1.2);
        p.push(x,y-.112*bow-.304*drip*bow+.21*(x/8)**2,side*(z+.038*Math.sin(u*tau*2)*drip));
        col.push(shade,shade,shade);
        if(i>0&&j>0){
          const a=offset+j*9+i;
          if(side>0)faces.push(a-10,a-1,a,a-10,a,a-9);
          else faces.push(a-10,a,a-1,a-10,a-9,a);
        }
     }
   }
   const part=new T.BufferGeometry();
   part.setAttribute('position',new T.Float32BufferAttribute(p,3));
   part.setAttribute('color',new T.Float32BufferAttribute(col,3));part.setIndex(faces);
   part.computeVertexNormals();shelters.push(part);
 }
 return shelters;
}
function drape(group,rows){
 const pos=[],idx=[],col=[];
 for(const [part,color,f] of rows){
   const a=part.attributes,base=pos.length/3,c=new T.Color(color);
   for(let i=0;i<a.position.count;i++){
     const sh=a.color.getX(i);
     col.push(sh*c.r,sh*c.g,sh*c.b);
     pos.push(...f(a.position.getX(i),a.position.getY(i),a.position.getZ(i)));
   }
   for(const i of part.index.array)idx.push(base+i);
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
 geo.setIndex(idx);geo.computeVertexNormals();
 const shade=new T.Mesh(geo,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.85}));
 shade.castShadow=shade.receiveShadow=true;shade.name='Stationers • silk canopies';shade.raycast=()=>{};
 group.add(shade);
}
export function courts(group,lots,lamps,time,camera,anim){
 const yards=frontages(lots,lamps),canvas=textile(),clothRows=[];
 const main=workshop(group,'Silverquill • pocket gardens and book stalls');
 const small=workshop(group,'Silverquill • bindings and brass fittings');
 const random=rng(13783),light=[],wash=[];
 let stall=0;
 for(const {kind,u,v,side,yaw} of yards){
  const a=Math.cos(yaw),b=Math.sin(yaw),dark=side<0;
  const pt=(x,y,z)=>[u+a*x+b*z,y,v+a*z-b*x];
  function box(p,c,x,y,z,w,h,d,turn=0,f){
    p.box(c,...pt(x,y,z),w,h,d,[turn,yaw,0,'YXZ'],f);
  }
  const base=dark?0x71667c:0xb1a494,leaf=dark?0x704264:0x357364;
  if(kind==='tree'){
    const h=11+random()*12,r=3.1+random()*.9;
    main.cyl(base,u,.75,v,4.55,4.1,1.45,10);
    main.cyl(bronze,u,1.53,v,4.33,4.33,.38,10,0,'metal');
    main.cyl(0x523e36,u,1.71,v,3.9,3.9,.24,10);
    main.cyl(0x604444,u,1.66+h*.26,v,.72,.26,h*.54,6);
    if(random()<.47){
      // Tall, clipped cypresses punctuate the wall. Broken crowns in the lanes.
      for(let j=0;j<3;j++)main.bead(j===0?leaf:dark?0x503455:0x31584e,u+.43*j,h*(.48+j*.18),v,r*(1-.18*j),h*.35,r*(1-.18*j),j,'matte',1);
    }else{
      main.bead(leaf,u,h*.68,v,r*1.26,h*.25,r*1.18,0,'matte',1);
      for(let j=0;j<6;j++){
        const t=j*2.4,dx=Math.cos(t)*2.98,dz=Math.sin(t)*2.98,y=h*(.63+j*.052);
        small.bar(walnut,[u,h*.34,v],[u+dx,y,v+dz],.4,.17);
        main.bead(j%3===0?(dark?0x9d719b:0x779682):leaf,u+dx,y,v+dz,r*.87,r*1.16,r*.95,t,'matte',1);
      }
    }
    for(let j=0;j<8;j++){
      const t=j*tau/8,x=u+Math.sin(t)*3,z=v+Math.cos(t)*3;
      small.bead(leaf,x,2.12,z,1.35,1.6,1.12,t,'matte');
      small.bead(dark?0xdc99d8:0xffefc9,x,3.35,z,.49,.68,.47,t,'matte');
    }
    continue;
  }
  if(kind==='bench'){
    for(const s of [-1,1]){
      box(main,base,s*3,.683,0,1.2,1.026,2.7);
      box(main,base,s*3,2.5,-1,.69,2.4,.56);
      box(small,gilt,s*3,2.05,.145,.43,.286,2.51,0,'metal');
      box(small,walnut,s*3,2.26,.145,.543,.211,2.65);
      box(small,base,s*3,1.683,1.081,.378,.667,.389);
    }
    for(const y of [2.32,3.23])box(main,walnut,0,y,-1,8.65,.68,.36);
    for(let j=-1;j<2;j++)box(main,j?walnut:0x714332,0,1.19,j*.92,8.63,.371,.873);
    for(let d of [-1,1]){
      small.bead(gilt,...pt(d*3,3.792,-1),.235,.321,.235,0,'metal',1);
      small.bar(bronze,pt(d*3,1.395,.69),pt(d*3,2.022,.27),.135);
      for(let j=0;j<3;j++)small.bead(bronze,...pt(d*3,2.32+j*.44,-.777),.072,.072,.068,0,'metal');
    }
    box(small,bronze,0,3.63,-1,8.72,.102,.38,0,'metal');
    box(small,bronze,0,1.19,1.36,8.7,.194,.14,0,'metal');
    continue;
  }
  // A pitched canvas and two cabinets of folios around a working desk.
  const cloth=(dark?[0x693650,0x42305a,0x63436c]:[0x216372,0x364880,0x974443])[stall++%3];
  const trim=dark?0xd6bca6:0xf1dfc1;
  box(main,walnut,0,.29,0,15.7,.5,9.6);
  for(let j=0;j<11;j++)box(small,j%2?0x80513f:0x754834,0,.546,j*.83-4.12,15.32,.068,.793);
  for(const x of [-7.14,7.14])for(const z of [-4.2,4.1]){
    box(main,walnut,x,4.01,z,.5,7.48,.5);
    for(const [y,w,h] of [[.9,.685,.6],[1.36,.61,.24],[1.62,.56,.054],[6.74,.665,.15],[7.06,.77,.52],[7.44,.85,.09]])box(small,bronze,x,y,z,w,h,w,0,'metal');
    box(small,gilt,x,4.16,z+.257,.052,4.87,.035,0,'metal');
    const dx=Math.sign(x);
    small.bar(walnut,pt(x,5.84,z),pt(x-1.75*dx,7.56,z),.136,.136,6);
  }
  for(const sign of [-1,1]){
    const x=sign*8;
    small.bar(bronze,pt(x,7.66,-5.29),pt(x,7.66,5.29),.087);
    small.bar(bronze,pt(x,7.66,-5.29),pt(x,9.78,0),.094);
    small.bar(bronze,pt(x,7.66,5.29),pt(x,9.78,0),.094);
    small.cyl(gilt,...pt(x,9.99,0),.21,.16,.77,9,0,'metal');
    small.bead(gilt,...pt(x,10.59,0),.26,.39,.26,0,'metal',1);
    box(main,walnut,0,7.53,sign*4.2,15,.42,.42);
    for(let k=-4;k<=4;k++){
      const X=k*1.8;
      for(let j=0;j<4;j++){
        const hem=q=>pt(X+(q/4-.5)*1.8,6.81-.413*Math.sin(Math.PI*q/4)+.21*(X/8)**2,sign*5.503);
        small.bar(gilt,hem(j),hem(j+1),.038,.038,4,'metal');
      }
      const y=6.36+.21*(X/8)**2;
      small.bead(gilt,...pt(X,y,sign*5.49),.105,.15,.095,0,'metal');
      small.cyl(bronze,...pt(X,y-.202,sign*5.49),.124,.055,.249,6,0,'metal');
      small.box(k%2?cloth:cream,...pt(X,y+.528,sign*5.55),.216,.216,.05,[0,yaw,.785,'YXZ'],'metal');
    }
    for(const [y,z,w] of [[7.66,5.54,.068],[7.41,5.53,.032],[7.824,5.37,.055]])box(small,gilt,0,y,sign*z,16.22,w,.064,0,'metal');
    const pos=pt(sign*5.84,5.34,4.4);
    small.bar(bronze,pt(sign*5.84,7.6,4.4),pos,.06);
    for(const dy of [-.59,.6])small.cyl(bronze,...pt(sign*5.84,5.34+dy,4.4),.37,.37,.13,6,0,'metal');
    small.cyl(bronze,...pt(sign*5.84,6.14,4.4),.46,.089,.35,6,0,'metal');
    for(let i=0;i<6;i++){
      const a=i*tau/6,dx=.356*Math.sin(a),dz=.356*Math.cos(a);
      small.bar(bronze,pt(sign*5.84+dx,4.7,4.4+dz),pt(sign*5.84+dx,5.92,4.4+dz),.032);
    }
    small.bead(dark?0xe8beff:0xffe6b3,...pos,.363,.66,.363,0,'lamp',1);
    light.push([...pos,8.2,dark?0xdfa5ff:0xffbe7e,1.16]);
    wash.push([...pt(sign*5.84,.37,5.6),14,10,dark?0xbd86ff:0xffb857,.62]);
  }
  for(let j=0;j<9;j++){
    clothRows.push([canvas[j],j%2===0?cloth:trim,pt]);
  }
  box(main,walnut,0,3.51,-3.77,13.98,6.09,.54);
  for(let j=0;j<4;j++){
   const y=.82+j*1.79;
   box(main,walnut,0,y,-3.04,14,.218,1.44);
   box(small,bronze,0,y+.066,-2.304,13.7,.046,.037,0,'metal');
   if(j===3)continue;
   let x=-6.78;
   for(let k=0;k<31;k++){
     const h=.79+random()*.726,c=[0x822f3d,0x274757,0xaf7536,0xac9975,0x3e2831,0x275448,0x4f4057][Math.floor(random()*7)];
     const w=.29+.314*random();
     if(x+w>6.69)break;
     box(small,c,x+w*.5,y+h*.5+.125,-2.925,w,h,.878);
     box(small,bronze,x+w*.5,y+.345,-2.469,w,.046,.03,0,'metal');
     box(small,bronze,x+w*.5,y+h-.054,-2.469,w,.046,.03,0,'metal');
     if(k%3!==0)box(small,k%5?gilt:cream,x+w*.5,y+h*.67,-2.454,w*.49,.129,.027,0,'metal');
     x+=w+.038;
   }
  }
  for(let i=-1;i<=1;i++)box(main,walnut,i*6.88,3.52,-2.32,.184,5.93,.228);
  box(main,bronze,0,9.92,0,16.56,.29,.45,0,'metal');
  box(main,cloth,0,1.48,3.52,13.86,2.23,1.63);
  box(main,walnut,0,2.66,3.52,14.4,.34,2.4);
  for(const y of [.67,.8,2.24,2.409])box(small,gilt,0,y,4.35,14,.063,.068,0,'metal');
  box(small,bronze,0,2.71,4.735,14.4,.072,.053,0,'metal');
  for(let j=-3;j<=3;j++){
    const x=j*1.83;
    for(let d of [-1,1])small.box(bronze,...pt(x+d*.358,1.51,4.377),1.5,.069,.06,[0,yaw,d*.95,'YXZ'],'metal');
    small.bead(gilt,...pt(x,1.58,4.445),.16,.237,.094,0,'metal',1);
  }
  // Parcelled letters, cords and dark red sealing wax.
  for(let k=0;k<5;k++){
    const x=1.3+k*.53,z=3.55+.067*Math.sin(k*3);
    small.bar(cream,pt(x,3.048,z-.64),pt(x,3.048,z+.754),.222,.222,10);
    small.bar(0xb38755,pt(x,3.048,z+.746),pt(x,3.048,z+.77),.17,.17,9);
    small.bar(cream,pt(x,3.048,z+.761),pt(x,3.048,z+.787),.128,.132,9);
    small.bar(walnut,pt(x,3.048,z+.778),pt(x,3.048,z+.804),.065,.073,9);
    small.bar(bronze,pt(x,3.048,z-.127),pt(x,3.048,z+.043),.243,.243,9);
    small.bead(0xac182e,...pt(x,3.3,z),.126,.066,.117,0,'metal',1);
  }
  for(let j=0;j<3;j++){
    small.box([ink,0x81472f,0x673e52][j],...pt(5.25,2.97+j*.295,3.59),1.68,.272,1.56,[0,yaw+j*.145,0,'YXZ']);
    small.box(cream,...pt(5.25,2.97+j*.295,3.59),1.64,.155,1.59,[0,yaw+j*.145,0,'YXZ']);
  }
  for(let s of [-1,1]){
    small.box(0x70322f,...pt(-1.68+s*.67,2.994,3.83),1.4,.19,1.744,[0,yaw,s*.19,'YXZ']);
    small.box(cream,...pt(-1.68+s*.67,3.075,3.83),1.332,.139,1.684,[0,yaw,s*.19,'YXZ']);
    for(let j=0;j<9;j++){
      const w=.46+.5*random();
      small.box(j?ink:0x9b262f,...pt(-1.68+s*.662,3.153,3.19+j*.139),w,.019,j?.025:.058,[0,yaw,s*.19,'YXZ']);
    }
  }
  box(small,0x991d3c,-1.68,3.046,4.053,.091,.042,1.45);
  small.bead(ink,...pt(-4.6,3.09,3.83),.42,.43,.42);
  small.cyl(bronze,...pt(-4.6,3.42,3.83),.29,.27,.14,7,0,'metal');
  small.bead(cream,...pt(-4.23,4.52,3.55),.26,.69,.097,[0,yaw,-.23,'YXZ']);
  small.bar(bronze,pt(-4.53,3.8,3.9),pt(-4.06,5.24,3.57),.03,.03,4,'metal');
  small.bar(cream,pt(-4.6,3.25,3.83),pt(-4.13,4.97,3.5),.03,.048);
 }
 group.userData.frontages=yards;
 const booths=main.finish();
 drape(booths,clothRows);
 for(const strip of canvas)strip.dispose();
 nearby(booths,camera,anim,648,1525);
 nearby(small.finish(),camera,anim,549,485);
 lights(group,light,time,.19,1160);
 pools(group,wash,.13);
}
