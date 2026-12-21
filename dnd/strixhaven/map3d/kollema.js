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
      const stone=finish==='Sandstone',rock=finish==='RedRock',metal=finish==='Orichalcum';
      s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 kn=abs(kNormal);
        vec2 plane=kn.y>max(kn.x,kn.z)?kLocal.xz:(kn.x>kn.z?kLocal.zy:kLocal.xy);
        vec2 grainUV=plane+vec2(.32,-.24)*kLocal.zx;
        vec3 sampleA=texture2D(kGrain,grainUV/57.).rgb;
        vec3 sampleB=texture2D(kGrain,grainUV/10.+.036*sampleA.gb).rgb;
        float wear=(sampleA.r-.5)*.84+(sampleB.r-.5)*.49;
        ${rock?`
          float vein=kLocal.y*.385+kLocal.z*.062+kLocal.x*.107+sampleA.r*4.4+sampleB.r*.74;
          diffuseColor.rgb*=vec3(1.08,1.09,1.095)*(1.+wear*1.86+.104*sin(vein)+.09*cos(3.7*vein));
        `:`diffuseColor.rgb*=1.+wear*${metal?'.28':'.68'};`}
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
        normal=normalize(normal+(sampleB.gbr-.5)*${rock?'.54':'.118'});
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
