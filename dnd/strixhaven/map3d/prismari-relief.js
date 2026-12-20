const {min,max,abs,cos,sin,PI,sqrt,floor,ceil,round}=Math;
const clamp=t=>min(1,max(0,t)),ease=t=>{t=clamp(t);return t*t*(3-2*t)};
const tau=PI*2;

// These are keep-outs, not new sites. In particular leave the banks under
// the bells, the whorl, the ascending watercourses and the island cliffs
// exactly where they are. Centers come from the board's own axial transform.
const foundations=[
  [1,39,100],[2,39,92],[1,40,89],[2,40,80],[2,41,72],[2,42,70],
  [4,38,88],[4,39,88],[5,37,86],[5,38,101],[10,34,127],
  [2,46,74],[2,48,145],[1,50,146],[8,41,116],
  [4,47,83],[5,47,70],[6,46,68],[6,47,80],[6,48,68],[7,46,68],
  [3,53,135],[2,54,132],[5,52,98],[7,51,96],[8,51,90],[8,49,98],[12,48,82],
  [10,41,103],[11,40,90],[11,41,103],
  [14,35,91],[15,35,91],[15,36,91],[13,33,83],[14,32,75],[14,33,83]
];

// Two chamfer passes on just the southwest quadrant. In addition to the
// analytic reservations this respects the actual cut shoreline, including
// irregular fingers of magma which have no corresponding path segment.
function distance(a,w,h){
  const d=1.414214;
  for(let j=1;j<h;j++)for(let i=1,k=j*w+i;i<w-1;i++,k++)
    a[k]=min(a[k],a[k-1]+1,a[k-w]+1,a[k-w-1]+d,a[k-w+1]+d);
  for(let j=h-2;j>=0;j--)for(let i=w-2,k=j*w+i;i>0;i--,k--)
    a[k]=min(a[k],a[k+1]+1,a[k+w]+1,a[k+w+1]+d,a[k+w-1]+d);
}

