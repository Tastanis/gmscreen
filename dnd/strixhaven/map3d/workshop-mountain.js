import {T,Relief,glass,beam,mount,oct} from './prismari-craft.js';

// Control elevations sampled from the original, unexcavated Prismari ridge
// every 20 world units. Columns go into the hill from -40, rows along the
// hall from -60. Keep the sculpt separate from the map's cached height field.
const ridge=[
  [130,131,146,162,144,154,118,103, 86,106,106],
  [115,152,141,162,164,140,107,105, 93,111,109],
  [105,116,116,173,174,138,103,101,111,128,109],
  [105,116,116,201,202,163,136,114,127,164,135],
  [107,115,116,176,201,161,130,133,138,189,171],
  [134,142,136,176,177,192,170,163,188,218,151],
  [160,148,135,173,169,174,174,175,184,176,128],
  [182,141,135,162,162,157,147,164,159,194,154],
  [173,173,149,126,154,140,142,160,214,217,191],
  [195,144,115,115,143,145,167,180,239,252,215],
  [140,137,106,127,157,134,139,160,210,242,209],
  [105,102,101,121,158,136,146,157,159,200,197]
];
const mix=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,v){
  const t=Math.min(1,Math.max(0,(v-a)/(b-a)));
  return t*t*(3-2*t);
}
function oldHill(a,b){
  const u=(a+40)/20,v=(b+60)/20,i=Math.floor(u),j=Math.floor(v);
  const row=k=>mix(ridge[k][i],ridge[k][i+1],u-i);
  return mix(row(j),row(j+1),v-j);
}

