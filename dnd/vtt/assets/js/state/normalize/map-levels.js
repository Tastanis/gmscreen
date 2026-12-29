import { floorElevations } from './floor-elevation.js';
import { normalizeGridState } from './grid.js';
import { roundToPrecision, toBoolean, toNonNegativeInt } from './helpers.js';
import { normalizeStairList } from './stairs.js';

export const MAP_LEVEL_MAX_LEVELS = 5;
export const MAP_LEVEL_ID_PREFIX = 'map-level-';

// Levels v3 display modes (replaces the old `visible` boolean):
//   - 'auto'   (default): the level image renders only for viewers whose
//                         own level is at or above this level's zIndex.
//                         Viewers below see through it — token-visibility
//                         still gated by the level's cutouts.
//   - 'always': the level image renders for every viewer regardless of
//                         their level (legacy "on" overlay behavior).
// `hidden: true` overrides both modes and skips the level for everyone.
export const MAP_LEVEL_DISPLAY_MODES = Object.freeze(['auto', 'always']);
export const MAP_LEVEL_DEFAULT_DISPLAY_MODE = 'auto';

// Levels v2: the first uploaded scene map is treated as Level 0. It is not
// persisted in `mapLevels.levels` (which still stores Level 1+ only); it is
// derived from the scene's base map URL when building the level view model.
// Placements without an explicit `levelId` resolve to this id.
export const BASE_MAP_LEVEL_ID = 'level-0';

// Levels v2 (§5.3): the GM's Activate button pulls every known user to the
// GM's current viewing level, including offline configured profiles. These
// standalone defaults are replaced by the server roster before app state mounts.
export let KNOWN_LEVEL_USER_IDS = Object.freeze([
  'gm',
  'cal',
  'sharon',
  'indigo',
  'zepha',
]);

// The player-character profile ids used by name/profile-based character-sheet
// association. Token permissions are team-based and do not use ownership.
export let PLAYER_CHARACTER_USER_IDS = Object.freeze([
  'cal',
  'sharon',
  'indigo',
  'zepha',
]);

// The players who are on (window.vttConfig.activePlayers): what pick lists offer. The roster above is every player,
// on or off, for everything that is data.
export let ACTIVE_PLAYER_USER_IDS = PLAYER_CHARACTER_USER_IDS;
export function configureActivePlayers(raw) {
  if (!Array.isArray(raw)) return;
  ACTIVE_PLAYER_USER_IDS = Object.freeze(raw.map(value => typeof value === 'string' ? value.trim().toLowerCase() : '').filter(id => PLAYER_CHARACTER_USER_IDS.includes(id)));
}

const mapLevelSeed = Date.now();
export function configurePlayerRoster(raw) {
  if (!Array.isArray(raw) || raw.length > 100) throw new Error('Invalid player roster.');
  const ids = raw.map(value => typeof value === 'string' ? value.trim().toLowerCase() : '');
  if (ids.some(id => !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) || id === 'gm')) throw new Error('Invalid player roster profile ID.');
  PLAYER_CHARACTER_USER_IDS = Object.freeze([...new Set(ids)]);
  KNOWN_LEVEL_USER_IDS = Object.freeze(['gm', ...PLAYER_CHARACTER_USER_IDS]);
  ACTIVE_PLAYER_USER_IDS = PLAYER_CHARACTER_USER_IDS;
}
let mapLevelSequence = 0;

export function createEmptyMapLevelsState() {
  return { levels: [], activeLevelId: null, baseStairs: [] };
}

// Display metadata only. The base stays virtual, so a name never creates a second
// walking surface or consumes one of the five additional map levels.
const oldAshgrave = new Map([
  ['ashgrave-ground', [6, 'Ground floor', 'Ground']],
  ['ashgrave-floor2', [9, 'Floor 2', 'Second']],
  ['ashgrave-floor3', [12, 'Floor 3', '3rd']],
  ['ashgrave-tower', [15, 'Horned Tower', 'Tower']],
  ['ashgrave-roofs', [18, 'Roofs', 'Roof']],
]);
function shortTitle(s) {
  return typeof s === 'string' ? s.trim().replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) : '';
}
// Imports regenerate level IDs. Check all five stable physical anchors before
// providing legacy names on a copy, never the scene title or saved scene ID.
const anchors = ['ashgrave-ground-support-38-34-hoard','ashgrave-floor2-0',
  'ashgrave-floor3-0','ashgrave-tower-0','ash-slate-ext-tower-crown-28-42'];
