const ribbons=`
        vec3 glass=x<0.?vec3(1.,.218,.042):vec3(.055,.58,.93);
        float crest=sin(y*.121+sign(x)*1.6);
        float ribbon=abs(u-6.14-1.66*crest);
        float fire=1.-smoothstep(.44+.24*crest,.76+.24*crest+aa,ribbon);
        float foil=1.-smoothstep(.08,.19+aa,abs(ribbon-1.32));
        pave=mix(pave,gold,max(band,foil*fine));
        pave=mix(pave,glass,fire);
        glow=glass*(.32*fire+.052*max(0.,1.-ribbon*.35));
`;
// The five walks are part of the land material. Work in world units so the
// grout, inlays and edging stay registered even when terrain LOD changes.
export const jadePaving=`
        // Quandrix: a repeating projection of cubes, three faces per cell.
        vec2 p=vec2(x*.8660254+y*.5,y)/5.7;
        vec2 cell=floor(p), f=fract(p);
        float part=step(f.x,f.y);
        float face=mod(cell.x+cell.y+part,3.);
        vec3 jade=face<.5?vec3(.075,.29,.26):face<1.5?vec3(.21,.52,.43):vec3(.53,.78,.65);
        float seam=min(abs(f.x-f.y),min(min(f.x,1.-f.x),min(f.y,1.-f.y)))*5.7;
        rim=vec3(.022,.115,.12);
        pave=mix(jade,rim,.53*fine*(1.-smoothstep(.025,.12+aa,seam)));
        pave=mix(pave,rim,1.-smoothstep(1.48-aa,1.48+aa,inset));
        pave=mix(pave,gold,trim);
        glow=vec3(.02,.22,.2)*band;
`;
export const walkHalfWidth = 10.5;
export const paving = (turn, shortRoadCount) => `
    float wd=1e9, across=0., along=0., span=0.;
    int lane=-1;
    // Torus, two legs to the Silverquill fork, Widdershins, Conjurot.
    // The sixth leg faces back from the bridge to follow its last bay.
    for(int i=0;i<6;i++){
      vec4 s=uSeg[i];
      if(i==5)s=s.zwxy;
      vec2 d=s.zw-s.xy, q=wp-s.xy;
      float len=max(length(d),.001);
      d/=len;
      float t=dot(q,d), r=dot(q,vec2(-d.y,d.x));
      if(i==5)r-=${turn.toFixed(8)}*t*(1.-smoothstep(30.,116.,t));
      float gap=length(vec2(r,max(0.,max((i==5?17.:0.)-t,t-len))));
      if(gap<wd){wd=gap; across=r; along=t; span=len; lane=i;}
    }
    if(wp.x>uRoadBox.x && wp.y>uRoadBox.y && wp.x<uRoadBox.z && wp.y<uRoadBox.w){
      for(int i=0;i<${shortRoadCount};i++){
        float k=sxSeg(wp,uRoad[i]);
        if(k<wd){wd=k;lane=-1;}
      }
    }
    float width=${walkHalfWidth.toFixed(2)};
    if(lane==5)width=11.88-1.38*smoothstep(384.,552.,along);
    if(lane==2)width-=3.*smoothstep(span-74.,span-12.,along);
    if(lane<0)width=7.5;
    float aa=clamp(max(length(dFdx(wp)),length(dFdy(wp)))*.58,.055,4.);
    if(wd<width+2.+aa && vMat.w>0.) {
      float edge=wd+.26*(sxT(wp/40.)-.5);
      float wk=(1.-smoothstep(width-aa,width+aa,edge))*vMat.w;
      float curb=(1.-smoothstep(width+1.65-aa,width+1.65+aa,edge))*vMat.w;
      float x=across, y=along, u=abs(x), inset=width-u;
      float fine=1.-smoothstep(.26,1.12,aa);
      float grain=sxT(wp/27.);
      float joint=abs(fract((y-29.)/5.26)-.5)*5.26;
      float slab=(1.-smoothstep(.05,.15+aa,joint))*fine;
      float band=1.-smoothstep(.29,.39+aa,abs(inset-.96));
      float trim=1.-smoothstep(.08,.21+aa,abs(inset-1.82));
      vec3 gold=vec3(.88,.56,.18), glow=vec3(0.);
      vec3 stone=mix(vec3(.54,.358,.189),vec3(.74,.548,.304),grain);
      stone*=1.-.24*slab+.083*(sxHash(vec2(floor((y-29.)/5.26),5.))-.5);
      vec3 pave=mix(stone,vec3(.216,.074,.044),band);
      vec3 rim=vec3(.36,.21,.12);
      if(lane==0){
        ${jadePaving}
      }else if(lane==1||lane==2){
        // Silverquill: opposed marble courts and linked gilded nibs.
        rim=vec3(.05,.034,.086);
        float ink=smoothstep(-aa,aa,-x);
        float vein=abs(sxT(wp/13.)-.51);
        pave=mix(vec3(.76,.713,.63),vec3(.085,.061,.132),ink);
        pave+=vec3(.05,.036,.065)*(2.*ink-1.)*(1.-smoothstep(.0,.054,vein))*fine;
        pave=mix(pave,rim,1.-smoothstep(1.58-aa,1.58+aa,inset));
        float nib=u+.52*abs(mod(y+15.,30.)-15.);
        float quill=1.-smoothstep(.22,.38+aa,min(abs(nib-2.8),u));
        pave=mix(pave,gold,max(quill,max(band,trim)));
        pave*=1.-slab*.22;
        glow=vec3(.11,.072,.025)*quill;
      }else if(lane==3){
        // Witherbloom: split cypress boards, dark sleepers and leaf vines.
        float row=floor(y/3.6),cut=abs(fract(y/3.6+.5)-.5)*3.6;
        float end=abs(x-9.*(sxHash(vec2(row,3.))-.5));
        float knot=sxHash(vec2(row,step(0.,x-9.*(sxHash(vec2(row,3.))-.5))));
        rim=vec3(.052,.083,.038);
        pave=mix(vec3(.203,.105,.043),vec3(.49,.283,.115),knot);
        pave*=.85+.3*sxT(vec2(x*.041,y*.42));
        pave*=1.-.54*fine*(1.-smoothstep(.045,.16+aa,min(cut,end)));
        pave=mix(pave,rim,1.-smoothstep(2.48-aa,2.48+aa,inset));
        float vine=inset-1.32-.52*sin(y*.44);
        float bud=length(vec2(vine*1.32,mod(y+7.14,14.28)-7.14));
        float leaf=1.-smoothstep(.53,.88+aa,bud);
        pave=mix(pave,vec3(.48,.63,.19),1.-smoothstep(.09,.22+aa,abs(vine)));
        glow=vec3(.13,.47,.21)*leaf;
      }else if(lane==4){
        // Prismari: hot copper and glacial glass curling through basalt.
        rim=vec3(.057,.025,.093);
        pave=mix(vec3(.09,.052,.15),vec3(.235,.15,.31),grain);
        pave*=1.-.32*slab;
        ${ribbons}
      }
      if(lane>=0&&lane<5)pave*=.81+.38*grain;
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*.48,rim,.65),curb);
      diffuseColor.rgb=mix(diffuseColor.rgb,pave,wk);
      sxLava+=glow*wk;
    }
`;

