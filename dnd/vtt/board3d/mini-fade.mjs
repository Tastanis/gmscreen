// A token the board draws faded, standing as a 3D model: the model is see-through too (Brandon, December 1, 2026:
// "When I drag tokens that have a model onto the screen they are hidden from players, but they arent translucent at
// all. can hiden tokens have a lower opacity so i can tell they are hidden?"). The flat token is faded by its class
// vtt-token--hidden (board.css, opacity .5): hidden from the players, an invisible or banished creature, a hidden
// monster, an off player's token. With a model the token's picture is not drawn, so that fade showed on nothing.
// Minis of one model share its materials (minis.mjs copies the model, not its materials), so a faded mini is given
// its own see-through copies and every other copy of that model stays as it was. Shown again, it gets the shared
// materials back, the very same ones, and its copies are let go.
// Nothing of three.js is named here: only what every object and material of it has, so a test can stand in for them.
export const FADED_MINI_OPACITY=.4;

const fadedMinis=new WeakSet(),shownParts=new WeakMap();
const each=(material,fn)=>Array.isArray(material)?material.map(fn):fn(material);

/** Whether this mini is drawn faded just now. */
export const isMiniFaded=mini=>fadedMinis.has(mini);

/**
 * Fades a mini, or shows it again as it was. True when that changed anything (its shadow is then to be drawn again).
 * A faded mini throws no shadow, and its sparks (hero-fx.mjs: light added whatever the opacity) are put out.
 */
export function setMiniFaded(mini,faded,opacity=FADED_MINI_OPACITY){
 faded=!!faded;if(fadedMinis.has(mini)===faded)return false;
 if(faded)fadedMinis.add(mini);else fadedMinis.delete(mini);
 mini.traverse(o=>{
  if(!o.isPoints&&!(o.isMesh&&o.material))return;
  if(faded){
   shownParts.set(o,{material:o.material,castShadow:o.castShadow,visible:o.visible});
   if(o.isPoints){o.visible=false;return;}
   // The copy says how faded it is (userData.fade), for whatever sets a material's opacity as it goes (minis.mjs, the glow's breathing).
   o.material=each(o.material,shown=>{const ghost=shown.clone();ghost.transparent=true;ghost.opacity=(shown.opacity??1)*opacity;ghost.userData={...shown.userData,fade:opacity};return ghost;});
   o.castShadow=false;
  }else{
   const shown=shownParts.get(o);if(!shown)return;shownParts.delete(o);
   if(o.isPoints){o.visible=shown.visible;return;}
   each(o.material,ghost=>ghost.dispose());o.material=shown.material;o.castShadow=shown.castShadow;
  }
 });
 return true;
}
