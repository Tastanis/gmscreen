// Acting out of turn, the parts that need no board.
//
// Brandon, November 29, 2026: "It makes sense for it to tell the player that has the ability, like you can use x kind
// of ability or something. And to let them use it." The cost is the ability's own unless the granting ability says
// otherwise ("flashback doesn't make you spend anything"). "if declined, it gets refunded. When they don't answer, it
// comes to the dm to take the turn or answer the thing after the time limit." An extra action is a count on the token.
// What one of the Director's creatures is made to do is told to the Director.

function text(value) {
  return String(value ?? '').trim();
}
function words(value) {
  return (Array.isArray(value) ? value.join(' ') : text(value)).toLowerCase();
}

/** "3 Insight" -> 3; "5" -> 5; "" or "Signature" -> 0. */
export function costAmount(cost) {
  if (typeof cost === 'number') return Number.isFinite(cost) && cost > 0 ? Math.trunc(cost) : 0;
  const found = text(cost).match(/\d+/);
  return found ? Number.parseInt(found[0], 10) || 0 : 0;
}

export const GRANT_KINDS = ['signature', 'heroic', 'signatureOrHeroic', 'main', 'maneuver', 'mainOrManeuver', 'triggered', 'any'];

/** How the offer names what may be used: "a signature ability", "a main action". */
export function grantPhrase({ which = 'any', keyword = '', maxCost = null, ability = '' } = {}) {
  if (text(ability)) return text(ability);
  const kind = text(keyword) ? `${text(keyword).toLowerCase()} ` : '';
  const said = {
    signature: `a signature ${kind}ability`, heroic: `a heroic ${kind}ability`, signatureOrHeroic: `a signature or heroic ${kind}ability`,
    main: `a ${kind}main action`, maneuver: `a ${kind}maneuver`, mainOrManeuver: `a ${kind}main action or maneuver`,
    triggered: `a ${kind}triggered action`, any: `${kind ? `a ${kind}` : 'an '}ability`,
  }[which] || 'an ability';
  return Number.isFinite(Number(maxCost)) && maxCost !== null ? `${said} that costs ${Number(maxCost)} or less` : said;
}

function heroList(actions) {
  const list = [];
  for (const [category, entries] of Object.entries(actions && typeof actions === 'object' ? actions : {})) {
    (Array.isArray(entries) ? entries : []).forEach((action, index) => {
      if (!action || !text(action.name)) return;
      const kind = /^main/i.test(category) ? 'main' : /^maneuver/i.test(category) ? 'maneuver' : /^trigger/i.test(category) ? 'triggered' : 'other';
      const cost = costAmount(action.cost);
      const all = `${words(action.name)} ${words(action.keywords)} ${words(action.tags)} ${words(action.type)}`;
      list.push({
        id: text(action._stableActionId || action.id) || `${category}:${index}`, name: text(action.name), category, kind, cost,
        costText: text(action.cost), heroic: cost > 0, signature: cost === 0 && kind === 'main' && !/free strike/.test(all),
        words: all, automated: Boolean(action.automation && typeof action.automation === 'object' && Object.keys(action.automation).length),
      });
    });
  }
  return list;
}

function monsterList(abilities) {
  const list = [];
  const kinds = { action: 'main', maneuver: 'maneuver', triggered_action: 'triggered', villain_action: 'other', malice: 'other' };
  for (const [category, kind] of Object.entries(kinds)) {
    (Array.isArray(abilities?.[category]) ? abilities[category] : []).forEach((ability, index) => {
      if (!ability || !text(ability.name)) return;
      const all = `${words(ability.name)} ${words(ability.keywords)} ${words(ability.type)} ${words(ability.description)} ${words(ability.effect)}`;
      const cost = costAmount(ability.resource_cost ?? ability.cost);
      list.push({
        id: text(ability.id) || `${category}:${index}`, name: text(ability.name), category, kind, cost, costText: text(ability.resource_cost ?? ability.cost),
        heroic: cost > 0, signature: /\bsignature\b/.test(all), words: all, index,
        automated: Boolean(ability.automation && typeof ability.automation === 'object' && Object.keys(ability.automation).length),
      });
    });
  }
  return list;
}