export function sculptPrismari({H,pos,nor,mat,nx,nz,dx,dz},
  {hexAt,scale,grade,wind,storm,rivers,walk,wander,flows,streams,noise}) {
  const n0=floor(nz/2),w=ceil(nx*.432),h=nz-n0;
  const x0=pos[0],z0=pos[3*nx*n0+2],step=min(dx,dz);
  const space=new Float32Array(w*h).fill(1000),heat=new Float32Array(w*h).fill(1000);
  const {data,width:gw,height:gh}=grade.image;
  const [cx,cz]=wind;
  function stroke(ax,az,bx,bz,r) {
    const ux=bx-ax,uz=bz-az,inv=1/(ux*ux+uz*uz||1);
    const i0=max(0,ceil((min(ax,bx)-r-x0)/dx)),i1=min(w-1,floor((max(ax,bx)+r-x0)/dx));
    const j0=max(0,ceil((min(az,bz)-r-z0)/dz)),j1=min(h-1,floor((max(az,bz)+r-z0)/dz));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const x=x0+i*dx-ax,z=z0+j*dz-az,t=clamp((ux*x+uz*z)*inv);
      if((x-t*ux)**2+(z-t*uz)**2<=r*r)space[j*w+i]=0;
    }
  }
  const reserve=(x,z,r)=>stroke(x,z,x,z,r);
  for(const [q,r,pad] of foundations){
    const {x,z}=hexAt(q,r);reserve(x,z,pad);
  }
  for(const [x,z] of storm)reserve(x,z,62);
  const follow=({pts},pad)=>{
    for(let a=2;a<pts.length;a+=2)stroke(pts[a-2]*scale,pts[a-1]*scale,pts[a]*scale,pts[a+1]*scale,pad);
  };
  follow(walk,26);
  follow(wander,49);
  for(const {p,w} of rivers)follow(p,w*scale+13);
  for(const p of streams)follow(p,23);
  for(const p of flows)follow(p,25);
  for(let j=0;j<h;j++)for(let i=0,k=(j+n0)*nx;i<w;i++,k++){
    const b=j*w+i,x=pos[k*3],z=pos[k*3+2];
    const coast=data[4*(floor((j+n0)*gh/nz)*gw+floor(i*gw/nx))+3];
    if(mat[4*k]>.36)heat[b]=0;
    if(heat[b]===0||coast<169||H[k]<14||H[k]>104||
       abs(mat[k*4+1])>.009||x< -1876||z<358||z>2000||x> -417||
       (x< -1430&&z>1620)||(x> -550&&z>1390)||!i||i===w-1)space[b]=0;
  }
  distance(space,w,h);distance(heat,w,h);

  // Bent, asymmetric hogbacks split into shelves by wind erosion. Broad
  // features follow the prevailing wind while local cross-bedding turns
  // round lee slopes. Reserve the central floors of the three vortices.
  const horns=[
    [-1744,836,188,104,32,.56],[-1810,1030,106,69,25,.7],
    [-1463,792,119,78,26,.63],[-1312,952,155,63,23,.19],
    [-1050,1014,140,80,30,.14],[-639,804,175,73,37,.47],
    [-565,922,132,48,21,.23],[-556,567,144,54,24,.68],
    [-858,1403,172,93,29,.02],[-647,1348,197,89,39,.27],
    [-719,1572,242,97,57,.47],[-1047,1560,156,92,32,.71],
    [-1423,1660,161,99,38,.51],[-1320,1805,143,58,26,.38],
    [-1155,1817,170,56,26,-.92],[-885,1812,129,78,41,.78]
  ].map(([x,z,l,r,a,th])=>({x,z,l,r,a,c:cos(th),s:sin(th)}));
  for(let j=1;j<h-1;j++)for(let i=1,k=(j+n0)*nx+1;i<w-1;i++,k++){
    const b=j*w+i,d=space[b]*step;
    if(d<=step)continue;
    const x=pos[k*3],z=pos[k*3+2];
    const u=cx*x+cz*z,v=cz*x-cx*z;
    const twist=noise(u/397,v/285)*23+noise(u/138+2,v/93)*5;
    const high=noise(u/246,(v+twist)/88),fault=noise(u/137+5,(v+twist)/58);
    const tooth=1-abs(fault);
    const lip=ease((tooth-.59)*4);
    let relief=3.8*high+2.6*fault+4.7*lip+1.4*noise(u/64,(v+twist)/23);
    for(const {x:a,z:b,l,r,a:amp,c,s} of horns){
      const xx=x-a,zz=z-b;
      if(abs(xx)>l+r||abs(zz)>l+r)continue;
      const along=(xx*c+zz*s)/l;
      const cross=(-s*xx+c*zz+.57*twist-24*along*along)/r;
      const k=1-along*along-cross*cross*(cross<0?1.35:.8);
      if(k<=0)continue;
      const shelf=.72*ease(k)+.15*ease((k-.32)*9)+.13*ease((k-.73)*11);
      relief+=amp*shelf*(.82+.18*high+.19*lip);
    }
    const wgt=ease((d-step)/67)*ease((99-H[k])/40)*ease((H[k]-15)/12);
    const y=H[k]+wgt*relief;
    H[k]=pos[k*3+1]=y;
  }
  // Preserve the original normals outside the edited patch. The terrain
  // mesh, surface picking, decorations and walking all read the same H.
  for(let j=1;j<h-1;j++)for(let i=1,k=(j+n0)*nx+1;i<w-1;i++,k++){
    if(space[j*w+i]===0)continue;
    const x=(H[k-1]-H[k+1])/(2*dx),z=(H[k-nx]-H[k+nx])/(2*dz);
    const f=1/sqrt(1+x*x+z*z);
    nor[k*3]=x*f;nor[k*3+1]=f;nor[k*3+2]=z*f;
  }
  // Conservative radius for a circular section of a leaning outcrop.
  // A chamfer metric can overestimate Euclidean distance by up to 8.24%.
  function clearance(x,z) {
    const i=round((x-x0)/dx),j=round((z-z0)/dz);
    return i<=0||i>=w-1||j<=0||j>=h-1?0:max(0,(.918*space[j*w+i]-1.42)*step);
  }
  function heatAt(x,z) {
    const i=round((x-x0)/dx),j=round((z-z0)/dz);
    return i<=0||i>=w-1||j<=0||j>=h-1?0:1-ease(heat[j*w+i]*step/55);
  }
  return {clearance,heatAt};
}

