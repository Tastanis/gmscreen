import { T, TAU, PI, sin, cos, polar, Relief, group, detail, mount, glass, beam, spike, cloth } from './prismari-craft.js';
import { arch } from './prismari-masonry.js';

// All dimensions are local to the moving island. Roof profile and pole
// placement share one apex. The sails fly together in the summit wind.
function pennants(group,ctx,masts){
  const p=[],f=[],idx=[];
  for(const [x,y,z] of masts){
    const base=p.length/3,N=7;
    for(let n=0;n<=N;n++){
      const u=n/N;
      for(let side of [-1,1]){
        p.push(x+u*7.1,y+side*(1.46-u*u*1.4),z);
        f.push(u,side,x*.13);
      }
      const i=base+2*n;
      if(n<N)idx.push(i,i+1,i+2,i+1,i+3,i+2);
    }
  }
  cloth(group,'Summit pennants',ctx,{position:[p,3],fly:[f,3]},idx,`
    uniform float uTime;attribute vec3 fly;varying vec2 v;
    void main(){
      v=fly.xy;vec3 pos=position;
      float w=9.*fly.x-uTime*5.+fly.z;
      pos.z+=fly.x*(sin(w)+.58*sin(w*.76+.6));
      pos.y+=fly.x*(.34*sin(w*.87)-.46);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
    }`,`
    varying vec2 v;
    void main(){
      vec3 col=mix(vec3(.055,.145,.41),vec3(.09,.49,.71),v.x);
      float e=abs(v.y);
      if(e>.83||abs(v.x-.31)*6.+e*1.45<.87)col=vec3(.97,.67,.23);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{}, {transparent:false,depthWrite:true});
}
export function islandFacades(parent,ctx,towers){
  const g=group(parent,'Blue roofs • the lifted quarter');
  const near=detail(g,ctx,'Summit windows and scaffold ties',690,19);
  const stone=new Relief(g,'Limestone courses and brackets','masonry');
  const br=new Relief(g,'Roof crests and brass lift rail','',{roughness:.38,metalness:.48},false);
  const trim=new Relief(near,'Painted timber and tracery','rock',{roughness:.52},false);
  const pane=glass(near,'Summit lantern windows',.57,0xffa148);
  const gold=0xc79244,light=0xf7d992,blue=0x23405f,shadow=0x292440;
  const poles=[];
  function windows(x,z,r,y,h,n,turn=0){
    for(let i=0;i<n;i++){
      const a=i*TAU/n+turn,w=h*.378;
      arch(trim,blue,...polar(a,r,y,x,z),w+.55,h+.68,.69,0,a);
      arch(i%3===1?pane:trim,i%3===1?0xfcb35b:0x456895,...polar(a,r+.346,y+.32,x,z),w-.14,h,.24,0,a);
      trim.block(gold,...polar(a,r+.34,y+.08,x,z),w+.85,.41,.69,0,a);
      trim.block(0x594645,...polar(a,r+.49,y+h*.475,x,z),.17,h*.88,.21,0,a);
    }
  }
  for(const [x,z,r,h,k] of towers){
    if(k==='scaf'){
      const q=r+1.5;
      for(let j=0;j<4;j++){
        const a=j*PI/2,side=(t,y)=>[x+t*cos(a)+q*sin(a),y,z-t*sin(a)+q*cos(a)];
        for(let i=0;i<4;i++){
          const y=1+i*(h+6)/4,s=i%2?1:-1;
          beam(trim,0x875336,side(s*q,y),side(-s*q,y+(h+6)/4),.54,.51);
          beam(trim,0x5b3d2f,side(-q,y),side(q,y),.58,.73);
        }
        trim.block(0xaf7a4c,...side(0,h+7),2*q+.85,.85,.92,0,a);
      }
      stone.drum(0xb3977a,x,1.35+.6*h,z,r+.48,.83,12);
      continue;
    }
    const base=1+h,apex=base+(k==='dome'?r*1.1+.6:r*(k==='tcone'?3.4:2.4));
    const lean=t=>r*(1.10-.10*t);
    for(const t of [.18,.46,.83,.96]){
      stone.drum(t>.5?blue:0x917569,x,1+t*h,z,lean(t)+.36,1.02,12);
      br.drum(gold,x,1.47+t*h,z,lean(t)+.42,.28,12);
    }
    for(let j=0;j<6;j++){
      const a=j*PI/3;
      beam(stone,0xc5b6a7,polar(a,r*1.13,1.36,x,z),polar(a,r*.99,base,x,z),.68,.7);
      if(k!=='dome')beam(br,light,polar(a,r*1.35,base,x,z),[x,apex,z],.25,.25);
      else for(let n=0;n<4;n++){
        const on=t=>polar(a,r*1.11*cos(t),base+.6+r*1.11*sin(t),x,z);
        beam(br,light,on(n*PI/8),on((n+1)*PI/8),.27);
      }
    }
    windows(x,z,lean(.65)*.98,1+h*.59,5.32,6,PI/6);
    windows(x,z,lean(.3)*.98,1+h*.24,4.18,6,PI/6);
    br.rod(0x8f6b37,[x,apex-1,z],[x,apex+8.15,z],.26);
    br.gem(light,x,apex+8.24,z,.61,.89,.61);
    poles.push([x,apex+6.32,z]);
  }
  for(const [r,y,n] of [[12.61,3,16],[11.81,12.7,16],[9.21,18.4,8],[8.97,34.5,8],[6.52,42.7,8],[5.93,54.5,8]]){
    stone.drum(blue,0,y,0,r,1.25,n);
    br.drum(gold,0,y+.68,0,r+.19,.42,n);
  }
  windows(0,0,11.32,5.31,5.63,12);
  windows(0,0,7.84,20.67,11.37,8,PI/8);
  windows(0,0,5.1,44.26,8.34,8,PI/8);
  for(let n=0;n<8;n++){
    const a=n*PI/4;
    beam(stone,0xdfcdaa,polar(a,9.37,15.6),polar(a,8.34,37.9),.9);
    beam(br,gold,polar(a,6.21,39.6),polar(a,5.19,57.5),.47);
    br.gem(light,...polar(a,6,58),.95,1.52,.95);
  }
  for(let i=0;i<22;i++){
    if(i%11===5)continue;
    const a=PI/2-i*TAU/22;
    stone.block(blue,...polar(a,38.08,5.12),11.11,.68,2.33,0,a);
    br.block(gold,...polar(a,38.26,4.52),11.08,.27,1.97,0,a);
    if(i%4!==0){
      stone.block(0xb4a091,...polar(a,38.84,3),1.21,4.49,1.71,0,a);
      trim.gem(shadow,...polar(a,39.82,3.06),.57,1.14,.59,a);
    }else{
      stone.drum(blue,...polar(a,38.4,9.86),2.85,.69,8);
      arch(trim,blue,...polar(a,40.77,5.42),1.44,3.13,.51,0,a);
    }
  }
  for(let n=0;n<32;n++){
    const a=n*TAU/32;
    stone.block(n%2?0x665967:0x544f5c,...polar(a,41.72,-.24),8.07,2.93,1.47,0,a);
    if(n%2===0)beam(br,gold,polar(a,42.25,-1.16),polar(a,32.4,-13.78),1.1,1.5);
  }
  br.ring(gold,0,.84,0,42.42,.38,'y',32);
  br.ring(gold,0,-1.66,0,42.34,.51,'y',32);
  mount(stone,br,trim,pane);
  pennants(g,ctx,poles);
}
