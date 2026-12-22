// The eastern arcade ends 30 units beyond the old survey point. Work
// along the campus road, easing the first bend onto the bridge axis.
export function approach(east, campus, axis){
  const [x,z]=east, length=Math.hypot(campus[0]-x,campus[1]-z);
  const a=(campus[0]-x)/length,b=(campus[1]-z)/length;
  const dot=a*axis[0]+b*axis[1],turn=(a*axis[1]-b*axis[0])/dot;
  const soft=(lo,hi,v)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t)};
  const offset=t=>turn*t*(1-soft(30,116,t));
  const width=t=>11.88-1.38*soft(384,552,t);
  function grade({H,pos,nor,nx,nz,dx,dz,mat},deck){
    // Keep the original chasm below the arches and a level, broad
    // abutment under both gate statues. Reach campus at its plaza grade.
    const left=Math.max(2,Math.floor((x-pos[0]-105)/dx));
    const right=Math.min(nx-3,Math.ceil((x-pos[0]+a*605+95)/dx));
    const top=Math.max(2,Math.floor((z-pos[2]-102)/dz));
    const bottom=Math.min(nz-3,Math.ceil((z-pos[2]+b*605+101)/dz));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const k=j*nx+i,u=pos[3*k]-x,v=pos[3*k+2]-z,t=u*a+v*b;
      const along=u*axis[0]+v*axis[1];
      if(along<0||t>605)continue;
      const dist=Math.abs(v*a-u*b-offset(t)),flank=1-soft(56,180,t);
      const edge=width(t)+9+14*flank;
      const weight=soft(0,20,along)*(1-soft(edge,edge+34+12*flank,dist))*(1-soft(566,605,t));
      if(weight<=0)continue;
      const target=deck+.41-(deck+.41-39)*soft(54,310,t)-18*soft(336,520,t);
      H[k]=pos[3*k+1]=H[k]+weight*(target-H[k]);
      if(t>14&&dist<width(t)+12)mat[k*4+3]=1;
    }
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const k=j*nx+i,gx=(H[k-1]-H[k+1])/(2*dx),gz=(H[k-nx]-H[k+nx])/(2*dz);
      const f=1/Math.hypot(gx,1,gz);
      nor[3*k]=gx*f;nor[3*k+1]=f;nor[3*k+2]=gz*f;
    }
  }
  return {length,offset,width,grade,turn};
}
