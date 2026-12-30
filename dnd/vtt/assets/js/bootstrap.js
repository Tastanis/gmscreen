// First: test dummies' sheet requests never leave the page (ui/test-dummy.mjs).
import './ui/test-dummy.mjs';
import {
  initializeState,
  getState,
  getIsGm,
  getUserName,
  subscribe,
  updateState,
  updateStateSilently,
  restrictTokensToPlayerView,
  restrictPlacementsToPlayerView,
} from './state/store.js';

import { mountSettingsPanel } from './ui/settings-panel.js';
import { mountCharacterSummaryPanel } from './ui/character-summary-panel.js';
import { mountPartyHeroTokens } from './ui/party-hero-tokens.mjs';
import { mountChatPanel } from './ui/chat-panel.js';
import { mountBoardInteractions } from './ui/board-interactions.js';
import { mountDragRuler } from './ui/drag-ruler.js';
import { mountBoardFreeArea } from './ui/board-free-area.js';
import { mountPopupSpot } from './ui/popup-spot.js';
import { mountDrawingTool } from './ui/drawing-tool.js';
import { mountDiceRoller } from './ui/dice-roller.js';
import { mountMemoryMonitor } from './ui/memory-monitor.js'; // [REMOVABLE] Memory monitor widget
import { fetchScenes } from './services/scene-service.js';
import { fetchTokens } from './services/token-service.js';
import { configureActivePlayers, configurePlayerRoster } from './state/normalize/map-levels.js';
async function bootstrap() {
  // The board is drawn in 3D (board3d/). Vision and fog are switched off; the
  // server's audience projection still decides which placements reach the browser.
  window.vtt3dBoard = true;
  const config = window.vttConfig ?? {};
  configurePlayerRoster(config.playerRoster);
  configureActivePlayers(config.activePlayers);
  const routes = config.routes ?? {};

  const userContext = {
    isGM: Boolean(config.isGM),
    name: typeof config.currentUser === 'string' ? config.currentUser : '',
  };

  const rawBoardState =
    config.boardState && typeof config.boardState === 'object' ? config.boardState : {};
  const initialBoardState = userContext.isGM
    ? rawBoardState
    : {
        ...rawBoardState,
        placements: restrictPlacementsToPlayerView(rawBoardState.placements ?? {}),
      };

  initializeState({
    scenes: config.scenes,
    tokens: config.tokens,
    tokenLibraryUnavailable: config.tokenLibraryUnavailable,
    boardState: initialBoardState,
    user: userContext,
  });

  const storeApi = {
    refreshTokens: tokenLibraryReader(routes.tokens, config),
    getState,
    getIsGm,
    getUserName,
    subscribe,
    updateState,
    updateStateSilently,
  };

  mountSettingsPanel(routes, storeApi, userContext);
  window.vttPartyTokens = mountPartyHeroTokens(document.querySelector('[data-party-tokens]'), {
    endpoint: routes.sheet,
    // The sheet handler requires a real roster seat even though only the party pool is read or written.
    character: userContext.isGM ? config.activePlayers?.[0] || config.playerRoster?.[0] : userContext.name,
  });
  mountCharacterSummaryPanel(routes, userContext);
  const chatParticipants = Array.isArray(config.chatParticipants) ? config.chatParticipants : [];
  mountChatPanel(routes, userContext, chatParticipants);
  // The 3D board submits coordinate intent through the ordinary board
  // controller, never through a replacement rules engine.
  const boardInteractions = mountBoardInteractions(storeApi, routes);
  window.vtt3dBridge = boardInteractions?.coordinateBridge ?? null;
  window.dispatchEvent(new CustomEvent('vtt3d:bridge-ready'));
  mountDragRuler();
  // The uncovered part of the board, for the ability trays (the Table adds its drawers: vtt-embed.js setInsets).
  window.vttBoardFreeArea = mountBoardFreeArea();
  // The one spot every window that asks something opens at, in that uncovered part (ui/popup-spot.js).
  if (!window.vttPopupSpot) window.vttPopupSpot = mountPopupSpot();
  mountDrawingTool({
    onDrawingChange: (edits, context) => storeApi.commitDrawingChanges(context.sceneId, edits),
    getContext: () => storeApi.getDrawingContext(),
    getIsGM: getIsGm,
    getCurrentUserId: () => {
      const currentState = getState();
      const rawName = typeof currentState?.user?.name === 'string' ? currentState.user.name : '';
      const normalized = rawName.trim().toLowerCase();
      return normalized || null;
    },
  });
  mountDiceRoller();
  if (new URLSearchParams(window.location.search).get('diagnostics') === '1') {
    mountMemoryMonitor({ getState });
  }

  // Every part of the page is set up. The page-start check (ui/__tests__/pages-start.test.mjs) waits for this:
  // a page whose start-up throws part-way never gets here.
  document.documentElement.dataset.vttStarted = '1';

  await Promise.all([storeApi.refreshTokens(), refreshScenes(routes, userContext)]);
}

// Scene and token refreshes are independent. Keep the last usable library
// through an outage, including on the first API read after PHP startup.
function tokenLibraryReader(endpoint, config) {
  let pending = null;
  return function refreshTokens() {
    if (!endpoint) return Promise.resolve(false);
    if (pending) return pending;
    pending = fetchTokens(endpoint, () => getState().tokenLibraryRevision).then(raw => {
      const normalized = normalizeTokenState(raw);
      const tokens = getIsGm() ? normalized : restrictTokensToPlayerView(normalized);
      config.tokens = tokens;
      updateState(draft => {
        draft.tokens = tokens;
        draft.tokenLibraryRevision += 1;
        draft.tokenLibraryUnavailable = false;
      });
      return true;
    }).catch(error => {
      console.warn('[VTT] Token library unavailable', error);
      updateState(draft => { draft.tokenLibraryUnavailable = true; });
      return false;
    }).finally(() => { pending = null; });
    return pending;
  };
}

async function refreshScenes(routes, userContext) {
  if (!userContext?.isGM || !routes.scenes) return;
  try {
    const scenes = await fetchScenes(routes.scenes);
    updateState(draft => { draft.scenes = normalizeSceneState(scenes); });
  } catch (error) {
    console.warn('[VTT] Failed to refresh scenes', error);
  }
}

document.addEventListener('DOMContentLoaded', bootstrap);

function normalizeSceneState(raw = {}) {
  if (Array.isArray(raw)) {
    return { folders: [], items: raw };
  }

  return {
    folders: Array.isArray(raw?.folders) ? raw.folders : [],
    items: Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.scenes)
      ? raw.scenes
      : [],
  };
}

function normalizeTokenState(raw = {}) {
  if (Array.isArray(raw)) {
    return { folders: [], items: raw };
  }

  return {
    folders: Array.isArray(raw?.folders) ? raw.folders : [],
    items: Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.tokens)
      ? raw.tokens
      : [],
  };
}
