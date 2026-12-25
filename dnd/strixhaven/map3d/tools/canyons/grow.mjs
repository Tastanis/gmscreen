// Lorehold's canyon country, grown: a tableland of hard and soft beds with rivers cutting into it (stream power, Braun and Willett's implicit scheme) for a finite time, so flat tops are left between the canyons.
import fs from 'fs';
const M=JSON.parse(fs.readFileSync('h.json')),FI=M.i1,FJ=M.j1,rd=(f,T)=>{const b=fs.readFileSync(f);return new T(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))},H=rd('h.f32',Float32Array),K=rd('K.u8',Uint8Array),W=rd('W.f32',Float32Array);
const q=1,ni=Math.floor(FI/q),nj=Math.floor(FJ/q),N=ni*nj,cell=M.dx*q,x0=-M.W/2,z0=-M.D/2;
const mul=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296},r=mul(+(process.argv[2]||5));
const {fbm,ridged}=await import('../run/land-code.mjs');const ss=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
const h0=new Float64Array(N),fix=new Uint8Array(N),w=new Float32Array(N);
for(let j=0;j<nj;j++)for(let i=0;i<ni;i++){let s=0,k=0,ww=0;for(let b=0;b<q;b++)for(let a=0;a<q;a++){const m=(j*q+b)*FI+i*q+a;s+=H[m];k|=K[m];ww+=W[m]}const n=j*ni+i;h0[n]=s/q/q;w[n]=ww/q/q;fix[n]=k||w[n]<.3?1:0}
// how far each free cell is from ground that must not move
const D=new Float32Array(N).fill(1e3);for(let n=0;n<N;n++)if(fix[n])D[n]=0;const SQ=Math.SQRT2;
for(let j=1;j<nj;j++)for(let i=0;i<ni;i++){const n=j*ni+i;if(i)D[n]=Math.min(D[n],D[n-1]+1,D[n-ni-1]+SQ);D[n]=Math.min(D[n],D[n-ni]+1);if(i<ni-1)D[n]=Math.min(D[n],D[n-ni+1]+SQ)}
for(let j=nj-2;j>=0;j--)for(let i=ni-1;i>=0;i--){const n=j*ni+i;if(i<ni-1)D[n]=Math.min(D[n],D[n+1]+1,D[n+ni+1]+SQ);D[n]=Math.min(D[n],D[n+ni]+1);if(i)D[n]=Math.min(D[n],D[n+ni-1]+SQ)}
// the tableland before the rivers: the old lie of the land, smoothed, lifted away from the places, stepped in broad levels
const blur=(a,R)=>{let s=a.slice(),t=new Float64Array(N);for(let p=0;p<2;p++){for(let j=0;j<nj;j++)for(let i=0;i<ni;i++){let v=0,c=0;for(let d=-R;d<=R;d++){const e=i+d;if(e>=0&&e<ni){v+=s[j*ni+e];c++}}t[j*ni+i]=v/c}for(let j=0;j<nj;j++)for(let i=0;i<ni;i++){let v=0,c=0;for(let d=-R;d<=R;d++){const e=j+d;if(e>=0&&e<nj){v+=t[e*ni+i];c++}}s[j*ni+i]=v/c}}return s};
const sm=blur(h0,12),z=new Float64Array(N);const X=i=>x0+(i+.5)*cell,Zz=j=>z0+(j+.5)*cell;
for(let j=0;j<nj;j++)for(let i=0;i<ni;i++){const n=j*ni+i;if(fix[n]){z[n]=h0[n];continue}const d=D[n]*cell,x=X(i),y=Zz(j);
  let P=sm[n]*.8+22+78*ss(6,80,d)*ss(.3,.7,w[n])+34*fbm(x/230+3,y/230-8,2);
  const lev=[40,88,138,186,238,292];let best=lev[0];for(const l of lev)if(Math.abs(l-P)<Math.abs(best-P))best=l;P=P*.2+best*.8;z[n]=P+4*fbm(x/110,y/110,2)+.5*r()}
