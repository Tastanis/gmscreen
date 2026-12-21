import * as T from 'three';
import {lights,night} from './campus-craft.js';

// The gate is the origin in both models. The two texture coordinates are
// independent light bakes from the blue vaults and the flame sconces.
export function illuminateKollema(model, first, U) {
  model.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material, finish=m.name;
    const glass=finish==='BlueGlass'||finish==='Lamplight';
    m.customProgramCacheKey=()=>'kollema-'+finish;
    m.onBeforeCompile=s=>{
      s.uniforms.kNight=night;
      s.uniforms.kTime=U.uTime;
      s.uniforms.kGrain=U.uNoise;
      const vary='varying vec3 kLocal, kNormal; varying vec2 kLight;\n';
      s.vertexShader=vary+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        kLight=uv; kLocal=position*511.984375; kNormal=normal;
      `);
      s.fragmentShader=vary+'uniform float kNight, kTime;uniform sampler2D kGrain;\n'+s.fragmentShader;
      if(glass) {
        s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
          float glassPower=.88+.34*kNight+.057*sin(kTime*1.86+kLocal.y*.088+kLocal.x*.028);
          totalEmissiveRadiance=diffuseColor.rgb*glassPower*1.45;
          // Blank UVs mark the tiny crystals. The panes have coordinates
          // inside their arch, even on the light copy.
          if(kLight.y>.005) {
            vec2 p=vec2(abs(kLight.x-.5)*2.,kLight.y);
            float field=pow(max(0.,1.-p.x*p.x),1.65)*(1.-smoothstep(.075,1.,p.y));
            float band=mix(.48,1.,smoothstep(.025,.14,p.y))*(1.-smoothstep(.72,.99,p.y));
            float ray=exp(-5.4*p.x)*band;
            float scatter=texture2D(kGrain,.02*kLocal.xy+kLocal.z*.014).r;
            vec3 radiant=${finish==='BlueGlass'?`
              vec3(.003,.011,.066)+vec3(.005,.132,1.06)*field
              +vec3(.018,.16,.56)*ray+vec3(.26,.65,1.25)*pow(field,3.6)
            `:`
              vec3(.068,.013,.003)+vec3(.66,.22,.02)*field+vec3(.86,.43,.056)*ray
            `};
            totalEmissiveRadiance=radiant*glassPower*(.82+.41*scatter)*(.58+.78*kNight);
            diffuseColor.rgb*=.076;
          } else {
            diffuseColor.rgb*=.24;
          }
        `);
        return;
      }
      const stone=finish==='Sandstone',metal=finish==='Orichalcum';
      s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 kn=abs(kNormal);
        vec2 plane=kn.y>max(kn.x,kn.z)?kLocal.xz:(kn.x>kn.z?kLocal.zy:kLocal.xy);
        vec2 grainUV=plane+vec2(.32,-.24)*kLocal.zx;
        vec3 sampleA=texture2D(kGrain,grainUV/57.).rgb;
        vec3 sampleB=texture2D(kGrain,grainUV/10.+.036*sampleA.gb).rgb;
        float wear=(sampleA.r-.5)*.84+(sampleB.r-.5)*.49;
        diffuseColor.rgb*=1.+wear*${metal?'.28':'.68'};
        ${stone?`
          vec2 brick=plane/vec2(9.6,4.7)+.035*(sampleB.gb-.5);
          brick.x+=.5*mod(floor(brick.y),2.);
          vec2 size=max(fwidth(brick),vec2(.0001));
          vec2 edge=.5-abs(fract(brick)-.5);
          float fade=1.-smoothstep(.08,.48,max(size.x,size.y));
          vec2 joint=smoothstep(vec2(.004),.025+size,edge);
          float shade=fract(sin(dot(floor(brick),vec2(78.1,32.7)))*1122.);
          diffuseColor.rgb*=1.+fade*(.18*(shade-.5)-.3*(1.-joint.x*joint.y));
        `:''}
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        normal=normalize(normal+(sampleB.gbr-.5)*.118);
      `).replace('#include <emissivemap_fragment>',`
        float spill=kLight.x*(.94+.055*sin(kTime*1.86+kLocal.y*.088+kLocal.x*.028));
        vec3 illum=spill*vec3(.018,.24,2.1)+kLight.y*vec3(2.4,.75,.129);
        totalEmissiveRadiance+=illum*(.19+kNight*.82)*(.52+.7*diffuseColor.g);
        ${metal?`
          float globe=smoothstep(373.,382.,kLocal.y);
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.72,.39)*(.061+globe*.67)*kNight;
        `:''}
      `);
    };
  });
  if(!first)return;
  const fx=new T.Group();
  fx.name='Kollema • vault light';
  const halo=model.userData.lamps.map(([x,y,z,r])=>
    [x,y,z,Math.abs(r)*1.42,r<0?0xffb046:0x267dff,r<0?.68:.98]);
  lights(fx,halo,U.uTime,.22,12500,.038);
  return fx;
}


// The rising wings of the ridge are part of the same ground as the canyon.
// Coordinates are relative to the gate, with +z pointing along Effigy Row.
export function sculptKollema({H,pos,nor,nx,nz,dx,dz},[gx,gz],[sn,cs],deck,noise){
  const step=(a,b,n)=>{const t=Math.min(1,Math.max(0,(n-a)/(b-a)));return t*t*(3-2*t)};
  const i0=Math.max(2,Math.floor((gx-pos[0]-435)/dx)),i1=Math.min(nx-3,Math.ceil((gx-pos[0]+435)/dx));
  const j0=Math.max(2,Math.floor((gz-pos[2]-435)/dz)),j1=Math.min(nz-3,Math.ceil((gz-pos[2]+435)/dz));
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
    const k=j*nx+i,u=pos[k*3]-gx,v=pos[k*3+2]-gz;
    const x=u*cs-v*sn,z=u*sn+v*cs,a=Math.abs(x);
    if(z>141||z< -364||a>241||a<51)continue;
    const side=Math.sign(x), rise=step(50,-305,z);
    const inner=86-28*step(-85,-223,z);
    const mask=step(inner-11,inner+16,a)*step(238,161,a)*step(-362,-266,z)*step(141,59,z);
    if(!mask)continue;
    const r=noise(x/58,z/72), b=noise(x/22,z/28), grain=noise(x/9,z/10);
    const spine=129-36*rise+10*r+side*8;
    const h=54-.71*z+side*6+15*r+6*b+2*grain;
    const flank=a-spine;
    const ledge=h-Math.max(0,flank)*1.42-Math.max(0,-flank)*.51;
    const ridge=deck+ledge+3.8*Math.sin(ledge*.205+.08*x);
    const w=mask*step(inner,spine-3,a)*step(197,156,a);
    // Cut down the old terrace lip beneath the side windows, then
    // feather the natural slope over the lower foundation.
    const sill=deck+53+63*step(-85,-120,z)+69*step(-130,-188,z);
    const cut=step(inner-10,inner,a)*step(inner+29,inner+6,a)*step(23,-12,z)*step(-234,-198,z);
    const ground=H[k]+mask*Math.max(0,ridge-H[k]);
    const y=ground+w*.22*(ridge-ground);
    H[k]=pos[k*3+1]=y-cut*Math.max(0,y-sill-6*r);
  }
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
    const k=j*nx+i, x=(H[k-1]-H[k+1])/(2*dx),z=(H[k-nx]-H[k+nx])/(2*dz),s=1/Math.hypot(x,1,z);
    nor[k*3]=x*s;nor[k*3+1]=s;nor[k*3+2]=z*s;
  }
}
