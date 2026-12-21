import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gradeDistrict,outer,outskirts,dist2} from '../civic-plan.js';
import {streetMesh,gradeApproaches,squares,lamps} from '../silver-roads.js';

// Deliberately hilly ground with alternating terrain diagonals. A flat grid
// would hide both floating medallions and roads crossing through the hillside.
function ground(step){
  const nx=Math.ceil(1500/step)+1,nz=Math.ceil(1820/step)+1,size=nx*nz;
  const H=new Float32Array(size),pos=new Float32Array(size*3),nor=new Float32Array(size*3);
  const mat=new Float32Array(size*4),idx=[];
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i,x=385+i*step,z=-2070+j*step;
    H[k]=23+8*Math.cos(z/19)*Math.sin(x/26);
    pos.set([x,H[k],z],3*k);nor[3*k+1]=1;
    if(i===nx-1||j===nz-1)continue;
    const b=k+1,c=k+nx,d=c+1;
    if((i+j)%2)idx.push(k,c,b,b,c,d);
    else idx.push(k,c,d,k,d,b);
  }
  const grid={H,pos,nor,nx,nz,mat,dx:step,dz:step};
  const at=(x,z)=>H[Math.round((z+2070)/step)*nx+Math.round((x-385)/step)];
  gradeDistrict(grid);
  const levels=Object.values(outskirts).map(({at:p})=>at(...p));
  gradeApproaches(grid,at);
  assert.deepEqual(Object.values(outskirts).map(({at:p})=>at(...p)),levels);
  assert.ok(H.every(Number.isFinite)&&nor.every(Number.isFinite));
  function yAt(x,z){
    const u=(x-385)/step,v=(z+2070)/step,i=Math.floor(u),j=Math.floor(v);
    const k=j*nx+i,a=H[k],b=H[k+1],c=H[k+nx],d=H[k+nx+1],s=u-i,t=v-j;
    if((i+j)%2)return s+t<=1?a+(b-a)*s+(c-a)*t:d+(c-d)*(1-s)+(b-d)*(1-t);
    return s<=t?a+(d-c)*s+(c-a)*t:a+(b-a)*s+(d-b)*t;
  }
  const box={min:{x:385,z:-2070},max:{x:1885,z:-250}};
  return {...streetMesh(pos,nor,idx,[{start:0,count:idx.length,box}],[{x:940,z:-600,r:7}]),yAt};
}

for(const step of [5,8])test('Silverquill inlays follow terrain triangles at grid spacing '+step,()=>{
  const {stone,light,yAt}=ground(step);
  for(const {P,I,UV} of [stone,light]){
    assert.ok(I.length>0&&I.length%3===0);
    assert.ok(P.every(Number.isFinite)&&UV.every(Number.isFinite));
    assert.equal(P.length/3,UV.length/2);
    for(let i=0;i<I.length;i+=3){
      const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3;
      const x=(P[a]+P[b]+P[c])/3,y=(P[a+1]+P[b+1]+P[c+1])/3,z=(P[a+2]+P[b+2]+P[c+2])/3;
      const clearance=y-yAt(x,z);
      assert.ok(clearance>.05&&clearance<.25,'clearance at '+[x,z]+' is '+clearance);
    }
  }
  // Check coverage along each centre line, including the seams at turns.
  const {P,I}=stone;
  const side=(a,b,x,z)=>(P[b]-P[a])*(z-P[a+2])-(P[b+2]-P[a+2])*(x-P[a]);
  const covered=(x,z)=>{
    for(let k=0;k<I.length;k+=3){
      const a=3*I[k],b=3*I[k+1],c=3*I[k+2];
      if(Math.abs(P[a]-x)>step+1e-5||Math.abs(P[a+2]-z)>step+1e-5)continue;
      if(side(a,b,P[c],P[c+2])< -1e-8&&side(a,b,x,z)<1e-5&&side(b,c,x,z)<1e-5&&side(c,a,x,z)<1e-5)return true;
    }
    return false;
  };
  for(const {a,b} of outer)for(let j=0;j<=16;j++){
    const x=a[0]+(b[0]-a[0])*j/16,z=a[1]+(b[1]-a[1])*j/16;
    assert.ok(covered(x,z),'uncovered street at '+[x,z]);
  }
});

test('verge lamps clear the carriageways and junctions',()=>{
  assert.ok(lamps.length>0&&squares.length>0);
  for(const [x,z] of lamps){
    assert.ok(outer.every(l=>dist2(x,z,l)>(l.width/2+1.8)**2));
    assert.ok(squares.every(q=>Math.hypot(x-q.x,z-q.z)>.97*q.w+1.8));
  }
});
