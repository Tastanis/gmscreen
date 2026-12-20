// History (Brandon, December 2, 2026): "a history button for the vtt on the side pannel ... a popup window which
// shows every single thing that has been done along with its calculation ... lay it out according to turns and
// rounds ... clicking on something from the history ... can revert the game to that point in time ... The previous
// round should auto collapse but be expandable. The current round should be expanded out, each turn before the
// current turn collapsed. The current turn is expanded out ... minimize the amount of text and maximize the amount
// of information given. Showing the math and where things come from."
//
// What is shown is the server's own undo record (vtt/lib/UndoJournal.php), read when the window is opened and again
// when the board changes while it is open. Nothing is asked for while it is shut. The first half of this file lays
// the steps out and words them (no page needed, so it can be tested); the second draws the window.

const COUNTERS = { resource: 'heroic resource', surges: 'surges', recoveries: 'Recoveries', victories: 'Victories', stamina: 'Stamina' };
// Turn bookkeeping on a token (which actions it has used, a ready trigger): undone with the rest, shown only when an
// action changed nothing else.
const QUIET = ['hasReadyTrigger', 'readyTriggerAbilities', 'readyTriggerPayloads', 'readyTriggerSources', 'triggerMarkRound', 'triggerMarkCombatantId',
  'triggerSetAtPhase', 'mainActionUsedThisTurn', 'maneuverUsedThisTurn', 'usedActions', 'usedAbilities', 'triggeredActionReady', 'soloTurnsTaken',
  '_supportSurfaceId', '_floorTraversal', 'movementMode', 'pendingHeroResourcePrompts', 'answeredHeroResourcePrompts', 'scopedFlags', 'abilityLog',
  'conditionsQuietMark'];

function whole(value) {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? number : null;
}
function signed(number) {
  return `${number < 0 ? '−' : '+'}${Math.abs(number)}`;
}
function names(list) {
  return (Array.isArray(list) ? list : list ? [list] : []).map((item) => String(item || '').trim()).filter((item) => item && item.toLowerCase() !== 'hiddeneffect');
}

/**
 * One kept step as short lines: { text, tone, note }. `nameOf(id)` names a token; `hideStamina(id)` is true for a
 * creature whose Stamina this viewer is not shown (the change is, the totals are not).
 */
