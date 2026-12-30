const APPLIED_OPERATION_LIMIT = 2000;

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

function validRevision(value) {
  return Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

function appendAppliedOperation(ids, operationId) {
  if (!operationId || ids.includes(operationId)) {
    return ids;
  }
  return [...ids, operationId].slice(-APPLIED_OPERATION_LIMIT);
}

function emptyChangeSet(revision) {
  return {
    revision,
    placements: { added: [], updated: [], removed: [] },
    combat: false,
    fog: false,
    templates: false,
    drawings: false,
    pings: false,
    levels: false,
    grid: false,
    sceneRouting: false,
    requestedTests: false,
    shadow: false,
  };
}

function reduceRequestedTestChanged(state, event, changes) {
  const requestId = String(event.payload?.requestId ?? event.entityId ?? '').trim();
  if (!requestId) {
    throw new Error('requestedTest.changed requires requestId');
  }
  const requests = state.requestedTests && typeof state.requestedTests === 'object'
    ? { ...state.requestedTests }
    : {};
  if (event.payload?.requests && typeof event.payload.requests === 'object') {
    for (const [id, request] of Object.entries(event.payload.requests)) {
      if (request && typeof request === 'object') requests[id] = clone(request);
    }
  }
  if (event.payload?.removed || !event.payload?.request) {
    delete requests[requestId];
  } else {
    requests[requestId] = clone(event.payload.request);
  }
  state.requestedTests = requests;
  changes.requestedTests = true;
}

function reduceShadowObservation(state, event, changes) {
  const shadow = state.shadow && typeof state.shadow === 'object'
    ? clone(state.shadow)
    : { mode: 'shadow', observations: [] };
  const observations = Array.isArray(shadow.observations) ? shadow.observations.slice() : [];
  observations.push({
    revision: event.revision,
    operationId: event.operationId,
    actorId: event.actorId ?? null,
    sceneId: event.sceneId ?? null,
    entityId: event.entityId ?? null,
    payload: clone(event.payload),
    serverTime: event.serverTime ?? null,
  });
  state.shadow = {
    ...shadow,
    mode: 'shadow',
    observations: observations.slice(-200),
  };
  changes.shadow = true;
}

function getSceneCollection(state, domain, sceneId) {
  const collection = state[domain] && typeof state[domain] === 'object'
    ? { ...state[domain] }
    : {};
  const sceneCollection = collection[sceneId] && typeof collection[sceneId] === 'object'
    ? { ...collection[sceneId] }
    : {};
  collection[sceneId] = sceneCollection;
  state[domain] = collection;
  return sceneCollection;
}

function requireSceneAndEntity(event) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  const entityId = typeof event.entityId === 'string' ? event.entityId.trim() : '';
  if (!sceneId || !entityId) {
    throw new Error(`${event.type} requires sceneId and entityId`);
  }
  return { sceneId, entityId };
}

function requireIncreasingEntityRevision(current, event) {
  const currentEntityRevision = Number(current?._entityRevision) || 0;
  const nextEntityRevision = Number(event.entityRevision);
  if (!Number.isSafeInteger(nextEntityRevision) || nextEntityRevision <= currentEntityRevision) {
    throw new Error(`${event.type} entity revision must increase`);
  }
  return nextEntityRevision;
}

function reduceTokenMoved(state, event, changes) {
  const { sceneId, entityId } = requireSceneAndEntity(event);
  const placements = getSceneCollection(state, 'placements', sceneId);
  const current = placements[entityId];
  if (!current || typeof current !== 'object') {
    throw new Error('token.moved references an unknown placement');
  }
  const nextEntityRevision = requireIncreasingEntityRevision(current, event);
  const column = Number(event.payload?.column);
  const row = Number(event.payload?.row);
  if (!Number.isFinite(column) || !Number.isFinite(row)) {
    throw new Error('token.moved requires numeric column and row');
  }
  placements[entityId] = {
    ...current,
    column,
    row,
    ...(Object.hasOwn(event.payload || {}, '_supportSurfaceId') ? {_supportSurfaceId:event.payload._supportSurfaceId} : {}),
    ...(Object.hasOwn(event.payload || {}, 'flightHeight') ? {flightHeight:event.payload.flightHeight} : {}),
    ...(Object.hasOwn(event.payload || {}, 'levelId') ? { levelId: event.payload.levelId } : {}),
    ...(Object.hasOwn(event.payload || {}, '_floorTraversal') ? { _floorTraversal: event.payload._floorTraversal } : {}),
    ...(Object.hasOwn(event.payload || {}, '_movementUndo') ? { _movementUndo: event.payload._movementUndo } : {}),
    _entityRevision: nextEntityRevision,
  };
  changes.placements.updated.push(entityId);
}

