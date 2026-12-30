import * as THREE from 'three';

// One camera-facing point cloud, with soft, uneven edges. All motion is local.
export function createEffect(parent, position, params = {}) {
  const duration = THREE.MathUtils.clamp(Number(params.seconds) || 5, .2, 20);
  const radius = THREE.MathUtils.clamp(Number(params.radius) || 1.5, .25, 8);
  const geometry = new THREE.BufferGeometry();
  const xyz = new Float32Array(3*36);
  const centers = new THREE.BufferAttribute(xyz,3);
  geometry.setAttribute('position',centers);
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{
      ink:{value:new THREE.Color(/^#[0-9a-f]{6}$/i.test(params.color)?params.color:'#18171c')},
      opacity:{value:0}, diameter:{value:0},
    },
    vertexShader:`
      uniform float diameter;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=diameter*projectionMatrix[1][1]/max(.1,gl_Position.w);
      }`,
    fragmentShader:`
      uniform vec3 ink;
      uniform float opacity;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float d=length(p)+.045*sin(p.x*12.)*cos(p.y*15.);
        gl_FragColor=vec4(ink,opacity*(1.-smoothstep(.05,1.,d)));
        #include <colorspace_fragment>
      }`,
  });
  const cloud = new THREE.Points(geometry,material);
  cloud.name='vtt-area-smoke';
  cloud.position.copy(position);
  cloud.frustumCulled=false;
  cloud.raycast=()=>{};
  cloud.onBeforeRender=renderer=>{
    material.uniforms.diameter.value=renderer.domElement.height*radius*.46;
  };
  parent.add(cloud);
  return {
    update(age) {
      if (age>=duration) return false;
      const t=age/duration, spread=1-Math.exp(-18*t);
      for(let i=0;i<centers.count;i++){
        const a=i*2.4+.32*Math.sin(i+age), r=radius*spread*.82*Math.sqrt((i+.5)/centers.count);
        centers.setXYZ(i,r*Math.cos(a),.14+radius*(.12+.17*Math.sin(i*17+age)+t*(.35+.14*Math.cos(i))),r*Math.sin(a));
      }
      centers.needsUpdate=true;
      material.uniforms.opacity.value=.51*Math.min(1,t*20,(1-t)*3);
      return true;
    },
    dispose(){ cloud.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