export function historyLines(step, { nameOf = () => '', hideStamina = () => false } = {}) {
  if (!step || typeof step !== 'object') return [];
  const before = step.before || {}, after = step.after || {};
  const note = step.note || '';
  if (step.kind === 'malice') {
    const was = whole(before.malice) ?? 0, is = whole(after.malice) ?? 0;
    return [{ text: `Malice ${signed(is - was)}`, sum: `${was}→${is}`, tone: 'resource', note }];
  }
  if (step.kind === 'sheet') {
    const delta = whole(after.delta) ?? 0;
    const who = after.name || nameOf(step.entityId) || '';
    return [{ text: `${who ? `${who} ` : ''}${signed(delta)} ${COUNTERS[after.counter] || 'resource'}`, tone: 'resource', note }];
  }
  // A token taken off the map (a dropped minion, a body cleared away) or put on it. Its name is kept with the step:
  // a token that is gone has none to look up.
  if (step.kind === 'token') {
    const who = after.name || before.name || nameOf(step.entityId) || 'A token';
    return [{ text: after.change === 'removed' ? `${who} taken off the map` : `${who} put on the map`, tone: after.change === 'removed' ? 'damage' : 'move', note }];
  }
  if (step.kind !== 'placement') return [];
  const name = nameOf(step.entityId) || 'A token';
  const lines = [];
  if ('hp' in before || 'hp' in after) {
    const was = whole(before.hp?.current), is = whole(after.hp?.current);
    if (was !== null && is !== null && was !== is) {
      lines.push({ text: `${name} ${signed(is - was)}`, sum: hideStamina(step.entityId) ? '' : `${was}→${is}`, tone: is < was ? 'damage' : 'heal', note });
    }
  }
  if ('tempStamina' in before || 'tempStamina' in after) {
    const was = Math.max(0, whole(before.tempStamina) ?? 0), is = Math.max(0, whole(after.tempStamina) ?? 0);
    if (was !== is) lines.push({ text: `${name} temporary Stamina ${signed(is - was)}`, sum: `${was}→${is}`, tone: is < was ? 'damage' : 'heal', note: lines.length ? '' : note });
  }
  if ('column' in after || 'row' in after) {
    const squares = Math.round(Math.max(Math.abs((Number(after.column) || 0) - (Number(before.column) || 0)), Math.abs((Number(after.row) || 0) - (Number(before.row) || 0))));
    const up = (Number(after.flightHeight) || 0) - (Number(before.flightHeight) || 0);
    const floor = 'levelId' in after && before.levelId !== after.levelId;
    lines.push({ text: `${name} moved ${squares}`, sum: [up ? `height ${signed(up)}` : '', floor ? 'changed floor' : ''].filter(Boolean).join(', '), tone: 'move', note: lines.length ? '' : note });
  } else if ('flightHeight' in after && (Number(after.flightHeight) || 0) !== (Number(before.flightHeight) || 0)) {
    lines.push({ text: `${name} height ${signed((Number(after.flightHeight) || 0) - (Number(before.flightHeight) || 0))}`, tone: 'move', note: lines.length ? '' : note });
  }
  if ('conditions' in before || 'conditions' in after || 'condition' in after) {
    const was = names(before.conditions ?? before.condition), is = names(after.conditions ?? after.condition);
    is.filter((item) => !was.includes(item)).forEach((item) => lines.push({ text: `${name} +${item}`, tone: 'condition', note: lines.length ? '' : note }));
    was.filter((item) => !is.includes(item)).forEach((item) => lines.push({ text: `${name} −${item}`, tone: 'condition', note: lines.length ? '' : note }));
  }
  if ('dead' in after && Boolean(after.dead) !== Boolean(before.dead)) lines.push({ text: `${name} ${after.dead ? 'dead' : 'no longer dead'}`, tone: 'damage', note: lines.length ? '' : note });
  if ('hidden' in after && Boolean(after.hidden) !== Boolean(before.hidden)) lines.push({ text: `${name} ${after.hidden ? 'hidden' : 'shown'}`, tone: 'quiet', note: lines.length ? '' : note });
  if (after.triggeredActionUsedThisRound === true) lines.push({ text: `${name} used their triggered action`, tone: 'quiet', note: lines.length ? '' : note });
  if ('counters' in after) lines.push({ text: `${name} counters changed`, tone: 'quiet', note: lines.length ? '' : note });
  if ('persistentZones' in after) lines.push({ text: `${name}: an area changed`, tone: 'quiet', note: lines.length ? '' : note });
  if (!lines.length) {
    const fields = Object.keys(after);
    const quiet = fields.length > 0 && fields.every((field) => QUIET.includes(field) || field === 'triggeredActionUsedThisRound');
    lines.push({ text: quiet ? `${name} action marks` : `${name} changed`, tone: 'quiet', marks: quiet, note });
  }
  return lines;
}

function turnWords(step, nameOf) {
  const after = step.after || {};
  const who = nameOf(after.combatantId || after.activeCombatantId || '') || 'A creature';
  if (after.type === 'turn.start') return `${who}'s turn began`;
  if (after.type === 'turn.complete') return `${who}'s turn ended`;
  if (after.type === 'turn.cancel') return `${who}'s turn was put off`;
  if (after.type === 'combat.uncomplete') return `${who} may act again`;
  if (after.type === 'round.advance') return `Round ${whole(after.round) ?? ''} began`;
  return 'The fight changed';
}

/**
 * The kept steps (oldest first) as rounds, each of turns, each of actions. A step already undone is left out.
 * `now`: { round, turnKey } of the fight as it stands, which decides what is open.
 *
 * rounds: [{ round, current, backTo, sum, turns: [{ key, combatantId, title, current, backTo, actions: [...] }] }]
 * action: { id, title, actor, roll, at, lines, mark }; `id` is the step going back to it starts from.
 */