function pushUnique(target, value) {
  if (!target.includes(value)) target.push(value);
}

function reducePlacementBatch(state, event, changes) {
  const mutations = event.payload?.mutations;
  if (!Array.isArray(mutations)) {
    throw new Error('placement.batchApplied requires mutations');
  }
  for (const mutation of mutations) {
    const sceneId = typeof mutation?.sceneId === 'string' ? mutation.sceneId.trim() : '';
    const placementId =
      typeof mutation?.placementId === 'string' ? mutation.placementId.trim() : '';
    if (!sceneId || !placementId) {
      throw new Error('Placement mutation requires sceneId and placementId');
    }
    const placements = getSceneCollection(state, 'placements', sceneId);
    const current = placements[placementId];
    if (mutation.kind === 'remove') {
      // A player projection may receive a remove for a token that was hidden
      // before this client joined. Treat that as an idempotent no-op.
      if (current) {
        delete placements[placementId];
        pushUnique(changes.placements.removed, placementId);
      }
      continue;
    }
    if (mutation.kind !== 'upsert' || !mutation.placement || typeof mutation.placement !== 'object') {
      throw new Error('Unsupported placement mutation');
    }
    const entityRevision = Number(mutation.entityRevision);
    const projectionOnly = event.type === 'levels.replaced' && mutation.projectionOnly === true;
    if (!Number.isSafeInteger(entityRevision) || entityRevision < (projectionOnly ? 0 : 1)) {
      throw new Error('Placement upsert requires a positive entity revision');
    }
    if (current && !projectionOnly && entityRevision <= (Number(current._entityRevision) || 0)) {
      throw new Error('Placement upsert entity revision must increase');
    }
    placements[placementId] = {
      ...clone(mutation.placement),
      id: placementId,
      _entityRevision: entityRevision,
    };
    pushUnique(
      current ? changes.placements.updated : changes.placements.added,
      placementId
    );
  }

  const userLevelMutations = event.payload?.userLevelMutations ?? [];
  if (!Array.isArray(userLevelMutations)) {
    throw new Error('placement.batchApplied userLevelMutations must be an array');
  }
  const byScene = new Map();
  for (const mutation of userLevelMutations) {
    const sceneId = typeof mutation?.sceneId === 'string' ? mutation.sceneId.trim() : '';
    const userId = typeof mutation?.userId === 'string'
      ? mutation.userId.trim().toLowerCase()
      : '';
    const entry = mutation?.entry;
    const levelId = typeof entry?.levelId === 'string' ? entry.levelId.trim() : '';
    const sceneConfigRevision = Number(mutation?.sceneConfigRevision);
    if (
      !sceneId
      || !userId
      || !entry
      || typeof entry !== 'object'
      || !levelId
      || !Number.isSafeInteger(sceneConfigRevision)
      || sceneConfigRevision < 1
    ) {
      throw new Error('Placement user-level mutation is invalid');
    }
    const bucket = byScene.get(sceneId) ?? {
      sceneConfigRevision,
      entries: {},
    };
    if (bucket.sceneConfigRevision !== sceneConfigRevision) {
      throw new Error('Placement user-level mutations disagree on scene revision');
    }
    bucket.entries[userId] = { ...clone(entry), levelId };
    byScene.set(sceneId, bucket);
  }
  for (const [sceneId, bucket] of byScene.entries()) {
    const sceneConfig = state.sceneConfig && typeof state.sceneConfig === 'object'
      ? { ...state.sceneConfig }
      : {};
    const current = sceneConfig[sceneId] && typeof sceneConfig[sceneId] === 'object'
      ? { ...sceneConfig[sceneId] }
      : {};
    const userLevelState = current.userLevelState && typeof current.userLevelState === 'object'
      ? { ...current.userLevelState }
      : {};
    Object.assign(userLevelState, bucket.entries);
    sceneConfig[sceneId] = {
      ...current,
      userLevelState,
      _revision: bucket.sceneConfigRevision,
    };
    state.sceneConfig = sceneConfig;
    changes.levels = true;
  }
}

