import * as T from 'three';

// One metre per model unit. The same sections, tailored to the animation
// pivots, make both the close miniature and the low-cost street silhouette.
// Colour is linear here; a dye number multiplies the vertex colour per actor.
const COAT=1,TRIM=2,SKIN=3,HAIR=4,FIRE=5;
const brass=0xc9974b,gilt=0xffd985,ink=0x242035,leather=0x603a32,welt=0x98613c,linen=0xffebbf;
const {sin,cos,abs,pow,PI}=Math,tau=PI*2;
const v=(x,y,z)=>new T.Vector3(x,y,z);
const cache=new Map();
export function miniature(near){
 if(cache.has(near))return cache.get(near);
 const positions=[],colours=[],tone=[],elements=[],hues=new Map();
 const n=(fine,street)=>near?fine:street;
 function vertex(j,c,x,y,z,w=1){
   positions.push(x,y,z);
   tone.push(j,c<=5?c:0);
   if(!hues.has(c))hues.set(c,new T.Color(c<=5?0xffffff:c));
   const a=hues.get(c);
   if(typeof w==='number')colours.push(a.r*w,a.g*w,a.b*w);
   else colours.push(a.r*w[0],a.g*w[1],a.b*w[2]);
 }
 // Rows run across the front from left to right. Leave the edges open
 // for fabric, flags and the thin goldwork on the coat.
 function surface(j,c,nx,ny,fn,closed=true){
   const first=positions.length/3,k=closed?nx:nx+1;
   for(let i=0;i<=ny;i++)for(let h=0;h<k;h++){
     const t=h/nx,r=i/ny;
     vertex(j,c,...fn(t,r,i,h));
     if(!i||(!closed&&h===nx))continue;
     const a=first+(i-1)*k+h,b=first+(i-1)*k+(h+1)%k;
     elements.push(a,b,a+k,a+k,b,b+k);
   }
 }
 // y, half width, half depth, forward, right, value
 function loft(j,c,rs,N=n(12,7),alter){
   surface(j,c,N,rs.length-1,(t,u,i)=>{
     const [y,w,d,z=0,x=0,tint=1]=rs[i],a=t*tau,s=sin(a),f=cos(a);
     const q=[x+s*w,y,z+f*d,tint];
     return alter?alter(q,s,f,a,u,i):q;
   });
 }
 function oval(j,c,x,y,z,w,h,d,rz=0,ry=0,N=n(8,5),M=n(5,3),brightness=1){
   surface(j,c,N,M,(t,u)=>{
     const b=PI*(u-.5),r=cos(b),e=w*sin(t*tau)*r,f=sin(b)*h,g=d*cos(t*tau)*r;
     const a=e*cos(rz)-f*sin(rz);
     return [x+a*cos(ry)+g*sin(ry),y+f*cos(rz)+e*sin(rz),z+g*cos(ry)-a*sin(ry),brightness*(.9+.19*sin(b))];
   });
 }
 // Parallel transport keeps the section from rolling as a curl, finger
 // or welt turns through a vertical tangent. [x,y,z,radius,brightness]
 function cord(j,c,ps,N=n(6,4),flatten=1){
   let a,b;
   surface(j,c,N,ps.length-1,(t,u,i,h)=>{
     const r=ps[i][3],tint=ps[i][4]??1;
     if(!h){
       const tangent=v(...ps[Math.min(i+1,ps.length-1)]).sub(v(...ps[Math.max(0,i-1)])).normalize();
       if(!a)a=abs(tangent.x)<.9?v(1,0,0):v(0,1,0);
       b=v(0,0,0).crossVectors(a,tangent).normalize();
       a=v(0,0,0).crossVectors(tangent,b).normalize();
     }
     const w=r*sin(t*tau),d=r*cos(t*tau)*flatten;
     return [ps[i][0]+a.x*w+b.x*d,ps[i][1]+a.y*w+b.y*d,ps[i][2]+a.z*w+b.z*d,tint];
   });
 }
 function rim(j,c,x,y,z,w,d,r,N=n(18,8),M=n(6,3),bend=null){
   const ps=[];
   for(let i=0;i<=N;i++){
     const a=(i-.543)*tau/N;
     ps.push([x+w*sin(a),y+(bend?.(a)||0),z+d*cos(a),r]);
   }
   cord(j,c,ps,M);
 }
 function panel(j,c,x,y,z,w,h,d,rx=0,ry=0,rz=0,bevel=.072){
   const mat=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz));
   const points=near?[[-1,1-bevel],[-1+bevel,1],[1-bevel,1],[1,1-bevel],[1,-1+bevel],[1-bevel,-1],[-1+bevel,-1],[-1,-1+bevel]]:[[-1,1],[1,1],[1,-1],[-1,-1]];
   surface(j,c,points.length,3,(t,u,i,k)=>{
     const [a,b]=points[k],e=i===0?0:i===3?0:.5;
     const p=v(a*w*e,u<.5?-h*.5:h*.5,b*d*e).applyMatrix4(mat);
     return [x+p.x,y+p.y,z+p.z,.75+u*.31];
   });
 }
 function disc(j,c,x,y,z,r,h,t=r,N=8){
   loft(j,c,[[y-h/2,0,0,z,x,.7],[y-h/2,r,r,z,x,.84],[y+h/2,t,t,z,x],[y+h/2,0,0,z,x,1.1]],N);
 }

 // Sections taper below the cheekbones and broaden at the temples. Carve
 // paired sockets and a nasal bridge into the same continuous face.
 function portrait(){
   const skull=near?[
     [1.469,0,0,.076,0,.55],[1.478,.043,.062,.067,0,.78],
     [1.499,.075,.089,.046,0,.96],[1.522,.096,.108,.032],
     [1.55,.113,.12,.022],[1.577,.123,.129,.018],[1.598,.125,.132,.016],
     [1.621,.124,.133,.014],[1.637,.124,.135,.014],[1.654,.125,.136,.013],
     [1.681,.126,.136,.012],[1.711,.12,.127,.011,0,.84],
     [1.748,.103,.112,.006,0,.73],[1.777,.072,.08,.002],[1.792,0,0,0]
   ]:[[1.47,0,0,.074],[1.50,.076,.095,.044],[1.58,.124,.132,.017],[1.68,.126,.14,.01],[1.772,.091,.091],[1.79,0,0]];
   loft(1,SKIN,skull,n(36,9),([x,y,z,b],s,f)=>{
     if(f<.1||!near)return [x,y,z,b];
     const at=(u,v,w,h)=>Math.exp(-(((abs(x)-u)/w)**2+((y-v)/h)**2));
     const hollow=at(.052,1.619,.032,.016),brow=at(.053,1.647,.044,.013);
     const cheek=at(.068,1.586,.041,.03),bridge=at(0,1.605,.018,.043);
     z+=.009*cheek-.013*hollow+.003*brow+.014*bridge+.006*at(0,1.54,.037,.036);
     const l=b*(1-.35*hollow-.07*cheek-.11*at(0,1.526,.03,.005));
     return [x,y,z,[l+.07*cheek,l*(1-.14*cheek),l*(1-.18*cheek)]];
   });
   if(near){
     loft(1,SKIN,[[1.563,.004,.003,.146,0,.52],[1.569,.019,.008,.156,0,.65],[1.58,.016,.016,.16,0,1.08],
       [1.598,.012,.01,.154],[1.63,.009,.007,.143]],10);
     for(const d of [-1,1]){
       oval(1,SKIN,d*.014,1.573,.155,.009,.0065,.009);
       oval(1,0x5a2d2d,d*.012,1.57,.164,.0042,.0017,.0023);
     }
     cord(21,0x934c45,[[-.033,1.544,.143,.0006],[-.015,1.5395,.151,.0038],[0,1.539,.153,.0028],[.014,1.54,.152,.0036],[.034,1.546,.143,.0006]]);
     cord(21,SKIN,[[-.03,1.542,.144,.0006],[0,1.534,.15,.005,.89],[.033,1.544,.144,.0006]]);
     cord(21,0x562e2d,[[-.034,1.544,.144,.0005],[-.013,1.537,.153,.0016],[.01,1.537,.153,.0016],[.035,1.546,.144,.0005]],4);
   }
   for(const d of [-1,1]){
     oval(1,SKIN,.123*d,1.592,-.001,.019,.038,.023,-d*.31,0,n(9,5));
     if(near){
       oval(1,SKIN,.135*d,1.59,.014,.01,.023,.008,-d*.25,d*.4,7,4,.56);
       oval(1,gilt,.13*d,1.563,.015,.006,.007,.007);
       // Eyes taper at the tear ducts. The upper lash and brow cast their
       // own shadow. The eyes have a common blink pivot (channel 17).
       const X=.052*d;
       // Fine wire frames curl from each hinge back over the ear.
       const rimPoints=[];
       for(let i=0;i<=16;i++){
         const a=i*tau/16,f=cos(a);
         rimPoints.push([X+.043*f,1.615+.033*sin(a),.163-.011*f*d,.0028]);
       }
       cord(22,0x6f4627,rimPoints,5);
       cord(22,0x6f4627,[[d*.093,1.625,.152,.003],[d*.129,1.635,.045,.003],[d*.135,1.621,-.026,.003]],5);
       if(d>0)cord(22,brass,[[-.013,1.623,.173,.003],[0,1.631,.171,.003],[.013,1.623,.173,.003]]);

       oval(17,0xfbe8cb,X,1.615,.13,.026,.0103,.009,d*.065,d*.45,12,6);
       oval(17,0x553027,X,1.6155,.136,.0117,.0112,.0065,0,d*.43,9);
       oval(17,0x241926,X-.001*d,1.615,.14,.0069,.008,.004,0,d*.43,8);
       oval(17,0xfff3df,X-.003,1.62,.144,.0029,.0029,.0021,0,0,5,3,1.8);
       cord(17,0x381d29,[[d*.024,1.613,.145,.0005],[d*.036,1.623,.145,.0027],[d*.053,1.627,.139,.0031],[d*.071,1.625,.127,.0036],[d*.086,1.623,.112,.0004]],5);
       cord(1,HAIR,[[d*.022,1.641,.15,.0015,.6],[d*.036,1.645,.147,.0054,.57],[d*.062,1.649,.137,.0051,.65],[d*.084,1.644,.117,.0028,.73],[d*.092,1.64,.107,.0007,.68]],6);
     }else oval(1,0x321e29,.055*d,1.616,.136,.018,.012,.01,0,d*.4,5,3);
   }
 }

 function hair(){
   // The hairline follows the temple and dips low at the nape. All styles
   // share a close cap, with highlights combed from the crown.
   loft(1,HAIR,[[1.668,.125,.131,0,0,.48],[1.706,.142,.151,-.003],[1.752,.132,.14,-.008],[1.797,.105,.108,-.019],[1.818,.055,.068,-.023],[1.824,0,0,-.024]],n(26,9),
    ([x,y,z,b],s,f,a,t,i)=>{
     const seam=.5-.5*f, comb=sin(a*14+t*3);
     const r=1+.008*comb;
     return [x*r,y-(.259*seam+.035*pow(abs(s),8)+.009*sin(3*a))*pow(1-t,2),z*r,
       b*(.88+.153*comb+.118*sin(6*a))+t*.15];
    });
   for(const d of [-1,1]){
     cord(1,HAIR,[[d*.078,1.785,-.005,.04],[d*.111,1.731,.027,.043],[d*.125,1.673,.051,.029],[d*.119,1.595,.046,.004,.58]],n(8,4));
     cord(1,HAIR,[[d*.116,1.707,-.043,.044],[d*.115,1.647,-.059,.044],[d*.104,1.55,-.065,.032],[d*.098,1.514,-.048,.002]],n(7,4));
   }
   // Short swept fringe with a broken contour. Both bind points lie under
   // the cap, so the brow stays clear when the head turns.
   const lock=(j,c,points,shine=.97)=>{
    cord(j,c,points.map(([x,y,z,r],i)=>[x,y,z,r,shine*(.65+.55*sin(PI*i/(points.length-1)))]),n(8,4),.8);
    if(near)cord(j,c,points.map(([x,y,z,r],i)=>[x+.124*r,y+.188*r,z+r*.72,.0023*sin(.04+3.06*i/(points.length-1)),1.44*shine]),4);
   };
   // Close-cropped curls and a widow's peak on the short-haired style.
   for(let q=0;q<n(13,6);q++){
     const a=q*2.4,rr=.117*Math.sqrt(q/n(13,6));
     oval(20,HAIR,rr*sin(a),1.792-rr*.355+.008*sin(q*2),rr*cos(a),.05,.05+.016*cos(q),.059,a,.1,n(9,5),n(6,3),.95+.12*sin(q));
   }
   for(let i=-2;i<=2;i++){
     const x=.045*i;
     oval(20,HAIR,x,1.737-.021*sin(i*2.5),.118-.04*abs(i*.5),.049,.052,.044,i,0,n(8,4),n(5,3));
   }
   lock(23,HAIR,[[.067,1.762,.065,.022],[.032,1.759,.11,.046],[-.029,1.744,.134,.041],[-.086,1.701,.123,.028],[-.092,1.652,.101,.001]]);
   lock(23,HAIR,[[.049,1.743,.081,.018],[.012,1.725,.134,.032],[-.037,1.708,.143,.023],[-.065,1.681,.138,.011],[-.063,1.655,.121,.001]],1.22);
   lock(23,HAIR,[[.04,1.748,.077,.02],[.067,1.735,.113,.031],[.102,1.693,.09,.023],[.12,1.644,.061,.001]],.91);
   if(near){
     for(let i=0;i<8;i++){
       const a=i*.56-.28,dx=cos(a),dz=-sin(a);
       const f=dz<0?.094:.024;
       cord(1,HAIR,[[.045,1.791,.018,.023],[.097*dx,1.787,.104*dz-.017,.029],[.143*dx,1.693,.144*dz-.012,.017],[.132*dx,1.598-f,.12*dz,.001]],6,.74);
     }
   }
   // A braided bun, long layered hair, or a folded scholar's cap.
   oval(11,HAIR,0,1.777,-.114,.095,.098,.108,0,0,n(12,6),n(8,5));
   rim(11,brass,0,1.748,-.115,.094,.091,.009);
   if(near)for(let i=0;i<8;i++){
     const a=i*tau/8;
     cord(11,HAIR,[[.058*sin(a),1.735,-.115+.067*cos(a),.023,.55],
       [.088*sin(a+.5),1.79,-.117+.094*cos(a+.5),.028],
       [.065*sin(a+.99),1.844,-.114+.068*cos(a+.99),.024,1.31],[0,1.86,-.114,.013]],7);
   }
   cord(11,brass,[[-.119,1.718,-.111,.002],[.134,1.813,-.102,.006]],5);
   oval(11,gilt,.138,1.815,-.102,.012,.012,.011);
   loft(12,HAIR,[[1.252,.072,.02,-.213,0,.45],[1.351,.138,.05,-.202],[1.497,.15,.062,-.161],[1.63,.15,.063,-.104],[1.735,.139,.089,-.056],[1.792,.079,.061,-.015]],n(14,7),
     ([x,y,z,b],s,f,a,t)=>[x,y+.092*abs(s)*(1-t),z+sin(a*10+t*3)*.005,b*(.89+.21*sin(a*10+t*3))]);
   for(let d of [-1,1])lock(12,HAIR,[[.095*d,1.697,.029,.028],[.133*d,1.596,.041,.025],[.141*d,1.519,.079,.029],[.103*d,1.414,.121,.021],[.126*d,1.331,.147,.001]]);
   loft(13,COAT,[[1.732,.127,.133],[1.738,.246,.253],[1.753,.244,.252],[1.76,.162,.167],[1.813,.151,.155,0,.002],
     [1.892,.114,.122,-.006,.015],[1.981,.077,.08,-.017,.038],[2.044,.037,.04,-.025,.087],[2.067,.021,.021,-.04,.139],[2.049,.001,.001,-.044,.2]],n(17,9),
     ([x,y,z,b],s,f,a,t,i)=>[x,y+(i===1||i===2?.024*sin(a*2+.32):.006*sin(a*2)),z,b*(.92+.12*sin(a*6+t*2))]);
   rim(13,gilt,0,1.748,0,.246,.254,.0045,n(24,10),4,a=>.024*sin(a*2+.32));
   loft(13,TRIM,[[1.767,.166,.17,0],[1.813,.154,.158,0,.002]],n(18,8));
   oval(13,brass,-.102,1.795,.128,.032,.032,.013,.1,-.7);
   oval(13,TRIM,-.111,1.795,.136,.02,.02,.011,.1,-.7);
   if(near){
     cord(13,gilt,[[-.102,1.79,.134,.004],[-.19,1.977,.102,.001]],5);
     cord(13,linen,[[-.126,1.835,.127,.002],[-.154,1.868,.115,.018],[-.16,1.928,.098,.022],[-.192,1.99,.095,.0005]],7,.34);
   }
 }

 function tailoring(){
   const V=near?20:8;
   // Slightly pinched waist. The top of the skirt is behind the belt.
   loft(0,COAT,[[.946,.17,.123,0,0,.64],[1.017,.17,.12],[1.099,.171,.119,0,0,.84],[1.249,.196,.139,.002],[1.322,.206,.144,.005],[1.393,.218,.128],[1.422,.192,.116],[1.458,.086,.085],[1.459,0,0]],V);
   const cloth=([x,y,z,b],s,f,a,t)=>{
     let g=(1-t)*(.047*sin(12*a+.5)+.022*sin(7*a));
     return [x*(1+g+.063*(1-t)),y+.033*f*(1-t),z*(1+g+.15*(1-t)),b*(1+g*2.7)];
   };
   loft(25,COAT,[[.747,.239,.171],[.796,.227,.162],[.899,.21,.143],[1.005,.166,.12,0,0,.47]],n(32,10),cloth);
   loft(25,TRIM,[[.755,.242,.174],[.786,.237,.171]],n(32,10),(q,s,f,a,t)=>cloth(q,s,f,a,t*.09));
   loft(0,SKIN,[[1.411,.081,.069],[1.475,.065,.061],[1.538,.067,.066,.015]],n(12,6));
   loft(0,linen,[[1.395,.119,.127,.008],[1.446,.098,.101,.009],[1.477,.09,.084,.008]],V);
   loft(0,COAT,[[1.362,.225,.158,-.034],[1.405,.249,.164,-.021],[1.445,.16,.152,-.019],[1.478,.134,.134,-.013]],V,
    ([x,y,z,b],s,f)=>[x,y-.083*Math.max(0,f)**3,z,b]);
   // Silk placket, collar points, contrasting stole and gold piping.
   const front=(j,c,rows)=>{
     surface(j,c,n(5,2),rows.length-1,(t,u,i)=>{
       const [x,y,z,w,g=0,f=1]=rows[i];
       return [x+w*(t*2-1),y,z+g*(t*2-1)+.004*sin(PI*t),f*(.81+.25*sin(PI*t))];
     },false);
   };
   front(0,linen,[[0,1.178,.137,.008],[0,1.334,.161,.084],[0,1.434,.128,.071],[0,1.468,.093,.059]]);
   for(const d of [-1,1]){
     const lapel=[[d*.031,1.04,.122,.022,-.004*d],[d*.067,1.207,.131,.034,-.013*d],
       [d*.103,1.318,.143,.042,-.024*d],[d*.123,1.402,.114,.042,-.026*d],[d*.105,1.453,.064,.028,-.022*d]];
     front(0,TRIM,lapel);
     if(near){
       cord(0,gilt,lapel.map(([x,y,z,w,g])=>[x+w*d*.77,y,z+g*d*.77+.005,.0035]),4);
       front(0,0xfff3d6,[[d*.051,1.351,.172,.003],[d*.058,1.412,.157,.04,-.017*d],[d*.069,1.466,.092,.024,-.023*d]]);
     }
   }
   front(0,TRIM,[[0,1.24,.152,.005],[0,1.262,.161,.024],[0,1.371,.167,.012],[0,1.397,.149,.026]]);
   oval(0,brass,0,1.381,.165,.025,.021,.014);
   oval(0,gilt,.116,1.374,.15,.031,.034,.016,0,.4);
   if(near){
     oval(0,TRIM,.121,1.374,.158,.022,.025,.014,0,.4);
     for(let i=0;i<4;i++)oval(0,brass,.001,1.069+i*.04,.13+.005*i,.008,.008,.008);
     const chain=[];
     for(let i=0;i<9;i++)chain.push([.114-i*.028,1.36-.083*sin(PI*i/8),.165+.024*sin(PI*i/8),.0032]);
     cord(0,gilt,chain,4);
   }
   loft(0,leather,[[.972,.196,.146],[1.026,.185,.139]],V);
   if(near)for(let k=0;k<2;k++)rim(0,welt,0,.976+k*.048,0,.195-k*.01,.145-k*.005,.004,20,4);
   panel(0,brass,0,.999,.145,.076,.056,.016);
   if(near)panel(0,leather,0,.999,.152,.052,.034,.011);
   oval(0,gilt,0,.999,.155,.013,.011,.006);

   // Two scored flaps and a brass latch on a leather belt purse.
   if(near){
     panel(24,leather,-.187,.933,.116,.108,.143,.069,-.13,-.92,.073);
     panel(24,welt,-.21,.956,.134,.118,.064,.036,-.13,-.92,.073);
     oval(24,brass,-.227,.935,.146,.012,.012,.009,0,-.92);
   }
   // The mantle hangs from both shoulders. A pair of offset folds breaks
   // up the gold edge on the walk cycle. Face the strip toward the back.
   const cloak=(t,u,d=0)=>{
      const q=t*2-1,y=1.422-u*(.823-.114*abs(q)+.017*sin(t*PI*3));
      const x=(.194+.089*u-.044*sin(u*PI))*q;
      const pleat=.021*cos(t*PI*10+sin(t*PI)*1.3)*(.55+.45*u);
      return [x,y,-.183-.147*u-.068*u*u+.111*q*q+pleat-d,.88-pleat*6.8+.079*(1-u)];
   };
   const N=n(26,8),H=n(10,4);
   surface(2,COAT,N,H,(t,u)=>cloak(t,u),false);
   surface(2,COAT,N,H,(t,u)=>cloak(1-t,u,-.0035),false);
   surface(2,TRIM,N,1,(t,u)=>cloak(t,.943+u*.041,.005),false);
   for(let d of [0,1])surface(2,TRIM,1,H,(t,u)=>cloak(d*.965+t*.034,u,.005),false);
   if(near)for(let i=0;i<3;i++){
      const rows=Array.from({length:7},(_,k)=>[.5+(.055*i-.106)*(1-k/6)+k*.01,.18+i*.035+.213*(k/6)]);
      cord(2,gilt,rows.map(([t,u],k)=>[...cloak(t,u,.018).slice(0,3),.002+.008*sin(PI*k/6)]),6);
   }
 }

 function limbs(d){
   const j=d<0?3:7,x=.27*d;
   const C=n(12,6);
   // The elbow and knee sit under rounded overlapping cuffs.
   loft(j,COAT,[[1.064,.001,.001,.012,x],[1.074,.046,.051,.012,x],[1.118,.072,.075,.01,x, .76],
     [1.245,.08,.086,.001,d*.247],[1.329,.09,.096,0,d*.23],[1.397,.088,.092,0,.215*d],[1.437,.058,.073,0,.201*d],[1.451,0,0,0,.199*d]],C);
   loft(j,COAT,[[1.326,.101,.107,0,.227*d, .82],[1.389,.101,.114,0,.22*d],[1.425,.083,.086,0,.204*d],[1.451,.044,.054,0,.186*d],[1.45,0,0,0,.18*d]],C);
   loft(j,TRIM,[[1.323,.102,.107,0,.229*d],[1.351,.104,.114,0,.226*d]],C);
   if(near)rim(j,brass,.228*d,1.318,0,.102,.107,.004,14,4);
   loft(j+1,COAT,[[.829,.066,.069,.018,x],[.888,.067,.072,.016,x],[.969,.078,.08,.013,x],[1.043,.082,.085,.012,x],[1.095,.069,.07,.012,x],[1.134,.042,.041,.012,x],[1.142,0,0,.012,x]],C);
   loft(j+1,TRIM,[[.844,.069,.074,.018,x],[.874,.072,.079,.016,x],[.912,.075,.078,.016,x]],C);
   if(near){
     rim(j+1,gilt,x,.909,.016,.075,.079,.004,12,4);
     oval(j+1,gilt,x+d*.07,.874,.026,.008,.011,.011);
     disc(j+1,linen,x,.837,.018,.065,.025,.061,10);
   }
   const z=.024;
   oval(j===3?26:27,SKIN,x,.788,z,.044,.066,.054,.04,0,n(9,5),n(6,4));
   if(near){
     for(let q=0;q<4;q++){
       const f=z+.035-q*.023,b=.713+.009*abs(q-1.1)+q*.002;
       cord(j===3?26:27,SKIN,[[x+.003*d,.779,f,.014],[x+.018*d,.752,f,.014],[x+.011*d,b+.011,f,.012],[x-.018*d,b,f,.011],[x-.035*d,b+.01,f,.003]],6);
     }
     cord(j===3?26:27,SKIN,[[x,.808,.052,.011],[x-.029*d,.782,.068,.022],[x-.047*d,.757,.063,.017],[x-.047*d,.747,.057,.007]],7);
   }
   const leg=.106*d;
   loft(j+2,ink,[[.412,0,0,0,leg],[.442,.071,.081,.004,leg],[.502,.082,.089,0,leg],
      [.594,.084,.092,0,leg],[.776,.096,.114,0,leg],[.89,.092,.108,0,leg],[.927,0,0,0,leg]],C);
   loft(j+3,leather,[[.064,.061,.074,-.002,leg],[.148,.063,.066,-.003,leg,.61],[.195,.061,.064,-.005,leg],
      [.321,.078,.082,-.01,leg],[.417,.082,.081,0,leg],[.451,.078,.077,0,leg],[.495,.063,.068,0,leg],[.532,0,0,0,leg]],C);
   loft(j+3,welt,[[.369,.087,.086,-.003,leg,.57],[.412,.093,.088,0,leg],[.421,.077,.077,0,leg]],C);
   if(near){
     oval(j+3,brass,leg+d*.092,.396,.012,.007,.015,.014);
     disc(j+3,0x432822,leg,.173,-.009,.071,.028,.071,10);
     rim(j+3,welt,leg,.192,-.005,.069,.07,.005,10,4);
   }
   const foot=d<0?28:29;
   const toe=([x,y,z,b],s,f)=>[x,y+Math.max(0,f)**4*.012,z,b];
   loft(foot,0x362127,[[.006,0,0,.066,leg],[.006,.083,.146,.066,leg],[.036,.084,.144,.063,leg],[.037,0,0,.063,leg]],C,toe);
   loft(foot,leather,[[.034,.082,.143,.064,leg],[.077,.078,.139,.065,leg],[.11,.072,.101,.029,leg],[.149,.064,.071,0,leg],[.156,0,0,0,leg]],C,toe);
 }

 function props(){
   // The far edge of a reader's book is raised. The spine remains between
   // the hands and the text faces the reader. Both covers have gilt tooling.
   const tilt=-.424,roof=.192;
   const book=(d,u,h,z)=>[d*(u*cos(roof)-h*sin(roof)),
     1.137+(u*sin(roof)+h*cos(roof))*cos(tilt)-z*sin(tilt),
     .38+(u*sin(roof)+h*cos(roof))*sin(tilt)+z*cos(tilt)];
   for(let d of [-1,1]){
     const page=(c,u,h,z,w,y,l)=>panel(14,c,...book(d,u,h,z),w,y,l,tilt,0,d*roof);
     page(0x6e2f29,.12,0,0,.247,.025,.332);
     page(0xf4d9a3,.115,.028,0,.232,.04,.315);
     if(!near)continue;
     page(0xf9e6b8,.115,.047,0,.229,.006,.309);
     for(let i=0;i<9;i++){
       page(i===0?0x9c5140:0x936847,.112,.052,.119-i*.264/9,i%4===0?.108:.16,.003,i?.004:.012);
     }
     for(const a of [-1,1]){
       page(gilt,.217,.005,a*.142,.042,.027,.037);
       page(gilt,.125,-.014,.133*a,.175,.003,.0057);
       page(gilt,.125+.087*a,-.014,0,.0057,.003,.269);
     }
     page(brass,.125,-.014,0,.040,.006,.072);
     page(gilt,.125,-.019,0,.014,.007,.093);
   }
   panel(14,0x733b25,0,1.134,.384,.027,.05,.336,tilt);
   if(near){
     for(let i=-1;i<2;i++)panel(14,gilt,0,1.135+.046*i,.383+.10*i,.032,.055,.012,tilt);
     panel(14,TRIM,.031,1.041,.237,.022,.008,.127,-1.04,0,.08);
   }
   // Bound volumes riding on one upturned forearm. Rounded spines face
   // out, with tooling and a ribbon at the foot of the larger book.
   for(let i=0;i<2;i++){
     const x=.079-.009*i,y=1.225+.067*i,z=.263-.012*i;
     const wide=.324-i*.054,deep=.204-i*.012,c=i?0x325455:0x652932;
     panel(30,linen,x,y,z,wide-.019,.05,deep-.009);
     for(let d of [-1,1])panel(30,c,x,y+d*.028,z,wide,.011,deep);
     panel(30,c,x,y,z+deep*.49,wide,.067,.023);
     if(near){
       for(let d of [-1,1])panel(30,brass,x+d*wide*.38,y,z+deep*.56,.008,.068,.01);
       panel(30,gilt,x,y,z+deep*.557,wide*.343,.016,.009);
       panel(30,leather,x-wide*.29,y,z+.002,.019,.074,deep+.032);
     }
   }
   // A turned foot, curved bowl and gilt rim around the moving coffee.
   loft(16,0xf4dfbd,[[-.104,0,0],[-.104,.072,.072],[-.087,.074,.074],[-.054,.093,.093],[.016,.101,.101],[.103,.109,.109],[.106,.097,.097],[.084,.096,.096]],n(20,8));
   disc(16,0x613621,0,.09,0,.098,.004,.098,n(18,8));
   rim(16,0xc69447,0,.098,0,.108,.108,.006,n(20,8),n(5,3));
   rim(16,0xc69447,0,-.084,0,.075,.075,.005,n(18,8),n(5,3));
   const loop=[];
   for(let i=0;i<=n(12,6);i++){
      const a=i*PI/n(12,6);loop.push([.075+.074*sin(a),.053*cos(a),-.048-.046*sin(a),.014]);
   }
   cord(16,linen,loop,n(8,4));
   // Different carried lights use the same animated grip.
   const x=.27,z=.431;
   disc(15,leather,x,1.4,z,.02,.94,.019,7);
   disc(15,brass,x,.932,z,.027,.047,.027,7);
   disc(15,brass,x,1.74,z,.034,.042,.034,7);
   disc(15,brass,x,1.834,z,.038,.117,.102);
   disc(15,gilt,x,1.892,z,.11,.018,.109);
   loft(15,FIRE,[[1.893,.018,.018,z,x],[1.938,.067,.067,z,x],[2.025,.074,.074,z,x],
     [2.114,.048,.046,z,x],[2.193,.007,.007,z,x]],n(10,6));
   // House lantern. Lorehold keeps a free flame and a bright yellow core.
   for(let k=0;k<5;k++){
     const a=tau*k/5;
     cord(18,brass,[[x+.094*cos(a),1.89,z+.094*sin(a),.008],
       [x+.111*cos(a),2.024,z+.111*sin(a),.009],[x+.084*cos(a),2.128,z+.084*sin(a),.008]],4);
   }
   disc(18,brass,x,2.125,z,.113,.021,.119);
   disc(18,ink,x,2.187,z,.125,.114,.023);
   oval(18,gilt,x,2.249,z,.025,.04,.025);
   oval(19,0xffdd6c,x,1.999,z+.051,.044,.1,.034);
 }
 // Under about sixteen screen pixels, keep the same animated silhouette.
 // These are the original tailoring and rig measurements, sampled only at
 // changes of outline. Hat, hair, cloak, books and the held light survive.
 function distant(){
   const shell=(j,c,r,n=5)=>loft(j,c,r,n);
   shell(0,COAT,[[.89,.182,.139],[1.01,.17,.125],[1.37,.232,.149],[1.432,.18,.135],[1.46,.01,.01]],7);
   shell(0,TRIM,[[1.367,.242,.157],[1.43,.217,.148]],7);
   shell(0,leather,[[.955,.19,.142],[1.017,.188,.143]],6);
   shell(25,COAT,[[.752,.245,.172],[1.01,.169,.131]],7);
   shell(1,SKIN,[[1.417,.084,.077],[1.514,.094,.137,.035],[1.635,.152,.161],[1.731,.112,.119]],7);
   shell(1,HAIR,[[1.656,.147,.158],[1.758,.151,.162],[1.821,.02,.032]],7);
   shell(11,HAIR,[[1.739,.051,.053,-.081],[1.82,.099,.094,-.081],[1.924,.022,.023,-.073]]);
   shell(12,HAIR,[[1.379,.13,.059,-.13],[1.693,.156,.116,-.066]]);
   shell(13,COAT,[[1.738,.27,.271],[1.757,.17,.168],[1.839,.14,.13],[2.063,.012,.009,-.075,.091]],7);
   shell(13,TRIM,[[1.756,.178,.169],[1.802,.16,.15]],7);
   for(let side of [1,-1])surface(2,COAT,2,1,(t,u)=>[side*(t-.5)*(.557-.172*u),.718+.71*u,-.251+.133*u-.068*sin(t*PI)],false);
   for(let d of [-1,1]){
      const j=d<0?3:7,x=.27*d,u=.106*d;
      shell(j,COAT,[[1.073,.07,.07,.01,x],[1.387,.099,.091,0,.206*d],[1.449,.022,.021,0,.199*d]]);
      shell(j+1,COAT,[[.805,.067,.062,.019,x],[1.138,.083,.081,.018,x]]);
      shell(j+1,TRIM,[[.843,.075,.078,.016,x],[.919,.08,.083,.016,x]]);
      shell(j+1,SKIN,[[.683,.038,.062,.036,x],[.773,.061,.068,.018,x],[.854,.037,.036,.019,x]]);
      shell(j+2,ink,[[.429,.082,.082,.004,u],[.91,.107,.109,0,u]]);
      shell(j+3,leather,[[.066,.075,.071,0,u],[.386,.087,.094,0,u],[.512,.076,.072,0,u]]);
      shell(d<0?28:29,leather,[[.002,.092,.151,.066,u],[.072,.092,.146,.066,u],[.16,.066,.071,.012,u]]);
   }
   shell(15,brass,[[.937,.024,.024,.431,.27],[1.911,.027,.027,.431,.27]],4);
   shell(15,FIRE,[[1.864,.071,.071,.431,.27],[2.046,.12,.12,.431,.27],[2.194,.01,.01,.431,.27]]);
   shell(16,linen,[[-.106,.08,.078],[.107,.108,.107]],5);
   shell(14,linen,[[1.13,.293,.187,.381],[1.208,.292,.186,.381]],6);
   shell(30,leather,[[1.171,.193,.122,.26,.071],[1.341,.193,.122,.26,.071]],6);
 }
 if(near==='distant')distant();
 else {portrait();hair();tailoring();limbs(-1);limbs(1);props();}

 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
 geometry.setAttribute('jointTone',new T.Uint8BufferAttribute(tone,2));
 geometry.setIndex(elements);
 geometry.computeVertexNormals();
 geometry.computeBoundingSphere();
 cache.set(near,geometry);
 return geometry;
}
