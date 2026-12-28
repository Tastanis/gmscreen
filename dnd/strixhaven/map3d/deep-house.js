// The estate is a separate world, never a dependency of the campus startup.
// The shaft owns its lifetime, including the portal window and a pending read.
import * as T from 'three';
export function estatePortal(w,ctx){
  w.kind='medpilis';
  w.orbit=422;w.lift=328;w.bearing=.32;w.maxD=880;w.minD=6.4;w.maxPol=1.578;
  w.fog=new T.Fog(0x775446,401,1050);
  w.centre.set(25.44,7.89,-267.12);
  const end=new AbortController();
  w.grp.name='Medpilis';
  w.close=()=>{
    w.closed=true;end.abort();w.leave?.();
    w.grp.removeFromParent();
    const all=new Set();
    w.grp.traverse(o=>{
      if(o.geometry)all.add(o.geometry);
      if(o.customDepthMaterial)all.add(o.customDepthMaterial);
      if(o.isLight&&o.shadow)all.add(o.shadow);
      if(o.isInstancedMesh)all.add(o);
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m)continue;all.add(m);
        for(const v of Object.values(m))if(v?.isTexture)all.add(v);
      }
    });
    for(const item of all){if(item.isTexture&&!item.packed)item.image?.close?.();item.dispose()}
    w.grp.clear();
  };
  w.load=()=>{
    if(w.ready||w.pending||w.closed)return w.pending;
    w.failed=false;
    w.pending=Promise.all([
      import('./medpilis.js?v=2'),
      fetch((own=>globalThis.fresh?.(own.href)??own)(new URL('./medpilis/estate.glb',import.meta.url)),{signal:end.signal}).then(async res=>{
        if(!res.ok)throw Error('Estate '+res.status);
        const buffer=await res.arrayBuffer();if(w.closed)return;
        return ctx.loader().parseAsync(buffer,'');
      })
    ]).then(([estate,asset])=>{
      if(!asset)return false;
      // If the user has left while the decoder was running, release all
      // images and geometry without registering a hidden animation loop.
      if(w.closed){w.grp.add(asset.scene);w.close();return false}
      estate.install(w,asset.scene,ctx);
      // The renderer normally shares one directional shadow material across
      // scenes. Keep the estate's maps out of its cached sampler because
      // their ImageBitmaps are closed when the player leaves the shaft.
      let depth;
      w.grp.traverse(m=>{
        m.layers.set(4);
        if(m.isMesh&&m.castShadow&&m.material?.map&&!m.material.alphaTest&&!m.customDepthMaterial){
          depth??=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
          m.customDepthMaterial=depth;
        }
      });
      w.grp.updateMatrixWorld(true);
      w.ready=true;return true;
    }).catch(error=>{
      if(!w.closed){
        w.failed=true;
        console.warn('Medpilis is unavailable.',error);
        if(ctx.chosen())ctx.hint('Medpilis could not open. Select 214 to try again.',4800);
      }
      return false;
    }).finally(()=>{w.pending=null});
    return w.pending;
  };
  w.load();return w;
}
