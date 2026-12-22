// The east wall is an ellipsoid. The strike, the wave on the wall and
// the bird all use the same clock, including after a tab has been asleep.
export const ward={x:-810,z:-1870,base:20,radius:540,height:520};
// The barrier stays up for the whole return, with a beat of stillness
// after the bird disappears. Only the local replay loops immediately.
export const flightStart=1.5, strikeTime=11.84, flightEnd=19.75;
export const shieldFade=flightEnd+.65, shieldEnd=shieldFade+2.2;
export const replayLength=24;
const ey=120,ez=48,ex=ward.radius*Math.sqrt(1-(ey/ward.height)**2-(ez/ward.radius)**2);
export const contact=[ex/ward.radius,ey/ward.height,ez/ward.radius];
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
const pulse=(t,a,b,c,d)=>ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)));

// Seconds, position relative to the foot of the dome, velocity. The
// first arc passes behind Deathfall and climbs over the Great Snarl.
// The dive south of the paddocks meets the east wall talons first.
// The glide home passes inside Deathfall, then rounds the near side
// of the hill. The only change of velocity is at the impact itself.
const stops=[
 [flightStart,356,136,110, -15,-16,-156],
 [2.62,282,149,-104, -108,-9,-199],
 [3.72,132,115,-304, -169,-31,-150],
 [4.88,-75,101,-425, -184,3,-28],
 [5.96,-263,125,-349, -141,58,139],
 [6.80,-341,188,-185, -60,56,177],
 [7.45,-344,218,-76,  30,24,158],
 [8.2, -305,240,17,   113,9,121],
 [9.5, -60,161,260,   205,-62,105],
 [10.1, 66,132,287,   226,-23,-23],
 [11.1,296,103,139,   243,13,-183],
 [11.6,418,117,59,    258,32,-93],
 [strikeTime,ex-35.63,ey+2,ez, 228,7,-6, -132,22,-3],
 [12.22,447,142,42,    -91,65,-40],
 [12.72,388,193,-22,   -145,45,-186],
 [13.55,251,214,-132,  -195,18,-36],
 [14.21,141,230,-87,  -161,45,111],
 [14.93,33,257,18,    -148,11,123],
 [15.77,-113,253,65,  -195,-11,8],
 [16.73,-275,237,64,   -120,-23,39],
 [17.40,-316,223,134,    7,-21,143],
 [18.37,-255,189,260,  121,-62,103],
 [19.13,-161,135,309,  157,-54,35],
 [flightEnd,-54,112,314,   182,-9,-21]
];
function sample(t,o){
 let i=0;while(i<stops.length-2&&t>stops[i+1][0])i++;
 const a=stops[i],b=stops[i+1],h=b[0]-a[0],u=clamp((t-a[0])/h),v=1-u;
 const j=a.length-3;
 for(let k=0;k<3;k++){
  const d=b[k+1]-a[k+1],p=a[j+k],q=b[k+4];
  o[k]=a[k+1]+d*u*u*(3-2*u)+h*u*v*(v*p-u*q);
  o[k+3]=6*u*v*d/h+v*(1-3*u)*p+u*(3*u-2)*q;
 }
}
const v=new Float64Array(6);
export function wardPose(t,p={}){
 sample(t,v);
 const hit=t-strikeTime;
 // The ankles thrust, the broad wings brake. For a fraction of a second
 // the bird is moving backwards: don't flip its head to face the recoil.
 const brake=pulse(hit,-.49,-.015,.09,.84);
 const turn=ease((hit-.085)/1.54);
 const recovery=ease((hit-1.17)/.54);
 let yaw=Math.atan2(-v[5],v[3]);
 if(hit>0){
   if(yaw<0)yaw+=2*Math.PI;
   yaw=(.026+2.68*turn)*(1-recovery)+yaw*recovery;
 }
 // Positive yaw turns toward -Z. A negative local roll dips that wing.
 const bank=-.47*pulse(t,1.56,2.48,3.28,4.67)
    -.37*pulse(t,3.33,4.66,5.21,6.20)-.64*pulse(t,5.19,6.36,7.53,8.95)
    -.59*pulse(t,9.04,10.16,10.38,11.18)+.33*pulse(t,10.96,11.38,11.42,11.83)
    -.88*pulse(hit,.18,.87,1.17,2.01)
    -.47*pulse(t,13.27,13.78,14.14,14.77)+.45*pulse(t,14.6,15.29,15.5,16.24)
    -.59*pulse(t,16.05,17.07,17.66,19.56);
 const lift=.79*pulse(t,1.51,1.87,2.18,2.89)+pulse(t,6.32,7.28,8.37,9.35)
    +pulse(t,11.93,12.51,12.69,13.12)+pulse(t,13.04,13.6,14.22,14.78)
    +.65*pulse(t,18.58,19.11,19.52,20.18);
 const beat=5.55*(hit-.32)+.37*Math.sin(2.9*hit);
 const pitch=Math.atan2(v[4],Math.hypot(v[3],v[5]))*.80*(1-brake)
     +.076+.82*brake+.12*pulse(hit,-.1,.05,.07,.26)+.04*Math.cos(beat)*lift;
 p.x=v[0]+ward.x;p.y=v[1]+ward.base+lift*2.45*Math.cos(beat);p.z=v[2]+ward.z;
 p.yaw=yaw;p.pitch=pitch;p.bank=bank;
 p.brake=brake;p.lift=lift;p.beat=beat;
 p.thrust=pulse(hit,-.38,-.02,.04,.53);
 p.fold=pulse(hit,-.32,.11,.47,.93);
 // Sweep the wrists aft through the narrow passage behind the tower.
 p.tuck=pulse(t,3.56,4.58,6.83,7.63)+.82*pulse(t,14.13,14.74,15.7,16.54);
 p.turn=pulse(hit,0,.4,.83,1.68);
 p.fan=clamp(.88*brake+.53*p.turn+.31*Math.abs(bank)+.16*lift);
 p.presence=pulse(t,flightStart,flightStart+.48,flightEnd-.72,flightEnd);
 return p;
}