const anchorsByDeck = new WeakMap();
function importedTitles(map, plates) {
  if (!Array.isArray(plates)) return map;
  let ids = anchorsByDeck.get(plates);
  if (!ids) {
    const deck = new Map();
    for (const p of plates) if (anchors.includes(p?.id)) deck.set(p.id,p.levelId);
    ids = anchors.map(key=>deck.get(key));
    anchorsByDeck.set(plates,ids);
  }
  const labels = new Map();
  let i = 0;
  for (const row of oldAshgrave.values()) {
    const id = ids[i++];
    if (typeof id !== 'string' || !id || labels.has(id)) return map;
    labels.set(id,row);
  }
  return titledCopy(map,labels);
}
function titledCopy(map,labels) {
  if (!map.levels.every(l=>labels.has(l?.id) && labels.get(l.id)[0]===l.elevationSquares) ||
      new Set(map.levels.map(l=>l.id)).size!==labels.size) return map;
  return {...map, baseName:'Basement', levels:map.levels.map(l=>{
    const [,before,after]=labels.get(l.id);
    const name=l.name===before?after:l.name;
    if (after==='Roof' && !Array.isArray(l.captionPrefixes)) {
      return {...l,name,captionPrefixes:['ash-slate-roof-','ash-slate-ext-tower-crown-']};
    }
    return name===l.name ? l : {...l,name};
  })};
}
export function mapLevelTitles(map, plates) {
  const levels = map?.levels;
  if (map?.baseName != null || !Array.isArray(levels) || levels.length!==oldAshgrave.size) return map;
  if (levels.every(l=>oldAshgrave.has(l?.id))) return titledCopy(map,oldAshgrave);
  return importedTitles(map,plates);
}
export function sceneLevelTitles(scene){
  return mapLevelTitles(scene?.mapLevels, scene?.environment?.walls?.value?.roofs);
}
export function baseLevelName(map) {
  return shortTitle(mapLevelTitles(map)?.baseName) || 'Level 0';
}
// Only the confirmed support may override a view title when following a
// creature. Prefixes refer to stable plate IDs, never to room or mesh names.
// This lookup cannot introduce an edge, change a height or grant movement.
function cleanPrefixes(input) {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.slice(0,24).filter(p =>
    typeof p === 'string' && /^[a-zA-Z0-9_.:-]{1,96}$/.test(p)))];
}
export function heightViewTitle(map, z, surfaceId = null) {
  const visible = mapLevelTitles(map);
  const base = shortTitle(visible?.baseName);
  if (!base || !Number.isFinite(z)) return '';
  const levels = Array.isArray(visible.levels) ? visible.levels : [];
  const known = level => level && !level.hidden && level.visible !== false;
  if (typeof surfaceId === 'string' && surfaceId) {
    const matches = levels.filter(l => Array.isArray(l?.captionPrefixes) &&
      l.captionPrefixes.some(p => typeof p === 'string' && p && surfaceId.startsWith(p)));
    if (matches.length) return matches.length === 1 && known(matches[0]) ? shortTitle(matches[0].name) : '';
  }
  if (!Number.isSafeInteger(z)) return '';
  if (z === 0) return base;
  const matching = levels.filter(l => known(l) && l.elevationSquares === z);
  return matching.length === 1 ? shortTitle(matching[0].name) : '';
}

export function normalizeMapLevelsState(raw, { sceneGrid = null } = {}) {
  const mapLevels = createEmptyMapLevelsState();
  if (!raw || typeof raw !== 'object') {
    return mapLevels;
  }

  raw = mapLevelTitles(raw);
  const title = shortTitle(raw.baseName);
  if (title) mapLevels.baseName = title;

  const levelSource = Array.isArray(raw.levels)
    ? raw.levels
    : Array.isArray(raw.items)
    ? raw.items
    : Array.isArray(raw)
    ? raw
    : [];

  mapLevels.levels = levelSource
    .slice(0, MAP_LEVEL_MAX_LEVELS)
    .map((entry, index) => normalizeMapLevelEntry(entry, index, sceneGrid))
    .filter(Boolean);

  const elevations = floorElevations(mapLevels);
  mapLevels.levels.forEach(level => { level.elevationSquares = elevations.get(level.id); });
  normalizeDefaultPlayerLevel(mapLevels.levels);
  mapLevels.activeLevelId = resolveActiveLevelId(
    raw.activeLevelId ?? raw.activeLevel ?? raw.selectedLevelId ?? null,
    mapLevels.levels
  );
  // Stairs that live on the virtual base level (Level 0) are stored on
  // mapLevels itself so they survive without a stored level entry.
  mapLevels.baseStairs = normalizeStairList(raw.baseStairs);

  return mapLevels;
}

