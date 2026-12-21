import * as T from 'three';
import {Carving,pi,cos,sin} from './deep-relief.js';

// Shared sculpt for the pupils and master. The unbound end of the gown
// thins into drifting ribbons before reaching the floor.
export function schoolGhosts(clock) {
  const g=new T.Group(),kit=new Carving(g,'75 • vestiges');
  const face=new T.SphereGeometry(1,10,8);
  const form=(r,y,z,u,v,w,c=0xb8dae0)=>kit.put(face,c,r,y,z,u,v,w);
  const gown=new T.LatheGeometry([[.12,0],[.63,1.22],[1.31,2.91],[.98,4.55],[1.17,5.72],[1.48,6.28],[1.21,6.63],[.84,6.97],[.36,6.89]].map(w=>new T.Vector2(...w)),16);
  kit.put(gown,0x8cbbc9,0,0,0,1,1,.79);
  for(let k=0;k<8;k++){
    const a=pi*k*.25;
    kit.rod(0x8baabb,[cos(a)*.52,.1+k%3*.46,sin(a)*.69],[cos(a)*1.14,3.56,sin(a)*.9],.13,5);
  }
  form(0,7.91,-.26,1.04,1.36,1.05,0x7e91aa);
  form(0,7.85,.46,.83,.99,.67,0x89b1c0);
  kit.gem(0xb8e1e7,0,7.79,1.09,.17,.18,.16);
  for(const s of [-1,1]){
    form(s*.335,8.02,1.085,.145,.089,.079,0xffffff);
    kit.rod(0x6d88a1,[s*.73,8.53,.34],[s*.9,6.74,.65],.28,6);
    kit.rod(0x8aabba,[s*1.21,6.22,0],[s*1.58,4.92,.06],.51,8);
    kit.rod(0xa0c1d5,[s*1.58,4.92,.06],[s*.96,5.32,1.15],.4,7);
    form(s*.84,5.38,1.31,.33,.32,.4);
    kit.rod(0xd4e9ef,[s*.96,6.65,.64],[0,5.93,1.04],.11,5);
    kit.block(0x9fb6bc,s*.47,5.47,1.31,.96,.17,1.1,.41,0,.22*s);
  }
  kit.gem(0xe3f2fa,0,5.87,1.08,.215,.39,.19);
  const sculpt=kit.mount(),geo=sculpt.geometry;
  sculpt.material.dispose();
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,vertexColors:true,fog:false,
    blending:T.AdditiveBlending,uniforms:{uTime:clock},
    vertexShader:`
      uniform float uTime;
      varying vec3 vN,vV,tint;
      varying float h;
      void main(){
        vec3 p=position;
        float lo=1.-smoothstep(.15,6.7,p.y);
        float t=uTime+modelMatrix[3].x*.4;
        p.x+=sin(t*1.3+p.y*.66)*lo*.83;
        p.z+=cos(t*1.2+p.y*.72)*lo*.59;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);
        h=p.y/9.;tint=color;
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader:`
      uniform float uTime;
      varying vec3 vN,vV,tint;
      varying float h;
      void main(){
        float rim=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.73);
        float a=(.15+.42*rim)*smoothstep(.02,.39,h)*(.91+.09*sin(uTime*1.3+18.*h));
        vec3 c=mix(vec3(.48,.77,.99),vec3(.86,.97,1.),rim);
        gl_FragColor=vec4(c*tint,a);
      }
    `
  });
  return {geo,material};
}
