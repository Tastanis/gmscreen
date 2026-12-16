import * as T from 'three';
import { Relief } from './relief.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const pi=Math.PI,sin=Math.sin,cos=Math.cos;
const alabaster=0xeee8d5, pale=0xc6d3c4, gold=0xd3a655, jade=0x176661, ink=0x12374a, copper=0x985330;
const moss=0x50716c, dark=0x0c2b39;

function steps(g){
  const marble=new Relief(g,'Arithmodrome marble','marble',{roughness:.47});
  const inlay=new Relief(g,'Tessellated brass and jade','',{roughness:.33,metalness:.39});
  // The six raised fountains occupy the corners. Retain a broad flat
  // approach to the pool on each side of the original hexagon.
  for(const [c,r,y,h] of [[moss,47.75,-2.32,6.26],[alabaster,47.87,.95,1.16],[jade,46.8,1.77,.72],[pale,46.1,2.68,1.24],[ink,43.67,3.34,.52]]){
    marble.drum(c,0,y,0,r,h,6,0,pi/6);
  }
  const at=(a,r,y)=>[cos(a)*r,y,sin(a)*r];
  for(let i=0;i<6;i++){
    const a=pi*i/3,x=cos(a)*39.5,z=sin(a)*39.5;
    for (const [rr,h,c,b] of [[46.03,2.26,gold,.27],[45.48,3.3,gold,.26],[42.69,3.69,gold,.34],[40.83,3.69,jade,.79],[38.71,3.68,gold,.32]]){
      inlay.rod(c,at(a,rr,h),at(a+pi/3,rr,h),b);
    }
    for(const [rr,h,c] of [[27,3.77,moss],[24.6,3.8,gold],[18,3.78,alabaster],[13,3.83,gold]]){
      inlay.rod(c,at(a,rr,h),at(a+2*pi/3,rr,h),.38);
    }
    for(let j=0;j<8;j++){
      const b=a+pi/6,t=(j-3.5)*4.17;
      const cx=34.9*cos(b)-t*sin(b),cz=34.9*sin(b)+t*cos(b);
      inlay.block(j%2?alabaster:jade,cx,3.72,cz,1.9,.24,1.9,0,-b+.785);
    }
    for(const [col,y,r,h,n] of [[dark,3.67,6.61,.79,8],[gold,4.3,6.29,.61,8],[alabaster,5.45,5.67,1.83,8],
      [moss,6.6,4.97,.69,8],[ink,7.43,4.12,1.29,8],[gold,8.27,4.76,.46,8],[pale,8.69,4.28,.54,8],[ink,9.02,3.87,.29,16]]){
      (col===gold||col===ink?inlay:marble).drum(col,x,y,z,r,h,n,0,-a+pi/8);
    }
    for(let j=0;j<4;j++){
      const b=a+pi*.5*j;
      inlay.block(copper,x+cos(b)*5.27,5.51,z+sin(b)*5.27,.46,1.91,1.45,0,-b);
      inlay.gem(gold,x+cos(b)*5.63,5.57,z+sin(b)*5.63,.56,.87,.58);
    }
    inlay.ring(gold,x,9.15,z,2.81,.31,'y',14);
    // Alternating pairs of cube basins along the six sides.
    if(i%2===0){
      const b=a+pi/6,px=cos(b)*31.1,pz=sin(b)*31.1;
      marble.block(pale,px,4.52,pz,6,1.7,6,0,-b+pi/4);
      inlay.block(gold,px,5.56,pz,5.46,.57,5.46,0,-b+pi/4);
      inlay.block(ink,px,6,pz,4.87,.6,4.87,0,-b+pi/4);
    }
  }
  for(const [r,c] of [[5,jade],[9,gold],[27.5,gold],[28.74,alabaster]])inlay.ring(c,0,3.79,0,r,.36,'y',48);
  marble.mount();inlay.mount();
}