const sheet=z.slice();
// board edge: two canyon mouths, otherwise the tableland runs off the edge
const nb=[-1,1,-ni,ni,-ni-1,-ni+1,ni-1,ni+1],nd=[1,1,1,1,SQ,SQ,SQ,SQ];
const base=new Uint8Array(N);for(let n=0;n<N;n++)base[n]=fix[n];
for(const [mx,mz,l] of [[-1890,-1452,34],[-1890,-560,40]]){const i=0,j=Math.round((mz-z0)/cell);for(let k=-1;k<=1;k++){const n=(j+k)*ni+i;if(!fix[n]){base[n]=1;z[n]=l}}}
const heap=new Int32Array(N+1),key=new Float64Array(N);let hn=0;const push=n=>{let i=++hn;while(i>1){const p=i>>1;if(key[heap[p]]<=key[n])break;heap[i]=heap[p];i=p}heap[i]=n},pop=()=>{const t=heap[1],l=heap[hn--];if(hn){let i=1;for(;;){let c=i*2;if(c>hn)break;if(c<hn&&key[heap[c+1]]<key[heap[c]])c++;if(key[heap[c]]>=key[l])break;heap[i]=heap[c];i=c}heap[i]=l}return t};
const rec=new Int32Array(N),len=new Float32Array(N),A=new Float64Array(N),seen=new Uint8Array(N),ord=new Int32Array(N);
// beds: [top, erodibility]; hard beds hold the rims
const beds=[[30,1.4],[62,.42],[76,1.7],[124,.34],[138,1.8],[182,.38],[198,1.7],[246,.4],[262,1.6],[400,.4]];
const dip=(x,y)=>.022*x-.016*y+9*Math.sin(x*.0043+1.3)*Math.sin(y*.0051)+38;
const ero=(v,x,y)=>{v+=dip(x,y)-dip(-1200,-900);for(const [t,k] of beds)if(v<t)return k;return .4};
const steps=+(process.argv[3]||70),KE=+(process.argv[4]||.05),m=.5,Ac=+(process.argv[5]||40);
for(let t=0;t<steps;t++){
  seen.fill(0);hn=0;let c=0;for(let n=0;n<N;n++)if(base[n]){key[n]=z[n];push(n);seen[n]=1;rec[n]=n}
  while(hn){const n=pop();ord[c++]=n;const i=n%ni,j=(n-i)/ni;for(let k=0;k<8;k++){const a=i+[-1,1,0,0,-1,1,-1,1][k],b=j+[0,0,-1,1,-1,-1,1,1][k];if(a<0||b<0||a>=ni||b>=nj)continue;const e=b*ni+a;if(seen[e])continue;seen[e]=1;key[e]=Math.max(z[e],key[n]+1e-4);rec[e]=n;len[e]=nd[k];push(e)}}
  // steepest way down where there is one; otherwise the way the flood came
  for(let q=0;q<c;q++){const n=ord[q];if(base[n])continue;const i=n%ni,j=(n-i)/ni;let bs=0,bk=-1;for(let k=0;k<8;k++){const a=i+[-1,1,0,0,-1,1,-1,1][k],b=j+[0,0,-1,1,-1,-1,1,1][k];if(a<0||b<0||a>=ni||b>=nj)continue;const e=b*ni+a,s=(key[n]-key[e])/nd[k];if(s>bs){bs=s;bk=k;rec[n]=e;len[n]=nd[k]}}}
  A.fill(1);for(let q=c-1;q>=0;q--){const n=ord[q];if(rec[n]!==n)A[rec[n]]+=A[n]}
  for(let q=0;q<c;q++){const n=ord[q];if(base[n])continue;const i=n%ni,j=(n-i)/ni,R=rec[n];const F=KE*ero(z[n],X(i),Zz(j))*Math.sqrt(Math.max(0,A[n]-Ac))/len[n];if(z[n]>z[R])z[n]=(z[n]+F*z[R])/(1+F)}
  if(t%3===0){const o=z.slice();for(let j=1;j<nj-1;j++)for(let i=1;i<ni-1;i++){const n=j*ni+i;if(base[n])continue;z[n]=o[n]+.02*(o[n-1]+o[n+1]+o[n-ni]+o[n+ni]-4*o[n])}}
}
// a river also wears its canyon wide: a flat floor in proportion to the water it carries, and steep walls up from it
{const o=z.slice(),RR=9;for(let j=1;j<nj-1;j++)for(let i=1;i<ni-1;i++){const n=j*ni+i;if(base[n]||A[n]<Ac*1.6)continue;if(sheet[n]-o[n]<9)continue;const R=.6+.16*Math.sqrt(A[n]/Ac)+.5*fbm(i/6,j/6,2);for(let b=-RR;b<=RR;b++)for(let a=-RR;a<=RR;a++){const I=i+a,J=j+b;if(I<0||J<0||I>=ni||J>=nj)continue;const e=J*ni+I;if(base[e])continue;const d=Math.hypot(a,b)-R,c=o[n]+Math.max(0,d)*cell*2.1;if(c<z[e])z[e]=c}}}
// loose rock comes to rest: nothing steeper than about sixty degrees between neighbours on this coarse grid
for(let p=0;p<30;p++)for(let j=1;j<nj-1;j++)for(let i=1;i<ni-1;i++){const n=j*ni+i;for(let k=0;k<8;k++){const e=n+nb[k],lim=2.2*cell*nd[k],dv=z[n]-z[e]-lim;if(dv>0){const m2=.25*dv;if(!base[n])z[n]-=m2;if(!base[e])z[e]+=m2}}}
fs.writeFileSync('grown.f32',Buffer.from(Float32Array.from(z).buffer));fs.writeFileSync('area.f32',Buffer.from(Float32Array.from(A).buffer));fs.writeFileSync('dist.f32',Buffer.from(D.buffer));fs.writeFileSync('sheet.f32',Buffer.from(Float32Array.from(sheet).buffer));
fs.writeFileSync('grown.json',JSON.stringify({ni,nj,cell,x0,z0}));let mx=0;for(const v of A)mx=Math.max(mx,v);console.log(ni,nj,'largest river',mx);