function reduceSceneInstalled(state, event, changes, replace = false) {
  const sceneId = event.sceneId;
  if (typeof sceneId !== 'string' || !sceneId) throw new Error('scene.installed requires sceneId');
  const previousIds = Object.keys(state.placements?.[sceneId] ?? {});
  for (const domain of ['placements', 'sceneConfig', 'drawings', 'templates']) {
    const entries = event.payload?.domains?.[domain];
    if (!entries || typeof entries !== 'object') throw new Error(`scene.installed requires ${domain}`);
    if (!replace && Object.hasOwn(state[domain] ?? {}, sceneId)) throw new Error('scene.installed cannot replace an existing scene');
    state[domain] = { ...(state[domain] ?? {}), [sceneId]: clone(entries) };
  }
  const nextIds = Object.keys(state.placements[sceneId]);
  changes.placements.added.push(...nextIds.filter(id=>!previousIds.includes(id)));
  changes.placements.updated.push(...nextIds.filter(id=>previousIds.includes(id)));
  changes.placements.removed.push(...previousIds.filter(id=>!nextIds.includes(id)));
  changes.levels = changes.grid = changes.fog = changes.drawings = changes.templates = true;
}

function reduceTokenAdded(state, event, changes) {
  const { sceneId, entityId } = requireSceneAndEntity(event);
  const placements = getSceneCollection(state, 'placements', sceneId);
  if (placements[entityId]) {
    throw new Error('token.added references an existing placement');
  }
  const placement = event.payload?.placement;
  if (!placement || typeof placement !== 'object') {
    throw new Error('token.added requires a placement payload');
  }
  const entityRevision = Number(event.entityRevision);
  if (!Number.isSafeInteger(entityRevision) || entityRevision < 1) {
    throw new Error('token.added requires a positive entity revision');
  }
  placements[entityId] = {
    ...clone(placement),
    id: entityId,
    _entityRevision: entityRevision,
  };
  changes.placements.added.push(entityId);
}

function reduceTokenRemoved(state, event, changes) {
  const { sceneId, entityId } = requireSceneAndEntity(event);
  const placements = getSceneCollection(state, 'placements', sceneId);
  const current = placements[entityId];
  if (!current || typeof current !== 'object') {
    throw new Error('token.removed references an unknown placement');
  }
  requireIncreasingEntityRevision(current, event);
  delete placements[entityId];
  changes.placements.removed.push(entityId);
}

function reduceTokenField(state, event, changes, field, normalize) {
  const { sceneId, entityId } = requireSceneAndEntity(event);
  const placements = getSceneCollection(state, 'placements', sceneId);
  const current = placements[entityId];
  if (!current || typeof current !== 'object') {
    throw new Error(`${event.type} references an unknown placement`);
  }
  const nextEntityRevision = requireIncreasingEntityRevision(current, event);
  placements[entityId] = {
    ...current,
    [field]: normalize(event.payload?.[field]),
    _entityRevision: nextEntityRevision,
  };
  changes.placements.updated.push(entityId);
}

function reduceCombatEvent(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  if (!sceneId) {
    throw new Error(`${event.type} requires sceneId`);
  }
  const combatByScene = state.combat && typeof state.combat === 'object'
    ? { ...state.combat }
    : {};
  const current = combatByScene[sceneId] && typeof combatByScene[sceneId] === 'object'
    ? combatByScene[sceneId]
    : {};
  combatByScene[sceneId] = {
    ...current,
    ...clone(event.payload),
    _revision: event.revision,
  };
  state.combat = combatByScene;
  changes.combat = true;
}