export function layOutHistory(steps, now = {}, { nameOf: nameOnBoard = () => '', hideStamina = () => false } = {}) {
  // A token taken off the map has no name on the board: the step that took it off kept it.
  const keptNames = new Map();
  for (const step of Array.isArray(steps) ? steps : []) {
    if (step?.kind === 'token' && (step.after?.name || step.before?.name)) keptNames.set(String(step.entityId), step.after?.name || step.before?.name);
  }
  const nameOf = (id) => nameOnBoard(id) || keptNames.get(String(id)) || '';
  const rounds = [];
  const roundOf = (number) => {
    let round = rounds.find((item) => item.round === number);
    if (!round) { round = { round: number, current: number === (whole(now.round) ?? -1), backTo: null, sum: '', turns: [] }; rounds.push(round); }
    return round;
  };
  let last = null;
  for (const step of Array.isArray(steps) ? steps : []) {
    if (!step || step.undone) continue;
    const round = roundOf(whole(step.round) ?? 0);
    const key = String(step.turnKey || '');
    const between = !step.combatantId;
    // A turn is one block however its steps arrive; what is done between turns is a block for each stretch of it.
    let turn = between ? (last && last.round === round && last.turn.between ? last.turn : null) : round.turns.find((item) => item.key === key);
    if (!turn) {
      turn = { key, between, combatantId: step.combatantId || '', title: between ? 'Between turns' : `${nameOf(step.combatantId) || 'A creature'}`,
        current: !between && key !== '' && key === String(now.turnKey || ''), backTo: null, actions: [] };
      round.turns.push(turn);
    }
    last = { round, turn };
    if (turn.backTo === null) turn.backTo = step.id;
    if (round.backTo === null) round.backTo = step.id;
    if (step.kind === 'combat') {
      const type = step.after?.type;
      if (type === 'round.advance') {
        const gain = whole(step.after?.maliceGain) ?? 0, heroes = whole(step.after?.heroes) ?? 0;
        round.sum = gain ? `Malice +${gain}${heroes ? ` (${heroes} heroes + round ${whole(step.after?.round) ?? ''})` : ''}` : '';
      }
      turn.actions.push({ id: step.id, title: turnWords(step, nameOf), actor: step.actorId || '', roll: '', at: step.at || 0, lines: [], mark: true, ends: type === 'turn.complete' || type === 'turn.cancel' });
      continue;
    }
    const group = step.groupId || `${step.kind}:${step.id}`;
    let action = turn.actions.find((item) => item.group === group);
    if (!action) {
      action = { id: step.id, group, title: step.label || '', actor: step.actorId || '', roll: '', at: step.at || 0, lines: [], mark: false };
      turn.actions.push(action);
    }
    if (step.roll && !action.roll) action.roll = step.roll;
    action.lines.push(...historyLines(step, { nameOf, hideStamina }));
  }
  for (const round of rounds) {
    for (const turn of round.turns) {
      for (const action of turn.actions) {
        if (action.mark) continue;
        // Action marks (which actions a token has used, a question waiting on it) are the board's own notes: not
        // said. An ability that changed nothing else is still listed, by its name; marks with no ability behind
        // them are not listed at all (they are still undone by going back past them).
        const said = action.lines.filter((line) => !line.marks);
        if (!said.length && !action.title) { action.silent = true; action.lines = []; continue; }
        // A minion squad shares one Stamina pool, so a hit on it is the same change on every member: said once,
        // with how many ("Sluice Rootgnawer ×5 −7 · 56→49"), not five times.
        const merged = [];
        for (const line of said) {
          const twin = merged.find((item) => item.text === line.text && (item.sum || '') === (line.sum || '') && item.tone === line.tone);
          if (twin) { twin.times += 1; if (!twin.note && line.note) twin.note = line.note; } else merged.push({ ...line, times: 1 });
        }
        action.lines = merged.map(({ times, ...line }) => (times > 1 ? { ...line, text: line.text.replace(/^(.*?)( [−+]\d| moved | temporary |$)/, (all, who, rest) => `${who} ×${times}${rest}`) } : line));
        // An action with no name of its own is named by its first line.
        if (!action.title && action.lines.length) {
          const [first, ...rest] = action.lines;
          action.title = first.text; action.sum = first.sum || ''; action.note = first.note || ''; action.tone = first.tone || '';
          action.lines = rest;
        }
      }
      turn.actions = turn.actions.filter((action) => !action.silent);
      // A change made in the turn whose save arrived just after it ended is filed in it (SyncV2Store journalUndoSteps):
      // the turn's end is still said last.
      turn.actions = [...turn.actions.filter((action) => !action.ends), ...turn.actions.filter((action) => action.ends)];
      turn.count = turn.actions.filter((action) => !action.mark).length;
    }
    round.turns = round.turns.filter((turn) => turn.actions.length > 0);
    round.count = round.turns.reduce((total, turn) => total + turn.count, 0);
  }
  rounds.sort((a, b) => a.round - b.round);
  return rounds;
}

/** How many actions going back to this step undoes, and through how many turns. */
export function countBack(rounds, stepId) {
  let actions = 0, turns = 0;
  for (const round of rounds) for (const turn of round.turns) {
    const hit = turn.actions.filter((action) => action.id >= stepId);
    if (!hit.length) continue;
    turns += 1; actions += hit.filter((action) => !action.mark).length;
  }
  return { actions, turns };
}