// Ground in map coordinates. The long direction follows the same half-radian
// wind used for the relief. Filtered textures carry grains at close range;
// broad, curving outcrops remain visible even from across the table.
export const ashFloor=`
  float pris=texture2D(uMinerals,wp/uExtent+.5).a;
  if(pris>.02 && abs(vMat.y)<.015){
    float mask=smoothstep(.03,.98,pris)*(1.-smoothstep(.23,.53,diffuseColor.r));
    vec2 wind=vec2(dot(wp,vec2(.87758,.47943)),dot(wp,vec2(-.47943,.87758)));
    float rise=vWPos.y;
    float wall=1.-smoothstep(.45,.96,vWN.y);
    float bedrock=max(wall,.91*smoothstep(62.,186.,rise));
    vec2 rock=wp+rise*vec2(.43,-.82);
    float foggy=sxT((wp+vec2(167.,-503.))/2280.);
    float bend=(foggy-.5)*181.+sin(.011*wind.x+.004*wind.y)*17.;
    vec2 drift=vec2(wind.x,wind.y+bend);
    float lane=sxT(drift/vec2(1290.,377.));
    drift.y+=(lane-.5)*26.-.62*rise;
    float thread=sxT(drift/vec2(536.,71.));
    float grain=sxT(rock/70.);
    float sediment=rise*.124+wind.y*.015+foggy*2.9+grain*.15;
    float seam=abs(fract(sediment)-.5);
    float aa=clamp(.4*fwidth(sediment),.0,.55);
    float ledge=(1.-smoothstep(.015,.079+aa,seam))*(1.-smoothstep(.07,.5,aa));
    float eddy=smoothstep(.34,.69,lane+.17*(thread-.5)+.21*(grain-.5));
    float stain=smoothstep(.34,.71,foggy+.37*(lane-.5));
    float polish=smoothstep(.58,.84,thread+.12*(grain-.51));
    vec3 sand=mix(vec3(.074,.042,.162),vec3(.154,.064,.177),stain);
    vec3 lightSand=mix(vec3(.16,.155,.276),vec3(.262,.132,.277),stain);
    vec3 ash=mix(sand*.63,lightSand,eddy);
    ash+=vec3(.07,.058,.098)*polish*(.35+.65*eddy);
    ash*=.72+.39*thread+.18*grain;
    vec3 shale=mix(vec3(.013,.011,.031),vec3(.075,.054,.11),smoothstep(.24,.73,.52*lane+.63*grain));
    shale*=.65+.53*grain+.21*thread-.33*ledge+.115*cos(sediment*6.283+1.6);
    vec3 stone=mix(ash,shale,bedrock);
    // Faint mineral filaments along the windward edge of fractured beds.
    float detail=1.-smoothstep(.68,3.18,length(fwidth(rock)));
    if(detail>.001){
      vec3 glass=texture2D(uNoise,(rock+lane*11.)/163.).rgb;
      vec3 grit=texture2D(uNoise,(rock+vec2(5.,2.)*glass.r)/21.).rgb;
      float raw=glass.r+.103*grit.r+.058*grain;
      float line=1.-smoothstep(.002,.024,abs(raw-.54));
      float rim=1.-smoothstep(.002,.014,abs(raw-.56));
      float sparkle=smoothstep(.75,.95,grit.r+.099*grit.b);
      vec3 chipped=stone*(.63+.32*glass.r+.43*grit.r+.21*(grit.g-grit.b)
        +(.33*rim-.68*line)*smoothstep(.23,.74,grain));
      chipped+=sparkle*vec3(.082,.102,.14)*(.29+.68*glass.g+wall);
      stone=mix(stone,chipped,detail);
    }
    float sunken=1.-smoothstep(4.,39.,rise);
    stone=mix(stone,vec3(.021,.031,.068)*(.54+lane),sunken*.68);
    float fire=texture2D(uLampField,wp/uExtent+.5).a;
    stone=mix(stone,stone*vec3(.58,.41,.39),fire);
    sxLava+=mask*fire*fire*vec3(.082,.012,.002)*(.44+.82*grain+.6*wall);
    diffuseColor.rgb=mix(diffuseColor.rgb,stone,.94*mask);
    sxRough=mix(sxRough,.74+.1*grain-.26*polish,mask);
  }
`;