function reduceCombatTransitioned(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  const combat = event.payload?.combat;
  if (!sceneId || !combat || typeof combat !== 'object') {
    throw new Error('combat.transitioned requires sceneId and combat');
  }
  const combatByScene = state.combat && typeof state.combat === 'object'
    ? { ...state.combat }
    : {};
  combatByScene[sceneId] = clone(combat);
  state.combat = combatByScene;
  changes.combat = true;
}

function reduceSceneEntityUpsert(state, event, changes, domain, changeKey, payloadKey) {
  const { sceneId, entityId } = requireSceneAndEntity(event);
  const entities = getSceneCollection(state, domain, sceneId);
  const payload = event.payload?.[payloadKey];
  if (!payload || typeof payload !== 'object') {
    throw new Error(`${event.type} requires ${payloadKey}`);
  }
  const current = entities[entityId];
  const entityRevision = Number(event.entityRevision);
  if (
    !Number.isSafeInteger(entityRevision)
    || entityRevision < 1
    || (
      current
      && entityRevision <= (Number(current._entityRevision) || 0)
    )
  ) {
    throw new Error(`${event.type} entity revision must increase`);
  }
  entities[entityId] = {
    ...clone(payload),
    id: entityId,
    _entityRevision: entityRevision,
  };
  changes[changeKey] = true;
}

function reduceSceneEntityRemove(state, event, changes, domain, changeKey) {
  const { sceneId, entityId } = requireSceneAndEntity(event);
  const entities = getSceneCollection(state, domain, sceneId);
  const current = entities[entityId];
  if (!current || typeof current !== 'object') {
    throw new Error(`${event.type} references an unknown entity`);
  }
  requireIncreasingEntityRevision(current, event);
  delete entities[entityId];
  changes[changeKey] = true;
}

function reduceFogPatched(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  if (!sceneId || !event.payload || typeof event.payload !== 'object') {
    throw new Error('fog.patched requires sceneId and payload');
  }
  const fog = state.fog && typeof state.fog === 'object' ? { ...state.fog } : {};
  fog[sceneId] = {
    ...(fog[sceneId] && typeof fog[sceneId] === 'object' ? fog[sceneId] : {}),
    ...clone(event.payload),
    _revision: event.revision,
  };
  state.fog = fog;
  changes.fog = true;
}

function reduceFogReplaced(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  const fogOfWar = event.payload?.fogOfWar;
  if (!sceneId || !fogOfWar || typeof fogOfWar !== 'object') {
    throw new Error('fog.replaced requires sceneId and fogOfWar');
  }
  const sceneConfig = state.sceneConfig && typeof state.sceneConfig === 'object'
    ? { ...state.sceneConfig }
    : {};
  sceneConfig[sceneId] = {
    ...(sceneConfig[sceneId] ?? {}),
    fogOfWar: clone(fogOfWar),
    _revision: Number(event.entityRevision) || event.revision,
  };
  state.sceneConfig = sceneConfig;
  changes.fog = true;
}

function reduceSceneConfigField(state, event, changes, field, payloadKey, changeKey) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  const value = event.payload?.[payloadKey];
  if (!sceneId || !value || typeof value !== 'object') {
    throw new Error(`${event.type} requires sceneId and ${payloadKey}`);
  }
  const sceneConfig = state.sceneConfig && typeof state.sceneConfig === 'object'
    ? { ...state.sceneConfig }
    : {};
  sceneConfig[sceneId] = {
    ...(sceneConfig[sceneId] ?? {}),
    [field]: clone(value),
    _revision: Number(event.entityRevision) || event.revision,
  };
  state.sceneConfig = sceneConfig;
  changes[changeKey] = true;
}

