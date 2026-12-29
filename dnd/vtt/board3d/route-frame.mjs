// Keep a perspective camera's orientation. In view space, each route point
// gives an interval of possible pan offsets at a given camera distance.
// Intersect these intervals to leave space for the route dialog.
export function routeFrame(points,{width,height,fov,distance,maxDistance,side=0,below=0}){
  const left=36,right=width-side-36,top=42,bottom=height-below-38;
  if(!points.length||right<=left||bottom<=top||!(fov>0&&fov<180)||!(distance>0))return null;
  const focal=height/(2*Math.tan(fov*Math.PI/360));
  const offsets=d=>{
    let x0=-Infinity,x1=Infinity,y0=-Infinity,y1=Infinity;
    for(const {x,y,z} of points){
      if(![x,y,z].every(Number.isFinite)||d-z<1)return null;
      const k=(d-z)/focal;
      x0=Math.max(x0,x-(right-width/2)*k);
      x1=Math.min(x1,x-(left-width/2)*k);
      y0=Math.max(y0,y-(height/2-top)*k);
      y1=Math.min(y1,y-(height/2-bottom)*k);
      if(x0>x1||y0>y1)return null;
    }
    return {x0,x1,y0,y1};
  };
  let d=distance,range=offsets(d);
  if(range&&range.x0<=0&&range.x1>=0&&range.y0<=0&&range.y1>=0)return null;
  while(!range&&d<maxDistance){
    d=Math.min(d*1.12,maxDistance);
    range=offsets(d);
  }
  if(!range)return null;
  return {x:(range.x0+range.x1)/2,y:(range.y0+range.y1)/2,distance:d};
}