// ---------------------------------------------------------------------------------------------------- the window

const PLACE_KEY = 'vttHistoryWindow';

/**
 * The list a page holds brought up to date with a "part" answer (only the newer steps): what has been cleared away is
 * dropped, the new steps are added, and each step is undone or not as the server has it. Null when the result is not
 * the count the server's stamp gives ("newest:count:undone"), and the whole list must be read.
 */
export function joinHistory(heldSteps, answer) {
  const oldest = Number(answer?.oldest) || 0;
  const undone = new Set((Array.isArray(answer?.undone) ? answer.undone : []).map(Number));
  const have = new Set();
  const steps = [];
  for (const step of [...(heldSteps || []), ...(Array.isArray(answer?.steps) ? answer.steps : [])]) {
    const id = Number(step?.id);
    if (!id || id < oldest || have.has(id)) continue;
    have.add(id);
    steps.push(Boolean(step.undone) === undone.has(id) ? step : { ...step, undone: undone.has(id) });
  }
  const [newest, count, undoneCount] = String(answer?.stamp || '').split(':').map(Number);
  if (steps.length !== count || undone.size !== undoneCount || (steps.length && Number(steps[steps.length - 1].id) !== newest)) return null;
  return steps;
}

/**
 * The History window. `load(have)` reads the record (the answer of undo.php "history"); `goBack(stepId)` undoes
 * from a step on; `canGoBack` is the Director's; `confirm(message, options)` asks first.
 */
/** A delayed step can share an action with a step before the clicked row. Include it explicitly in the preview. */
export function rewindBoundary(steps, requested) {
  const first = new Map();
  for (const step of steps) {
    if (!step.undone && step.groupId && !first.has(step.groupId)) first.set(step.groupId, step.id);
  }
  let start = requested;
  for (let i = steps.length - 1; i >= 0 && steps[i].id >= start; i--) {
    if (!steps[i].undone) start = Math.min(start, first.get(steps[i].groupId) ?? start);
  }
  return start;
}