function reduceUserLevelChanged(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  const userId = typeof event.payload?.userId === 'string' ? event.payload.userId.trim() : '';
  const entry = event.payload?.entry;
  if (!sceneId || !userId || !entry || typeof entry !== 'object') {
    throw new Error('level.userChanged requires sceneId, userId, and entry');
  }
  const sceneConfig = state.sceneConfig && typeof state.sceneConfig === 'object'
    ? { ...state.sceneConfig }
    : {};
  const current = sceneConfig[sceneId] ?? {};
  sceneConfig[sceneId] = {
    ...current,
    userLevelState: {
      ...(current.userLevelState ?? {}),
      [userId]: clone(entry),
    },
    _revision: Number(event.entityRevision) || event.revision,
  };
  state.sceneConfig = sceneConfig;
  changes.levels = true;
}

function reduceLevelActivated(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  const userLevelState = event.payload?.userLevelState;
  if (!sceneId || !userLevelState || typeof userLevelState !== 'object') {
    throw new Error('level.activated requires sceneId and userLevelState');
  }
  const sceneConfig = state.sceneConfig && typeof state.sceneConfig === 'object'
    ? { ...state.sceneConfig }
    : {};
  sceneConfig[sceneId] = {
    ...(sceneConfig[sceneId] ?? {}),
    userLevelState: clone(userLevelState),
    _revision: Number(event.entityRevision) || event.revision,
  };
  state.sceneConfig = sceneConfig;
  changes.levels = true;
}

function reducePingAdded(state, event, changes) {
  const ping = event.payload?.ping;
  const entityId = typeof event.entityId === 'string' ? event.entityId.trim() : '';
  if (!entityId || !ping || typeof ping !== 'object') {
    throw new Error('ping.added requires entityId and ping');
  }
  // One-shot cues are delivered through the event, never rehydrated by a snapshot.
  if (ping.type !== 'miniEffect') state.pings = { ...(state.pings ?? {}), [entityId]: clone(ping) };
  changes.pings = true;
}

function reduceRoutingChanged(state, event, changes) {
  const routing = event.payload?.routing;
  if (!routing || typeof routing !== 'object') {
    throw new Error('routing.changed requires routing');
  }
  state.routing = clone(routing);
  changes.sceneRouting = true;
}

function reduceLevelChanged(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  if (!sceneId) {
    throw new Error('level.changed requires sceneId');
  }
  const levels = state.levels && typeof state.levels === 'object' ? { ...state.levels } : {};
  levels[sceneId] = {
    ...(levels[sceneId] && typeof levels[sceneId] === 'object' ? levels[sceneId] : {}),
    ...clone(event.payload),
    _revision: event.revision,
  };
  state.levels = levels;
  changes.levels = true;
}

function reduceSceneActivated(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  if (!sceneId) {
    throw new Error('scene.activated requires sceneId');
  }
  state.routing = {
    ...(state.routing ?? {}),
    ...(event.payload?.routing ?? {}),
    activeSceneId: sceneId,
  };
  changes.sceneRouting = true;
}

function reduceSceneDeleted(state, event, changes) {
  const sceneId = typeof event.sceneId === 'string' ? event.sceneId.trim() : '';
  if (!sceneId) {
    throw new Error('scene.deleted requires sceneId');
  }
  for (const domain of ['placements', 'combat', 'templates', 'drawings', 'sceneConfig']) {
    if (state[domain] && typeof state[domain] === 'object') {
      state[domain] = { ...state[domain] };
      delete state[domain][sceneId];
    }
  }
  if (state.pings && typeof state.pings === 'object') {
    state.pings = Object.fromEntries(
      Object.entries(state.pings).filter(([, ping]) => ping?.sceneId !== sceneId)
    );
  }
  if (state.requestedTests && typeof state.requestedTests === 'object') {
    state.requestedTests = Object.fromEntries(
      Object.entries(state.requestedTests).filter(([, request]) => request?.sceneId !== sceneId)
    );
  }
  state.routing = clone(event.payload?.routing ?? state.routing ?? {});
  changes.snapshot = true;
  changes.sceneRouting = true;
}

