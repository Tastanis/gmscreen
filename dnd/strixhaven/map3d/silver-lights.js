import * as T from 'three';
import {layer,lights,pools,night} from './campus-craft.js';
import {rng} from './civic-plan.js';

const height=850;
const wave=`
  uniform float clock, surge;
  varying float gain;
`;
const additive={transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false};

// One permanent light in place of the close-only point source in the GLB.
// The shaft belongs to the site, outside both model tiers and hit volumes.
export function spotlightLance({scene,plaza,scale,anim,time}) {
  if(!plaza)return;
  const y=75.2*scale;
  const origin=plaza.group.localToWorld(new T.Vector3(0,y/plaza.group.scale.y,0));
  const root=layer(scene,'Spotlight Lance • skyfire',origin.toArray());
  const source=new T.PointLight(0xffebcb,0,270,2);
  source.position.y=-13;
  root.add(source);
  const uniforms={clock:time,surge:{value:0}};
  anim.push(t=>{
    const pulse=Math.pow(.5+.5*Math.cos((t-2.3)*Math.PI/4),9);
    uniforms.surge.value=pulse;
    source.intensity=(2700+3600*night.value)*(1+.47*pulse);
  });
  function effect(o,radius) {
    // The shader generates its own offsets. Cull against the real envelope.
    o.geometry.boundingSphere=new T.Sphere(new T.Vector3(0,height*.5,0),radius);
    o.raycast=()=>{};o.renderOrder=5;
    root.add(o);
  }
  lights(root,[[0,.8,0,62,0xffdeb0,1.73],[0,1,0,15,0xffffed,2.6],[0,-y+6.8,0,58,0xffdfad,.38]],time,.81,18000,.021);

  // Expand across the horizontal camera direction rather than stacking
  // translucent cylinders. Keep a fine white core at table scale.
  const beam=new T.ShaderMaterial({...additive,uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:wave+`
      varying vec3 beamUV;
      varying float radius;
      void main(){
        vec3 eye=cameraPosition-modelMatrix[3].xyz;
        float distanceToSite=length(eye);
        vec3 right=vec3(eye.z,0.,-eye.x)/max(.001,length(eye.xz));
        gain=smoothstep(.028,.26,length(eye.xz)/max(.1,distanceToSite));
        float span=clamp(distanceToSite*.0016,0.,12.);
        radius=2.85+span+surge*1.76+uv.y*5.;
        float across=(uv.x*2.-1.)*(52.+span*4.+uv.y*34.);
        beamUV=vec3(across,uv.y,uv.x*2.-1.);
        vec3 p=modelMatrix[3].xyz+right*across+vec3(0.,uv.y*${height}.-.74,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:wave+`
      varying vec3 beamUV;
      varying float radius;
      void main(){
        float h=beamUV.y,y=h*${height}.;
        float u=beamUV.x;
        float bloom=.34+.66*smoothstep(0.,16.,y);
        float x=abs(u)/(radius*bloom);
        float flicker=.97+.044*sin(y*.083-clock*5.2)+.027*sin(y*.25-clock*7.1);
        float filaments=0.;
        for(int i=0;i<6;i++){
          float v=float(i);
          float line=radius*bloom*(1.14+.36*v+.145*sin(h*16.+v*7.-clock*(.87+v*.13)));
          float dist=abs(u-line*(mod(v,2.)*2.-1.));
          filaments+=exp(-dist/max(.15,.049*radius))*(.61+.36*sin(y*.029-v*7.-clock*(2.1+v*.42)));
        }
        float hot=exp(-x*x*1.7);
        float skirt=exp(-x*1.57)+.18*exp(-x*.48);
        vec3 light=vec3(1.,.83,.59)*(skirt+filaments*.83)+vec3(1.,.997,1.)*hot*1.8;
        light+=vec3(.81,.66,1.)*.094*exp(-x*.29);
        float fade=(1.-smoothstep(.37,1.,h))*(1.-smoothstep(.74,1.,abs(beamUV.z)));
        fade*=smoothstep(-.5,2.+abs(u)*.74,y);
        gl_FragColor=vec4(light*gain*fade*flicker*(.88+surge*.32),1.);
      }`
  });
  effect(new T.Mesh(new T.PlaneGeometry(1,1),beam),height*.55);

  // Fine quill-like strokes peeling off the column, each with a travelling
  // white tip and a gold afterimage. Every flight shares one indexed mesh.
  const rand=rng(315),pos=[],params=[],index=[],steps=24;
  for(let i=0;i<55;i++){
    const a=i*2.39996,start=(i%3===0?158:44)*rand()**1.7;
    const length=33+rand()**1.4*148, width=length*(.24+rand()*.42);
    const phase=rand(),speed=.245+rand()*.354;
    for(let j=0;j<=steps;j++){
      const t=j/steps,k=pos.length/3;
      const d=2.6+width*t*t;
      for(const side of [-1,1]){
        pos.push(Math.cos(a)*d,start+length*(t*1.43-.43*t*t),Math.sin(a)*d);
        params.push(t,side,phase,speed);
      }
      if(j<steps)index.push(k,k+1,k+2,k+2,k+1,k+3);
    }
  }
  const linework=new T.BufferGeometry();
  linework.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  linework.setAttribute('arc',new T.Float32BufferAttribute(params,4));
  linework.setIndex(index);
  const tracers=new T.ShaderMaterial({...additive,uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:wave+`
      attribute vec4 arc;
      varying vec2 tail;
      void main(){
        float phase=fract(arc.z+clock*arc.w);
        vec3 p=(modelViewMatrix*vec4(position,1.)).xyz;
        float head=phase*1.49;
        p.x+=arc.y*(.87+clamp(-p.z*.001,0.,1.5))*(.65+arc.x*.56);
        gain=(1.27+surge)*smoothstep(.03,.18,arc.x)*(1.-smoothstep(.77,1.,arc.x))
          *(1.-smoothstep(1000.,2280.,-p.z));
        tail=vec2(head-arc.x,arc.y);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:wave+`
      varying vec2 tail;
      void main(){
        float glow=exp(-tail.y*tail.y*7.4);
        float thread=exp(-abs(tail.x)*7.)*smoothstep(-.02,0.,tail.x);
        float flick=fract(tail.x*18.7+clock*2.);
        float head=exp(-abs(tail.x)*72.);
        float spark=pow(max(0.,1.-abs(flick-.5)*2.),6.);
        gl_FragColor=vec4(gain*glow*(vec3(1.56,1.29,.93)*thread*(.89+.92*spark)+vec3(4.,3.8,3.46)*head),1.);
      }`
  });
  effect(new T.Mesh(linework,tracers),height*.56);

  const sparks=new T.BufferGeometry(),dots=[];
  for(let i=0;i<208;i++)dots.push(rand()*6.283,rand(),rand());
  sparks.setAttribute('position',new T.Float32BufferAttribute(dots,3));
  const motes=new T.ShaderMaterial({...additive,uniforms,
    vertexShader:wave+`
      void main(){
        float w=fract(13.81*position.y);
        float life=fract(clock*(.15+.21*w)+position.z);
        float r=(4.+position.y*position.y*34.)*(.66+life);
        float a=position.x+.29*clock;
        vec4 p=modelViewMatrix*vec4(cos(a)*r,life*(36.+w*153.),sin(a)*r,1.);
        gain=sin(life*3.14159)*(.65+surge)*(.69+.29*cos(clock*5.+position.x))
          *(1.-smoothstep(710.,1850.,-p.z));
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp((640.+470.*w)/max(1.,-p.z),1.5,8.);
      }`,
    fragmentShader:wave+`
      void main(){
        float a=max(0.,1.-length(gl_PointCoord-.5)*2.);
        gl_FragColor=vec4(vec3(1.,.79,.52)*gain*a*a*2.4,1.);
      }`
  });
  effect(new T.Points(sparks,motes),height*.55);
}

// All fourteen lamps are present in both Rose Stage models. Their warm pools
// stay on the masonry while the rose itself and its reflection breathe.
export function roseStage(group,time) {
  const rim=[],root=layer(group,'Rose Stage • footlights',[0,0,0]);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    rim.push([96.65*Math.sin(a),49.59,96.65*Math.cos(a),19,0xffd29e,1.64]);
  }
  for(let i=-3;i<=3;i++)if(i!==0){
    rim.push([i*16.53,16.53,-32.77,23,0xffbf71,1.41]);
  }
  lights(root,rim,time,.083,5300,.045);
}