export function createHistoryPanel({ documentRef = globalThis.document, load, scene = () => '', goBack, canGoBack = false, nameOf = () => '', hideStamina = () => false, actorName = (id) => id, confirm = async () => true } = {}) {
  const doc = documentRef;
  let node = null, body = null, statusLine = null;
  let held = { stamp: '', steps: [], now: {} };
  let rounds = [];
  let loading = false, again = false, timer = null, later = null;
  const openState = new Map();   // what the reader opened or shut by hand, kept while the window lives
  const allowed = () => typeof canGoBack === 'function' ? canGoBack() : canGoBack;
  let currentScene = '';

  const make = (tag, className, text) => { const element = doc.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; };
  const timeOf = (at) => { try { return at ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : ''; } catch (error) { return ''; } };

  function backButton(stepId, what) {
    const button = make('button', 'vtt-history__back', '↶');
    button.type = 'button';
    button.title = `Go back to before ${what}: undo it and everything after it`;
    button.setAttribute('aria-label', button.title);
    button.addEventListener('click', async (event) => {
      event.preventDefault(); event.stopPropagation();
      if (!allowed() || !node || currentScene !== scene()) { await refresh(); return; }
      const stamp = held.stamp, sceneId = currentScene;
      const from = rewindBoundary(held.steps, stepId);
      const { actions, turns } = countBack(rounds, from);
      const extra = from === stepId ? '' : ' A delayed change belongs to an earlier action. This will also undo that whole action and everything since it.';
      const yes = await confirm(`Go back to before ${what}?${extra} This undoes ${actions} action${actions === 1 ? '' : 's'}${turns > 1 ? ` across ${turns} turns, and whose turn it is` : ''}.`,
        { title: 'Go back', confirmText: 'Go back', cancelText: 'Keep', danger: true });
      if (!yes || !node) return;
      if (stamp !== held.stamp || sceneId !== scene()) {
        say('History changed. Check the list and choose again.');
        await refresh();
        return;
      }
      say('Going back…');
      try { await goBack(from, { what, actions, turns, stamp, sceneId }); say(''); } catch (error) { say(error?.message || 'Could not go back.'); }
      refresh();
    });
    return button;
  }

  function fold(key, open, summaryParts, className) {
    const details = make('details', className);
    details.open = openState.has(key) ? openState.get(key) : open;
    const summary = make('summary', `${className}-head`);
    // Only what the reader opens or shuts by hand is kept (a click comes before the fold changes).
    summary.addEventListener('click', () => openState.set(key, !details.open));
    summaryParts.forEach((part) => part && summary.append(part));
    details.append(summary);
    return details;
  }

  function drawAction(action) {
    const row = make('div', `vtt-history__action${action.mark ? ' is-mark' : ''}${action.tone ? ` is-${action.tone}` : ''}`);
    const head = make('div', 'vtt-history__action-head');
    head.title = [timeOf(action.at), action.actor ? `by ${actorName(action.actor)}` : ''].filter(Boolean).join(' · ');
    head.append(make('span', 'vtt-history__title', action.title || 'Change'));
    if (action.sum) head.append(make('span', 'vtt-history__sum', action.sum));
    if (action.roll) head.append(make('span', 'vtt-history__roll', action.roll));
    if (action.note) head.append(make('span', 'vtt-history__note', action.note));
    if (allowed()) head.append(backButton(action.id, `“${action.title || 'this change'}”`));
    row.append(head);
    for (const line of action.lines) {
      const item = make('div', `vtt-history__line is-${line.tone || 'quiet'}`);
      item.append(make('span', 'vtt-history__what', line.text));
      if (line.sum) item.append(make('span', 'vtt-history__sum', line.sum));
      if (line.note) item.append(make('span', 'vtt-history__note', line.note));
      row.append(item);
    }
    return row;
  }

  function draw() {
    if (!body) return;
    const scrolled = body.scrollTop, atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 24;
    rounds = layOutHistory(held.steps, held.now, { nameOf, hideStamina });
    body.textContent = '';
    if (!rounds.length) {
      body.append(make('p', 'vtt-history__empty', held.now?.active ? 'Nothing has been done yet this fight.' : 'History is kept through a fight: this round and the one before it.'));
      return;
    }
    for (const round of rounds) {
      const title = make('span', 'vtt-history__round-title', `Round ${round.round}`);
      const count = make('span', 'vtt-history__count', `${round.count} action${round.count === 1 ? '' : 's'}${round.sum ? ` · ${round.sum}` : ''}`);
      const roundFold = fold(`r${round.round}`, round.current, [title, count], 'vtt-history__round');
      for (const turn of round.turns) {
        const turnTitle = make('span', 'vtt-history__turn-title', turn.title);
        const turnCount = make('span', 'vtt-history__count', turn.current ? 'now' : `${turn.count}`);
        const back = allowed() && turn.backTo !== null && !turn.between ? backButton(turn.backTo, `${turn.title}'s turn`) : null;
        // Open: the running turn, and what has been done since the last turn ended while none runs.
        const lastOfRound = round.current && !held.now?.turnKey && turn === round.turns[round.turns.length - 1];
        const turnFold = fold(`t${round.round}:${turn.key}:${turn.between ? turn.backTo : ''}`, turn.current || lastOfRound, [turnTitle, turnCount, back], `vtt-history__turn${turn.current ? ' is-current' : ''}`);
        turn.actions.forEach((action) => turnFold.append(drawAction(action)));
        roundFold.append(turnFold);
      }
      body.append(roundFold);
    }
    body.scrollTop = atEnd ? body.scrollHeight : scrolled;
  }

  function say(text) { if (statusLine) { statusLine.textContent = text || ''; statusLine.hidden = !text; } }

  async function refresh() {
    if (!node || doc.visibilityState === 'hidden') return;
    if (loading) { again = true; return; }
    loading = true;
    const windowAtStart = node;
    const sceneAtStart = scene();
    try {
      if (currentScene !== sceneAtStart) {
        held = { stamp: '', steps: [], now: {} };
        currentScene = sceneAtStart;
        openState.clear();
        draw();
      }
      // Asked for from the newest step held: the answer is then only what is newer ("part"), put together here with
      // what is held. If the two do not come to the count the server gives, the whole list is read instead.
      const newest = held.stamp && held.steps.length ? Number(held.steps[held.steps.length - 1].id) || 0 : 0;
      let result = await load(held.stamp, newest);
      if (result?.part) {
        const joined = joinHistory(held.steps, result);
        result = joined ? { ...result, steps: joined } : await load('', 0);
      }
      if (!node || node !== windowAtStart || sceneAtStart !== scene()) { again = !!node; return; }
      const nowChanged = JSON.stringify(result?.now || {}) !== JSON.stringify(held.now || {});
      if (result?.same) { held.now = result.now || held.now; if (nowChanged) draw(); }
      else { held = { stamp: result?.stamp || '', steps: Array.isArray(result?.steps) ? result.steps : [], now: result?.now || {} }; draw(); }
      if (statusLine?.textContent === 'Could not read the history.') say('');
    } catch (error) {
      say('Could not read the history.');
    } finally {
      loading = false;
      if (again) { again = false; refresh(); }
    }
  }

  /**
   * The board changed: read again shortly, once, and only while the window is open. Then once more when things have
   * been still for three seconds: a move is drawn before the server has kept it, so the first reading can come too
   * soon and the last move of a turn stayed off the list until something else happened (found December 3, 2026).
   * That second reading is answered "nothing new" in a few bytes when there is nothing new.
   */
  function changed() {
    if (!node) return;
    if (later) clearTimeout(later);
    later = setTimeout(() => { later = null; refresh(); }, 3000);
    if (timer) return;
    timer = setTimeout(() => { timer = null; refresh(); }, 700);
  }

  function place() {
    let kept = null;
    try { kept = JSON.parse(globalThis.localStorage?.getItem(PLACE_KEY) || 'null'); } catch (error) { kept = null; }
    const view = doc.defaultView || globalThis;
    const width = Math.min(Math.max(280, kept?.w || 400), Math.max(280, view.innerWidth - 16));
    const height = Math.min(Math.max(200, kept?.h || 520), Math.max(200, view.innerHeight - 16));
    const left = Math.min(Math.max(4, kept?.x ?? view.innerWidth - width - 24), Math.max(4, view.innerWidth - width - 4));
    const top = Math.min(Math.max(4, kept?.y ?? 120), Math.max(4, view.innerHeight - height - 4));
    Object.assign(node.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  }
  function keepPlace() {
    if (!node) return;
    const box = node.getBoundingClientRect();
    try { globalThis.localStorage?.setItem(PLACE_KEY, JSON.stringify({ x: Math.round(box.left), y: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height) })); } catch (error) { /* no storage: it opens where it first did */ }
  }

  function open() {
    if (node) return;
    node = make('section', 'vtt-history');
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-label', 'History');
    const head = make('header', 'vtt-history__head');
    head.append(make('h3', 'vtt-history__name', 'History'));
    head.append(make('span', 'vtt-history__hint', allowed() ? '↶ goes back to before that point' : 'This round and the last'));
    const shut = make('button', 'vtt-history__close', '×'); shut.type = 'button'; shut.title = 'Close'; shut.setAttribute('aria-label', 'Close history');
    shut.addEventListener('click', close);
    head.append(shut);
    statusLine = make('div', 'vtt-history__status'); statusLine.hidden = true;
    body = make('div', 'vtt-history__body');
    node.append(head, statusLine, body);
    doc.body.append(node);
    place();
    // Dragged by its head; its size is the reader's (CSS resize). Both are kept for next time.
    head.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button')) return;
      const box = node.getBoundingClientRect(), dx = event.clientX - box.left, dy = event.clientY - box.top;
      const view = doc.defaultView || globalThis;
      const move = (moved) => {
        node.style.left = `${Math.min(Math.max(0, moved.clientX - dx), view.innerWidth - 40)}px`;
        node.style.top = `${Math.min(Math.max(0, moved.clientY - dy), view.innerHeight - 30)}px`;
      };
      const up = () => { doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerup', up); keepPlace(); };
      doc.addEventListener('pointermove', move); doc.addEventListener('pointerup', up);
      event.preventDefault();
    });
    node.addEventListener('pointerup', keepPlace);
    body.append(make('p', 'vtt-history__empty', 'Reading…'));
    doc.addEventListener('visibilitychange', refresh);
    refresh();
  }
  function close() {
    if (!node) return;
    doc.removeEventListener('visibilitychange', refresh);
    keepPlace();
    node.remove(); node = null; body = null; statusLine = null;
    if (timer) { clearTimeout(timer); timer = null; }
    if (later) { clearTimeout(later); later = null; }
    held = { stamp: '', steps: [], now: {} };
  }

  function watchScene() {
    return node && doc.visibilityState !== 'hidden' ? scene() : '';
  }
  function notice(which, stamp) {
    if (which && which === watchScene() && (which !== currentScene || stamp !== held.stamp) && !loading && !timer) changed();
  }
  return { open, close, toggle: () => (node ? close() : open()), isOpen: () => Boolean(node), changed, refresh, watchScene, notice };
}