const reducers = Object.freeze({
  'sync.redacted': () => {},
  'shadow.observed': reduceShadowObservation,
  'token.added': reduceTokenAdded,
  'token.moved': reduceTokenMoved,
  'token.removed': reduceTokenRemoved,
  'token.staminaChanged': (state, event, changes) =>
    reduceTokenField(state, event, changes, 'stamina', (value) => {
      const stamina = Number(value);
      if (!Number.isFinite(stamina)) {
        throw new Error('token.staminaChanged requires numeric stamina');
      }
      return stamina;
    }),
  'token.conditionsChanged': (state, event, changes) =>
    reduceTokenField(state, event, changes, 'conditions', (value) => {
      if (!Array.isArray(value)) {
        throw new Error('token.conditionsChanged requires a conditions array');
      }
      return clone(value);
    }),
  'placement.batchApplied': reducePlacementBatch,
  'combat.transitioned': reduceCombatTransitioned,
  'combat.automationClaimed': () => {},
  'requestedTest.changed': reduceRequestedTestChanged,
  'turn.started': reduceCombatEvent,
  'turn.completed': reduceCombatEvent,
  'template.updated': (state, event, changes) =>
    reduceSceneEntityUpsert(state, event, changes, 'templates', 'templates', 'template'),
  'template.removed': (state, event, changes) =>
    reduceSceneEntityRemove(state, event, changes, 'templates', 'templates'),
  'drawing.added': (state, event, changes) =>
    reduceSceneEntityUpsert(state, event, changes, 'drawings', 'drawings', 'drawing'),
  'drawing.updated': (state, event, changes) =>
    reduceSceneEntityUpsert(state, event, changes, 'drawings', 'drawings', 'drawing'),
  'drawing.removed': (state, event, changes) =>
    reduceSceneEntityRemove(state, event, changes, 'drawings', 'drawings'),
  'fog.patched': reduceFogPatched,
  'fog.replaced': reduceFogReplaced,
  'level.changed': reduceLevelChanged,
  'levels.replaced': (state, event, changes) => {
    if(event.payload?.environment)reduceSceneConfigField(state,event,changes,'environment','environment','environment');
    reduceSceneConfigField(state, event, changes, 'mapLevels', 'mapLevels', 'levels');
    if (event.payload?.userLevelState) reduceLevelActivated(state, event, changes);
    if (event.payload?.mutations) reducePlacementBatch(state, event, changes);
    for (const entry of event.payload?.removedContent ?? []) {
      if (!['drawings', 'templates'].includes(entry.domain) || typeof entry.id !== 'string') throw Error('Invalid floor content removal');
      delete getSceneCollection(state, entry.domain, event.sceneId)[entry.id];
      changes[entry.domain] = true;
    }
    for (const entry of event.payload?.revealedContent ?? []) {
      if (!['drawings', 'templates'].includes(entry.domain) || typeof entry.id !== 'string' || !entry.entry || typeof entry.entry !== 'object') throw Error('Invalid floor content reveal');
      getSceneCollection(state, entry.domain, event.sceneId)[entry.id] = clone(entry.entry);
      changes[entry.domain] = true;
    }
    if (event.payload?.fogOfWar) reduceFogReplaced(state, event, changes);
  },
  'level.userChanged': reduceUserLevelChanged,
  'level.activated': reduceLevelActivated,
  'environment.changed': (state,event,changes) => {
    if(event.payload?.environment)return reduceSceneConfigField(state,event,changes,'environment','environment','environment');
    const config=getSceneCollection(state,'sceneConfig',event.sceneId);
    config.environment={...config.environment,[event.payload.field]:clone(event.payload.entry)};
    config._revision=event.entityRevision;changes.environment=true;
  },
  'environment.portalChanged': (state,event,changes) => {
    const config=getSceneCollection(state,'sceneConfig',event.sceneId);config.environment=clone(config.environment||{});const walls=config.environment.walls;
    if(!walls||!walls.value.segments.some(e=>e.id===event.payload.segment.id))throw Error('Portal update requires wall recovery');
    walls.value.segments=walls.value.segments.map(e=>e.id===event.payload.segment.id?clone(event.payload.segment):e);
    walls.revision=event.payload.wallsRevision;config._revision=event.entityRevision;changes.environment=true;
  },
  'environment.terrainPatched': (state,event,changes) => {
    const config=getSceneCollection(state,'sceneConfig',event.sceneId);config.environment=clone(config.environment||{});const terrain=config.environment.terrain;
    if(!terrain)throw Error('Terrain patch requires recovery');
    const p=event.payload.patch;let k=0;
    for(let j=p.j0;j<=p.j1;j++)for(let i=p.i0;i<=p.i1;i++)terrain.value.h[j*terrain.value.n+i]=p.values[k++];
    terrain.revision=event.payload.terrainRevision;config._revision=event.entityRevision;changes.environment=true;
  },
  'grid.changed': (state, event, changes) =>
    reduceSceneConfigField(state, event, changes, 'grid', 'grid', 'grid'),
  'ping.added': reducePingAdded,
  'scene.activated': reduceSceneActivated,
  'scene.deleted': reduceSceneDeleted,
  'scene.installed': reduceSceneInstalled,
  'scene.layoutRestored': (state, event, changes) => reduceSceneInstalled(state, event, changes, true),
  'routing.changed': reduceRoutingChanged,
});

