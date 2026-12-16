import * as T from 'three';
import { Relief } from './relief.js';
const pi=Math.PI, sin=Math.sin, cos=Math.cos, sides=[-1,1];
const cedar=0x733f28, larch=0xa0653e, walnut=0x3b2220, teal=0x215157, blue=0x213844, gilt=0xf1b955, copper=0xb36033;
const ice=0xeaf6ff,glaze=0xb7d1df,white=0xf8f8fc, mortar=0x716666;
const boulder=new T.DodecahedronGeometry(1,0);
const orb=new T.SphereGeometry(1,7,5);

// +Z is the facade. All parts, including the paths of steam and the
// lanterns, are measured from the same mountainside foundation.
export function hotSprings(root,slope,anim,flow) {
  const group=new T.Group();
  group.rotation.y=slope.ry-pi*.5;root.add(group);
  const base=new Relief(group,'Bathhouse ashlar','masonry',{roughness:.86});
  const wood=new Relief(group,'Cedar lodge and railings');
  const snow=new Relief(group,'Drifting snow and softened roof edges','rock',{roughness:.72});
  const rock=new Relief(group,'Glacial stone','rock');
  const light=new Relief(group,'Lamplight in frosted glass','',{emissive:0xff9430,emissiveIntensity:.54,roughness:.38},false);
  const left=0x936f55, ochre=0xdaa475;
  base.block(mortar,0,0,-34,43,4.8,29);
  base.block(0xac9486,0,7.55,-34,41.7,10.72,27.6);
  base.block(0x695a54,0,2.4,-34,42.3,.84,28.26);
  for(let i=0;i<10;i++)
    wood.block([cedar,0x623723,0x85432b][i%3],0,13.45+i*1.06,-34,38.55,1.015,26.12);
  wood.block(walnut,0,18.4,-34,38.24,11.6,25.77);
  wood.block(walnut,0,12.72,-33.03,43,.99,32.4);
  wood.block(copper,0,13.14,-33.03,43.35,.34,32.6);
  const wall=new T.Shape();
  wall.moveTo(-19.24,0);wall.lineTo(19.24,0);wall.lineTo(0,10.62);wall.closePath();
  const triangle=new T.ExtrudeGeometry(wall,{depth:26.07,bevelEnabled:false});
  wood.put(triangle,cedar,0,23.6,-47.03);
  for(let x=-16;x<=16;x+=2) {
    const h=10.62-Math.abs(x)*.552;
    wood.block(x%4?0x904d2f:0x814129,x,23.6+h*.49,-20.83,1.89,h,.29);
  }
  for(const side of sides) {
    // A continuous pitched roof with the end grain and flashing exposed
    // under a thin layer of snow. Small icicles collect at the eaves.
    const a=-side*Math.atan(.55);
    for(const [c,y,sideShift,ht,d,w] of [[walnut,27.9,0,1.8,32,25.55],[teal,28.85,.04,.49,32.46,25.85],[ice,29.69,.22,1.37,32.12,25.32]]){
      (c===ice?snow:wood).block(c,side*(11.21+sideShift),y,-33.72,w,ht,d,0,0,a);
    }
    wood.block(gilt,side*11.2,28.42,-17.39,25.4,.35,.47,0,0,a);
    for(let j=0;j<14;j++){
      const zz=-48.9+j*2.26;
      snow.put(boulder,j%2?white:ice,side*22.37,23.51+.18*sin(j),zz,1.19,.74+.35*cos(j*3.3),2.29,0,j*.36);
      if(j%3!==1){
        const length=.68+((j*13)%7)*.37;
        snow.put(new T.CylinderGeometry(.22,.012,length,5),glaze,side*22.63,22.98-length*.5,zz);
      }
    }
    for(const z of [-17.75,-29,-41])wood.rod(walnut,[side*19.4,19.67,z],[side*22.18,21.96,z],.47,5);
    wood.rod(walnut,[side*18.57,23.52,-20.12],[0,33.8,-20.12],.59,5);
    wood.rod(ochre,[side*14,23.46,-20.31],[side*6.88,29.34,-20.31],.26,5);
    for(const x of [6.37,13.6,19.2])wood.block(walnut,side*x,18.76,-20.56,.73,10.83,.92);
  }
  wood.block(cedar,0,35.73,-33.74,1.78,.85,33.07);
  snow.block(white,0,36.21,-33.74,1.89,.54,32.83);
  wood.block(walnut,0,23.49,-20.3,38.8,1.08,1.22);
  wood.block(teal,0,22.84,-20.2,39.09,.47,1.4);
  wood.drum(walnut,0,27.94,-20.32,3.94,1,16,pi/2);
  wood.drum(gilt,0,27.94,-19.75,3.45,.21,16,pi/2);
  wood.drum(teal,0,27.94,-19.57,3.04,.28,16,pi/2);
  wood.put(new T.TorusGeometry(1.79,.195,5,14,pi),gilt,0,27.61,-19.24,1,.73,1,0,0,pi);
  wood.block(gilt,0,27.61,-19.24,4.12,.28,.37);
  for(const x of [-.85,0,.85]) {
    light.rod(gilt,[x-.21,27.97,-19.31],[x+.22,28.89,-19.31],.103);
    light.rod(gilt,[x+.22,28.89,-19.31],[x-.1,29.68,-19.31],.103);
  }
  function pane(x,y,z,w,h,turn=0) {
    const px=cos(turn),pz=-sin(turn);
    const box=(batch,c,u,v,t,a,b,d)=>batch.block(c,x+u*px-t*pz,y+v,z+u*pz+t*px,a,b,d,0,turn);
    box(wood,walnut,0,0,.11,w+.76,h+.78,.57);
    box(light,0xffbf72,0,0,.441,w,h,.135);
    box(wood,walnut,0,0,.579,.28,h,.21);
    box(wood,walnut,0,h*.15,.587,w,.31,.22);
    box(wood,teal,0,-h*.5-.33,.39,w+1.28,.51,1.04);
    box(wood,walnut,0,h*.29,.563,w,.18,.21);
    box(wood,copper,0,h*.5+.32,.38,w+1,.37,.76);
  }
  for(const d of sides) {
    for(const x of [8.7,16.46])pane(x*d,7.09,-20.21,4.22,5.16);
    for(const x of [3.22,10,16.26])pane(x*d,18.12,-20.94,3.69,5.6);
    for(const z of [-25,-32,-39]){
      pane(d*20.87,7.48,z,4,4.63,d*pi*.5);
      pane(d*19.31,18.34,z,4.62,5.25,d*pi*.5);
    }
    for(const x of [5.15,12.79,20.04]){
      wood.block(cedar,x*d,7.16,-17.34,.93,10.4,.94);
      wood.block(walnut,x*d,10.89,-17.34,1.72,.96,1.72);
      base.block(0xb29074,x*d,3.13,-17.34,1.71,2.67,1.79);
      wood.rod(walnut,[x*d,9.3,-17.32],[x*d-2.67*d,12.25,-17.32],.39);
    }
  }
  for(let j=0;j<=30;j++)
    wood.block(j%5?cedar:teal,(j-15)*1.35,14.59,-17.09,j%5?.28:.66,j%5?2.67:3.57,.51);
  for(const h of [13.82,16])wood.block(walnut,0,h,-17.09,41.5,.37,.72);
  wood.block(gilt,0,16.23,-17.09,41.58,.14,.81);
  wood.block(walnut,0,6.34,-19.87,7.85,8.87,.9);
  for(let j=0;j<8;j++)wood.block(j%2?left:larch,(j-3.5)*.795,6.3,-19.28,.75,7.73,.25);
  for(const d of sides){
    wood.block(blue,d*1.62,7.98,-19.01,2.82,3.23,.31);
    light.block(0xffc471,d*1.62,8,-18.81,2.17,2.54,.13);
    wood.block(blue,d*1.64,7.97,-18.67,.22,2.59,.21);
    wood.put(orb,gilt,d*.62,5.76,-18.77,.28,.28,.38);
  }
  wood.block(walnut,0,6.34,-18.89,.27,8.52,.28);
  base.block(0xb99680,0,2.24,-18.42,8.52,.39,1.83);
  base.block(0x76635b,-12.7,31.02,-39.59,4.51,14.61,5);
  for(const y of [34.72,37.66])base.block(0xb19b87,-12.7,y,-39.59,5.19,.9,5.54);
  snow.block(ice,-12.7,38.4,-39.59,5.46,.64,5.73);
  wood.drum(copper,-12.7,39.24,-39.59,1.56,1.6,8);
  wood.drum(walnut,-12.7,40.1,-39.59,1.23,.24,8);


  // Timber landing crosses the uneven terrace and fans out around the pool.
  base.block(0x51454a,0,-.3,-17.42,41.01,4.02,5.93);
  for(let j=0;j<10;j++){
    const height=j<7?2.06:2.06-.34*(j-6);
    const z=-19.88+.79*j,w=j<7?41.7:41-(j-7)*1.27;
    if(j>=7)base.block(0x594d4c,0,height-1.76,z,w-.19,2.86,.82);
    wood.block(j%2?0x905139:0x81482f,0,height-.216,z,w,.43,.754);
  }
  for(const side of sides){
    base.block(0x54494b,side*8,-.52,-10,15.79,2,5.86);
    for(let j=0;j<6;j++){
      wood.block(j%2?larch:cedar,side*8,.6,-12.02+.93*j,15.98,.58,.873);
    }
    const x=side*18.78,z=-7.7;
    base.block(mortar,x,.15,z,2.87,3.46,2.87);
    wood.block(walnut,x,4.79,z,.87,7.19,.87);
    for(const h of [7.22,10.64])wood.drum(copper,x,h,z,1.73,.48,8);
    light.drum(0xffb35b,x,8.92,z,1.31,3.16,8);
    wood.put(new T.ConeGeometry(2.31,1.65,8),teal,x,11.69,z);
    snow.put(new T.ConeGeometry(1.76,1.4,8),ice,x,12.23,z);
    for(const dx of [-.97,.97])for(const dz of [-.97,.97])
      wood.block(walnut,x+dx,8.91,z+dz,.21,3.27,.21);
    slope.lamp(-z,x,8.98,{size:7,drift:.13,speed:.48});
    for (const z of [-26,-37,-44]){
      wood.rod(walnut,[side*20.93,10.33,z],[side*21.49,12.21,z],.24);
    }
    // The bench and its pair of legs sit against the wall under the eaves.
    wood.block(larch,side*13.1,3.59,-18.75,7.44,.53,1.86);
    for(const dx of [-2.57,2.57])wood.block(walnut,side*13.1+dx,2.83,-18.75,.6,1.57,1.41);
  }
  rock.drum(0x554f4d,0,.39,10,17.16,3.11,36);
  rock.drum(0x416364,0,2.05,10,16.72,1.02,36);
  const colors=[0x6d757c,0x505362,0x6c6260,0x837676,0x575664];
  for(let j=0;j<31;j++){
    const a=j*pi*2/31,x=cos(a)*16.61,z=10+sin(a)*16.61;
    const rw=2.4+.68*sin(j*3.7),rh=1.89+.54*cos(j*1.46),rd=3.11+.33*sin(3.6*j);
    rock.put(boulder,colors[j%5],x,1.8,z,rw,rh,rd,.07,-a,.22);
    if(j%3 && j<29 && j!==23) snow.put(boulder,ice,x+cos(a)*.58,1.66+.9*rh,z+sin(a)*.58,rw*.7,.49,rd*.71,.07,-a,.19);
    if(j%2===0){
      const r=19+1.31*cos(j);
      rock.put(boulder,colors[(j+3)%5],cos(a)*r,.81,10+sin(a)*r,1.4,1.63,.98,0,a);
    }
  }
  // A short wooden spillway brings the spring down from a rock vent.
  for(const [x,h,z,d] of [[-15,4.15,2.47,3.8],[-17,5.15,5.09,3.11],[-14,2.88,.6,3],[-19,2.36,1.56,2.2]]){
    rock.put(boulder,0x58606b,x,h*.62,z,d,h,d,0,.6);
    snow.put(boulder,ice,x,h*1.51,z,d*.77,h*.19,d*.8,0,.6);
  }
  wood.block(cedar,-13.41,6.68,4.71,7.31,.62,3.58);
  for(const dz of [-1.81,1.81])wood.block(walnut,-13.41,7.27,4.71+dz,7.29,1.38,.39);
  wood.block(teal,-13.24,7.07,4.71,7.14,.24,3.32);
  const fall=new T.Mesh(new T.PlaneGeometry(3.27,5.14),flow('#4194a6','#f4fffb',0,.85,-.49));
  fall.position.set(-9.29,4.89,4.71);fall.rotation.order='YXZ';fall.rotation.y=pi/2;fall.rotation.x=-.22;
  fall.userData.noShadow=true;fall.renderOrder=2;group.add(fall);
  const pool=new T.Mesh(new T.CircleGeometry(15.84,44),new T.ShaderMaterial({
    uniforms:{time:{value:0}},vertexShader:`
      varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,fragmentShader:`
      uniform float time;varying vec2 p;
      void main(){
        float r=length(p),w=length(p-vec2(-8.79,5.31));
        float t=time*.91;
        float a=sin(p.y*.88+sin(p.x*.8-t*.57)*.93+t);
        float b=cos(p.x*1.52+.37*p.y+a*.87-.81*t);
        float c=cos(p.y*1.1+sin(p.x-p.y*.58+t*.27)+t*.63);
        float caustic=pow(max(0.,1.-abs(a*.46+b*.28+c*.19)),15.);
        float fall=pow(.5+.5*sin(3.33*w-5.37*t+a*.71),4.)*exp(-w*.24);
        float h=1.-smoothstep(12.34,15.77,r+a*.34);
        vec3 col=mix(vec3(.022,.174,.193),vec3(.087,.517,.557),h);
        col+=vec3(.28,.41,.43)*(.41*caustic+.14*b+.23*c);
        col+=vec3(.69,.96,.97)*(fall+.73*exp(-w*.56));
        col+=vec3(.37,.16,.061)*smoothstep(5.,16.,p.y+a+.7*b);
        gl_FragColor=vec4(col,1.);
      }`
  }));
  pool.name='Mineral spring';pool.rotation.x=-pi/2;pool.position.set(0,2.71,10);pool.userData.noShadow=true;group.add(pool);
  anim.push(t=>{pool.material.uniforms.time.value=t;});
  for(const batch of [wood,snow,base,light,rock])batch.mount();
}
