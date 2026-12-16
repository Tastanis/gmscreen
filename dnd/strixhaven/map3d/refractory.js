import * as T from 'three';
import { Relief } from './relief.js';

// One silhouette, seen in the mirror under different skies. A single small
// mask supplies the skyline for every facet, including both wing mirrors.
function skylineMask(){
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=384;
  const c=canvas.getContext('2d');
  c.fillStyle='black';c.fillRect(0,0,768,384);
  const circle=(x,y,r)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();};
  let seed=1461;
  function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
  for(let i=0;i<390;i++){
    c.fillStyle='rgb(0,0,'+(55+rand()*190|0)+')';
    circle(rand()*768,rand()*285,.36+rand()*1.04);
  }
  for(let layer=0;layer<2;layer++){
    c.fillStyle=layer?'#690000':'#380000';
    c.beginPath();c.moveTo(0,384);
    for(let x=0;x<770;x+=3){
      const y=219+layer*23+18*Math.sin(.024*x+layer)+13*Math.sin(.052*x)+5*Math.sin(.12*x+layer)+rand()*4;
      c.lineTo(x,y);
    }
    c.lineTo(768,384);c.fill();
  }
  function tower(x,y,r){
    c.fillStyle='#ce0000';
    c.fillRect(x-r,y,2*r,310-y);
    c.fillRect(x-r-3,y,2*r+6,4);
    c.beginPath();c.moveTo(x-r-2,y);c.quadraticCurveTo(x,y-r*.76,x,y-r*3.63);
    c.quadraticCurveTo(x,y-r*.76,x+r+2,y);c.closePath();c.fill();
    c.fillStyle='#e8ff00';
    for(let j=0;j<5;j++)for(let i=-1;i<=1;i++)if(rand()>.26)c.fillRect(x+i*r*.54-.91,y+9+12*j,2.2,4.47);
  }
  for(let j=0;j<19;j++)tower(14+j*41+rand()*17,220+rand()*30,3+rand()*5);
  for(const [x,y,r] of [[75,141,11],[152,174,12],[241,182,9],[303,165,6],[387,114,17],[476,171,8],[552,145,13],[672,168,9]])tower(x,y,r);
  c.strokeStyle='#bd0000';c.lineWidth=6;
  c.beginPath();c.ellipse(387,162,100,21,-.25,0,Math.PI*2);c.stroke();
  c.strokeStyle='#f4ff00';c.lineWidth=1.15;c.stroke();
  for(let x=-25;x<768;x+=50){
    c.fillStyle='#e30000';c.beginPath();c.moveTo(x,244);c.lineTo(x,308);c.lineTo(x+6,308);
    c.bezierCurveTo(x+6,235,x+44,235,x+44,308);c.lineTo(x+50,308);c.lineTo(x+50,244);c.fill();
  }
  c.fillStyle='#fe0000';c.fillRect(0,303,768,81);
  for(let j=0;j<65;j++){c.fillStyle=rand()>.5?'#e80000':'#dd0000';circle(rand()*768,303,2+rand()*8);}
  const t=new T.CanvasTexture(canvas);t.anisotropy=4;return t;
}
export function futureMirror(){
  return new T.ShaderMaterial({
    side:T.DoubleSide,
    uniforms:{uTime:{value:0},uMask:{value:skylineMask()}},
    vertexShader:[
      'varying vec2 coord; varying vec3 eye;',
      'void main(){coord=uv; vec4 pt=modelViewMatrix*vec4(position,1.);',
      'eye=-pt.xyz;gl_Position=projectionMatrix*pt;}'
    ].join('\n'),
    fragmentShader:[
      'varying vec2 coord;varying vec3 eye;uniform float uTime;uniform sampler2D uMask;',
      'void main(){',
      ' vec2 p=2.*coord-1.; float r=length(p);',
      ' float b=atan(p.x,p.y+.21);float pane=(b+3.14159)*1.909859;float k=floor(pane);',
      ' float seam=abs(fract(pane)-.5);float edge=smoothstep(.48,.5,seam);',
      ' float seed=fract(sin(k*5.415+5.87)*13.18);',
      ' float time=.056*uTime+.56*seed+.22*sin(b*.5);',
      ' float day=.5+.5*cos(6.283*time);float dusk=1.-abs(2.*day-1.);',
      ' vec2 uv=coord*.88+.06 + normalize(eye).xy*.045;',
      ' uv.x+=.17*(seed-.48)+.025*sin(1.7*time);uv.y+=.11*(seed-.53);',
      ' float h=uv.y-.21;float river=1.-smoothstep(-.005,.005,h);',
      ' if(h<0.){uv.y=.21-h*.86; uv.x+=.011*sin(h*184.+uTime)+.003*cos(h*455.-uTime);}',
      ' vec3 silhouette=texture2D(uMask,clamp(uv,vec2(.004),vec2(.996))).rgb;',
      ' vec3 horizon=mix(vec3(.05,.21,.39),vec3(.92,.8,.5),day);',
      ' horizon=mix(horizon,vec3(1.,.46,.29),dusk*.67);',
      ' vec3 sky=mix(vec3(.013,.023,.113),vec3(.04,.49,.69),day);',
      ' vec3 col=mix(horizon,sky,smoothstep(.29,.93,uv.y));',
      ' float sun=length(uv-vec2(.49+.18*sin(time*1.8),.57+day*.16));',
      ' col+=vec3(1.,.76,.42)*(.33*exp(-10.*sun)+.98*(1.-smoothstep(.040,.046,sun)));',
      ' col+=silhouette.b*vec3(.42,.83,1.)*(1.-day)*2.;',
      ' col=mix(col,vec3(.012,.067,.103)+vec3(.04,.13,.19)*day,silhouette.r);',
      ' col+=vec3(1.,.68,.21)*silhouette.g*(1.35-.99*day);',
      ' col+=vec3(.14,.27,.32)*smoothstep(.58,.87,r)*(.25+.75*seam);',
      ' col=mix(col,col*vec3(.44,.68,.78),river);',
      ' float shine=abs(p.x+p.y*.35-.45*sin(.24*uTime));',
      ' col+=vec3(.51,.83,1.)*(.12*exp(-11.*shine)+.31*edge*smoothstep(.09,.61,r));',
      ' col+=vec3(.8,.7,.32)*smoothstep(.946,.985,r);',
      ' gl_FragColor=vec4(col,1.);}'
    ].join('\n')
  });
}
export function mirrorFrame(group,M,R){
  const trim=new Relief(group,'Mirror astrolabe','',{metalness:.51,roughness:.39});
  const steel=0x214950,gilt=0xeabb61,blue=0x337778;
  for(const dz of [-1,1]){
    trim.ring(steel,0,M,dz*1.12,R-1.32,.96,'z',64);
    trim.ring(gilt,0,M,dz*1.52,R-2.22,.37,'z',64);
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24;
      trim.block(i%4?blue:gilt,Math.cos(a)*(R+3.7),M+Math.sin(a)*(R+3.7),dz*.36,i%4?2.9:4.58,i%4?.73:1.32,1.09,0,0,a);
    }
  }
  for(const d of [-1,1]){
    const x=d*(R+9);
    for(const [y,w,h] of [[10,8.4,4],[14,7.25,2],[36,6.1,1.5],[64,5.86,3.4],[104,4.66,2.35],[127,4.37,3],[130,4.9,.97]]){
      trim.drum(steel,x,y,-12,w,h,8);
      trim.drum(gilt,x,y+h*.53,-12,w*1.04,.73,8);
    }
    for(let i=0;i<11;i++){
      const z=6+(i+.34)*64/11,y=M-(M-16)*(z-6)/64;
      trim.block(blue,d*4.42,y+1.34,z,.45,4.35,.51);
      trim.drum(gilt,d*4.42,y+3.42,z,.55,.64,8);
    }
    trim.block(steel,d*3.86,38.5,38,1.04,1.6,81.4,.6435);
    for(const y of [3,18,20])trim.drum(gilt,d*(R+30),y,7,3.1,.86,8);
  }
  for(let j=-7;j<=7;j++){
    trim.block(steel,j*6.87,5.97,2.27,6.52,2.17,.52);
    trim.block(gilt,j*6.87,5.97,2.61,1.19,1.19,.45,0,0,Math.PI/4);
  }
  trim.mount();
}