// Fragments of cooling crust separate on the lake. The sharpest features
// are filtered with the pixel footprint. On the steep chutes the grain
// stretches downhill instead of looking like bubbling circles on a wall.
export const lavaSurface=`
  float lv=vMat.x;
  if(lv>.018) {
    float drop=smoothstep(.1,.75,length(vWN.xz));
    float fall=max(smoothstep(37.,89.,vWPos.y),smoothstep(785.,897.,wp.y));
    vec2 site=wp+vec2(.23,-.83)*vWPos.y;
    float fog=sxT((site+uTime*.66)/248.);
    float banks=clamp(lv*(.79+.46*fog),0.,1.);
    float moving=smoothstep(.35,.83,banks);
    vec2 current=vec2(.06+.19*sin(wp.y*.016),.9);
    float run=0.;
    for(int i=0;i<6;i++){
      vec4 segment=uChutes[i];
      vec2 ab=segment.zw-segment.xy;
      vec2 w=wp-segment.xy;
      float t=clamp(dot(w,ab)/dot(ab,ab),0.,1.);
      float chute=1.-smoothstep(14.,101.,length(w-t*ab));
      current=mix(current,normalize(ab),chute);
      run=max(run,chute);
    }
    float fast=max(drop,fall)*run;
    float elapsed=uTime*.121;
    float a=fract(elapsed),b=fract(elapsed+.5);
    float w=abs(a*2.-1.);
    vec2 vel=current*(8.+25.*fast+9.*run)+vec2(2.,3.)*(fog-.5);
    vec2 drift=site+vec2(11.,8.)*(fog-.5);
    float swirl=mix(sxT((drift-vel*a)/103.),sxT((drift-vel*b)/103.+.29),w);
    float pore=sxT((site+swirl*3.9)/32.);
    float edge=smoothstep(.098,.59,banks+.235*(pore-.5));
    // A warped nearest-cell field gives the cool rafts of black basalt
    // broken rims. Blend velocity at the outfalls and let convection tear
    // several of them into a single bright, sinuous channel.
    vec2 adv=drift+vec2(10.*swirl+2.6*pore,-13.*swirl+3.*pore);
    vec2 lattice=adv/vec2(24.,25.+fast*49.);
    vec2 grid=floor(lattice),cell=fract(lattice);
    float first=9.,second=9.,block=0.;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 tile=vec2(float(i),float(j)),k=tile+grid;
      vec2 r=tile+.126+.748*vec2(sxHash(k),sxHash(k+27.1))-cell;
      float d=dot(r,r);
      if(d<first){second=first;first=d;block=sxHash(k+91.);}
      else second=min(second,d);
    }
    float gap=max(0.,sqrt(second)-sqrt(first));
    float aa=clamp(.58*length(fwidth(lattice)),.012,.155);
    float open=1.-smoothstep(.012,.064+aa,gap);
    float fringe=1.-smoothstep(.01,.25+aa,gap);
    float core=swirl*.6+fog*.33+pore*.14+.065*(block-.5);
    float hot=smoothstep(.391,.732,core+.033*run+.041*fast);
    float veins=1.-smoothstep(.004,.026+aa*.11,abs(swirl*.79+pore*.21-.456));
    float skin=smoothstep(.38,.76,block*.24+pore*.29+fog*.25+swirl*.44);
    float glow=clamp(.085+.52*hot*hot+.24*fringe*skin+.274*open
      +.088*veins+.052*fast+.042*run,.0,1.);
    glow*=.23+.77*moving;
    vec3 red=vec3(.63,.036,.003);
    vec3 melt=mix(red,vec3(2.59,.397,.015),smoothstep(.19,.73,glow));
    melt=mix(melt,vec3(3.71,1.16,.178),smoothstep(.70,1.,glow));
    vec3 basalt=vec3(.027,.011,.026)*(.48+.57*block+.81*pore);
    diffuseColor.rgb=mix(diffuseColor.rgb,basalt,edge);
    sxLava+=edge*melt*(glow*glow+.162*glow);
    sxRough=mix(sxRough,.82-.48*glow,edge);
  }
`;
