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
    boardState: initialBoardState,
    user: userContext,
  });

  const storeApi = {
    getState,
    getIsGm,
    getUserName,
    subscribe,
    updateState,
    updateStateSilently,
  };

  mountSettingsPanel(routes, storeApi, userContext);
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

  await hydrateFromServer(routes, userContext);
}

async function hydrateFromServer(routes, userContext) {
  const isGM = Boolean(userContext?.isGM);

  try {
    // Only GM can access scenes.php directly - players get scene data from state.php
    const [scenesResult, tokensResult] = await Promise.all([
      isGM && routes.scenes ? fetchScenes(routes.scenes) : Promise.resolve([]),
      routes.tokens ? fetchTokens(routes.tokens) : Promise.resolve([]),
    ]);

    const scenes = isGM ? scenesResult : null;
    const tokens = tokensResult;
    const currentState = getState();
    // Use the fresh isGM value from the current state (which may have been updated)
    // instead of the initial userContext value. Renamed to avoid TDZ shadowing issue.
    const currentIsGM = Boolean(currentState?.user?.isGM);

    updateState((draft) => {
      if (scenes) {
        draft.scenes = normalizeSceneState(scenes);
      }
      if (tokens) {
        const normalized = normalizeTokenState(tokens);
        draft.tokens = currentIsGM ? normalized : restrictTokensToPlayerView(normalized);
      }
    });
  } catch (error) {
    console.warn('[VTT] Failed to hydrate data', error);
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
