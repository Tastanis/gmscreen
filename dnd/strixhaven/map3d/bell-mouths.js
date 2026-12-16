import * as T from 'three';
import { Relief } from './relief.js';
const pi=Math.PI, sin=Math.sin,cos=Math.cos;
const patina=0x347069,bronze=0x975334,edge=0xeea357,brass=0xffcb7f,shadow=0x332232;
const stone=[0x594c57,0x564858,0x746271,0x423846,0x493e50,0x5b4c53];
const turn=new T.Quaternion(),ang=new T.Euler();

// Local +Z points out into the river, +Y follows the vertical. Use the
// same terrain normals and mouth centres as the original channel cuts.
export function bellCasings(g,bells,points,cen,anim) {
  const rock=new Relief(g,'Keyed river basalt','rock',{roughness:.9});
  const metal=new Relief(g,'Cast copper and verdigris','',{metalness:.44,roughness:.41});
  const v=[],uv=[],phase=[],index=[];
  const round=(r,t)=>new T.TorusGeometry(r,t,5,26,pi);
  const arches=[round(22.46,.61),round(17.78,.39),round(20.08,.47),round(16.72,.46)];
  const cutStone=new T.DodecahedronGeometry(1,0);
  bells.forEach(({ux,uz},i)=>{
    const x=points[i][0]-cen[0],z=points[i][1]-cen[1],yaw=Math.atan2(ux,uz);
    const pt=(a,h,d)=>[x+a*uz+ux*d,h,z-a*ux+uz*d];
    const rot=a=>turn.setFromEuler(ang.set(0,yaw,a,'YXZ'));
    const span=(a,R,d)=>pt(cos(a)*R,sin(a)*R,d);
    const sector=span;
    // Fitted stones bed the resonators into the banks. Copper straps
    // climb over the top and taper into the rock behind the casting.
    for(let j=0;j<=14;j++){
      const a=pi*j/14,w=4.47+(j*3+i)%5*.58;
      const h=7.5+(j*7+i)%4;
      const q=rot(a);
      rock.block(stone[(i+5*j)%6],...sector(a,25.5,-4.5),h,5.53,11.9+(j%3)*.59,q);
      rock.put(cutStone,stone[(i+3*j+2)%6],...sector(a,25.8,-13.6),w+1.8,w*.87,10+j%3,q);
      if(j%2===1){
        metal.block(0x462d25,...sector(a,22.13,.6),9.83,3.54,5.2,q);
        metal.block(j%4===1?bronze:patina,...sector(a,22.17,3.6),9.56,2.91,1.91,q);
        metal.block(edge,...sector(a,20,4.38),5.34,3.19,1.24,q);
        for(const R of [18.36,21.65,25.58])
          metal.rod(R<24?shadow:brass,span(a,R,R<24?4.89:4.41),span(a,R,R<24?5.39:4.97),.61,6);
        metal.rod(bronze,span(a,26.8,1.45),span(a,31.05,-14.8),.82);
      }
      else {
        metal.gem(brass,...sector(a,20,4.4),.69,.83,.77,yaw);
        if(j!==0&&j!==14)metal.block(patina,...sector(a,25.74,2.11),3.7,1.19,1.06,q);
      }
    }
    for(const side of [-1,1]){
      rock.block(0x473e49,...pt(side*23.1,1.31,.82),10,9.85,9,rot(0));
      rock.block(0x796772,...pt(side*23.1,5.99,.88),10.6,1.18,9.22,rot(0));
      rock.put(cutStone,0x615061,...pt(side*27.77,2.19,3.31),4.39,4.16,6.24,rot(1));
      metal.block(bronze,...pt(side*21,3.91,5.44),2.65,5.97,.62,rot(0));
      metal.rod(brass,pt(side*21,4.68,5.63),pt(side*21,4.68,6.05),.67,6);
    }
    for(const [key,c,d] of [[0,bronze,2.98],[1,edge,3.52],[2,brass,4.19],[3,patina,-2.66]])
      metal.put(arches[key],c,...pt(0,0,d),1,1,1,0,yaw);
    // The inlet marker is also the highest clamp.
    for(const [r,c,d] of [[3.28,shadow,4.9],[2.84,edge,5.72],[2.35,patina,6.36]]) {
      const a=pt(0,24.97,d-.42),b=pt(0,24.97,d+.42);metal.rod(c,a,b,r,10);
    }
    metal.gem(0x7af5d3,...pt(0,25,6.84),1.16,1.76,.94,yaw);
    // A single indexed strip for both pressure crests and the foamy inlet.
    const first=v.length/3;
    for(const [a,d] of [[-27,-32],[-27,38],[27,-32],[27,38]]) {
      v.push(...pt(a,.19,d));uv.push(a,d);phase.push(i*1.31);
    }
    index.push(first,first+1,first+2,first+2,first+1,first+3);
  });
  rock.mount();metal.mount();
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(v,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('phase',new T.Float32BufferAttribute(phase,1));
  geo.setIndex(index);
  const wash=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{time:{value:0}},
    vertexShader:`
    attribute float phase;
    varying vec3 p;
    void main(){
      p=vec3(uv,phase);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`
    uniform float time;
    varying vec3 p;
    void main(){
      float t=time+p.z;
      float x=p.x, y=p.y, w=clamp(16.+y*.266,6.,21.);
      float r=length(vec2(x*1.36,y+20.));
      float a=sin(t*1.37+r*.52+.28*x);
      float b=cos(.78*x+.44*y+t*1.45+.62*a);
      float c=sin(.52*x-1.17*y-4.3*t+b*.51);
      float d=.56*a+.27*b+.17*c;
      float side=abs(x)/w;
      float outer=length(vec2(x*.97,y*.74));
      float fade=(1.-smoothstep(.55,1.,side+d*.09))*(1.-smoothstep(3.5,26.,outer+3.8*d))*smoothstep(-31.,-19.,y);
      float push=.5+.5*cos(.134*r+t*1.63);
      float inrush=pow(.5+.5*cos(.90*r+4.35*t+1.28*d),14.)*(.43+.39*b);
      float wash=smoothstep(.575,.99,.179*push+.19*inrush+.71*side+.28*d);
      float ring=pow(.5+.5*cos(.53*r-t*3.26+.39*d),14.)*(.58+.29*c);
      float f=wash*.45+.39*inrush+.29*ring*push;
      vec3 tint=mix(vec3(.006,.078,.133),vec3(.028,.304,.346),push*.7+.24);
      tint+=vec3(.022,.24,.27)*(1.-smoothstep(-19.,7.,y));
      gl_FragColor=vec4(tint+vec3(.91,1.,1.)*f,fade*min(.96,.28+.24*push+.7*f));
    }`
  }));
  wash.renderOrder=3;
  wash.userData.noShadow=wash.userData.keepSep=true;
  wash.name='Resonating inlets';g.add(wash);
  anim.push(t=>{wash.material.uniforms.time.value=t;});
}