export function normalizeMapLevelEntry(raw = {}, index = 0, sceneGrid = null) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const idSource = typeof raw.id === 'string' ? raw.id.trim() : '';
  const nameSource = typeof raw.name === 'string' ? raw.name.trim() : '';
  const prefixes = cleanPrefixes(raw.captionPrefixes);
  const mapUrlSource = typeof raw.mapUrl === 'string' ? raw.mapUrl.trim() : '';
  const hasOwnGrid = raw.grid && typeof raw.grid === 'object';

  return {
    id: idSource || createMapLevelId(),
    name: nameSource || `Level ${index + 1}`,
    ...(prefixes.length ? { captionPrefixes: prefixes } : {}),
    mapUrl: mapUrlSource || null,
    displayMode: normalizeMapLevelDisplayMode(raw.displayMode),
    hidden: resolveMapLevelHidden(raw),
    opacity: normalizeMapLevelOpacity(raw.opacity),
    zIndex: normalizeMapLevelZIndex(raw.zIndex, index),
    ...(Number.isSafeInteger(raw.elevationSquares) && raw.elevationSquares > 0 ? { elevationSquares: raw.elevationSquares } : {}),
    grid: hasOwnGrid ? normalizeGridState({ ...(sceneGrid ?? {}), ...raw.grid }) : null,
    cutouts: normalizeMapLevelCutouts(raw.cutouts),
    stairs: normalizeStairList(raw.stairs),
    blocksLowerLevelInteraction: toBoolean(raw.blocksLowerLevelInteraction, true),
    blocksLowerLevelVision: toBoolean(raw.blocksLowerLevelVision, true),
    defaultForPlayers: toBoolean(raw.defaultForPlayers, false),
  };
}

export function normalizeMapLevelDisplayMode(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    if (MAP_LEVEL_DISPLAY_MODES.includes(trimmed)) {
      return trimmed;
    }
  }
  return MAP_LEVEL_DEFAULT_DISPLAY_MODE;
}

// Migration: old saves stored `visible: true|false`. New model uses
// `hidden` (inverse) plus `displayMode`. When `hidden` is provided we
// trust it; otherwise fall back to the legacy `visible` field so
// previously-hidden levels stay hidden after the schema change.
function resolveMapLevelHidden(raw) {
  if (raw && Object.prototype.hasOwnProperty.call(raw, 'hidden')) {
    return toBoolean(raw.hidden, false);
  }
  if (raw && Object.prototype.hasOwnProperty.call(raw, 'visible')) {
    return !toBoolean(raw.visible, true);
  }
  return false;
}

function createMapLevelId() {
  mapLevelSequence += 1;
  return `${MAP_LEVEL_ID_PREFIX}${mapLevelSeed.toString(36)}-${mapLevelSequence.toString(36)}`;
}

function normalizeMapLevelOpacity(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 1;
  }
  return roundToPrecision(Math.max(0, Math.min(1, parsed)), 2);
}

function normalizeMapLevelZIndex(value, fallback = 0) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isFinite(parsed)) {
    return parsed;
  }

  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return Math.trunc(numeric);
  }

  return Math.trunc(fallback);
}

function normalizeMapLevelCutouts(rawCutouts) {
  if (!Array.isArray(rawCutouts)) {
    return [];
  }

  return rawCutouts.map((entry) => normalizeMapLevelCutout(entry)).filter(Boolean);
}

export function normalizeMapLevelCutout(raw = {}) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const column = normalizeRequiredCellCoordinate(raw.column ?? raw.col ?? raw.x);
  const row = normalizeRequiredCellCoordinate(raw.row ?? raw.y);
  if (column === null || row === null) {
    return null;
  }

  const cutout = {
    column,
    row,
    width: normalizeCutoutSize(raw.width ?? raw.columns ?? raw.w),
    height: normalizeCutoutSize(raw.height ?? raw.rows ?? raw.h),
  };

  if (typeof raw.id === 'string') {
    const id = raw.id.trim();
    if (id) {
      cutout.id = id;
    }
  }

  return cutout;
}

