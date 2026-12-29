// A yes/no question put to the player who owns a token, on that player's own screen.
//
// Brandon, November 25, 2026: "these types of conditions often get attributed to the wrong player instead of to who
// they should". An ability runs in the browser of whoever clicked it, so a question about another creature ("spend a
// Recovery?", "are you hidden?") was asked of the clicker. A question for a token's owner now goes to that owner:
//   - the token is the asker's own (or it has no player and the asker is the Director): asked here, as before;
//   - otherwise it is written on the token as one of its open questions; the owner's page shows it and writes the
//     answer on the token (placement.questionAnswers), where the asker's page reads it;
//   - nobody takes it up: the Director's page asks after a while (the same rule as every question sent to a player);
//   - the asker can always "Answer it myself": an ability is never left waiting on somebody who is away.

function text(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}
function whole(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

export const OWNER_ANSWERS_KEEP = 6;
export const OWNER_ANSWER_MAX_AGE_MS = 5 * 60 * 1000;
export const DIRECTOR_USER_ID = 'gm';
// How long a question waits for the player it was sent to before the Director's page shows it too. One number for
// every question that is sent to somebody (a token's open questions, an area whose time is up, a trigger's offer).
export const DIRECTOR_AFTER_MS = 25000;
// The kinds of open question that are still wanted when a new round starts. The rest (a gain offered for something
// that happened last round) are dropped there, as they always were.
export const QUESTIONS_KEPT_AT_ROUND_START = ['ownerQuestion', 'saveEnds'];

/**
 * Whose page asks. `ownerUserId` is the player the token belongs to ('' for a monster, an object or a test dummy).
 *   { where: 'here' }                 this page asks, as it always has
 *   { where: 'owner', userId }        the owner's page asks
 *   { where: 'director', userId }     no player owns it and this is a player's page: the Director's page asks
 *
 * `directorKeeps`: on the Director's page the question stays with the Director, whoever owns the token (Brandon,
 * November 25, 2026, about an area's "time is up": "It should be hers if she cast it. It's only mine if I was taking
 * her turn"). Used for what happens at a turn's end or start, which runs on the page of whoever ran that turn.
 *
 * `ranTheTurn`: this user was taking the creature's turn (they started it), so its questions stay with them, Director
 * or player (Brandon, November 26, 2026: "I do want players to be able to take other players turns sometimes. So it
 * says if the director took their turn but should also do the same for other players"). A player who only ended
 * another hero's turn by starting their own did not run it: that hero's questions still go to its own player.
 */
export function ownerQuestionRoute({ ownerUserId = '', currentUserId = '', isDirector = false, directorKeeps = false, ranTheTurn = false } = {}) {
  if ((directorKeeps && isDirector) || ranTheTurn) return { where: 'here' };
  const owner = text(ownerUserId, 120).toLowerCase();
  const me = text(currentUserId, 120).toLowerCase();
  if (owner) return owner === me ? { where: 'here' } : { where: 'owner', userId: owner };
  return isDirector ? { where: 'here' } : { where: 'director', userId: DIRECTOR_USER_ID };
}

/**
 * Is a question that was sent to somebody this page's to show? The one rule for every such question:
 *   - a page that has taken it up keeps it (and shows it again after a reload); nobody else shows it;
 *   - the user it was sent to shows it; a question sent to nobody in particular, or to the Director, is the Director's;
 *   - the Director's page shows anybody's once it has waited DIRECTOR_AFTER_MS with nobody taking it up.
 * Returns { show, takeover, waitMs }: waitMs is how long until the Director's page may show it (null when never).
 */
export function questionIsForThisPage({ askedUserId = '', claimedBy = '', askedAt = 0, currentUserId = '', isDirector = false } = {}, { now = Date.now() } = {}) {
  const asked = text(askedUserId, 120).toLowerCase();
  const me = text(currentUserId, 120).toLowerCase();
  const claimed = text(claimedBy, 120).toLowerCase();
  if (!me) return { show: false, takeover: false, waitMs: null };
  if (claimed) return { show: claimed === me, takeover: false, waitMs: null };
  if (asked === me || (isDirector && (!asked || asked === DIRECTOR_USER_ID))) return { show: true, takeover: false, waitMs: null };
  if (!isDirector) return { show: false, takeover: false, waitMs: null };
  const left = whole(askedAt) + DIRECTOR_AFTER_MS - whole(now);
  return left <= 0 ? { show: true, takeover: true, waitMs: null } : { show: false, takeover: false, waitMs: left };
}

/**
 * A token's open questions as they stand when a new round starts: null when none is kept.
 * `round` is the round now beginning. A question asked for that round or later (a turn already started in it: the
 * Director's page can work the round's start through after a player has started the round's first turn) is not left
 * over from last round and stays. Without `round` only the kinds above stay, as before.
 */
export function questionsKeptAtRoundStart(records, { now = Date.now(), round = null } = {}) {
  const newRound = round == null ? null : whole(round, null);
  const kept = (Array.isArray(records) ? records : []).filter((record) => record && typeof record === 'object'
    && whole(now) - whole(record.createdAt) < OWNER_ANSWER_MAX_AGE_MS
    && (QUESTIONS_KEPT_AT_ROUND_START.includes(record.eventType)
      || (newRound != null && newRound > 0 && whole(record.timing?.round ?? record.round, 0) >= newRound)));
  return kept.length ? kept : null;
}

// Hero resource questions (a turn's "Gain 1d3 Insight?") that have been answered, written on the token so a second
// page showing the same question knows not to give the gain again. Their being answered is said by this list, not
// by the open question having gone from the token: an open question can be taken off by another page's stale copy
// of the token, and a Yes was then dropped without a word (December 1, 2026: Sharon pressed Yes, Insight stayed 1).
export const HERO_PROMPT_ANSWERS_KEEP = 12;

/** The answered list with `id` added (newest kept, old ones dropped). */
export function withAnsweredHeroPrompt(answered, id, { now = Date.now() } = {}) {
  const key = text(id, 120);
  const list = (Array.isArray(answered) ? answered : [])
    .filter((entry) => entry && typeof entry === 'object' && text(entry.id, 120) && text(entry.id, 120) !== key
      && whole(now) - whole(entry.at) < OWNER_ANSWER_MAX_AGE_MS);
  if (key) list.push({ id: key, at: whole(now) });
  return list.slice(-HERO_PROMPT_ANSWERS_KEEP);
}

/** Has this hero resource question already been answered on some page? */
export function heroPromptWasAnswered(answered, id) {
  const key = text(id, 120);
  return Boolean(key) && Array.isArray(answered) && answered.some((entry) => entry && text(entry.id, 120) === key);
}

/** Build from the latest confirmed token. An old popup cannot answer twice or remove another question. */
export function finishResourcePrompt(target, id, answered) {
  if (!id || heroPromptWasAnswered(target?.answeredHeroResourcePrompts, id)) return null;
  const records = Array.isArray(target?.pendingHeroResourcePrompts) ? target.pendingHeroResourcePrompts : [];
  const next = records.filter(record => record?.id !== id);
  const patch = {};
  if (next.length !== records.length) patch.pendingHeroResourcePrompts = next.length ? next : null;
  // A Cancel does not block another still-open copy of this prompt.
  if (answered) patch.answeredHeroResourcePrompts = withAnsweredHeroPrompt(target.answeredHeroResourcePrompts, id);
  return Object.keys(patch).length ? patch : null;
}

/**
 * What becomes of a question on a token once a page's popup for it is done (Brandon, December 1, 2026: "it should stay
 * on their screen and if they do it, mine goes away, also if i say no to doing it it needs to stay on theres. Only if
 * i say yes does it pull the popup away from theres").
 *   offered  it was an offer that can be taken or left (a gain); false for a task that is simply done here
 *   taken    the offer was taken (Yes)
 *   takeover this is the Director's page, shown a player's question because it had waited
 * Returns { remove, answered }: whether the question comes off the token, and whether it is marked answered (which
 * closes the same question on every other page). A Cancel never marks it answered; the Director's Cancel on a
 * player's question leaves it on the token for that player.
 */
export function questionAfterPopup({ offered = false, taken = false, takeover = false } = {}) {
  if (!offered || taken) return { remove: true, answered: true };
  return takeover ? { remove: false, answered: false } : { remove: true, answered: false };
}

/** Putting an offer's notice away ends the asking for everybody only when it is the page it was sent to. */
export function dismissalEndsOffer({ takeover = false } = {}) {
  return takeover !== true;
}

/** The question as it is written on the token for the other page. Null without a question. */
export function newOwnerQuestion({ question, yesLabel, noLabel, altLabel, choices, title, askedBy, askedByName, tokenId, tokenName } = {}, { now = Date.now() } = {}) {
  const asked = text(question, 400);
  if (!asked) return null;
  const labels = Array.isArray(choices) ? choices.map(label => text(label, 140)) : [];
  if (choices && (labels.length < 2 || labels.length > 8 || labels.some(label => !label))) return null;
  return {
    ...(labels.length ? { choices: labels } : {}),
    // A second way to say yes ("Hidden, with a test"): the answer then carries choice 'alt'.
    ...(text(altLabel, 40) ? { altLabel: text(altLabel, 40) } : {}),
    id: `oq_${whole(now).toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    question: asked,
    yesLabel: text(yesLabel, 40) || 'Yes',
    noLabel: text(noLabel, 40) || 'No',
    title: text(title, 80) || 'Ability',
    askedBy: text(askedBy, 120),
    askedByName: text(askedByName, 80),
    tokenId: text(tokenId, 120),
    tokenName: text(tokenName, 80),
    at: whole(now),
  };
}

/**
 * What the owner reads: "Cal - Healing Grace. Sharon: Spend a Recovery?" The creature is named in front only when the
 * question does not name it already ("Cal - Healing Grace. Does Sharon spend a Recovery?").
 */
export function ownerQuestionText(question) {
  if (!question || typeof question !== 'object') return '';
  const from = [text(question.askedByName, 80), text(question.title, 80)].filter(Boolean).join(' - ');
  const asked = text(question.question, 400);
  const about = text(question.tokenName, 80);
  const named = about && asked.toLowerCase().includes(about.toLowerCase());
  return `${from ? `${from}. ` : ''}${about && !named ? `${about}: ` : ''}${asked}`;
}

/** What the asker reads while it waits: "Waiting for Sharon's player: Spend a Recovery?" */
export function ownerQuestionWaitingText(question, route) {
  const who = route?.where === 'director' ? 'the Director' : `${text(question?.tokenName, 80) || 'the creature'}'s player`;
  return `Waiting for ${who}: ${text(question?.question, 400)}`;
}

// A non-blocking banner can coexist with a roll and with prompts for the
// player's other characters. Closing it defers to the GM, never defaults to
// an effect. The local timer only sees state already received by the board.
export function showOwnerChoices(question, { show, dismiss, stillOpen }) {
  return new Promise(resolve => {
    let id, timer, finished = false;
    const finish = choice => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      if (id) dismiss(id, { suppressCallback: true });
      resolve(choice);
    };
    const labels = Array.isArray(question.choices) ? question.choices.slice(0, 8) : [];
    const actions = labels.map((label, index) => ({
      label: text(label, 140), onClick: () => finish('option-' + index),
    }));
    actions.push({ label: 'Let the GM choose', onClick: () => finish('defer') });
    id = show(ownerQuestionText(question), { tone: 'prompt', actions, closeLabel: 'Let the GM choose', onDismiss: () => finish('defer') });
    if (!id) finish('defer');
    else if (!finished) timer = setInterval(() => { if (!stillOpen()) finish('defer'); }, 400);
  });
}

/** The token's answers with one added. Old ones go as new ones are written, so nothing has to tidy up after itself. */
export function withOwnerAnswer(answers, id, { answer, by = '', choice = '' } = {}, { now = Date.now() } = {}) {
  const key = text(id, 80);
  const kept = {};
  const entries = Object.entries(answers && typeof answers === 'object' ? answers : {})
    .filter(([otherId, entry]) => otherId !== key && entry && typeof entry === 'object' && whole(now) - whole(entry.at) < OWNER_ANSWER_MAX_AGE_MS)
    .sort((a, b) => whole(a[1].at) - whole(b[1].at))
    .slice(-(OWNER_ANSWERS_KEEP - 1));
  for (const [otherId, entry] of entries) kept[otherId] = entry;
  if (key) kept[key] = { answer: answer === true, by: text(by, 120).toLowerCase(), at: whole(now), ...(text(choice, 20) ? { choice: text(choice, 20) } : {}) };
  return kept;
}

// Build one patch from confirmed state. A player's reply and a GM
// withdrawal compete for the same question, even across a tab reload.
export function settleOwnerQuestion(target, questionId, recordId, reply = null) {
  if (!questionId || !recordId || readOwnerAnswer(target?.questionAnswers, questionId)
    || heroPromptWasAnswered(target?.answeredHeroResourcePrompts, questionId)) return null;
  const patch = finishResourcePrompt(target, recordId, true);
  if (!patch) return null;
  patch.answeredHeroResourcePrompts = withAnsweredHeroPrompt(patch.answeredHeroResourcePrompts, questionId);
  if (reply) patch.questionAnswers = withOwnerAnswer(target.questionAnswers, questionId, reply);
  return patch;
}

/** Returns the confirmed answer, or null while the question is open. */
export function readOwnerAnswer(answers, id) {
  const entry = answers && typeof answers === 'object' ? answers[text(id, 80)] : null;
  if (!entry || typeof entry !== 'object' || typeof entry.answer !== 'boolean') return null;
  return { answer: entry.answer, by: text(entry.by, 120), ...(text(entry.choice, 20) ? { choice: text(entry.choice, 20) } : {}) };
}
