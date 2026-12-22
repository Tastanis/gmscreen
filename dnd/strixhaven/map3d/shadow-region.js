import { Matrix4, Vector3, Vector4, Frustum, Sphere, PCFShadowMap } from 'three';

// This map has one fixed orthographic sun. When only the guard has moved,
// clear and recast the union of its old and new footprints in light space.
// The atlas, depth precision and world-to-shadow coordinates never change.
export function movingShadow(renderer, light) {
  const shadow = light.shadow, camera = shadow.camera;
  const rect = new Vector4(), previous = new Vector4(), saved = new Vector4();
  const center = new Vector3(), bounds = new Sphere();
  const region = new Frustum(), clip = new Matrix4();
  const localFrustum = () => region;
  let pending = null, hasPrevious = false, active = false, oldTest, getFrustum;

  function request(mesh) {
    // If two different creatures are in view, the second request must
    // not leave the first creature's old silhouette in the cached atlas.
    if (pending && pending!==mesh) renderer.shadowMap.needsUpdate=true;
    pending=mesh;
  }
  function prepare() {
    if (!pending) return;
    const mesh = pending, atlas = shadow.map;
    pending = null;
    const alreadyDirty = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = true;
    if (!atlas || !light.castShadow || !mesh.castShadow || !mesh.boundingSphere ||
        !camera.isOrthographicCamera || renderer.shadowMap.type !== PCFShadowMap) {
      hasPrevious = false;
      return;
    }
    // The guard rig provides a conservative bound for spread wings and claws.
    mesh.updateWorldMatrix(true, false);
    bounds.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld);
    center.copy(bounds.center).applyMatrix4(shadow.matrix);
    const w = atlas.width, h = atlas.height;
    const rx = 4 + bounds.radius * w / (camera.right - camera.left);
    const ry = 4 + bounds.radius * h / (camera.top - camera.bottom);
    rect.set(Math.floor(center.x*w-rx),Math.floor(center.y*h-ry),
             Math.ceil(center.x*w+rx),Math.ceil(center.y*h+ry));
    const x = Math.max(0,Math.min(rect.x,previous.x)), y = Math.max(0,Math.min(rect.y,previous.y));
    const dx = Math.min(w,Math.max(rect.z,previous.z))-x, dy = Math.min(h,Math.max(rect.w,previous.w))-y;
    const full = alreadyDirty || !hasPrevious;
    previous.copy(rect);hasPrevious = true;
    if (full || !(dx>0 && dy>0) || dx*dy>w*h*.35) return;

    // Culling is narrower than the light, but its projection and viewport
    // stay full-size so depth samples line up with the surrounding texels.
    clip.set(2*w/dx,0,0,-1-2*x/dx, 0,2*h/dy,0,-1-2*y/dy,
             0,0,2,-1, 0,0,0,1).multiply(shadow.matrix);
    region.setFromProjectionMatrix(clip);
    getFrustum = shadow.getFrustum;
    shadow.getFrustum = localFrustum;
    saved.copy(atlas.scissor);oldTest = atlas.scissorTest;
    atlas.scissor.set(x,y,dx,dy);atlas.scissorTest = true;
    active = true;
  }
  function restore() {
    if (!active) return;
    shadow.getFrustum = getFrustum;
    shadow.map.scissor.copy(saved);shadow.map.scissorTest = oldTest;
    active = false;
  }
  return { request, prepare, restore };
}