function normalizeRequiredCellCoordinate(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  return Math.max(0, numeric);
}

function normalizeCutoutSize(value) {
  const numeric=Number(value);
  return Number.isFinite(numeric)?Math.max(1,numeric):1;
}

function normalizeDefaultPlayerLevel(levels) {
  if (!Array.isArray(levels) || levels.length === 0) {
    return;
  }

  let assigned = false;
  levels.forEach((level) => {
    if (!level || typeof level !== 'object') {
      return;
    }

    if (level.defaultForPlayers && !assigned) {
      assigned = true;
      return;
    }

    level.defaultForPlayers = false;
  });

  if (!assigned) {
    const firstVisible = levels.find((level) => level && level.hidden !== true) ?? levels[0];
    if (firstVisible) {
      firstVisible.defaultForPlayers = true;
    }
  }
}

/**
 * Levels v2 helper: resolve a placement's stored level id. Missing, blank,
 * or null values map to BASE_MAP_LEVEL_ID. This is intentionally separate
 * from `resolveActiveLevelId` because the user's active level must never be
 * used as a fallback for a token that lacks `levelId` — that would let
 * old tokens "follow" users between levels.
 */
export function resolvePlacementLevelId(placement) {
  if (!placement || typeof placement !== 'object') {
    return BASE_MAP_LEVEL_ID;
  }
  const raw = placement.levelId;
  if (typeof raw !== 'string') {
    return BASE_MAP_LEVEL_ID;
  }
  const trimmed = raw.trim();
  return trimmed || BASE_MAP_LEVEL_ID;
}

/**
 * Levels v2 helper: build the per-scene level view model. Returns an
 * ordered list with the virtual Level 0 entry first (derived from the
 * scene's base map URL) followed by stored Level 1+ entries sorted by
 * zIndex. Used by the renderer, the level selector, and visibility code
 * so they can treat Level 0 like any other level.
 */
export function buildLevelViewModel({ baseMapUrl = null, mapLevels = null, sceneGrid = null } = {}) {
  mapLevels = mapLevelTitles(mapLevels);
  const trimmedBase = typeof baseMapUrl === 'string' ? baseMapUrl.trim() : '';
  const baseEntry = {
    id: BASE_MAP_LEVEL_ID,
    name: baseLevelName(mapLevels),
    mapUrl: trimmedBase || null,
    displayMode: 'always',
    hidden: false,
    opacity: 1,
    zIndex: -1,
    grid: sceneGrid && typeof sceneGrid === 'object' ? sceneGrid : null,
    cutouts: [],
    stairs: Array.isArray(mapLevels?.baseStairs) ? mapLevels.baseStairs : [],
    blocksLowerLevelInteraction: false,
    blocksLowerLevelVision: false,
    defaultForPlayers: false,
    isBaseLevel: true,
    elevationSquares: 0,
  };

  const storedLevels = Array.isArray(mapLevels?.levels) ? mapLevels.levels : [];
  const elevations = floorElevations({levels: storedLevels});
  const storedSorted = storedLevels
    .filter((level) => level && typeof level === 'object' && level.id)
    .slice()
    .sort((a, b) => {
      const aZ = Number.isFinite(a?.zIndex) ? a.zIndex : 0;
      const bZ = Number.isFinite(b?.zIndex) ? b.zIndex : 0;
      return aZ - bZ;
    })
    .map((level, index) => ({
      ...level,
      elevationSquares: elevations.get(level.id),
      // Display labels for stored levels start at "Level 1".
      displayLabel: typeof level.name === 'string' && level.name.trim()
        ? level.name
        : `Level ${index + 1}`,
      isBaseLevel: false,
    }));

  return [baseEntry, ...storedSorted];
}

/**
 * Levels v2 helper: return the id of the topmost (highest zIndex) level
 * in a scene. Falls back to `BASE_MAP_LEVEL_ID` when no stored levels
 * exist. Used to default the GM's active level on login / scene
 * activation when no prior `userLevelState` entry is saved.
 */
export function resolveTopmostLevelId({ baseMapUrl = null, mapLevels = null, sceneGrid = null } = {}) {
  const viewModel = buildLevelViewModel({ baseMapUrl, mapLevels, sceneGrid });
  if (!Array.isArray(viewModel) || viewModel.length === 0) {
    return BASE_MAP_LEVEL_ID;
  }
  const last = viewModel[viewModel.length - 1];
  const id = last && typeof last.id === 'string' ? last.id : '';
  return id || BASE_MAP_LEVEL_ID;
}

