// Only code in this registry can run. minis.json selects an id, never a path.
// Roles are checked before importing anything, even if one end has loaded first.
const registry = new Map([
  ['smoke', { on:'committed', load: () => import('./area-smoke.mjs') }],
  ['chains', { roles: ['holder', 'captive'], load: () => import('./captive-chains.mjs') }],
]);

// A group belongs to one scene. Each module gets only its own visible members.
// "observe" runs in the existing mini placement pass. Unrelated minis cost one
// lookup and never enter a group's animation or visibility checks.
export function createMiniEffects(parent, definitions, {
  groundAt, canSee, groundVersion, effects = registry, events = globalThis.document, now = () => performance.now(),
} = {}) {
  const models = new Map(), groups = new Map(), active = new Set(), imports = new Map();
  let frame = 0, disposed = false;
  const triggers = new Map(), sources = new Map(), bursts = new Set();

  for (const [model, specs] of Object.entries(definitions || {})) {
    if (!Array.isArray(specs)) continue;
    const bindings = [], used = new Set();
    for (const [slot,spec] of specs.entries()) {
      const entry = effects.get(spec?.id);
      if (entry?.on && entry.on === spec.on && spec.enabled !== false && typeof spec.ability === 'string' && spec.ability.trim()) {
        if (!triggers.has(model)) triggers.set(model, new Map());
        triggers.get(model).set(spec.ability.trim().toLowerCase(), {entry,spec,slot});
        continue;
      }
      if (!entry?.roles || spec.enabled === false || !entry.roles.includes(spec.role)) continue;
      const group = spec.group ?? 'default';
      if (typeof group !== 'string' || !group.trim()) continue;
      const key = JSON.stringify([spec.id, group]);
      if (used.has(key)) continue;
      used.add(key);
      if (!groups.has(key)) groups.set(key, {
        entry, id:spec.id, members:new Map(), instance:null, roster:false, dirty:false, ready:false,
      });
      const exclude = Array.isArray(spec.excludeNamePrefixes) ?
        spec.excludeNamePrefixes.filter(s => typeof s === 'string' && s.trim()).map(s => s.toLowerCase()) : [];
      bindings.push({ pool:groups.get(key), role:spec.role, params:spec.params ?? {}, exclude });
    }
    if (bindings.length) models.set(model, bindings);
  }
  if (!models.size && !triggers.size) return null;

  // Snapshot the position before the ability moves or hides the caster.
  function onTrigger(event) {
    const {sourceId, actionName} = event.detail ?? {};
    const source = sources.get(sourceId);
    const match = source?.actions.get(String(actionName || '').trim().toLowerCase());
    if (!match || !play(source,match,0)) return;
    events?.dispatchEvent(new CustomEvent('vtt:share-mini-effect',{detail:{sourceId,slot:match.slot}}));
  }

  function onRemote(event) {
    const {sourceId,slot,ageMs} = event.detail ?? {};
    const source = sources.get(sourceId);
    if (!source || !Number.isFinite(ageMs) || ageMs < 0) return;
    for (const match of source.actions.values()) {
      if (match.slot === slot) { play(source,match,ageMs); break; }
    }
  }

  function play(source,match,ageMs) {
    const params = match.spec.params || {};
    if (disposed || bursts.size >= 12 || ageMs >= Math.min(20,Math.max(.2,Number(params.seconds)||5))*1000) return false;
    const burst = {start:now()-ageMs, position:source.mini.position.clone(), params};
    bursts.add(burst);
    match.entry.load().then(module => {
      if (bursts.has(burst)) burst.create = module.createEffect;
    }).catch(error => { bursts.delete(burst); console.warn('[3D board] Effect unavailable',error); });
    return true;
  }
  if (triggers.size) {
    events?.addEventListener('ability-automation:committed', onTrigger);
    events?.addEventListener('vtt:receive-mini-effect', onRemote);
  }

  function observe(mini, record, profile) {
    const bindings = models.get(mini.userData.model);
    const actions = triggers.get(mini.userData.model);
    if ((!bindings && !actions) || disposed || !mini.visible || record.gone || record.faded ||
        record.hidden || profile.hidden || (canSee && !canSee(record))) return;
    if (actions) {
      let source = sources.get(record.id);
      if (source?.mini !== mini) sources.set(record.id, source = {mini,actions});
      source.seen = frame;
    }
    if (!bindings) return;
    for (const binding of bindings) {
      const pool = binding.pool;
      if (pool.failed) continue;
      let part = pool.members.get(record.id);
      if (!part || part.name !== profile.name || part.binding !== binding || part.mini !== mini) {
        const name = String(profile.name || '').trim().toLowerCase();
        if (binding.exclude.some(prefix => name.startsWith(prefix))) continue;
        part = { id:record.id, name:profile.name, role:binding.role, params:binding.params, binding, mini };
        pool.members.set(record.id, part);
        pool.roster = true;
        active.add(pool);
      }
      part.seen = frame;
      const p = mini.position, q = mini.quaternion, s = mini.scale;
      if (part.x !== p.x || part.y !== p.y || part.z !== p.z ||
          part.qx !== q.x || part.qy !== q.y || part.qz !== q.z || part.qw !== q.w ||
          part.scale !== s.x || part.foot !== record.z || part.width !== record.width || part.height !== record.height) {
        part.x = p.x; part.y = p.y; part.z = p.z;
        part.qx = q.x; part.qy = q.y; part.qz = q.z; part.qw = q.w;
        part.scale = s.x; part.foot = record.z; part.width = record.width; part.height = record.height;
        pool.dirty = true;
      }
      part.record = record;
    }
  }

  function release(pool) {
    const old = pool.instance;
    pool.instance = null;
    pool.awake = false;
    if (old) old.dispose();
    return !!old;
  }

  function advance(pool, dt, camera, terrain) {
    for (const [id, part] of pool.members) {
      if (part.seen === frame) continue;
      pool.members.delete(id);
      pool.roster = true;
    }
    if (pool.roster) {
      pool.roster = false;
      pool.dirty = true;
      const roles = new Set();
      for (const part of pool.members.values()) roles.add(part.role);
      pool.ready = pool.entry.roles.every(role => roles.has(role));
      if (!pool.members.size) active.delete(pool);
    }
    if (!pool.ready) return release(pool);

    // Resolving a late import cannot attach a mesh. Only the next eligible
    // frame can do that, after rechecking the current roster and visibility.
    let loaded = imports.get(pool.id);
    if (!loaded) {
      loaded = {};
      imports.set(pool.id, loaded);
      pool.entry.load().then(module => { loaded.module = module; }).catch(error => {
        loaded.failed = true;
        console.warn('[3D board] Could not load mini effect', pool.id, error);
      });
    }
    if (loaded.failed) { pool.failed = true; active.delete(pool); pool.members.clear(); return false; }
    if (!loaded.module) return false;
    if (!pool.instance) {
      pool.instance = loaded.module.createEffect(parent, { groundAt });
      pool.dirty = true;
    }
    const p = camera?.position;
    const cameraChanged = pool.cx !== p?.x || pool.cy !== p?.y || pool.cz !== p?.z;
    const groundChanged = pool.terrain !== terrain;
    if (!pool.dirty && !groundChanged && !cameraChanged && !pool.awake) return false;
    if (pool.dirty || groundChanged) {
      pool.instance.sync(pool.members, groundChanged);
      pool.dirty = false;
      pool.terrain = terrain;
    }
    pool.cx = p?.x; pool.cy = p?.y; pool.cz = p?.z;
    const result = pool.instance.update(dt, camera);
    pool.awake = result.awake;
    return result.redraw;
  }

  return {
    observe,
    update(dt, camera) {
      if (!active.size && !sources.size && !bursts.size) return false;
      const terrain = active.size ? groundVersion?.() : null;
      let redraw = false;
      for (const [id,source] of sources) if (source.seen !== frame) sources.delete(id);
      for (const burst of bursts) {
        if (!burst.create) continue;
        // Unlit particles animate in the normal render pass. They do not
        // cast shadows, so leave the board's shadow map asleep.
        try {
          burst.effect ??= burst.create(parent,burst.position,burst.params);
          if (burst.effect.update((now()-burst.start)/1000)) continue;
        } catch (error) { console.warn('[3D board] Effect stopped',error); }
        burst.effect?.dispose();
        bursts.delete(burst);
      }
      for (const pool of active) {
        try {
          if (advance(pool, dt, camera, terrain)) redraw = true;
        } catch (error) {
          pool.failed = true;
          active.delete(pool);
          pool.members.clear();
          release(pool);
          redraw = true;
          console.warn('[3D board] Disabled mini effect', pool.id, error);
        }
      }
      frame++;
      return redraw;
    },
    dispose() {
      disposed = true;
      if (triggers.size) {
        events?.removeEventListener('ability-automation:committed', onTrigger);
        events?.removeEventListener('vtt:receive-mini-effect', onRemote);
      }
      for (const burst of bursts) burst.effect?.dispose();
      bursts.clear(); sources.clear(); triggers.clear();
      for (const pool of active) { release(pool); pool.members.clear(); }
      active.clear(); models.clear(); groups.clear(); imports.clear();
    },
  };
}
