import {T,Garden,seed,TAU,pi,sin,cos,shade,closeWork,finish,halos,placeMesh} from './marsh-craft.js';
import {rock as l} from './lorehold-bronze.js';

// The seven original motifs are kept in order, including the four blank
// keystone recesses above the uncompleted sections. Coordinates below are
// local to a single panel, in tesserae laid on a 180 by 400 cartoon.
export function fresco(c,w,h){
 const rnd=seed(228),gold='#efcb80',linen='#feebc3',umber='#533228';
 function fill(color,x,y,b,d){c.fillStyle=color;c.fillRect(x,y,b,d)}
 function disk(color,x,y,r){
   c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
 }
 function line(color,width,...p){
   c.beginPath();c.moveTo(p[0],p[1]);
   for(let j=2;j<p.length;j+=2)c.lineTo(p[j],p[j+1]);
   c.strokeStyle=color;c.lineWidth=width;c.stroke();
 }
 function shape(color,path){
   c.fillStyle=color;
   if(typeof path==='string'){c.fill(new Path2D(path));return}
   c.beginPath();c.moveTo(...path[0]);for(let i=1;i<path.length;i++)c.lineTo(...path[i]);
   c.closePath();c.fill();
 }
 function halo(x,y,r,n,col=gold){
   for(let i=0;i<n;i++){
     const t=TAU*i/n,b=i%3===0?1.83:1.45;
     line(col,1.51,x+cos(t)*r,y+sin(t)*r,x+cos(t)*r*b,y+sin(t)*r*b);
   }
   for(const k of [1.12,1.27]){
     c.beginPath();c.arc(x,y,k*r,0,TAU);c.strokeStyle=col;c.lineWidth=1.35;c.stroke();
   }
   disk(col,x,y,r*.94);
 }
 function band(color,high,range){
   const pts=[[-6,420],[-6,high]];
   for(let x=0;x<202;x+=15)pts.push([x,high+range*(rnd()-.5)+9*sin(.056*x)]);
   shape(color,[...pts,[205,410]]);
 }
 function pine(x,y,r,col){
   fill(col,x-.035*r,y-r,.07*r,r);
   for(let i=0;i<6;i++){
     const a=y-r+i*.12*r,span=r*(.06+i*.022);
     shape(col,[[x,a],[x+span,a+.29*r],[x,a+.24*r],[x-span,a+.29*r]]);
   }
 }
 const sky=[['#200e20','#f39041'],['#103653','#9acdc3'],['#953834','#ffe897'],['#144840','#cad38c'],['#273557','#e4e7d2'],['#432557','#c9959b'],['#853b24','#f2b742']];
 fill(umber,0,0,w,h);
 for(let i=0;i<7;i++){
   c.save();c.translate(i*w/7,0);c.scale(w/1260,h/400);
   c.beginPath();c.rect(4,5,172,390);c.clip();
   const bg=c.createLinearGradient(0,0,27,322);
   bg.addColorStop(0,sky[i][0]);bg.addColorStop(1,sky[i][1]);
   fill(bg,0,0,180,400);
   for(let j=0;j<37;j++){
      const x=9+rnd()*162,y=32+rnd()*183;
      disk(linen,x,y,rnd()*1.01+.35);
      if(j%8===0)line(gold,1,x,y-4,x,y+4);
   }
   switch(i){
     case 0:
       halo(111,119,43,36,'#ffba57');
       band('#992f24',236,76);
       band('#6e2929',274,51);
       shape('#381827','M-4 326L37 244L67 155L107 154L126 201L190 290V400H-4Z');
       shape('#1f1525','M0 303L47 237L71 161L86 164L81 240L68 273L77 306L110 400H0Z');
       shape('#f84a1a','M4 391L73 273L83 207L69 151L108 155L97 164L94 201L135 279L97 234L89 264L125 351L91 301L58 373Z');
       line('#ffe177',4,34,369,81,274,88,213,78,155,101,158,110,184);
       shape('#69282b','M79 151Q69 124 43 123C8 113 16 86 42 86C3 72 40 36 60 55C83 48 93 88 62 91Q84 99 66 119L99 151Z');
       for(let j=0;j<56;j++)disk('#ffb848',47+84*rnd(),100+102*rnd(),.72+1.39*rnd());
       break;
     case 1:
       halo(92,127,28,24);
       fill('#1f7d8b',0,237,180,169);
       for(let j=0;j<22;j++){
          const y=245+j*6.22;
          const pts=Array.from({length:23},(_,k)=>[k*9,y+3.42*sin(k*.78+j*.65)]);
          line(j%3===0?linen:'#144665',j%3===1?4.1:1.61,...pts.flat());
       }
       shape('#192e43','M-2 325L30 313L44 279L60 278L67 242L119 240L151 311L194 341L168 400H0Z');
       shape(linen,'M69 262L79 142H105L114 262Z');
       shape('#ba8149','M94 142H104L113 262H102Z');
       fill('#45302e',70,140,45,6);fill('#e3af4c',82,118,21,22);
       shape(umber,'M71 119L92 98L114 119Z');
       for(let j=0;j<3;j++)fill(umber,86,164+28*j,6,12);
       shape('#ffffff50','M91 125L-4 88V125L181 141V78Z');
       break;
     case 2:
       halo(57,102,34,30,linen);
       band('#cd7d39',221,51);
       for(const [x,y,r]of [[155,252,43],[121,195,69],[64,155,118]]){
         shape('#8e4931',[[x-r*.73,y+r],[x,y],[x+r*.81,y+r]]);
         shape('#f6cb72',[[x-r*.73,y+r],[x,y],[x-r*.13,y+r]]);
         line(umber,1.4,x,y,x+r*.81,y+r);
       }
       for(let j=0;j<6;j++){
         const y=271+j*21;
         shape(j%2?'#984031':'#cb783c','M0 '+y+' q49 -27 105 -1 t92 -8 V410H0Z');
         line(gold,1.6,0,y,34,y-9,87,y-5,121,y+5,185,y-1);
       }
       break;


     case 3:
       halo(108,117,46,33,'#fbdb84');
       band('#63946e',234,33);
       for(let j=0;j<4;j++){
         const base=263+j*40;
         band(['#428370','#256052','#153b34','#0f2a2a'][j],base-6,24);
         for(let k=0;k<9;k++)pine(k*23,base,49+51*rnd(),['#43806b','#266150','#153c34','#0f2b28'][j]);
       }
       pine(46,365,268,'#0d312a');pine(151,381,206,'#182d2a');
       shape('#578078','M92 388Q173 338 95 306Q62 288 112 258Q82 286 116 301Q186 328 137 388Z');
       line(gold,2,106,378,138,350,145,323,95,293);
       break;
     case 4:
       halo(123,101,31,27,linen);
       band('#7195aa',205,98);
       for(const [x,y,r]of [[159,155,85],[58,105,146],[113,205,110],[10,228,83],[166,255,87]]){
         shape('#48658b',[[x-r*.71,y+r*1.41],[x,y],[x+r*.82,y+r*1.41]]);
         shape('#8eafbe',[[x-r*.71,y+r*1.41],[x,y],[x+r*.06,y+r*.38],[x-r*.13,y+r*.71],[x-r*.06,y+r*1.27]]);
         shape('#fcf3d8',[[x-r*.27,y+r*.53],[x,y],[x+r*.36,y+r*.6],[x+r*.12,y+r*.4],[x,y+r*.64],[x-r*.13,y+r*.34]]);
       }
       band('#243c59',310,32);
       for(let k=0;k<14;k++)pine(k*14,381,41+43*rnd(),'#192f4a');
       break;
     case 5:
       halo(90,144,42,36,'#f3b876');
       for(let j=0;j<6;j++){
         const y=151+rnd()*116,x=190*rnd();
         line('#cfaaaf',2,x-80,y,x-31,y,x,y-5,x+38,y);
       }
       shape('#323044','M16 209L52 190L123 192L164 213L118 236L109 264L89 290L81 244L61 251L47 224Z');
       shape('#755378','M19 209L46 194L123 192L163 210L132 205L112 216L90 269L79 220Z');
       for(const [x,y]of [[55,149],[124,141],[89,98]]){
          fill(linen,x-10,y,20,202-y);
          fill('#80525f',x+3,y,7,202-y);
          fill('#3b3157',x-4,y+15,5,12);
          shape('#432b4c',[[x-14,y+1],[x,y-37],[x+14,y+1]]);
          disk(gold,x,y-37,4.6);
       }
       for(let j=0;j<20;j++){
          const x=rnd()*205,y=315+rnd()*62;
          disk(j%3===0?'#80536e':'#97677a',x,y,19+rnd()*21);
       }
       band('#462e51',362,15);
       break;
     default:
       for(let k=0;k<24;k++){
         const a=TAU*k/24;
         shape(k%2?'#e27f34':'#efb950',[[90,157],[90+sin(a)*291,157+cos(a)*291],
          [90+sin(a+.124)*291,157+cos(a+.124)*291]]);
       }
       halo(90,157,43,36,linen);
       disk('#f29832',90,157,26);disk('#fff8d6',90,157,19);
       band('#a35331',312,39);
       shape('#623033','M0 371L90 258L180 371V400H0Z');
       for(let j=0;j<7;j++)fill(j%2?umber:'#ad703b',81-j*7,267+j*14,18+j*14,12);
       fill(linen,86,231,8,36);
   }
   c.lineWidth=3;c.strokeStyle=gold;c.strokeRect(11,13,158,373);
   for(const y of [18,361]){
     fill(umber,14,y,152,19);
     for(let j=0;j<9;j++){
        const x=j*16+25;
        line(gold,2.4,x-6,y+9,x,y+3,x+6,y+9,x,y+15,x-6,y+9);
     }
   }
   c.restore();
 }
 // Irregular worn tesserae and fine grout unify the painted sections.
 for(let y=0;y<h;y+=6){
   for(let x=y%12?-3:0;x<w;x+=6){
     const k=rnd();
     fill(k>.948?'#281b1c4d':k>.53?'#ffd69a19':'#4b282416',x,y,6,6);
     fill('#291e1e46',x,y,.67,6);
   }
   fill('#291e1e46',0,y,w,.55);
 }
}


