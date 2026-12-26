// The way into the Biblioplex and the few students on it. Measured in world units from the middle of the hall, whose
// front door faces +z: a floor at 8, seven steps down to the grass, and two door leaves standing open into the hall.
// The steps themselves are part of the hall's model (models/halls/biblioplex-2.glb); nobody is.
export const porch=8.03;
export const steps=[[129,6.48],[130.45,5.46],[132.9,4.44],[135.35,3.42],[137.8,2.4],[140.25,1.38],[142.7,.36],[145.15,null]];  // [where an edge is, how high the next tread is]; past the last one is grass
export const doors={from:103,to:117,clear:8.6};   // between these depths the open leaves leave this much either side of the middle
export function tread(z,grass=0){
  let y=porch;
  for(const [edge,next] of steps)if(z>edge)y=next??grass;
  return y;
}
// How high a walker is carried: each step is taken over a stride rather than all at once.
export function climb(z,grass=0){
  let y=porch,last=porch;
  for(const [edge,next] of steps){
    const to=next??grass,q=Math.min(1,Math.max(0,(z-edge+.8)/1.6));
    y+=(to-last)*q*q*(3-2*q);last=to;
  }
  return y;
}
// from and to: [across, depth]. college: 0 Lorehold, 1 Prismari, 2 Quandrix, 3 Silverquill, 4 Witherbloom, 5 first-year.
export const size=2.68;
export const walkers=[
  {college:2,from:[-3.1,84],to:[-8.6,151],offset:.17,pace:1.17},
  {college:0,from:[3.4,80],to:[8.9,152.5],offset:.46,pace:1.26},
  {college:5,from:[.3,92],to:[1.2,150],offset:.86,pace:1.11}
];
// Two talking at the top of the steps, one choosing a book just inside, one reading on the third step with two books to sit on.
export const standing=[
  {college:1,at:[14.1,126.3],bearing:1.42},
  {college:4,at:[16.9,126.7],bearing:-1.78},
  {college:4,at:[-12.1,95],bearing:-1.5}
];
export const reader={college:3,at:[-15.2,134.85],bearing:.22,floor:3.42,seat:4.44};