/**
 * Levels v2 helper: validate a level id against a built view model.
 * Returns the id if it exists in the view model, otherwise null.
 */
export function levelIdExistsInViewModel(levelId, viewModel = []) {
  if (typeof levelId !== 'string') {
    return false;
  }
  const trimmed = levelId.trim();
  if (!trimmed) {
    return false;
  }
  if (!Array.isArray(viewModel)) {
    return false;
  }
  return viewModel.some((entry) => entry && entry.id === trimmed);
}

const USER_LEVEL_STATE_SOURCES = new Set(['manual', 'activate', 'token']);

/**
 * Levels v2: normalize a single user's active-level entry. Returns null
 * when the input cannot be coerced into a valid record so the caller can
 * drop it from the map.
 */
export function normalizeUserLevelStateEntry(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const levelIdSource = typeof raw.levelId === 'string' ? raw.levelId.trim() : '';
  if (!levelIdSource) {
    return null;
  }
  const sourceSource = typeof raw.source === 'string' ? raw.source.trim().toLowerCase() : '';
  const source = USER_LEVEL_STATE_SOURCES.has(sourceSource) ? sourceSource : 'manual';
  const updatedAtRaw = Number(raw.updatedAt);
  const updatedAt = Number.isFinite(updatedAtRaw) ? Math.max(0, Math.trunc(updatedAtRaw)) : 0;

  const entry = {
    levelId: levelIdSource,
    source,
    updatedAt,
  };
  if (source === 'token' && typeof raw.tokenId === 'string' && raw.tokenId.trim()) {
    entry.tokenId = raw.tokenId.trim();
  }
  if (typeof raw.followToken === 'boolean') entry.followToken = raw.followToken;
  return entry;
}

/**
 * Levels v2: normalize the full per-user active-level map for a scene.
 * Keys are normalized profile ids; values are entry records as produced by
 * `normalizeUserLevelStateEntry`. Invalid entries are dropped silently.
 */
export function normalizeUserLevelStateMap(raw) {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const out = {};
  Object.keys(raw).forEach((key) => {
    if (typeof key !== 'string') {
      return;
    }
    const normalizedKey = key.trim().toLowerCase();
    if (!normalizedKey) {
      return;
    }
    const entry = normalizeUserLevelStateEntry(raw[key]);
    if (!entry) {
      return;
    }
    out[normalizedKey] = entry;
  });
  return out;
}

/**
 * Levels v2 helper: resolve a user's active level id for a scene,
 * following this priority chain:
 *   1. Valid `userLevelState[userId].levelId`
 *   2. `BASE_MAP_LEVEL_ID`.
 *
 * The signature accepts a per-scene `sceneState` entry plus the user id.
 * `validLevelIds`, when provided, restricts resolution to known level ids
 * (including `BASE_MAP_LEVEL_ID`). Unknown/invalid stored ids fall through
 * to base resolution. When `validLevelIds` is null/empty the
 * stored id is returned as-is unless it is missing, in which case we
 * still fall through.
 *
 * The resolver is intentionally separate from
 * `resolvePlacementLevelId(placement)`: a placement's stored level must
 * not be replaced by the user's active level (see §4.1).
 */
export function resolveActiveLevelIdForUser({
  sceneState = null,
  userId = null,
  validLevelIds = null,
} = {}) {
  const userKey = typeof userId === 'string' ? userId.trim().toLowerCase() : '';
  const validSet = Array.isArray(validLevelIds)
    ? new Set(validLevelIds.filter((id) => typeof id === 'string' && id))
    : null;
  const isValidLevelId = (levelId) => {
    if (typeof levelId !== 'string' || !levelId) {
      return false;
    }
    if (!validSet || validSet.size === 0) {
      return true;
    }
    return validSet.has(levelId);
  };

  if (userKey && sceneState && typeof sceneState === 'object') {
    const userLevelState = sceneState.userLevelState;
    if (userLevelState && typeof userLevelState === 'object') {
      const entry = userLevelState[userKey];
      if (entry && typeof entry === 'object') {
        const levelId = typeof entry.levelId === 'string' ? entry.levelId.trim() : '';
        if (levelId && isValidLevelId(levelId)) {
          return levelId;
        }
      }
    }

  }

  return BASE_MAP_LEVEL_ID;
}