export function wall(g,ctx,texture){
 const close=closeWork(g,ctx,601),rng=seed(228);
 const m=new Garden(g,'Weathered architrave','stone',true),
       fine=new Garden(close,'Mosaic surrounds','stone'),
       w=new Garden(g,'Restorers’ scaffold','wood',true),
       glow=new Garden(g,'Inlaid keystones','light'),spots=[];
 // Face +X across the excavation. The skyline is stepped into the rock.
 const b=m.at(-58,0,0,pi/2),f=fine.at(-58,0,0,pi/2),fl=glow.at(-58,0,0,pi/2);
 b.block(0x94634a,0,42,-7.42,161,94,12.82);
 const material=new T.MeshStandardMaterial({name:'Seven worlds',map:texture,roughness:.94,
    emissiveMap:texture,emissive:0x63605f,emissiveIntensity:1.32});
 const art=placeMesh(g,new T.PlaneGeometry(146,46),material,'The seven panels');
 art.position.set(-58.48,33,0);art.rotation.y=pi/2;
 for(const [y,h,d,col] of [[1.92,5.38,6.31,l.earth],[5.31,2.19,5.91,l.sand],[8.23,3.46,3.14,l.ash],
     [56.26,1.06,4.71,l.gold],[58.28,2.79,4.22,l.earth],[77.62,1.28,3.82,l.sand],[82.84,8.75,5.89,l.oxide],
     [87.34,1.7,7.25,l.gold],[91.24,6.35,8,l.ochre]]){
   b.block(col,0,y,-1.63,165,h,d);
 }
 for(let j=0;j<17;j++){
    const x=(j-8)*9.56;
    b.block(shade(l.sand,l.ash,rng()*.49),x,93.14,-5.44,9.49,4.78-.74*rng(),17.31);
    b.block(l.earth,x,82.46,1.65,6.13,6.13,1.27,pi/4);
    b.gem(l.gold,x,82.49,2.48,2.51,2.53,.71);
    f.block(l.marble,x,90.16,2.65,8.95,1.03,.87);
    f.block(l.bronze,x,8.41,1.24,8.12,.88,1.19);
 }
 for(let i=0;i<8;i++){
   const x=(i-3.5)*(146/7);
   b.block(l.earth,x,32.9,-.09,1.93,46.83,2.11);
   f.block(l.gold,x,32.97,1.13,.66,43.86,.63);
   for(const y of [11.57,54.13])f.block(l.marble,x,y,1.18,2.91,2.29,.82);
   b.block(l.ochre,x,68,.04,2.56,17.23,3.61);
   b.gem(l.marble,x,68,1.96,1.41,3.73,.62);
 }
 for(let i=0;i<7;i++){
   const x=(i-3)*(146/7),full=i<3;
   b.block(l.ash,x,68,-.81,18.19,16.74,1.65);
   b.arch(l.sand,x,67.1,.42,7.36,1.77,2.6,10);
   for(const s of [-1,1]){
     f.block(l.earth,x+s*7.35,63.08,.51,1.66,8.19,2.45);
     f.block(l.marble,x+s*7.35,66.52,1.11,2.42,1.53,2.19);
   }
   // Deep hexagonal sockets with stepped bevels. Even an empty recess
   // has a dark floor and a lower lip that catches sunlight.
   const c=full?[0xff5631,0x509aff,0xffbe38][i]:0;
   const depths=[[-.05,6.66,l.earth],[1.61,6.66,l.sand],[2.34,5.96,l.gold],
     [2.34,4.88,l.bronze],[1.76,4.32,l.earth],[.21,4.32,l.shadow],[.19,.01,l.shadow]];
   m.patch(6,depths.length-1,(u,v,j,k)=>{
      const [z,r,col]=depths[k];
      return [...b.p(x+cos(TAU*u)*r,68+sin(TAU*u)*r,z),col];
   });
   for(let j=0;j<6;j++){
      const a=TAU*j/6;
      f.gem(l.marble,x+cos(a)*5.57,68+sin(a)*5.57,2.51,.39,.422,.33);
   }
   if(full){
     fl.gem(c,x,68,1.14,3.92,4.24,3.42);
     fl.gem(i===1?0xf2f7ff:0xffe7b1,x-.63,69.2,3.27,.96,1.04,1.14);
     fl.block(c,x,61.21,1.14,5.07,.73,.83);
     spots.push([-53.41,68,-x,16.37,c,.89]);
   }
 }
 for(const s of [-1,1]){
    const x=s*78.61;
    b.block(l.earth,x,43,-4.62,10.83,92.86,17.21);
    for(let j=0;j<11;j++){
       const w=9.33-.27*j;
       b.block(j%3===1?l.sand:l.ochre,x,j*7.71+4.17,4,w,7.56,4.1);
       f.block(l.gold,x,j*7.71+.46,5.23,w+.42,.71,3.43);
    }
    b.block(l.oxide,x,85,3.62,11.16,5.11,6.26);
    b.block(l.sand,x,90.26,1.08,13,5.73,12.49);
    b.block(l.gold,x,93.76,.46,13.45,1.84,13.46);
    f.block(l.earth,x,41,6.31,2.61,74.55,.69);
    for(let j=0;j<9;j++)f.gem(l.gold,x,10+7.72*j,6.76,1.07,1.74,.62);
 }


 // Keep the face visible by centring narrow ladders on the stone piers.
 for(const z of [-10.43,-52.15]){
    for(const s of [-1,1]){
       for(const t of [-1,1]){
          w.block(l.oak,-48+s*3.13,34.87,z+t*2.81,.73,72.81,.76);
       }
    }
    for(let j=0;j<5;j++){
       const y=12.29*j+12.42;
       for(const s of [-1,1]){
          w.block(l.oak,-48,y,z+s*2.81,7.09,.74,1.06);
          w.beam(l.cedar,[-51,y-12.29,z+s*2.81],[-44.86,y,z+s*2.81],.54);
       }
       w.block(l.cedar,-48,y,z,7.04,.65,j===4?21.74:5.99);
       for(let i=1;i<=5;i++)fine.block(l.sand,-44.73,y-i*2.17,z,1.93,.28,.39);
    }
    for(const s of [-1,1])w.block(l.oak,-44.69,32,z+s, .41,64,.38);
    for(let i=-1;i<2;i++)w.block(l.iron,-44.77,63,z+9.56*i,.41,3.19,.41);
    w.block(l.iron,-44.77,64.65,z,.55,.43,19.61);
 }
 // The crane lifts in front of the second panel, clear of the stone.
 for(const s of [-1,1]){
    w.block(l.oak,-36,31.5,31.31+s*1.61,1.37,65.46,1.21);
    w.beam(l.cedar,[-28,0,31.31+6*s],[-36,38,31.31+s*1.61],1.41);
    w.beam(l.earth,[-49,59.41,31.31+s],[-36,43,31.31+s*1.61],1.12);
    w.rod(l.iron,[-49.83,60,31.31+s*.71],[-49.83,38.43,31.31+s*.71],.28);
    w.rod(l.iron,[-49.83,38.49,31.31+s*.71],[-49.83,36.27,31.31+s*3.5],.34);
    w.block(l.iron,-49.83,33,31.31+s*3.53,1.21,7,.48);
 }
 w.block(l.cedar,-40,59.46,31.31,25.73,2.27,2.41);
 w.block(l.iron,-49.83,29.68,31.31,7.28,.76,7.36);
 w.drum(l.iron,-49.83,60.27,31.31,1.92,3.14,9,pi/2);
 m.block(l.ochre,-49.83,33,31.31,6.83,6.01,6.83);
 m.block(l.sand,-28.92,58.87,31.31,5.3,6.71,4.26);
 // A pair of rail stops keeps the spoil carts out of the scaffolds.
 for(const s of [-1,1]){
    const z=-64+s*2.2;
    w.block(l.oak,-41,2,z,1.51,4.83,1.46);
    w.beam(l.earth,[-44.85,0,z],[-41,3.37,z],1.01);
    w.block(l.iron,-39.96,3.36,z,.92,1.32,1.45);
 }
 w.block(l.cedar,-40.62,3.14,-64,1.29,1.59,7.19);
 for(const z of [-51,58]){
    const x=-32;
    m.drum(l.earth,x,1.13,z,3.34,3.17,8);
    m.drum(l.ochre,x,4.62,z,2.32,5.18,8);
    m.drum(l.sand,x,7.14,z,2.96,1.22,8);
    w.cone(l.iron,x,8.29,z,3.27,-2.13,8,.41);
    w.drum(l.bronze,x,9.32,z,3.41,.57,8);
    for(let i=0;i<5;i++){
       const t=i*TAU/5;
       glow.gem(i%2?0xf68a32:0xffc343,x+cos(t)*1.23,10.15,z+sin(t)*1.23,1.01,1.73+.71*sin(3*t),.95);
       fine.drum(l.bronze,x+cos(t)*2.42,10.32,z+sin(t)*2.42,.23,2.44,5);
    }
    glow.gem(l.light,x,10.64,z,1.36,3.41,1.27);
    spots.push([x,11.51,z,13.44,0xff9526,.59]);
 }
 finish(close,m,fine,w,glow);
 halos(g,'Recovered keystones',spots,ctx.scale,.82);
}
