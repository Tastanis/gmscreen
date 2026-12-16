import * as T from 'three';

// Radius, drift rate and phase belong to each eddy. Both the mesh and
// current use this layout so the pearls stay above the dimples.
const eddies = [[0,-1,26,.82],[-32,11,15,1.1],[29,-15,16,.96],[9,26,12,1.24]];

function drop(x,z) {
  let depression=0;
  for (const [dx,dz,R] of eddies) {
    const q=((x-dx)**2+(z-dz)**2)/(R*R);
    if(q < 1) depression+=R*.32*(1-q)**3/(1+18*q);
  }
  return depression;
}

// Only subdivide the few river cells that actually touch a funnel.
// All their outer vertices meet the untouched plateau at its old level.
export function poolCell(list,origin,x,z,y,st) {
  const px=x-origin[0], pz=z-origin[1];
  let n=1;
  if(Math.abs(px)<58 && Math.abs(pz)<58) {
    for(const [dx,dz,R] of eddies) {
      const lx=px+st*.5-dx,lz=pz+st*.5-dz;
      if(lx*lx+lz*lz<(R+st*.72)**2){n=4;break;}
    }
  }
  if(n===1){list.push(x,y,z,x,y,z+st,x+st,y,z,x+st,y,z,x,y,z+st,x+st,y,z+st);return;}
  const s=st/n;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++) {
    const a=x+s*i,b=z+s*j,u=px+s*i,v=pz+s*j;
    const y0=y-drop(u,v),y1=y-drop(u,v+s),y2=y-drop(u+s,v),y3=y-drop(u+s,v+s);
    list.push(a,y0,b,a,y1,b+s,a+s,y2,b,a+s,y2,b,a,y1,b+s,a+s,y3,b+s);
  }
}

// Bend the river itself. Swirling strands fade back into its environmental
// reflections. No overlapping transparent discs, seams or angle wrap.
export function poolCurrent(mat,origin) {
  const ripple=mat.onBeforeCompile;
  mat.customProgramCacheKey=()=> 'prismari-eddy';
  mat.onBeforeCompile=sh=>{
    ripple(sh);
    sh.uniforms.eddyOrigin={value:new T.Vector2(...origin)};
    sh.uniforms.eddies={value:eddies.map(e=>new T.Vector4(...e))};
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`
      #include <common>
      uniform vec2 eddyOrigin;
      uniform vec4 eddies[4];`).replace('#include <opaque_fragment>',`
      vec2 basin=vSxW.xz-eddyOrigin;
      if(max(abs(basin.x),abs(basin.y))<54.){
        vec3 sheen=vec3(0.); float weight=0.;
        for(int i=0;i<4;i++){
          vec4 e=eddies[i]; vec2 p=(basin-e.xy)/e.z;
          float r=length(p);
          if(r>1.46) continue;
          float t=uTime*e.w+float(i)*2.141;
          float a=3.5*log(.155+r)+t;
          mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
          vec2 q=turn*p;
          // Sample round the current, then draw the small eddies inward.
          vec2 dir=q/max(.01,r);
          float fold=texture2D(uNoise,dir*.056+vec2(.012*t,.038*r)).r;
          float wake=texture2D(uNoise,q*.17+fold*.024+dir*.027+t*.007).r;
          float spray=texture2D(uNoise,p*.48+q*.38+vec2(-.015*t,.018*t)).r;
          float thread=sin(29.*r+13.*fold+8.*wake+3.*spray+2.4*t);
          float line=pow(max(0.,thread*.5+.5),6.)*smoothstep(.25,.75,wake);
          float f=smoothstep(.51,.81,.59*fold+.33*wake+.23*spray+.08*line);
          float fade=1.-smoothstep(.51,1.21,r+(.49-fold)*.36);
          float throat=smoothstep(.04,.43,r);
          float lip=exp(-13.*abs(r-.295-.096*(fold-.4)));
          vec3 sea=mix(vec3(.003,.024,.081),vec3(.014,.219,.319),throat);
          sea+=vec3(.06,.14,.23)*(wake-.21)+.17*throat*outgoingLight;
          sea+=vec3(.14,.47,.55)*lip*(.5+f)+vec3(.69,.85,.96)*(line*.41+pow(f,3.)*.61)*throat;
          sea+=vec3(.25,.69,.91)*exp(-17.*r);
          sheen+=sea*fade; weight+=fade;
        }
        outgoingLight=mix(outgoingLight,sheen/max(weight,.0001),min(weight,1.));
        diffuseColor.a=mix(diffuseColor.a,.99,min(weight,1.));
      }
      #include <opaque_fragment>`);
  };
}

export function pearlLights(g,anim,lanternPts,c,y) {
  const geometry=new T.SphereGeometry(1,24,16);
  const material=new T.ShaderMaterial({
    vertexShader:`
    varying vec3 N,V;
    void main(){
      vec4 pos=modelViewMatrix*instanceMatrix*vec4(position,1.);
      N=normalMatrix*normal; V=-pos.xyz;
      gl_Position=projectionMatrix*pos;
    }`,
    fragmentShader:`
    varying vec3 N,V;
    void main(){
      vec3 n=normalize(N), eye=normalize(V);
      float f=1.-max(0.,dot(n,eye));
      float light=dot(n,normalize(vec3(-.47,.77,.68)));
      vec3 color=mix(vec3(.073,.197,.44),vec3(1.11,1.014,.916),smoothstep(-.33,.95,light));
      color+=.125*cos(6.6*n.y+vec3(0.,1.8,3.5)+5.*n.x);
      color+=vec3(.205,.145,.234)*pow(1.-f,8.);
      color+=1.54*pow(f,5.)+3.4*pow(max(0.,dot(n,normalize(vec3(-.29,.45,.82)))),52.);
      gl_FragColor=vec4(color,1.);
    }`
  });
  const beads=new T.InstancedMesh(geometry,material,4),m=new T.Matrix4();
  beads.name='Whorl pearls';beads.userData.noShadow=true;
  g.add(beads);
  function float(t) {
    for(let i=0;i<eddies.length;i++){
      const [x,z,r,v]=eddies[i],s=r*.169;
      m.makeScale(s,s,s).setPosition(x,3+r*.242+Math.sin(t*v+i)*.77,z);
      beads.setMatrixAt(i,m);
    }
    beads.instanceMatrix.needsUpdate=true;
  }
  for(const [x,z,r] of eddies)lanternPts.push([c[0]+x,y+3+r*.245,c[1]+z,{c:[.66,1.05,1.17],size:r*.515,drift:.18,speed:.7}]);
  float(0);beads.computeBoundingSphere();beads.boundingSphere.radius+=2;anim.push(float);
}
