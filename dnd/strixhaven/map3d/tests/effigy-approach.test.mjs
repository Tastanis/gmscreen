import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approach} from '../effigy-approach.js';

const east=[-983.47158,-533.37895],campus=[0,-242.48711],axis=[.85923458,.5115818];
const road=approach(east,campus,axis);
const a=(campus[0]-east[0])/road.length,b=(campus[1]-east[1])/road.length;

test('the approach meets the last bay on axis and returns to the original campus walk',()=>{
  const t=30*(axis[0]*a+axis[1]*b);
  assert.ok(Math.abs(road.offset(t)-30*(axis[1]*a-axis[0]*b))<1e-4);
  assert.ok(road.width(t)>10.6);
  assert.equal(road.offset(116),0);
  assert.ok(Math.abs(road.width(552)-10.5)<1e-6);
});

for(const spacing of [4.3,7.9])test('deck and road share a continuous grade on grid '+spacing,()=>{
  const nx=210,nz=112,n=nx*nz,dx=spacing,dz=spacing;
  const H=new Float32Array(n),pos=new Float32Array(3*n),nor=new Float32Array(3*n),mat=new Float32Array(4*n);
  for(let i=0;i<n;i++){
    const x=i%nx*dx-115,z=Math.floor(i/nx)*dz-125;
    pos[3*i]=x+east[0];pos[3*i+2]=z+east[1];
    H[i]=pos[3*i+1]=(Math.abs(x*a+z*b-406)<20?65:20);
  }
  road.grade({H,pos,nor,nx,nz,dx,dz,mat},78.57);
  let landing=0,central=0;
  for(let i=0;i<n;i++){
    const x=pos[3*i]-east[0],z=pos[3*i+2]-east[1],t=a*x+b*z;
    assert.equal(pos[3*i+1],H[i]);
    if(t< -40||t>615)assert.equal(H[i],20);
    if(Math.abs(z*a-x*b-road.offset(t))>road.width(t))continue;
    if(t>27&&t<46){assert.ok(Math.abs(H[i]-78.98)<.01);landing++}
    if(t>395&&t<430){assert.ok(H[i]<36&&H[i]>28);central++}
    if(t>44&&t<551){
      assert.ok(Math.abs(H[i+1]-H[i])<dx*.26);
      assert.ok(Math.abs(H[i+nx]-H[i])<dz*.1);
      assert.equal(mat[4*i+3],1);
    }
  }
  assert.ok(landing>2&&central>2);
});
