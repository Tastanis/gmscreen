// The ability format's one vocabulary, for the board's modules.
//
// The format's own files (character_sheet/ability-automation/primitives.js and schema.js) are plain scripts that the
// character sheet loads too, so the board's modules cannot import them. These are the same tables, kept together by a
// test (ability-automation/__tests__/one-vocabulary.test.mjs): change one side and the test says so.
//
// Each idea has one name. Every other spelling the format ever used is still read, and means the same thing.

function compact(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');
}

// Effects that run with nobody at the controls: an aura's, an area's, a condition rider's, a trigger that resolves
// itself. One piece of board code runs them all (applyOngoingAutomationEffects in board-interactions.js).
export const ONGOING_EFFECT_KINDS = ['damage', 'heal', 'temporaryStamina', 'surgeGain', 'condition', 'forcedMovement', 'kill', 'setStamina', 'potency',
  'counter', 'loseRecoveries', 'maliceGain', 'ifMark', 'floatingText', 'note', 'other', 'buff'];

// A moment in a fight.
export const MOMENTS = ['turnStart', 'turnEnd', 'roundStart', 'roundEnd', 'combatStart', 'combatEnd'];
export const MOMENT_ALIASES = {
  turnstart: 'turnStart', startofturn: 'turnStart', ownerturnstart: 'turnStart', selfturnstart: 'turnStart',
  turnend: 'turnEnd', endofturn: 'turnEnd', ownerturnend: 'turnEnd', selfturnend: 'turnEnd',
  roundstart: 'roundStart', startofround: 'roundStart',
  roundend: 'roundEnd', endofround: 'roundEnd',
  combatstart: 'combatStart', startofcombat: 'combatStart', encounterstart: 'combatStart', startofencounter: 'combatStart',
  combatend: 'combatEnd', endofcombat: 'combatEnd', encounterend: 'combatEnd', endofencounter: 'combatEnd', encounter: 'combatEnd',
};
export function normalizeMoment(value) {
  return MOMENT_ALIASES[compact(value)] || '';
}

// What happens to a creature in an area (an aura or a zone).
export const AREA_HOOKS = ['enter', 'occupantTurnStart', 'occupantTurnEnd'];
export const AREA_HOOK_ALIASES = {
  enter: 'enter', enters: 'enter', onenter: 'enter',
  occupantturnstart: 'occupantTurnStart', onoccupantturnstart: 'occupantTurnStart', targetturnstart: 'occupantTurnStart',
  occupantturnend: 'occupantTurnEnd', onoccupantturnend: 'occupantTurnEnd', targetturnend: 'occupantTurnEnd',
};
export function normalizeAreaHook(value) {
  return AREA_HOOK_ALIASES[compact(value)] || '';
}

// How long a "once a ..." mark lasts.
export const LIMIT_SCOPES = ['turn', 'round', 'encounter'];
export const LIMIT_SCOPE_ALIASES = {
  turn: 'turn', perturn: 'turn', round: 'round', perround: 'round',
  encounter: 'encounter', perencounter: 'encounter', combat: 'encounter', fight: 'encounter',
};
export function normalizeLimitScope(value, fallback = '') {
  return LIMIT_SCOPE_ALIASES[compact(value)] || fallback;
}

// How long a condition lasts, as the board keeps it on a token: 'save-ends', 'end-of-turn', 'end-of-encounter',
// 'until-dying' or 'instantaneous', from whatever was written. (Three files each had a copy of this.)
export function normalizeConditionDurationValue(value) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!normalized) {
    return 'save-ends';
  }
  if (normalized.includes('save') || normalized === 'se') {
    return 'save-ends';
  }
  // Kept apart from end of turn (an ability's "end of encounter" used to become end of turn, never cleared) and
  // from save ends (an ability's "until dying" or no-suffix condition used to raise a save prompt).
  if (normalized.includes('encounter')) {
    return 'end-of-encounter';
  }
  if (normalized.includes('dying')) {
    return 'until-dying';
  }
  if (normalized.includes('instant') || normalized === 'until-removed') {
    return 'instantaneous';
  }
  if (normalized.includes('eot') || normalized.includes('end')) {
    return 'end-of-turn';
  }
  return 'save-ends';
}

// The format's duration words ("saveEnds") as the board keeps them on a condition ("save-ends"). An area, an aura and
// a death rule each had a copy of this table.
export function boardConditionDuration(word, fallback = 'instantaneous') {
  return {
    saveEnds: 'save-ends',
    endOfTurn: 'end-of-turn',
    endOfEncounter: 'end-of-encounter',
    untilDying: 'until-dying',
  }[word] || fallback;
}
