// A test the Director asked heroes for (js/ask-test.js) and bleeding, the parts that need no board: which rolled tests
// the bleeding rule should hear of, and which have been heard of already.
//
// Brandon, December 2, 2026: "Go ahead and while bleeding, a might or agility test that's sent will cause the bleeding
// effect." The test is rolled on the server from the hero's sheet, and every page with the chat on it is shown the
// result. One page acts on it: the Director's map. It hands each Might or Agility roll to the board's bleeding rule
// (offerBleedingLoss in board-interactions.js, rules in bleeding-rules.js), which asks the hero's own player the one
// question, exactly as it does after a test an ability asked for. Whether the hero is bleeding is decided there.
//
// A roll is one hero's row of one test, so its name is "<test id>|<hero>". It is handed over once: the page keeps the
// names it has handed over (in the browser, so a reload does not forget them), and a roll older than a few minutes is
// never handed over at all, so a browser that has forgotten everything still does not reach back into the evening.

const CHARACTERISTICS = { might: 'Might', agility: 'Agility' };

/** How long after the roll the bleeding rule may still be told of it, in seconds. */
export const ASKED_TEST_FRESH_SECONDS = 300;

/**
 * The rolled rows the bleeding rule has not heard of: [{ key, heroId, characteristic, actionName }].
 * `tests` is the Director's list as ask-test.js holds it (dnd/includes/ask-test.php, visibleTo): each test has `id`,
 * `askedAt` and `age` (so the server's clock when it was read is askedAt + age) and `rows` by hero, a rolled row
 * having `status: 'rolled'`, `rolledAt` and the `characteristic` the player really rolled with ('' for none).
 * Only Might and Agility are returned: a Reason, Intuition or Presence test, and a test rolled with no
 * characteristic, cost a bleeding hero nothing. `handled` holds the names already handed over.
 */
export function askedTestsForBleeding({ tests = [], handled = [], within = ASKED_TEST_FRESH_SECONDS } = {}) {
  const done = new Set(Array.isArray(handled) ? handled : Array.from(handled ?? []));
  const due = [];
  for (const test of Array.isArray(tests) ? tests : []) {
    if (!test || typeof test.id !== 'string' || !test.id || !test.rows || typeof test.rows !== 'object') continue;
    const readAt = Number(test.askedAt) + Number(test.age);
    for (const heroId of Object.keys(test.rows)) {
      const row = test.rows[heroId];
      if (!row || row.status !== 'rolled') continue;
      const characteristic = CHARACTERISTICS[String(row.characteristic ?? '').trim().toLowerCase()];
      if (!characteristic) continue;
      const key = `${test.id}|${heroId}`;
      if (done.has(key)) continue;
      // A roll whose time cannot be read is treated as old: better no question than one about last week's test.
      const seconds = readAt - Number(row.rolledAt);
      if (!Number.isFinite(seconds) || seconds > within) continue;
      due.push({ key, heroId, characteristic });
    }
  }
  return due;
}

/** The names handed over, with one more: the newest `keep` of them, each once. */
export function withHandledTest(handled, key, keep = 80) {
  const list = [...new Set((Array.isArray(handled) ? handled : []).filter((entry) => typeof entry === 'string' && entry && entry !== key))];
  if (typeof key === 'string' && key) list.push(key);
  return list.slice(-keep);
}

/**
 * The hero's token among the scene's: the one marked as their primary token when they have several, else the first.
 * `profileOf(placement)` gives the sheet id a token belongs to. Null when they have no token here.
 */
export function tokenOfHero(placements, heroId, profileOf) {
  const wanted = String(heroId ?? '').trim().toLowerCase();
  if (!wanted || typeof profileOf !== 'function') return null;
  const own = (Array.isArray(placements) ? placements : []).filter((placement) => placement?.id
    && String(profileOf(placement) ?? '').trim().toLowerCase() === wanted);
  return own.find((placement) => placement.primaryPc === true) || own[0] || null;
}