// Shape shoulders in the packed grid before simplification. The central
// gardens, Torus basin, wet river channel and building pads retain their grade.
export function gradeWalks({H,pos,nor,nx,nz,dx,dz},segments,bridge){
  const smooth=(a,b,t)=>{const f=Math.min(1,Math.max(0,(t-a)/(b-a)));return f*f*(3-2*f)};
  const station=Math.hypot(bridge[0]-segments[4].x,bridge[1]-segments[4].y);
  const deck=43;
  function profile(i,t){
    if(i===0)return 21-5*smooth(530,842,t)+6*smooth(842,1100,t)-2*smooth(1100,1230,t);
    if(i===3)return 21-17*smooth(570,947,t);
    if(t<station)return 21+(deck+.6-21)*smooth(515,station-98,t);
    return deck+.6-10.6*smooth(station+98,station+222,t);
  }
  for(const [i,start,end] of [[0,508,1340],[3,505,1150],[4,480,1330]]){
    const {x,z:X,w:Z,y:originZ}=segments[i];
    const len=Math.hypot(X-x,Z-originZ),a=(X-x)/len,b=(Z-originZ)/len;
    const lo=Math.max(2,Math.floor((Math.min(x,X)-pos[0]-52)/dx));
    const hi=Math.min(nx-3,Math.ceil((Math.max(x,X)-pos[0]+52)/dx));
    const top=Math.max(2,Math.floor((Math.min(originZ,Z)-pos[2]-52)/dz));
    const bottom=Math.min(nz-3,Math.ceil((Math.max(originZ,Z)-pos[2]+52)/dz));
    for(let j=top;j<=bottom;j++)for(let l=lo;l<=hi;l++){
      const k=j*nx+l,u=pos[k*3]-x,v=pos[k*3+2]-originZ,t=u*a+v*b,r=Math.abs(v*a-u*b);
      if(t<start||t>end||r>46)continue;
      const weight=smooth(start,start+48,t)*(1-smooth(end-60,end,t))*
        (1-smooth(17,i===3?31:46,r))*(i===4?smooth(66,84,Math.abs(t-station)):1);
      if(weight>0)H[k]=pos[3*k+1]=H[k]+weight*(profile(i,t)-H[k]);
    }
    for(let j=top;j<=bottom;j++)for(let l=lo;l<=hi;l++){
      const k=j*nx+l,gx=(H[k-1]-H[k+1])/(2*dx),gz=(H[k-nx]-H[k+nx])/(2*dz);
      const f=1/Math.hypot(gx,1,gz);
      nor[3*k]=gx*f;nor[3*k+1]=f;nor[3*k+2]=gz*f;
    }
  }
  return deck;
}
// Project the very same streamlines onto the arched deck in world space.
export function glazeBridge(material,axis){
  material.onBeforeCompile=s=>{
    s.uniforms.walkAxis={value:axis};
    s.vertexShader='varying vec2 walkPoint;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      walkPoint=(modelMatrix*vec4(transformed,1.)).xz;
    `);
    s.fragmentShader='uniform vec4 walkAxis; varying vec2 walkPoint;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec2 d=normalize(walkAxis.zw-walkAxis.xy),q=walkPoint-walkAxis.xy;
      float x=dot(q,vec2(-d.y,d.x)),y=dot(d,q),u=abs(x);
      float aa=clamp(max(length(dFdx(walkPoint)),length(dFdy(walkPoint)))*.58,.055,4.);
      float fine=1.-smoothstep(.26,1.12,aa),band=0.;
      vec3 gold=vec3(.88,.56,.18),glow=vec3(0.),pave=diffuseColor.rgb*1.18+vec3(.059,.027,.078);
      ${ribbons}
      diffuseColor.rgb=pave;
      totalEmissiveRadiance+=glow;
    `);
  };
}