const LINKED_PROFILE_KEYS = Object.freeze([
  'profileId',
  'profile',
  'playerId',
  'player',
  'owner',
  'controller',
]);

function normalizeLinkedProfileId(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function resolvePlacementLinkedProfileId(placement) {
  if (!placement || typeof placement !== 'object') {
    return null;
  }
  const metadata = placement.metadata && typeof placement.metadata === 'object'
    ? placement.metadata
    : placement.meta && typeof placement.meta === 'object'
      ? placement.meta
      : {};
  // A test dummy (ui/test-dummy.mjs) is no player's token.
  if (metadata.testDummy && typeof metadata.testDummy === 'object') {
    return null;
  }
  const explicitProfile = [placement, metadata]
    .flatMap((source) => LINKED_PROFILE_KEYS.map((key) => source[key]))
    .find((value) => typeof value === 'string' && value.trim());
  if (typeof explicitProfile === 'string') {
    const explicitProfileId = normalizeLinkedProfileId(explicitProfile);
    return PLAYER_CHARACTER_USER_IDS.includes(explicitProfileId)
      ? explicitProfileId
      : null;
  }

  // A monster bearing a hero's name is still a monster. An explicit link
  // above is allowed for a transformed hero with a monster stat block.
  if (placement.monsterId || placement.monster || metadata.monsterId || metadata.monster || metadata.monsterSnapshot) return null;
  const rawName = typeof placement.name === 'string' ? placement.name : '';
  const normalizedName = rawName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!normalizedName) {
    return null;
  }
  const matches = PLAYER_CHARACTER_USER_IDS.filter((profileId) => {
    const aliases = globalThis.vttConfig?.playerAliases?.[profileId];
    return (Array.isArray(aliases) ? aliases : [profileId]).some(value => {
      const alias = String(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      return alias && ` ${normalizedName} `.includes(` ${alias} `);
    });
  });
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Login-time helper returning the user's unique linked PC placement and level.
 * It runs once on entry/recovery; it is not a per-render camera override.
 */
export function resolvePcTokenForUser({
  userId = null,
  placements = null,
  validLevelIds = null,
  viewerAssociation = undefined,
} = {}) {
  const userKey = typeof userId === 'string' ? userId.trim().toLowerCase() : '';
  if (!userKey) {
    return null;
  }
  if (!Array.isArray(placements)) {
    return null;
  }
  const validSet = Array.isArray(validLevelIds)
    ? new Set(validLevelIds.filter((id) => typeof id === 'string' && id))
    : null;
  const isValidLevelId = (levelId) => {
    if (typeof levelId !== 'string' || !levelId) {
      return false;
    }
    if (!validSet || validSet.size === 0) {
      return true;
    }
    return validSet.has(levelId);
  };
  const matches = placements.filter(
    (placement) => resolvePlacementLinkedProfileId(placement) === userKey
  );
  if (viewerAssociation === null) return null;
  const primary = matches.filter(placement => placement.primaryPc === true);
  const candidates = typeof viewerAssociation === 'string'
    ? matches.filter(placement => placement.id === viewerAssociation)
    : primary.length ? primary : matches;
  if (candidates.length !== 1) {
    return null;
  }
  const placement = candidates[0];
  const placementLevelId = resolvePlacementLevelId(placement);
  if (!isValidLevelId(placementLevelId)) {
    return null;
  }
  return {
    placementId: typeof placement.id === 'string' ? placement.id : '',
    levelId: placementLevelId,
  };
}

export function resolvePcTokenLevelIdForUser(options = {}) {
  return resolvePcTokenForUser(options)?.levelId ?? null;
}

function resolveActiveLevelId(preferredId, levels = []) {
  const entries = Array.isArray(levels) ? levels : [];
  if (!entries.length) {
    return null;
  }

  if (typeof preferredId === 'string') {
    const trimmed = preferredId.trim();
    if (trimmed && entries.some((level) => level?.id === trimmed)) {
      return trimmed;
    }
  }

  const defaultLevel = entries.find((level) => level && level.defaultForPlayers && level.id);
  if (defaultLevel) {
    return defaultLevel.id;
  }

  const visibleLevel = entries.find((level) => level && level.hidden !== true && level.id);
  if (visibleLevel) {
    return visibleLevel.id;
  }

  return entries.find((level) => level?.id)?.id ?? null;
}
