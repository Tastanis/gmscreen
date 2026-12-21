// Preserve the *rendered* triangles only over the salt bed. The terrain drops
// its large index and position buffers on the first upload. Bilinear samples
// of the original grid put small animals above (or below) its simplified mesh.
export function scarSurface(tiles,path,nx,dx,dz,fallback){
  const first=tiles.children[0]?.geometry,idx=first?.index?.array;
  const pos=first?.attributes.position.array;
  if(!idx||!pos)return fallback;

  const left=Math.min(...path.map(p=>p.x))-52,right=Math.max(...path.map(p=>p.x))+52;
  const top=Math.min(...path.map(p=>p.z))-52,bottom=Math.max(...path.map(p=>p.z))+52;
  const gx=Math.floor((left-pos[0])/dx),gz=Math.floor((top-pos[2])/dz);
  const w=1+Math.ceil((right-pos[0])/dx)-gx,h=1+Math.ceil((bottom-pos[2])/dz)-gz;
  const height=new Float32Array(w*h).fill(NaN),split=new Uint8Array(w*h);
  // RTIN edges lie on integer rows, columns or one of two diagonals.
  // Mark crossed cells and reconstruct omitted grid vertices on their face.
  function mark(ax,az,bx,bz){
    if(bx<ax)return mark(bx,bz,ax,az);
    if(bz<=az||bx===ax)return;
    for(let x=ax,z=az;x<bx;x++,z++)if(x>=0&&x<w&&z>=0&&z<h)split[z*w+x]=1;
  }
  for(const tile of tiles.children){
    const {boundingBox:b,drawRange}=tile.geometry;
    if(b.max.x<left||b.min.x>right||b.max.z<top||b.min.z>bottom)continue;
    const start=drawRange.start,end=start+drawRange.count;
    for(let i=start;i<end;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2];
      const ax=a%nx-gx,bx=b%nx-gx,cx=c%nx-gx;
      const az=Math.floor(a/nx)-gz,bz=Math.floor(b/nx)-gz,cz=Math.floor(c/nx)-gz;
      const x0=Math.max(0,Math.min(ax,bx,cx)),x1=Math.min(w-1,Math.max(ax,bx,cx));
      const z0=Math.max(0,Math.min(az,bz,cz)),z1=Math.min(h-1,Math.max(az,bz,cz));
      if(x0>x1||z0>z1)continue;
      const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az);
      if(!det)continue;
      mark(ax,az,bx,bz);mark(bx,bz,cx,cz);mark(cx,cz,ax,az);
      const ya=pos[3*a+1],yb=pos[3*b+1],yc=pos[3*c+1];
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
        const u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det;
        const v=((z-az)*(bx-ax)-(x-ax)*(bz-az))/det;
        if(u>=0&&v>=0&&u+v<=1)height[z*w+x]=ya+(yb-ya)*u+(yc-ya)*v;
      }
    }
  }
  return surface(height,split,w,h,pos[0]+gx*dx,pos[2]+gz*dz,dx,dz,fallback);
}

// Keep the long-lived closure separate so it cannot retain the terrain buffers.
function surface(height,split,w,h,x0,z0,dx,dz,fallback){
  return function saltAt(x,z){
    const a=(x-x0)/dx,b=(z-z0)/dz,i=Math.floor(a),j=Math.floor(b);
    if(i<0||i>=w-1||j<0||j>=h-1)return fallback(x,z);
    const u=a-i,v=b-j,k=i+j*w;
    const nw=height[k],ne=height[k+1],sw=height[k+w],se=height[k+w+1];
    const q=split[k]?Math.min(u,v):Math.max(0,u+v-1);
    const y=nw+(ne-nw)*u+(sw-nw)*v+(nw+se-ne-sw)*q;
    return Number.isFinite(y)?y:fallback(x,z);
  };
}