// One shader for the falling arcs, solid columns and unsupported water
// cubes. Edge highlights follow the true outside edges, never the diagonals
// where Three.js triangulates a square face.
function liquid(kind){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:kind===1,uniforms:{time:{value:0},kind:{value:kind}},
    vertexShader:`
      varying vec3 loc,n,v;
      varying vec2 st;
      uniform float time;
      void main(){
        loc=position;n=normal;st=uv;
        vec4 p=vec4(position,1.);
        #ifdef USE_INSTANCING
          vec2 uv0=uv*2.-1.;
          float ripple=(1.-uv0.x*uv0.x)*(1.-uv0.y*uv0.y);
          float swell=sin(time*1.61+dot(position,vec3(3.5,4.3,5.11)));
          p.xyz+=normal*ripple*(.033+.016*swell);
          n=mat3(instanceMatrix)*normalize(n+.044*ripple*cos(time*1.61+position.yzx*5.4));
          p=instanceMatrix*p;
        #endif
        vec4 eye=modelViewMatrix*p;
        v=-eye.xyz;n=normalMatrix*n;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 loc,n,v;
      varying vec2 st;
      uniform float time,kind;
      void main(){
        float t=time;
        vec3 norm=normalize(n);
        float f=pow(max(0.,1.-abs(dot(normalize(v),norm))),2.45);
        vec2 p=vec2(loc.x,-loc.y)/4.;
        if(kind>1.5)p=vec2(st.x*23.-t*2.8,st.y*6.283);
        else if(kind>.5)p=vec2(loc.x*9.+loc.z*4.,loc.y*9.+loc.z*6.);
        float a=sin(p.x+.63*sin(p.y*1.23+t*.6)+t*.35);
        float b=cos(p.y*.91+.68*cos(p.x*.83-t*.49)+.58*a+t*.41);
        float c=sin(p.x*1.76+.812*p.y+1.09*b+t*.43);
        float strand=abs(.48*a+.35*b+.17*c);
        float detail=1.-smoothstep(.15,.9,fwidth(strand));
        float line=pow(max(0.,1.-strand),13.)*detail;
        float light=.5+.5*dot(norm,normalize(vec3(-.66,.76,.24)));
        float d=.5+.21*a+.19*b+.09*c;
        vec3 col=mix(vec3(.002,.049,.124),vec3(.023,.538,.49),light*.67+.24*d+.09);
        float alpha=.79;
        if (kind<.5) {
          col=vec3(.008,.214,.286)+vec3(.017,.111,.131)*d;
          alpha=.48;
          for(int i=0;i<3;i++){
            float angle=2.094395*float(i)+.523599;
            float r=distance(vec2(loc.x,-loc.y),vec2(cos(angle),sin(angle))*30.);
            line+=.41*exp(-.23*r)*pow(.5+.5*cos(3.19*r-t*4.2+.5*a),6.);
          }
        }else if(kind<1.5){
          vec2 h=min(st,1.-st);
          float l=min(h.x,h.y);
          float edge=1.-smoothstep(.003,.014+min(.017,fwidth(l)),l);
          float band=exp(-l*16.);
          col=mix(vec3(.005,.022,.088),vec3(.011,.286,.318),light*.69+.24*d+.02);
          col+=vec3(.009,.049,.088)*smoothstep(-.7,.9,loc.y+.26*c);
          col+=vec3(.039,.078,.105)*pow(d,3.);
          line*=.46+.51*d;
          col+=vec3(.069,.366,.378)*band+vec3(.31,.71,.82)*edge;
          alpha=.896+.092*edge;
        }else{
          float jet=pow(.5+.5*cos(st.y*25.1327+sin(st.x*14.-t*2.)),6.);
          col+=vec3(.052,.205,.248)*jet;
          alpha=.85;
        }
        col+=vec3(.09,.314,.425)*f+vec3(.151,.447,.49)*line;
        gl_FragColor=vec4(col,alpha);
      }`
  });
}

export function arithmodrome(g,anim) {
  steps(g);
  const streams=[];
  for(let i=0;i<6;i++) {
    const a=i*pi/3,x=cos(a)*39.5,z=sin(a)*39.5;
    const start=new T.Vector3(x,9.16,z);
    const apex=new T.Vector3(x,i%2?43:31,z);
    streams.push(new T.TubeGeometry(new T.LineCurve3(start,apex),3,2.07,12,false));
    if(i%2===0){
      const b=a+pi/6;
      const p=(r,y)=>new T.Vector3(r*cos(b),y,r*sin(b));
      const fall=new T.CubicBezierCurve3(p(2,33),p(10,36),p(31.1,27),p(31.1,5.83));
      streams.push(new T.TubeGeometry(fall,24,1.11,8,false));
      const second=new T.CubicBezierCurve3(p(1,25),p(16,24),p(19,21),p(19,4));
      streams.push(new T.TubeGeometry(second,18,.51,6,false));
    }
  }
  const arc=new T.Mesh(mergeGeometries(streams),liquid(2));
  const basin=new T.Mesh(new T.CircleGeometry(39.78,6),liquid(0));
  basin.rotation.x=-pi/2;basin.position.y=4.02;
  const cubes=new T.InstancedMesh(new T.BoxGeometry(2,2,2,7,7,7),liquid(1),7);
  const top=new T.InstancedMesh(new T.BoxGeometry(2,2,2),liquid(1),6);
  const temp=new T.Object3D();
  for (const [o,layer,name] of [[basin,1,'Inlaid fountain floor'],[arc,2,'Curved water jets'],[cubes,3,'Cubes of water'],[top,4,'Column fountains']]){
    o.renderOrder=layer;o.userData.noShadow=o.userData.keepSep=true;o.name=name;g.add(o);
  }
  function arrange(t){
    for(const o of [arc,basin,cubes,top])o.material.uniforms.time.value=t;
    temp.position.set(0,36+sin(t*.79)*1.26,0);temp.rotation.set(.61,t*.248,.62,'YXZ');
    temp.scale.setScalar(15.52);temp.updateMatrix();cubes.setMatrixAt(0,temp.matrix);
    for(let i=0;i<6;i++) {
      const a=i*pi/3,b=a-.312*t;
      temp.position.set(cos(b)*31.05,(i%2?56:24)+sin(.97*t+i)*1.64,sin(b)*31.05);
      temp.rotation.set(i+.28*t,.47*t,.56*i-.34*t);
      temp.scale.setScalar(i%2?3.89:2.66);temp.updateMatrix();cubes.setMatrixAt(i+1,temp.matrix);
      temp.position.set(cos(a)*39.5,(i%2?43:31)+sin(t*1.2+i)*.73,sin(a)*39.5);
      temp.rotation.set(.2,t*.37,.27);
      temp.scale.setScalar(2.81);temp.updateMatrix();top.setMatrixAt(i,temp.matrix);
    }
    top.instanceMatrix.needsUpdate=cubes.instanceMatrix.needsUpdate=true;
  }
  arrange(0);anim.push(arrange);
  for(const o of [cubes,top])o.boundingSphere=new T.Sphere(new T.Vector3(0,33,0),53);
}