/**
 * The abilities a creature may pick from for a grant. `actions`: a hero's sheet actions; `abilities`: a monster's.
 *   which: one of GRANT_KINDS; keyword: it must have this keyword ("Strike"); maxCost: it costs no more than this;
 *   ability: this one by name.
 */
export function grantableAbilities({ actions = null, abilities = null, which = 'any', keyword = '', maxCost = null, ability = '' } = {}) {
  const list = abilities ? monsterList(abilities) : heroList(actions);
  const named = text(ability).toLowerCase();
  const wanted = text(keyword).toLowerCase();
  const most = maxCost === null || maxCost === '' || !Number.isFinite(Number(maxCost)) ? null : Number(maxCost);
  return list.filter((entry) => {
    if (named) return entry.name.toLowerCase() === named || entry.name.toLowerCase().includes(named);
    if (entry.kind === 'other') return false;
    if (wanted && !new RegExp(`\\b${wanted.replace(/[^a-z0-9 ]/g, '')}\\b`).test(entry.words)) return false;
    if (most !== null && entry.cost > most) return false;
    switch (which) {
      case 'signature': return entry.signature;
      case 'heroic': return entry.heroic;
      case 'signatureOrHeroic': return entry.signature || entry.heroic;
      case 'main': return entry.kind === 'main';
      case 'maneuver': return entry.kind === 'maneuver';
      case 'mainOrManeuver': return entry.kind === 'main' || entry.kind === 'maneuver';
      case 'triggered': return entry.kind === 'triggered';
      default: return true;
    }
  });
}

// ---------- extra actions: a count kept with the token's counters ----------
export const EXTRA_KINDS = ['main', 'maneuver', 'move'];
const NOW = 'extra ';
const NEXT = 'next extra ';
export function extraActionKey(kind, next = false) {
  const name = kind === 'main' ? 'main action' : kind === 'maneuver' ? 'maneuver' : 'move action';
  return `${next ? NEXT : NOW}${name}`;
}

/** How many extra actions of a kind the token has now. */
export function extraActionsLeft(counters, kind) {
  const value = Number(counters && typeof counters === 'object' ? counters[extraActionKey(kind)] : 0);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

/** The counters with `amount` extra actions added (`next`: they are for the token's next turn). */
export function withExtraAction(counters, kind, amount = 1, { next = false } = {}) {
  const set = { ...(counters && typeof counters === 'object' ? counters : {}) };
  const key = extraActionKey(kind, next);
  const value = Math.max(0, (Number(set[key]) || 0) + (Math.trunc(Number(amount)) || 0));
  if (value) set[key] = value; else delete set[key];
  return set;
}

/**
 * The counters when the token's own turn ends: what was not used goes, and what was given "for your next turn"
 * becomes this turn's. Null when nothing changes.
 */
export function extraActionsAtTurnEnd(counters) {
  const set = counters && typeof counters === 'object' ? counters : {};
  const keys = Object.keys(set).filter((key) => key.startsWith(NOW) || key.startsWith(NEXT));
  if (!keys.length) return null;
  const next = { ...set };
  keys.filter((key) => key.startsWith(NOW)).forEach((key) => { delete next[key]; });
  keys.filter((key) => key.startsWith(NEXT)).forEach((key) => {
    next[`${NOW}${key.slice(NEXT.length)}`] = set[key];
    delete next[key];
  });
  return next;
}

/** The extra actions as badges for the token: [{ name, label, value }]. */
export function extraActionBadges(counters) {
  const set = counters && typeof counters === 'object' ? counters : {};
  return Object.keys(set).filter((key) => (key.startsWith(NOW) || key.startsWith(NEXT)) && Number(set[key]) > 0)
    .map((key) => ({ name: key, label: key.replace(/^./, (letter) => letter.toUpperCase()), value: Number(set[key]) }));
}
