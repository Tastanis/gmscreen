// Quill-built instruments in model coordinates. The footlights, glass tiles
// and spark curtains use the same travelling wave so their strokes coincide.
import * as T from 'three';
import {night,nearby,tau} from './campus-craft.js';
import {rng} from './civic-plan.js';
const warm=0xdbb171,iron=0x382936,light=0xffefc9,stone=0x6f5561;
const beat=`
uniform float meterTime;
float measure(float y){
 float phase=y*.086+.258*meterTime;
 float l=fract(phase)-.5;
 return exp(-25.*l*l)+.42*exp(-75.*pow(abs(fract(phase*.5-.228)-.5),2.));
}`;

export function recital({g,w,f,lamps,time,anim,camera}){
 const geo=new T.PlaneGeometry(20.54,119.8);geo.rotateX(-Math.PI/2);
 const mat=new T.ShaderMaterial({uniforms:{meterTime:time,late:night},
   vertexShader:`varying vec2 plane;
   void main(){plane=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:beat+`
    varying vec2 plane;
    uniform float late;
    void main(){
     vec2 p=plane*vec2(5.,28.);
     vec2 tile=floor(p),f=fract(p)-.5;
     vec2 seam=(.5-abs(f))*vec2(1.15,1.);
     float e=min(seam.x,seam.y),u=min(.104,max(fwidth(e),.002));
     float wave=measure(tile.y+.24*abs(tile.x-2.));
     float parity=mod(tile.y+tile.x,2.);
     float trills=.5+.5*sin(tile.y*2.07+tile.x*1.352+2.13*meterTime);
     float bright=pow(max(0.,wave),1.4)*(.65+.48*trills);
     vec3 hue=mix(vec3(.31,.166,.76),vec3(1.,.531,.211),step(2.,tile.x));
     vec3 obsidian=vec3(.034,.018,.05)+vec3(.027,.016,.038)*parity;
     float border=1.-smoothstep(.027,.09+u,e);
     float glint=pow(.5+.5*sin(13.9*plane.x+3.7*plane.y+.776*sin(5.9*plane.y+meterTime*.78)),9.);
     vec3 tileColour=obsidian+hue*(.047+.069*trills+glint*.054+bright*.62);
     tileColour+=hue*border*(.048+bright*.7);
     float diamond=abs(f.x)+abs(f.y)*1.32;
     float star=max(abs(f.x),abs(f.y))+.092*min(abs(f.x),abs(f.y))*57.;
     tileColour+=vec3(.968,.811,.655)*bright*(.45*exp(-9.*diamond)+.85*exp(-5.*star));
     tileColour+=vec3(.43,.287,.149)*(1.-smoothstep(.002,.016+u,abs(diamond-.32)))*(.2+.51*bright);
     vec3 brass=vec3(.54,.298,.174)*(.24+.32*bright);
     tileColour=mix(brass,tileColour,smoothstep(.011,.019+u,e));
     tileColour*=smoothstep(.002,.017+u,e)*.85+.15;
     tileColour+=vec3(.912,.827,.85)*.25*glint*bright;
     tileColour*=1.-.27*late;
     gl_FragColor=vec4(tileColour,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`});
 const floor=new T.Mesh(geo,mat);floor.name='Meterworks • glass score';
 floor.position.set(0,4.819,-2.09);g.add(floor);
 w.box(iron,0,4.056,-2.09,20.88,1.486,120.28);
 for(let i=0;i<4;i++)w.box(i===0?warm:stone,0,4.565-.393*i,57.99+.869*i,20.81,.395,.898);
 for(const d of [-1,1]){
    w.box(warm,d*10.444,4.767,-2.09,.409,.327,120.13,0,'metal');
    w.box(d<0?0xffc1ff:0xffda9f,d*10.784,4.766,-2.09,.201,.239,119.97,0,'lamp');
    for(let i=0;i<14;i++){
       const z=-57.882+i*(119.8/14);
       w.box(0x825833,d*10.84,4.575,z,1.12,.736,1.62,0,'metal');
       w.bead(d<0?0xffaccf:0xffda8c,d*10.84,5.016,z,.355,.603,.355,0,'lamp');
       lamps.push([d*10.84,5.3,z,4.56,d<0?0xe08dff:0xffcc74,.74]);
    }
 }
 const root=new T.Group();g.add(root);
 const pts=[],movement=[],random=rng(767);
 for(const d of [-1,1])for(let j=0;j<228;j++){
   const z=random()*118-61.16;
   pts.push((10.73+random()*.46)*d,5.016,z);
   movement.push(random(),random(),random());
 }
 const sparks=new T.BufferGeometry();
 sparks.setAttribute('position',new T.Float32BufferAttribute(pts,3));
 sparks.setAttribute('seed',new T.Float32BufferAttribute(movement,3));
 sparks.computeBoundingSphere();sparks.boundingSphere.radius+=14;
 const dust=new T.Points(sparks,new T.ShaderMaterial({
   blending:T.AdditiveBlending,depthWrite:false,transparent:true,
   uniforms:{meterTime:time,px:{value:900}},
   vertexShader:beat+`
     attribute vec3 seed;uniform float px;varying vec3 v;
     void main(){
       float t=fract(seed.x+meterTime*(.63+seed.z*.4));
       float k=measure((57.81-position.z)*.23372);
       vec3 p=position;
       p.x+=sign(p.x)*t*(.4+2.25*seed.y);
       p.z+=sin(t*2.+seed.y*6.28)*t*1.53;
       p.y+=t*(1.41+seed.y*8.7)*(.18+k);
       vec4 eye=modelViewMatrix*vec4(p,1.);
       float size=px*projectionMatrix[1][1]*(.044+.098*k)/max(.1,-eye.z);
       gl_PointSize=clamp(size,1.,15.);
       gl_Position=projectionMatrix*eye;
       v=(p.x<0.?vec3(.73,.49,1.):vec3(1.,.66,.29))*k*(1.-t)*1.57*min(1.,size);
     }`,
   fragmentShader:`varying vec3 v;void main(){float a=length(2.*gl_PointCoord-1.);gl_FragColor=vec4(v*(1.-smoothstep(.13,1.,a)),1.);}`
 }));
 dust.name='Meterworks • footlights';dust.raycast=()=>{};
 dust.onBeforeRender=r=>{dust.material.uniforms.px.value=r.domElement.height};
 root.add(dust);
 nearby(root,camera,anim,78,392);
}

// Gold leaf alternates between the facets. A real relief catches illumination
// from either side of the street, with the letterboard kept completely clear.
function star(w,x,y,z,r){
 const border=i=>{
    const a=i*Math.PI/8;
    const m=i%2?.241:i%4?.668:1;
    return [r*sin(a)*m,r*cos(a)*m,0];
 };
 // The two alternating gold tones are batched separately.
 const face=(half)=>{
    const v=new T.BufferGeometry();
    const p=[];for(let i=half;i<16;i+=2)p.push(0,0,r*.317,...border(i+1),...border(i));
    v.setAttribute('position',new T.Float32BufferAttribute(p,3));v.computeVertexNormals();
    return v;
 };
 for(let i=0;i<2;i++)w.emit(face(i),i?0xb27339:0xffdfa1,[x,y,z],[1,1,1],0,'metal');
 w.bead(light,x,y,z+r*.293,.066*r,.066*r,.066*r,0,'lamp',1);
}
const {sin,cos}=Math;

export function press({w,f,lamps}){
 const center=27.21;
 w.cyl(0x3a2a35,0,center,20.755,4.268,4.268,.315,32,[Math.PI/2,0,0]);
 w.band(warm,0,center,20.962,4.005,.182,[0,0,0],'metal',32);
 w.band(0x936844,0,center,20.949,3.452,.083,[0,0,0],'metal',32);
 star(w,0,center,21.165,5.417);
 lamps.push([0,center,22.895,11,0xffbc51,2.7]);
 for(let i=0;i<16;i++){
    const a=tau*i/16+.195;
    f.bead(i%2?warm:light,3.719*sin(a),center+3.719*cos(a),21.112,.136,.136,.139,0,i%2?'metal':'lamp');
 }
 for(const d of [-1,1]){
    // Splayed quills trace the pediment but never overlap its letters.
    for(let i=0;i<3;i++){
      const root=[d*4.88,25.74-i*1.04,21.092];
      const end=[d*(11.31+3.72*i),29.012-2.77*i,21];
      w.bar(warm,root,end,.186,.062,6,'metal');
      for(let j=1;j<=9;j++){
        const a=j/10,v=root.map((n,i)=>n*(1-a)+end[i]*a);
        f.bar(0xe8cc93,v,[v[0]+d*.746,v[1]+.48+.584*sin(a*Math.PI),v[2]+.11],.126,.021,4,'metal');
      }
    }
    w.cyl(0x694533,21.95*d,13.742,21.74,.68,.39,3.21,6);
    w.cyl(0xffda8d,21.95*d,12.47,22.21,.429,.518,1.739,6,0,'lamp');
    lamps.push([d*21.95,12.47,22.84,8,0xffb760,1.42]);
 }
 // Gentle light below the paper's masthead.
 for(const x of [-18,-7,4,15]){
   w.bar(iron,[x,21.34,20.644],[x,22.041,24.184],.098,.139,5);
   w.box(0x715544,x,21.93,24.184,3.36,.31,.965,.0,'metal');
   f.box(light,x,21.75,24.129,3.02,.12,.691,0,'lamp');
   lamps.push([x,21.746,24.129,4.8,0xffdb94,.731]);
 }
}

export function passageDoor({w,f,lamps}){
 const curve=(r,d,t)=>[d*r*(1-t*t),8.864+1.088*r*t,10.535];
 // Pointed arch cut out of the old central window bay.
 function panel(r,z,c){
   const shape=new T.Shape();shape.moveTo(-r,2.026);
   shape.lineTo(-r,8.864);shape.quadraticCurveTo(-r,8.864+.544*r,0,8.864+1.088*r);
   shape.quadraticCurveTo(r,8.864+.544*r,r,8.864);shape.lineTo(r,2.026);shape.closePath();
   const geo=new T.ExtrudeGeometry(shape,{depth:.08,bevelEnabled:false,curveSegments:9});
   w.emit(geo,c,[0,0,z],[1,1,1],0);
 }
 panel(3.61,10.251,0x796354);panel(3.21,10.378,0x56362d);panel(2.875,10.472,0x342027);
 for(let j=-5;j<5;j++){
   const x=(j+.5)*.538,t=Math.sqrt(1-(Math.abs(x)+.26)/2.717);
   const top=8.864+t*2.963;
   w.box([0x713f29,0x593129,0x653429,0x72442f][(j+8)%4],x,1.038+top/2,10.586,.511,top-2.078,.083);
 }
 for(const d of [-1,1]){
   for(const [r,z,c,k] of [[3.63,10.515,0xd4b588,.24],[3.217,10.617,warm,.103],[2.83,10.62,0x9b724c,.1]]){
      w.cyl(c,r*d,5.44,z,k,k,6.864,8);
      for(let j=0;j<12;j++){
         const a=curve(r,d,j/12),b=curve(r,d,(j+1)/12);
         a[2]=b[2]=z;w.bar(c,a,b,k,k,7);
      }
   }
   for(const y of [2.82,7.79]){
      w.box(warm,1.835*d,y,10.69,1.67,.126,.092,0,'metal');
      f.box(0xb99567,.924*d,y,10.71,.39,.39,.09,[0,0,.785],'metal');
   }
   for(let k=0;k<2;k++){
      const x=d*(.72+1.27*k);
      w.box(0x936744,x,5.403,10.66,.067,3.967,.139);
      f.box(0x724130,x,5.4,10.673,.72,2.68,.064);
   }
   w.box(0xaf7f45,.101*d,5.655,10.686,.082,7.13,.077);
   w.bead(warm,.433*d,5.524,10.838,.221,.226,.271,0,'metal',1);
   const x=4.991*d;
   w.bar(0x815138,[x,7.1,14.77],[x,7.809,16.568],.089,.142,6,'metal');
   w.cyl(0x957247,x,7.976,16.47,.747,.152,.664,6,0,'metal');
   w.cyl(0xffcf7f,x,6.893,16.47,.49,.538,1.61,6,0,'lamp');
   w.cyl(0x422b2b,x,5.98,16.47,.583,.672,.233,6);
   for(let j=0;j<6;j++)f.cyl(0x694031,x+.52*cos(j*tau/6),6.895,16.47+.52*sin(j*tau/6),.041,.044,1.63,4);
   lamps.push([x,6.993,16.592,8.4,0xffc170,1.49]);
   w.cyl(0xaa7645,d*5.781,5.943,14.932,.169,.142,7.713,8,0,'metal');
   f.cyl(warm,d*5.782,10.008,14.932,.498,.284,.619,8,0,'metal');
 }
 w.band(warm,0,9.35,10.78,.946,.084,[0,0,0],'metal');
 star(w,0,9.345,10.769,.877);
 for(let j=0;j<4;j++)w.box(j%2?0xbda37c:0xe1cead,0,2.067+j*.047,13.778-j*.921,7.4,.091,.917);
}
