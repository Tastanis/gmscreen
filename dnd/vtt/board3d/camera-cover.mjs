import * as THREE from 'three';
import { coverDistance, coverSeen, COVER_FAR, COVER_STEPS } from '../assets/js/ui/portal-visibility.mjs';

// What the camera's own view of the board covers (Brandon, December 4, 2026: "as the gm im seeing every single door in
// the entire mansion ... ones that I can see without a wall between me and the thing. So if im like high on the map,
// i shouldnt see a door thats inside the building").
//
// The Director's door and window buttons are page controls laid over the picture, so they showed through roofs and
// walls. A map's building is often its own 3D art (a .glb of hundreds of thousands of triangles), far too many to test
// a line against for every door, so the board is drawn once more, small, with every solid thing coloured by how far
// it is from the camera. A spot is covered when the picture holds something nearer than the spot along its line.
//
// The picture is taken from the camera as it stands and read back once; `seen` answers from that picture until the
// next `take`. What is left out is what sight-test.mjs leaves out of a hero's sight (tokens and minis, water, mist,
// glows, lines), and the unseen picking surfaces (a material that is not drawn).
const WIDTH = 960;         // pixels across the small picture (at 480 a door behind a thin wall edge still counted as seen)
const FAR = COVER_FAR, STEPS = COVER_STEPS;   // how the distance is stored (portal-visibility.mjs reads it back)

function distanceMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { eye: { value: new THREE.Vector3() }, far: { value: FAR } },
    side: THREE.DoubleSide,
    fog: false,
    blending: THREE.NoBlending,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          world = instanceMatrix * world;
        #endif
        world = modelMatrix * world;
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      precision highp float;
      uniform vec3 eye;
      uniform float far;
      varying vec3 vWorld;
      void main() {
        float v = floor(clamp(distance(vWorld, eye) / far, 0.0, 1.0) * ${STEPS}.0);
        float r = floor(v / 65536.0);
        float g = floor((v - r * 65536.0) / 256.0);
        float b = v - r * 65536.0 - g * 256.0;
        gl_FragColor = vec4(r / 255.0, g / 255.0, b / 255.0, 1.0);
      }`,
  });
}

// What does not cover anything: what sight passes through, and surfaces kept only for picking.
function leftOut(object) {
  if (object.isPoints || object.isSprite || object.isLine) return true;
  if (object.userData?.token || object.name === 'vtt-hero-minis') return true;
  const material = Array.isArray(object.material) ? object.material[0] : object.material;
  if (!material) return false;
  if (material.visible === false) return true;
  return material.transparent === true || (material.side === THREE.BackSide && material.depthWrite === false);
}

export function createCameraCover(view) {
  const { renderer, scene, camera } = view;
  const material = distanceMaterial();
  const eye = new THREE.Vector3(), spot = new THREE.Vector3(), size = new THREE.Vector2(), clear = new THREE.Color();
  const matrix = new THREE.Matrix4();
  let target = null, pixels = null, width = 0, height = 0, taken = false, disposed = false;

  /** Draw the small picture from where the camera is now, and read it. False when it could not be made. */
  function take() {
    if (disposed) return false;
    renderer.getDrawingBufferSize(size);
    if (!(size.x > 0 && size.y > 0)) return false;
    const w = WIDTH, h = Math.max(1, Math.round(WIDTH * size.y / size.x));
    if (!target) target = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    if (w !== width || h !== height) { target.setSize(w, h); pixels = new Uint8Array(w * h * 4); width = w; height = h; }
    const hidden = [];
    scene.traverse((object) => { if (object.visible && object !== scene && leftOut(object)) { object.visible = false; hidden.push(object); } });
    const previous = renderer.getRenderTarget(), overrideMaterial = scene.overrideMaterial, background = scene.background;
    renderer.getClearColor(clear);
    const clearAlpha = renderer.getClearAlpha();
    // The frame's own counts (draw calls, triangles) are the board's picture, not this one.
    const info = renderer.info.render, calls = info.calls, triangles = info.triangles, frame = info.frame;
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    material.uniforms.eye.value.copy(eye);
    // The Vision test (sight-test.mjs) draws the board through its own pass: this picture goes straight to the board.
    window.vtt3dPlainPass = true;
    try {
      scene.overrideMaterial = material;
      scene.background = null;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0xffffff, 1);   // nothing there: as far as can be
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      taken = true;
    } catch (error) {
      taken = false;
      console.warn('[VTT 3D] camera cover', error);
    } finally {
      window.vtt3dPlainPass = false;
      scene.overrideMaterial = overrideMaterial;
      scene.background = background;
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, clearAlpha);
      hidden.forEach((object) => { object.visible = true; });
      info.calls = calls; info.triangles = triangles; info.frame = frame;
    }
    return taken;
  }

  /**
   * Is this spot ({x, y} in squares, z its height) seen from where the picture was taken? true or false; null when
   * there is no picture or the spot is off it (nothing is hidden on a guess: portal-visibility.mjs, directorSeesPortal).
   */
  function seen(point, margin) {
    const read = probe(point);
    return read ? coverSeen(read.distance, read.samples, margin) : null;
  }

  /** How far the spot is, and how far the nearest solid thing is at and around its pixel; null when not on the picture. */
  function probe(point) {
    if (!taken || !pixels) return null;
    spot.set(point.x, point.z || 0, point.y);
    const distance = spot.distanceTo(eye);
    spot.applyMatrix4(matrix);
    if (!(spot.z > -1 && spot.z < 1) || Math.abs(spot.x) > 1 || Math.abs(spot.y) > 1) return null;
    const px = Math.min(width - 1, Math.max(0, Math.floor((spot.x + 1) / 2 * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor((spot.y + 1) / 2 * height)));
    const samples = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const k = (y * width + x) * 4;
      samples.push(coverDistance(pixels[k], pixels[k + 1], pixels[k + 2]));
    }
    return { distance, samples };
  }

  return {
    take, seen, probe,
    get ready() { return taken; },
    dispose() { disposed = true; taken = false; target?.dispose(); material.dispose(); target = null; pixels = null; },
  };
}