/**
 * Pure canonical event reducer. It never mutates the input snapshot.
 */
export function reduceCanonicalEvent(currentSnapshot, event) {
  const current = {
    revision:
      Number.isSafeInteger(Number(currentSnapshot?.revision))
      && Number(currentSnapshot.revision) >= 0
        ? Number(currentSnapshot.revision)
        : 0,
    state:
      currentSnapshot?.state && typeof currentSnapshot.state === 'object'
        ? currentSnapshot.state
        : {},
    appliedOperationIds: Array.isArray(currentSnapshot?.appliedOperationIds)
      ? currentSnapshot.appliedOperationIds
      : [],
  };
  if (!event || typeof event !== 'object' || !validRevision(event.revision)) {
    return { status: 'invalid', reason: 'invalid_event', snapshot: current };
  }

  const revision = Number(event.revision);
  const operationId = typeof event.operationId === 'string' ? event.operationId : '';
  if (operationId && current.appliedOperationIds.includes(operationId)) {
    return { status: 'duplicate', snapshot: current, changeSet: emptyChangeSet(current.revision) };
  }
  if (revision <= current.revision) {
    return { status: 'stale', snapshot: current, changeSet: emptyChangeSet(current.revision) };
  }
  if (revision !== current.revision + 1) {
    return {
      status: 'gap',
      expectedRevision: current.revision + 1,
      receivedRevision: revision,
      snapshot: current,
    };
  }

  const reducer = reducers[event.type];
  if (typeof reducer !== 'function') {
    return {
      status: 'invalid',
      reason: 'unsupported_event_type',
      snapshot: current,
    };
  }

  const state = { ...current.state };
  const changeSet = emptyChangeSet(revision);
  try {
    reducer(state, event, changeSet);
    for (const [sceneId, associations] of Object.entries(event.payload?.viewerPcAssociations ?? {})) {
      if (!associations || typeof associations !== 'object' || Object.values(associations).some(id => id !== null && typeof id !== 'string')) throw new Error('Invalid viewer PC association');
      const previous = state.sceneConfig?.[sceneId] ?? {};
      if (JSON.stringify(previous.pcTokenAssociations) === JSON.stringify(associations)) continue;
      state.sceneConfig = { ...state.sceneConfig, [sceneId]: { ...previous, pcTokenAssociations: clone(associations) } };
      changeSet.levels = true;
    }
  } catch (error) {
    return {
      status: 'invalid',
      reason: error instanceof Error ? error.message : 'event_reducer_failed',
      snapshot: current,
    };
  }

  return {
    status: 'applied',
    snapshot: {
      revision,
      state,
      appliedOperationIds: appendAppliedOperation(
        current.appliedOperationIds,
        operationId
      ),
    },
    changeSet,
  };
}
