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

/**
 * Whose page asks. `ownerUserId` is the player the token belongs to ('' for a monster, an object or a test dummy).
 *   { where: 'here' }                 this page asks, as it always has
 *   { where: 'owner', userId }        the owner's page asks
 *   { where: 'director', userId }     no player owns it and this is a player's page: the Director's page asks
 */
export function ownerQuestionRoute({ ownerUserId = '', currentUserId = '', isDirector = false } = {}) {
  const owner = text(ownerUserId, 120).toLowerCase();
  const me = text(currentUserId, 120).toLowerCase();
  if (owner) return owner === me ? { where: 'here' } : { where: 'owner', userId: owner };
  return isDirector ? { where: 'here' } : { where: 'director', userId: DIRECTOR_USER_ID };
}

/** The question as it is written on the token for the other page. Null without a question. */
export function newOwnerQuestion({ question, yesLabel, noLabel, title, askedBy, askedByName, tokenId, tokenName } = {}, { now = Date.now() } = {}) {
  const asked = text(question, 400);
  if (!asked) return null;
  return {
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

/** The token's answers with one added. Old ones go as new ones are written, so nothing has to tidy up after itself. */
export function withOwnerAnswer(answers, id, { answer, by = '' } = {}, { now = Date.now() } = {}) {
  const key = text(id, 80);
  const kept = {};
  const entries = Object.entries(answers && typeof answers === 'object' ? answers : {})
    .filter(([otherId, entry]) => otherId !== key && entry && typeof entry === 'object' && whole(now) - whole(entry.at) < OWNER_ANSWER_MAX_AGE_MS)
    .sort((a, b) => whole(a[1].at) - whole(b[1].at))
    .slice(-(OWNER_ANSWERS_KEEP - 1));
  for (const [otherId, entry] of entries) kept[otherId] = entry;
  if (key) kept[key] = { answer: answer === true, by: text(by, 120).toLowerCase(), at: whole(now) };
  return kept;
}

/** The answer to a question, once it is there: { answer: true|false, by }. Null while it is still open. */
export function readOwnerAnswer(answers, id) {
  const entry = answers && typeof answers === 'object' ? answers[text(id, 80)] : null;
  if (!entry || typeof entry !== 'object' || typeof entry.answer !== 'boolean') return null;
  return { answer: entry.answer, by: text(entry.by, 120) };
}