function makeRock({G,axis,base,P,heightAt,fbm,ridged,low}){
  const [dx,dz]=axis,[X,Z]=G;
  const cell=low?4:2.5,na=Math.ceil(172/cell)+1,nb=Math.ceil(205/cell)+1,n=na*nb;
  const pos=new Float32Array(3*n),col=new Float32Array(3*n),mat=new Float32Array(4*n);
  const indices=[],tone=new Float32Array(n);
  // a = depth behind the door, b = along the threshold toward the hearth.
  const a0=-30,b0=-52,ground=new Float32Array(n);
  for(let j=0,k=0;j<nb;j++)for(let i=0;i<na;i++,k++){
    const a=a0+i*cell,b=b0+j*cell;
    const x=X-a*dx+b*dz,z=Z-a*dz-b*dx;
    ground[k]=heightAt(x,z);
    const spur=ridged((a+b*.35)/34,(b-a*.41)/61,4)-.48;
    const fold=fbm(a/17+2,b/24-4,3),fine=fbm(x/7,z/7,2);
    const crag=16*spur+6*fold+2.3*fine;
    // Thicken the saddles where the original slope ran below the ceilings.
    // Strata turn around the entrance instead of following the walls.
    const peak=(aa,bb,h,w,d)=>h*Math.max(0,1-Math.hypot((a-aa+4*fold)/w,(b-bb+3*spur)/d));
    const roof=base+37+11*ridged((a-.25*b)/63,b/88,3);
    let y=Math.max(roof,oldHill(a,b),
      base+22+Math.max(peak(36,5,78,57,55),peak(82,48,71,56,63),
        peak(65,101,60,60,49),peak(86,-16,44,38,41)))+crag;
    // Sink the irregular skirt into the standing rock. Do not spill over
    // the map rim, the front landing or the stone dome's separate shelf.
    const dist=Math.hypot(Math.max(14-a,0,a-111),Math.max(-26-b,0,b-120));
    const skirt=smooth(4,25+5*fold+3*spur,dist);
    y=mix(y,Math.min(ground[k],base)-19,skirt);
    const gate=Math.abs(b);
    const front=12.2-(Math.max(0,gate-15)*.86)+Math.min(1,gate/18)*2.7*fold;
    y=mix(Math.min(base,ground[k])-11,y,smooth(front-2.6,front+3.5,a));
    const seat=Math.hypot(a+20.82,b-44.61);
    y=mix(Math.min(base+22,ground[k]-6),y,smooth(11,19,seat));
    pos[k*3]=x;pos[k*3+1]=y;pos[k*3+2]=z;
    tone[k]=.4+.42*fold+.19*fine;
    mat[k*4+2]=.85;
  }
  // A single watertight-looking surface. Trim triangles entirely below
  // the surrounding hillside while retaining a deep buried border.
  const tri=(a,b,c)=>{
    if(pos[3*a+1]>ground[a]-13||pos[3*b+1]>ground[b]-13||pos[3*c+1]>ground[c]-13)indices.push(a,b,c);
  };
  for(let j=0;j<nb-1;j++)for(let i=0;i<na-1;i++){
    const k=j*na+i;
    if((i+j)&1){tri(k,k+na,k+1);tri(k+1,k+na,k+na+1);}
    else {tri(k,k+na,k+na+1);tri(k,k+na+1,k+1);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('aMat',new T.BufferAttribute(mat,4));
  geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingBox();
  const normal=geo.attributes.normal;
  for(let k=0;k<n;k++){
    const cl=smooth(.91,.58,normal.getY(k)),f=Math.min(1,Math.max(0,tone[k]));
    for(let c=0;c<3;c++)col[k*3+c]=mix(mix(P.prisMtA[c],P.prisMtB[c],f*.59),P.prisMtR[c],cl*.9);
  }
  geo.setAttribute('color',new T.BufferAttribute(col,3));
  // The orbit camera uses this same grid to avoid entering the covered hall.
  function altitude(x,z,groundY){
    const u=(-(x-X)*dx-(z-Z)*dz-a0)/cell,v=((x-X)*dz-(z-Z)*dx-b0)/cell;
    if(u<0||u>=na-1||v<0||v>=nb-1)return groundY;
    const i=Math.floor(u),j=Math.floor(v),k=na*j+i;
    const row=p=>mix(pos[p*3+1],pos[p*3+4],u-i);
    return Math.max(groundY,mix(row(k),row(k+na),v-j));
  }
  return {geo,altitude};
}


// The rock stays in world coordinates for the terrain shader and its map
// overlays. The doors, dome and braziers stay on the original model.
export function installWorkshop(options){
  const {site,rooms,scene,roots,terrainMat,renderer,base,anim}=options;
  const {geo,altitude}=makeRock(options);
  const tunnel=porch(site.group);
  site.group.updateMatrix();
  const gateMatrix=site.group.matrix.clone().invert();
  const capMat=terrainMat.clone(),line={value:10000};
  capMat.onBeforeCompile=shader=>{
    terrainMat.onBeforeCompile(shader);
    shader.uniforms.uSectionY=line;
    shader.uniforms.uGateLocal={value:gateMatrix};
    shader.fragmentShader='uniform float uSectionY;uniform mat4 uGateLocal;\n'+shader.fragmentShader
      .replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
        vec3 gate=(uGateLocal*vec4(vWPos,1.)).xyz;
        float section=uSectionY-vWPos.y-.26*gate.x;
        if(section<0.0||(gate.x>-24. && abs(gate.z)<6.86 && gate.y<29.8))discard;`)
      .replace('#include <opaque_fragment>',`
        outgoingLight+=vec3(1.7,.83,.18)*(1.-smoothstep(0.,1.15,section));
        #include <opaque_fragment>`);
  };
  capMat.customProgramCacheKey=()=> 'prismari-workshop-section-1';
  const rock=new T.Mesh(geo,capMat);
  rock.name='Stormforge ridge';rock.receiveShadow=rock.castShadow=true;
  rock.userData.thing=site;
  const ceiling=geo.boundingBox.max.y+4,floor=base-37;
  let open=false,progress=0;
  const exterior={offset:[5,23,-19],angle:.574,tilt:.463};
  const inside={offset:[-20,8,-76],angle:.902,tilt:1.225};
  function placeCamera(){
    site.vantage=open?inside:exterior;site.view=open?245:176;
  }
  function mount(on){
    if(on){
      if(!rock.parent){scene.add(rock);roots.push(rock);}
    }else if(rock.parent){
      rock.removeFromParent();
      const i=roots.indexOf(rock);if(i>=0)roots.splice(i,1);
    }
  }
  function pose(){
    const f=progress*progress*(3-2*progress);
    line.value=mix(ceiling,floor,f);
    mount(progress<1);
    if(progress<.67){if(!tunnel.parent)site.group.add(tunnel);}
    else tunnel.removeFromParent();
    if(progress===0)rooms.removeFromParent();
    else if(!rooms.parent)site.group.add(rooms);
    if(progress===1||progress===0){
      rock.castShadow=!open;
      renderer.shadowMap.needsUpdate=true;
    }
  }
  function setOpen(on,immediate=false){
    if(on===open&&!immediate)return;
    open=on;placeCamera();
    rock.castShadow=false;
    renderer.shadowMap.needsUpdate=true;
    if(immediate){progress=on?1:0;pose();}
    else if(progress===Number(on))pose();
  }
  anim.push((time,dt)=>{
    if(progress===Number(open))return;
    progress=T.MathUtils.clamp(progress+(open?1:-1)*dt/1.12,0,1);
    pose();
  });
  placeCamera();pose();
  return {
    site, setOpen, get open(){return open;},
    floor(x,z,y){return progress===1?y:Math.max(y,Math.min(line.value+38,altitude(x,z,y)));},
  };
}

// A short, warm passage behind the open bronze doors, in gate coordinates.
// These inner jambs and the fall of light end with the cut surface. The
// visible threshold, trim and original doors remain when the inn opens.
function porch(parent){
  const tunnel=new T.Group();tunnel.name='Passage beyond the gate';
  const wall=new Relief(tunnel,'Vault and runner','rock',{roughness:.85},false);
  const light=glass(tunnel,'Passage lamps',1.05,0xff963a);
  const gold=new Relief(parent,'Weathered bronze and cut stone','rock',{roughness:.5,metalness:.23});
  const copper=0x986339,bright=0xd09a50,stone=0x574940;
  wall.block(0x130d13,-24.3,15,0,.85,30,14.4);
  wall.block(0x502927,-18.6,1.04,0,13.4,.66,13);
  wall.block(0x321e1e,-18.6,29.54,0,13.5,1.4,13.8);
  for(const s of [-1,1]){
    wall.block(0x453031,-18.4,15.38,6.78*s,13.2,28.77,1.3);
    wall.block(0x8d5a31,-18.2,1.46,4.16*s,13.1,.18,.29);
    // Crown, lantern collars and the stepped bronze shoes of the gate
    for(const h of [2.35,4.15,30.47,32.41]){
      gold.block(copper,-10.42,h,12.5*s,7.45,.53,7.61);
      gold.block(bright,-6.62,h,12.5*s,.13,.17,7.1);
    }
    for(const h of [6.74,27.3]){
      gold.put(oct,bright,-5.07,h,12.5*s,.82,1.36,1.01);
      gold.block(stone,-5.92,h,12.5*s,1.9,1.55,2.4);
    }
    for(const z of [10.6,14.4])gold.block(copper,-6.88,17,z*s,.33,25.72,.42);
    for(const [j,x] of [-14,-18.6,-22.7].entries()){
      const y=25.4-j*1.7,z=5.92-j*.42;
      wall.block(j===0?0x694538:0x382526,x,y*.5+1,z*s,.71,y,1.14);
      beam(wall,copper,[x,y,s*z],[x,y+3.3,s*(z-2.8)],.78);
      wall.block(0x71412a,x,14,(z-.5)*s,1,3,1.4);
      light.block(0xffca6a,x+.58,14,(z-.62)*s,.32,2.05,.57);
      if(s===1)wall.block(0x5c3726,x,y+3.25,0,.82,.89,2*z-5.1);
    }
    for(const h of [34.65,39.52])gold.block(bright,-5.91,h,9.1*s,.34,.24,14.82);
    for(let i=0;i<4;i++)gold.put(oct,copper,-5.78,37.12,(5.4+i*3)*s,.65,1.06,.85);
    for(let i=0;i<3;i++)gold.block(i===1?bright:copper,-5.91,42.3+1.45*i,6.4*s,.51,.33,9.2);
  }
  // Carry the gate apron all the way to the existing pair of braziers.
  // The inlaid compass outside repeats the one at the centre of the hall.
  gold.block(0x38313a,10,-3.65,0,18.5,7.2,39.4);
  for(let i=0;i<4;i++)for(let j=0;j<8;j++){
    const shade=[0x40343b,0x3d3436,0x383039,0x493d40][(i*9+j*7+j*i)%4];
    gold.block(shade,3.2+i*4.58,.18,(j-3.5)*4.88,4.49,.62,4.77);
  }
  for(const s of [-1,1]){
    gold.block(copper,12,.58,11*s,12.65,.14,.32);
    gold.block(bright,12,.565,11.73*s,12.65,.12,.16);
    for(const y of [1.5,6.72]){
      gold.drum(stone,17.5,y,s*20,3.1,1.39,8);
      gold.drum(copper,17.5,y+.69,s*20,3.12,.19,8);
    }
    gold.drum(0x463b3c,17.5,-2.4,s*20,2.86,7.51,8);
    gold.block(copper,2.3,11.21,20*s,27.6,.21,3.3);
    gold.block(0x494048,2.4,-2.2,20*s,27.4,6.86,2.9);
    for(let j=0;j<4;j++)gold.block(0x5d514e,-4.5+j*6.56,5.5,s*20,1.32,11.2,3.2);
  }
  for(let j=0;j<4;j++){
    gold.block(j%2?0x473d41:0x3d343c,19.98+j*1.73,-3.63-j*.12,0,1.89,8.18,32-j*.98);
    gold.block(0x665040,20.71+j*1.73,.46-j*.12,0,.18,.15,32-j*.98);
  }
  gold.drum(0x28222a,12,.585,0,5.1,.15,32);
  gold.ring(bright,12,.69,0,4.84,.126,'y',32);
  gold.ring(copper,12,.69,0,3.71,.09,'y',32);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    gold.put(oct,i%2?copper:bright,12+Math.cos(a)*1.93,.73,Math.sin(a)*1.93,
      i%2?1.46:2.44,.13,i%2 ? .48 : .67,0,-a,0);
  }
  gold.drum(bright,12,.8,0,.75,.2,12);
  for(let j=0;j<5;j++)wall.block(j%2?0x70352c:0x693028,-13.3-j*2.29,1.44+.29*j,0,2.35,.51+.54*j,7.71);
  light.put(oct,0xffc065,-23.4,15,0,.64,1.12,.66);
  mount(wall,light,gold);
  return tunnel;
}
