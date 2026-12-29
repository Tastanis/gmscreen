// GM Screen integration helper. Uses the VTT's existing three.js import map.
import * as THREE from 'three';

export function createAnimatedMini(template, clips) {
  const root = template.clone(true);
  const clones = new Map();
  function pair(source, clone) {
    clones.set(source, clone);
    source.children.forEach((child, i) => pair(child, clone.children[i]));
  }
  pair(template, root);
  template.traverse(source => {
    if (!source.isSkinnedMesh) return;
    const clone = clones.get(source);
    clone.skeleton = new THREE.Skeleton(
      source.skeleton.bones.map(bone => clones.get(bone)),
      source.skeleton.boneInverses.map(matrix => matrix.clone()),
    );
    // glTF inverse binds already convert mesh coordinates to joint space.
    // The current GM Screen reader supplies matrixWorld as the bind matrix;
    // neutralize that extra transform so a translated rig is not offset twice.
    clone.bindMatrix.identity();
    clone.bindMatrixInverse.copy(clone.matrixWorld).invert();
    // Conservative animated bounds: don't cull a curled arm from its rest pose.
    clone.frustumCulled = false;
  });
  const levels = root.children.filter(child => /_lod\d+$/.test(child.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (levels.length > 1) {
    const lod = new THREE.LOD();
    levels.forEach((child, i) => lod.addLevel(child, [0, 4, 10][i] ?? i * 10));
    root.add(lod);
  }
  const mixer = new THREE.AnimationMixer(root);
  // Clips are told apart by name. '…-once' plays a single time when the mini is first seen, 'walk@1.5' plays while its
  // token travels (the number is the ground it covers in a second, in model units), anything else is how it stands.
  // A model with neither kind plays every clip at once, as before. Only a real walk or shift counts as travelling
  // (place.walk: token-motion.mjs, `walking`): a pushed, pulled, flying or teleported creature, or one held in the hand, stands.
  const intro = clips.find(clip => /-once$/.test(clip.name)), walk = clips.find(clip => /^walk@/.test(clip.name));
  const acts = clips.map(clip => {
    const action = mixer.clipAction(clip);
    if (clip === intro) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
    return { clip, action: action.play() };
  });
  const stride = walk ? parseFloat(walk.name.slice(5)) || 1 : 0, staged = !!(intro || walk);
  const ease = t => t * t * (3 - 2 * t);
  let last = null, pace = 0, going = 0, still = 1, heading = null, turned = 0, opening = intro ? 1 : 0;
  function stage(dt, place) {
    if (place && dt > 0) {
      const dx = last ? place.x - last.x : 0, dz = last ? place.z - last.z : 0, gone = Math.hypot(dx, dz), speed = gone / dt;
      last = { x: place.x, z: place.z };
      if (walk && place.walk && gone > 1e-5 && speed < 14) { still = 0; pace += (speed - pace) * Math.min(1, dt * 12); if (gone > 1e-3) heading = Math.atan2(dx, dz); }
      else still += dt;
    }
    const moving = walk && still < 0.12;
    going = Math.max(0, Math.min(1, going + (moving ? dt / 0.22 : -dt / 0.45)));
    turned = Math.max(0, Math.min(1, turned + (moving ? dt / 0.25 : -dt / 0.7)));
    if (opening && (moving || acts.find(a => a.clip === intro).action.time >= intro.duration - 1e-3)) opening = moving ? Math.max(0, opening - dt / 0.3) : 0;
    const w = ease(going);
    for (const { clip, action } of acts) {
      if (clip === walk) { action.setEffectiveWeight(w); action.timeScale = Math.max(0.5, Math.min(3, pace / (stride * (place?.scale || 1)))); }
      else if (clip === intro) action.setEffectiveWeight(opening * (1 - w));
      else { action.setEffectiveWeight((1 - opening) * (1 - w)); if (opening === 1) action.time = 0; }
    }
  }
  return {
    root, mixer,
    /** Which way it faces: `yaw` standing, the way it is going while it walks. */
    facing(yaw) {
      if (heading === null || turned === 0) return yaw;
      const by = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw));
      return yaw + by * ease(turned);
    },
    update(dt, camera, place) {
      const step = Math.max(0, Math.min(dt, 0.1));
      if (staged) stage(step, place);
      mixer.update(step);
      root.updateMatrixWorld(true);
      if (camera) root.traverse(o => { if (o.isLOD) o.update(camera); });
    },
    dispose() {
      mixer.stopAllAction(); mixer.uncacheRoot(root);
      const skeletons = new Set();
      root.traverse(o => { if (o.isSkinnedMesh) skeletons.add(o.skeleton); });
      for (const skeleton of skeletons) skeleton.dispose();
      root.removeFromParent();
    },
  };
}