// Use the actual petal surfaces. The same red stone also appears on the
// parapet, so bound the light to the medallion in model coordinates.
export function roseInlay(material,scale,time) {
  const name=material.name;
  const edge=name==='redStoneLight';
  const petal=edge||name==='redStone'||name==='rubyStone';
  const floor=name==='marble';
  if(!petal&&!floor&&!['sandstone','cream','fold'].includes(name))return;
  material.customProgramCacheKey=()=>'rose-'+name;
  material.onBeforeCompile=s=>{
    s.uniforms.roseNight=night;
    s.uniforms.roseScale={value:scale};
    s.uniforms.roseTime=time;
    const vary='varying vec3 roseP;\n';
    s.vertexShader=vary+'uniform float roseScale;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n roseP=position*roseScale;');
    s.fragmentShader=vary+'uniform float roseNight, roseTime;\n'+s.fragmentShader.replace(
      '#include <emissivemap_fragment>',`
       #include <emissivemap_fragment>
       // Distance to the nearest of the eight rim lamps, folded by
       // symmetry. Shade the sloped seating and the curved parapet itself.
       vec2 qLamp=abs(roseP.xz);
       float closest=max(max(qLamp.x,qLamp.y),dot(qLamp,vec2(.70710678)));
       float rim2=dot(qLamp,qLamp)+96.65*96.65-193.3*closest;
       float height=roseP.y-49.59;
       float balcony=1.-smoothstep(4.,484.,rim2+height*height);
       float lx=clamp(floor(qLamp.x/16.53+.5),1.,3.)*16.53;
       float stage=1.-smoothstep(2.,24.,distance(vec3(qLamp.x,roseP.y,roseP.z),vec3(lx,14.,-32.77)));
       totalEmissiveRadiance+=vec3(.89,.39,.096)*(balcony*balcony*.58+stage*stage*.77)*roseNight*(.18+diffuseColor.g*1.26);
       vec2 p=roseP.xy-vec2(0.,54.7);
       float d=length(p);
       float beat=.89+.11*sin(roseTime*1.23-d*.162);
       float glow=beat*roseNight;
       ${floor?`
         vec2 q=roseP.xz+vec2(0.,8.66);
         float radius=length(q);
         float edge=22.+4.*cos(8.*atan(q.y,q.x+.0001));
         float lit=1.-smoothstep(edge-6.,edge+12.,radius);
         totalEmissiveRadiance+=glow*lit*vec3(.72,.315,.222)*(.64+diffuseColor.g*.7);
       `:petal?`
         float mask=(1.-smoothstep(30.7,33.,d))*smoothstep(39.,41.,-roseP.z);
         float depth=.49+.51*exp(-d*.062);
         totalEmissiveRadiance+=glow*mask*depth*${edge?'vec3(3.1,.42,.12)':name==='rubyStone'?'vec3(.94,.018,.071)':'vec3(.42,.005,.033)'};
       `:`
         float wall=1.-smoothstep(0.,66.,distance(roseP,vec3(0.,54.7,-41.)));
         float bounce=1.-smoothstep(0.,98.,distance(roseP,vec3(0.,9.,-8.)));
         totalEmissiveRadiance+=glow*(wall*wall*vec3(.71,.032,.052)+bounce*bounce*vec3(.23,.068,.048));
       `}
      `);
  };
}

// Light under the five ink basins. Use the same jet positions and scale as
// the fountain animation. Black ink and pearl ink catch opposite colours.
export function inkLights(scene,x,y,z,jets,time) {
  const root=layer(scene,'Damatha • basin light',[x,y,z]),v=[],p=[];
  for(const [a,b,s,white] of jets) {
    const color=white?0xb8dbff:0xbd62ff;
    p.push([a,.39,b,66*s,66*s,color,.346]);
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4;
      v.push([a+Math.sin(angle)*12*s,3.47*s,b+Math.cos(angle)*12*s,13*s,color,.81]);
    }
    v.push([a,21*s,b,44*s,color,.65],[a,29*s,b,26*s,color,.98]);
  }
  lights(root,v,time,.046,5400,.065);
  pools(root,p,.04);
}
