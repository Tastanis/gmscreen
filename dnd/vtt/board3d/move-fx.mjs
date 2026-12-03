import * as THREE from 'three';

// What is drawn round a token as it moves (Brandon, December 3, 2026). A teleport: "a void effect that makes it like
// the token disappears ... and then reappears on the square it's supposed to teleport to", "with a little like
// popping animation". A push stopped by a wall or a creature: a puff where it struck ("poof, it hit something").
// A few small shapes for half a second each, made when wanted and thrown away after.
const SECONDS = { vanish: 0.5, appear: 0.5, puff: 0.5 };

export function createMoveFx(scene) {
  const root = new THREE.Group(); root.name = 'vtt-move-fx'; scene.add(root);
  const ball = new THREE.SphereGeometry(0.5, 20, 14);
  const ring = new THREE.RingGeometry(0.4, 0.5, 40); ring.rotateX(-Math.PI / 2);
  const speck = new THREE.SphereGeometry(0.06, 6, 5);
  const live = [];
  const glow = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });

  /** kind: 'vanish' | 'appear' | 'puff'; point {x, y, z} in squares; size: the token's width in squares. */
  function burst(kind, point, size = 1) {
    if (!SECONDS[kind] || !point || live.length > 24) return;
    const group = new THREE.Group(), tall = Math.max(0.6, size);
    group.position.set(point.x, (point.z || 0) + (kind === 'puff' ? 0.45 : 0.6) * tall, point.y);
    const parts = { specks: [] };
    if (kind === 'puff') {
      parts.ring = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: '#d8c8a8', transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
      for (let i = 0; i < 7; i += 1) { const m = new THREE.Mesh(speck, new THREE.MeshBasicMaterial({ color: '#cfc0a2', transparent: true, opacity: 0.85, depthWrite: false })); m.userData.dir = new THREE.Vector3(Math.cos(i * 0.9), 0.35 + (i % 3) * 0.25, Math.sin(i * 0.9)); parts.specks.push(m); group.add(m); }
    } else {
      // A black heart with a violet edge, a ring on the ground, and a few motes drawn in or thrown out.
      parts.core = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: '#05010b', transparent: true, opacity: 0.96, depthWrite: false }));
      parts.halo = new THREE.Mesh(ball, glow('#8a4dff', 0.4)); parts.halo.material.side = THREE.BackSide;
      parts.ring = new THREE.Mesh(ring, glow('#b08cff', 0.8)); parts.ring.material.side = THREE.DoubleSide; parts.ring.position.y = -0.55 * tall;
      for (let i = 0; i < 10; i += 1) { const m = new THREE.Mesh(speck, glow(i % 2 ? '#c9a8ff' : '#6f3df0', 0.95)); m.userData.dir = new THREE.Vector3(Math.cos(i * 0.63), Math.sin(i * 1.7) * 0.8, Math.sin(i * 0.63)).normalize(); parts.specks.push(m); group.add(m); }
      group.add(parts.core, parts.halo);
    }
    group.add(parts.ring);
    root.add(group);
    live.push({ kind, group, parts, age: 0, tall });
  }

  function update(dt) {
    if (!live.length) return false;
    for (let i = live.length - 1; i >= 0; i -= 1) {
      const fx = live[i]; fx.age += Math.min(dt || 0.016, 0.1);
      const t = Math.min(1, fx.age / SECONDS[fx.kind]), { core, halo, ring: r, specks } = fx.parts, tall = fx.tall;
      if (fx.kind === 'vanish') {
        // Swells over the token, then falls in on itself.
        const s = t < 0.55 ? (t / 0.55) ** 0.6 * 1.45 : 1.45 * (1 - ((t - 0.55) / 0.45) ** 2);
        core.scale.setScalar(Math.max(0.001, s * tall)); halo.scale.setScalar(Math.max(0.001, s * tall * 1.18)); halo.material.opacity = 0.45 * (1 - t * 0.5);
        r.scale.setScalar(Math.max(0.001, (1.9 - 1.6 * t) * tall)); r.material.opacity = 0.8 * (1 - t);
        for (const m of specks) { m.position.copy(m.userData.dir).multiplyScalar((1 - t) * 1.3 * tall); m.material.opacity = t < 0.85 ? 0.95 : 0; }
      } else if (fx.kind === 'appear') {
        // Opens where it lands and is gone at once, throwing its motes out.
        const s = t < 0.25 ? (t / 0.25) * 1.3 : 1.3 * (1 - (t - 0.25) / 0.75) ** 1.5;
        core.scale.setScalar(Math.max(0.001, s * tall)); halo.scale.setScalar(Math.max(0.001, s * tall * 1.2)); halo.material.opacity = 0.45 * (1 - t);
        r.scale.setScalar(Math.max(0.001, (0.3 + 2 * t) * tall)); r.material.opacity = 0.85 * (1 - t);
        for (const m of specks) { m.position.copy(m.userData.dir).multiplyScalar(t * 1.5 * tall); m.material.opacity = 0.95 * (1 - t); }
      } else {
        r.scale.setScalar(Math.max(0.001, (0.4 + 1.5 * t) * tall)); r.material.opacity = 0.7 * (1 - t);
        for (const m of specks) { m.position.copy(m.userData.dir).multiplyScalar(t * 0.9 * tall); m.material.opacity = 0.85 * (1 - t); m.scale.setScalar(1 + t * 1.5); }
      }
      if (t >= 1) { root.remove(fx.group); fx.group.traverse((o) => { if (o.isMesh) o.material.dispose(); }); live.splice(i, 1); }
    }
    return true;
  }

  return { burst, update, get count() { return live.length; },
    dispose() { for (const fx of live) fx.group.traverse((o) => { if (o.isMesh) o.material.dispose(); }); live.length = 0; scene.remove(root); ball.dispose(); ring.dispose(); speck.dispose(); } };
}
