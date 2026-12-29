// Ability Automation — Registry of vocabulary used by schema, runner, paste UI,
// and inspector. Single source of truth for every enum the JSON references.
//
// When adding a new effect kind, condition, damage type, etc., add it here first.
// Then update AUTHORING.md and REGISTRY.md so LLM-authored JSON stays in sync.

(function (global) {
  "use strict";

  const BLOCK_TYPES = ["target", "powerRoll", "requestedTest", "effect", "trigger", "persistent", "branch", "choice"];

  const EFFECT_KINDS = [
    "auraSize",
    "endConditionChoice",
    "damage",
    "heal",
    "temporaryStamina",
    "condition",
    "forcedMovement",
    // Adds squares to the forced move the target has just been given (Explosive Assistance): one total, Stability once.
    "amendForcedMovement",
    "shift",
    "teleport",
    "swap",
    "abilityTest",
    "hide",
    "searchHidden",
    "grantAbility",
    "askNumber",
    "choose",
    "summon",
    "dismissSummons",
    "banish",
    "negateTriggering",
    "reroll",
    "kill",
    "setStamina",
    "restoreFallen",
    "linkPortals",
    "staminaFloor",
    "protect",
    "transferCondition",
    "extraAction",
    "tellDirector",
    "resourceGain",
    "surgeGain",
    "freeStrike",
    "cascade",
    "note",
    "potency",
    "spend",
    "ifKeyword",
    "ifStrained",
    "ifPrompt",
    "ifMark",
    "ifScopedFlag",
    "ifDistance",
    "ifZone",
    "ifTarget",
    "ifRoll",
    "endCondition",
    "loseRecoveries",
    "loseStamina",
    "maliceGain",
    "buff",
    "counter",
    "ifCounter",
    "move",
    "moveThenStrike",
    "chooseForm",
    "copyStrike",
    "grantAction",
    // Phase 6: the target stops flying and falls ("knocked out of the sky", "loses its flight").
    "land",
    // The user destroys pieces of the map picked on the board: breakable walls, floor squares, cubes of summoned walls.
    "breakTerrain",
    // A pillar: stacked blocks of a summoned wall rise in a square and lift whoever stands there.
    "raiseTerrain",
    "useAbility",
    "setScopedFlag",
    "applyMark",
    "endMark",
    "halveTriggeringDamage",
    "reduceTriggeringDamage",
    "answerStrike",
    "catchFall",
    "potencyReduce",
    "moveArea",
    "floatingText",
    "startTurn",
    "aura",
    "other",
  ];

  // Value sources an `amountFrom` rider can pull a runtime number from. The
  // captured trigger payload is stashed on `state.triggerPayload` when a ready
  // trigger resolves; these names tell the runner which field to read so the
  // damage/heal amount can scale off the event that fired the ability.
  // `triggeringDamage` reads payload.amount. `triggeringForcedMovement` reads
  // payload.distance / movedDistance and is also used for normal move-distance
  // reactions because both payloads expose the same distance field.
  // `damageDealt` is not from a trigger: it is the damage this ability has dealt so far (after immunity and
  // weakness), for "heals equal to the damage dealt".
  const TRIGGER_VALUE_SOURCES = ["triggeringDamage", "triggeringForcedMovement", "damageDealt", "count", "pushedSquares", "movedSquares", "asked"];

  // Standard Draw Steel ability keywords. Authors can use any string, but the
  // ones below are recognized for canonical casing and as the registry seed.
  const KEYWORDS = [
    "Melee",
    "Ranged",
    "Strike",
    "Weapon",
    "Magic",
    "Psionic",
    "Area",
    "Charge",
    "Persistent",
    "Resistance",
    "Routine",
    "Free",
    "FreeStrike",
    "FreeTriggered",
  ];

  function normalizeKeyword(value) {
    if (value === null || value === undefined) return "";
    const trimmed = String(value).trim();
    if (!trimmed) return "";
    // Case-insensitive canonicalization against the standard registry.
    const match = KEYWORDS.find((kw) => kw.toLowerCase() === trimmed.toLowerCase());
    return match || trimmed;
  }

  function normalizeKeywordList(value) {
    if (value === null || value === undefined) return [];
    const raw = Array.isArray(value)
      ? value
      : String(value).split(/[,;|]/g);
    const seen = new Set();
    const result = [];
    for (const item of raw) {
      const kw = normalizeKeyword(item);
      if (!kw) continue;
      const lower = kw.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      result.push(kw);
    }
    return result;
  }

  function keywordsMatch(have, query) {
    // `have` is the ability's keywords (case-insensitive list).
    // `query` may have: { all: [...], any: [...], none: [...] }
    if (!query || typeof query !== "object") return true;
    const lower = (have || []).map((k) => String(k).toLowerCase());
    const hasAll = (list) => (list || []).every((k) => lower.includes(String(k).toLowerCase()));
    const hasAny = (list) => !list?.length || list.some((k) => lower.includes(String(k).toLowerCase()));
    const hasNone = (list) => !list?.length || list.every((k) => !lower.includes(String(k).toLowerCase()));
    if (query.all && !hasAll(query.all)) return false;
    if (query.any && !hasAny(query.any)) return false;
    if (query.none && !hasNone(query.none)) return false;
    return true;
  }

  const ATTRIBUTES = ["Might", "Agility", "Reason", "Intuition", "Presence", "Strongest"];
  const ATTRIBUTE_SHORT = { M: "Might", A: "Agility", R: "Reason", I: "Intuition", P: "Presence" };

  const POTENCY_LEVELS = ["weak", "average", "strong"];

  const DAMAGE_TYPES = [
    "untyped",
    "acid",
    "cold",
    "corruption",
    "fire",
    "holy",
    "lightning",
    "poison",
    "psychic",
    "sonic",
  ];

  const CONDITIONS = [
    "bleeding",
    "dazed",
    "dying",
    "frightened",
    "grabbed",
    "hidden",
    // Invisible: gone from other players' screens (the Director sees it faded); strikes against it take a bane.
    // Concealed: the bane only (darkness, fog).
    "invisible",
    "concealed",
    // Ability-applied, non-selectable rider. The VTT stores this on tokens
    // like a condition, but token labels do not render it as visible text.
    "hiddenEffect",
    "prone",
    "restrained",
    "slowed",
    "taunted",
    "unconscious",
    "weakened",
    // Numeric / typed riders. Carry `amount` and (optionally) `damageType` on
    // the condition object; the VTT damage handler reads them when computing
    // adjusted damage. Empty `damageType` = applies to every type.
    "damageWeakness",
    "damageImmunity",
    "other",
  ];

  // Conditions that carry numeric / typed fields beyond the base shape. Used by
  // the normalizer to know NOT to discard `amount` / `damageType` on save.
  const NUMERIC_CONDITIONS = ["damageWeakness", "damageImmunity"];

  // ---- One vocabulary (November 26, 2026) ----
  // The same idea had grown several spellings: an area said "startOfTurn" where a trigger said "turnStart", "onEnter"
  // where an aura said "enter", "endOfEncounter" where a lifetime said "combatEnd". Each idea has one name here. Every
  // older spelling is still read, wherever that idea is written, and means the same thing.

  // Effects that run with nobody at the controls: an aura's, an area's, a condition rider's, a trigger that resolves
  // itself. One list, because one piece of board code runs them all (applyOngoingAutomationEffects).
  const ONGOING_EFFECT_KINDS = ["damage", "heal", "temporaryStamina", "surgeGain", "condition", "forcedMovement", "kill", "setStamina", "potency",
    "counter", "loseRecoveries", "maliceGain", "ifMark", "floatingText", "note", "other", "buff"];

  // What a `buff` puts in the rider of the shown hidden effect it becomes: which rolls it is for and what it adds.
  // One copy, for the runner (an ability that buffs) and the board (a trigger, aura or area that does so by itself).
  // A buff's timed numbers (Stability, saves, resisting potencies) are added by whoever applies it, who knows the
  // user's characteristics.
  function buffRider(effect) {
    const appliesTo = {};
    if (effect.appliesTo === "strikes") appliesTo.keywordsAll = ["Strike"];
    else if (effect.appliesTo === "melee") appliesTo.keywordsAny = ["Melee"];
    else if (effect.appliesTo === "ranged") appliesTo.keywordsAny = ["Ranged"];
    else if (["tests", "resistanceTests"].includes(effect.appliesTo)) appliesTo.rollEvent = "abilityTest";
    else if (effect.appliesTo === "allRolls") appliesTo.rollEvent = "abilityRoll";
    else appliesTo.rollEvent = "powerRoll";
    if (Array.isArray(effect.keywordsAny) && effect.keywordsAny.length) appliesTo.keywordsAny = [...(appliesTo.keywordsAny || []), ...effect.keywordsAny];
    if (Array.isArray(effect.keywordsAll) && effect.keywordsAll.length) appliesTo.keywordsAll = [...(appliesTo.keywordsAll || []), ...effect.keywordsAll];
    const rider = { type: "rollBuff", appliesTo, consume: effect.consume === "duration" ? "manual" : "nextMatchingRoll" };
    if (effect.modifier) rider.modifier = effect.modifier;
    if (effect.damageBonus) rider.damageBonus = effect.damageBonus;
    if (effect.speedBonus) rider.speedBonus = effect.speedBonus;
    ["ignoreDifficultTerrain", "noOpportunityAttacks", "moveThroughCreatures", "fly", "moveThroughWalls"].forEach((flag) => { if (effect[flag]) rider[flag] = true; });
    if (effect.potencyBonus) rider.potencyBonus = effect.potencyBonus;
    if (effect.tier) rider.tier = effect.tier;
    if (effect.tierCap) rider.tierCap = effect.tierCap;
    if (effect.tierShift) rider.tierShift = effect.tierShift;
    // "Your surges deal poison damage": the surge part of a hit is dealt as this type.
    if (effect.surgeDamageType) rider.surgeDamageType = effect.surgeDamageType;
    // Rules that last (buff-rules.js).
    if (effect.speedSet !== undefined) rider.speedSet = effect.speedSet;
    ["speedHalved", "noShift", "noTriggeredActions"].forEach((flag) => { if (effect[flag]) rider[flag] = true; });
    if (Array.isArray(effect.conditionImmunity) && effect.conditionImmunity.length) rider.conditionImmunity = [...effect.conditionImmunity];
    if (Array.isArray(effect.removeImmunity) && effect.removeImmunity.length) rider.removeImmunity = [...effect.removeImmunity];
    if (effect.dice) rider.dice = effect.dice;
    if (effect.side === "against") rider.side = "against";
    if (effect.againstSource === true) rider.againstSource = true;
    if (effect.appliesTo === "resistanceTests") rider.resistanceOnly = true;
    if (effect.unlessTaunting) rider.unlessTaunting = true;
    if (effect.bySourceOrMonsters?.length) rider.bySourceOrMonsters = [...effect.bySourceOrMonsters];
    // Whose rolls against the bearer it is for, counted from whoever applied it (power-roll-suggestions.js).
    if (effect.side === "against" && effect.rolledBy) rider.rolledBy = effect.rolledBy;
    return rider;
  }

  // A moment in a fight.
  const MOMENTS = ["turnStart", "turnEnd", "roundStart", "roundEnd", "combatStart", "combatEnd"];
  const MOMENT_ALIASES = {
    turnstart: "turnStart", startofturn: "turnStart", ownerturnstart: "turnStart", selfturnstart: "turnStart",
    turnend: "turnEnd", endofturn: "turnEnd", ownerturnend: "turnEnd", selfturnend: "turnEnd",
    roundstart: "roundStart", startofround: "roundStart",
    roundend: "roundEnd", endofround: "roundEnd",
    combatstart: "combatStart", startofcombat: "combatStart", encounterstart: "combatStart", startofencounter: "combatStart",
    combatend: "combatEnd", endofcombat: "combatEnd", encounterend: "combatEnd", endofencounter: "combatEnd", encounter: "combatEnd",
  };
  function normalizeMoment(value) {
    return MOMENT_ALIASES[String(value == null ? "" : value).toLowerCase().replace(/[^a-z]/g, "")] || "";
  }

  // What happens to a creature in an area (an aura or a zone).
  const AREA_HOOKS = ["enter", "occupantTurnStart", "occupantTurnEnd"];
  const AREA_HOOK_ALIASES = {
    enter: "enter", enters: "enter", onenter: "enter",
    occupantturnstart: "occupantTurnStart", onoccupantturnstart: "occupantTurnStart", targetturnstart: "occupantTurnStart",
    occupantturnend: "occupantTurnEnd", onoccupantturnend: "occupantTurnEnd", targetturnend: "occupantTurnEnd",
  };
  function normalizeAreaHook(value) {
    return AREA_HOOK_ALIASES[String(value == null ? "" : value).toLowerCase().replace(/[^a-z]/g, "")] || "";
  }

  // How long a "once a ..." mark lasts.
  const LIMIT_SCOPES = ["turn", "round", "encounter"];
  const LIMIT_SCOPE_ALIASES = {
    turn: "turn", perturn: "turn", round: "round", perround: "round",
    encounter: "encounter", perencounter: "encounter", combat: "encounter", fight: "encounter",
  };
  function normalizeLimitScope(value, fallback) {
    return LIMIT_SCOPE_ALIASES[String(value == null ? "" : value).toLowerCase().replace(/[^a-z]/g, "")] || fallback || "";
  }

  // "startOfTurn" is "until the start of your next turn" (the user's turn, unless the effect says "turnOf":
  // "target"). "endOfTurn" is the bearer's turn (the book's EoT) unless the effect says "turnOf": "source"
  // ("until the end of your next turn").
  const DURATIONS = [
    "instantaneous",
    "endOfTurn",
    "startOfTurn",
    "saveEnds",
    "endOfEncounter",
    "untilDying",
    // "Until the end of the round"; "until you (the one who used the ability) are dying".
    "endOfRound",
    "endOfNextRound",
    "untilSourceDying",
  ];

  const FORCED_MOVEMENT_VERBS = [
    "push",
    "pull",
    "slide",
    "verticalPush",
    "verticalPull",
    "verticalSlide",
  ];

  const TARGET_PREDICATES = [
    "creature",
    "enemy",
    "ally",
    "object",
    "creatureOrObject",
    "self",
    "selfOrAlly",
    "selfAndAlly",
  ];

  const TARGET_MODES = ["token", "area"];
  const AREA_SHAPES = ["cube", "rectangle", "burst", "aura", "line", "wall"];

  const DISTANCE_FORMS = [
    "self",
    "melee",
    "ranged",
    "meleeOrRanged",
    "burst",
    "aura",
    "cube",
    "line",
    "wall",
  ];

  const SPEND_TIMINGS = ["preRoll", "postResult"];
  const TIER_KEYS = ["tier1", "tier2", "tier3"];
  const TIER_RANGES = { tier1: "<= 11", tier2: "12-16", tier3: "17+" };
  const LEGACY_TIER_KEYS = { low: "tier1", mid: "tier2", high: "tier3" };

  function normalizeAttribute(value) {
    if (!value) return "";
    const trimmed = String(value).trim();
    if (!trimmed) return "";
    // "Your level" as a number, wherever a characteristic is added ("5 + your level fire damage").
    if (trimmed.toLowerCase() === "level") return "Level";
    if (ATTRIBUTES.includes(trimmed)) return trimmed;
    const upper = trimmed.toUpperCase();
    if (ATTRIBUTE_SHORT[upper]) return ATTRIBUTE_SHORT[upper];
    const titled = trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
    if (ATTRIBUTES.includes(titled)) return titled;
    return trimmed;
  }

  // Accept either a single attribute string or an array. When an array is
  // returned, callers should treat it as "use the highest bonus among these
  // attributes" — e.g. `["Might", "Agility"]` means "highest of M or A
  // only", which is the free-strike rule.
  function normalizeAttributeOrList(value) {
    if (Array.isArray(value)) {
      const list = value.map(normalizeAttribute).filter(Boolean);
      if (list.length <= 1) return list[0] || "";
      return list;
    }
    return normalizeAttribute(value);
  }

  function normalizeDamageType(value) {
    if (!value) return "untyped";
    const lower = String(value).trim().toLowerCase();
    if (!lower) return "untyped";
    return lower;
  }

  function normalizeDamageTypeOptions(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    for (const item of value) {
      if (item === null || item === undefined || !String(item).trim()) continue;
      const damageType = normalizeDamageType(item);
      if (!DAMAGE_TYPES.includes(damageType) || seen.has(damageType)) continue;
      seen.add(damageType);
      result.push(damageType);
    }
    return result;
  }

  function normalizeCondition(value) {
    if (!value) return "";
    const raw = String(value).trim();
    if (!raw) return "";
    const lower = raw.toLowerCase();
    // CONDITIONS uses canonical casing (e.g. "damageWeakness"). Match by
    // lowercase and return the canonical form so downstream consumers can
    // compare with === instead of toLowerCase() each time.
    const canonical = CONDITIONS.find((name) => name.toLowerCase() === lower);
    return canonical || "other";
  }

  function normalizeDuration(value) {
    if (!value) return "instantaneous";
    const raw = String(value).trim();
    if (!raw) return "instantaneous";
    const map = {
      "save ends": "saveEnds",
      saveends: "saveEnds",
      se: "saveEnds",
      "end of turn": "endOfTurn",
      endofturn: "endOfTurn",
      eot: "endOfTurn",
      "end of encounter": "endOfEncounter",
      endofencounter: "endOfEncounter",
      eoe: "endOfEncounter",
      "until dying": "untilDying",
      untildying: "untilDying",
      "end of round": "endOfRound",
      endofround: "endOfRound",
      "end of next round": "endOfNextRound",
      endofnextround: "endOfNextRound",
      "until you are dying": "untilSourceDying",
      untilsourcedying: "untilSourceDying",
      instant: "instantaneous",
      instantaneous: "instantaneous",
      endofturn_target: "endOfTurn",
      "start of turn": "startOfTurn",
      startofturn: "startOfTurn",
      "start of next turn": "startOfTurn",
      startofnextturn: "startOfTurn",
      "start of your next turn": "startOfTurn",
      sont: "startOfTurn",
      "end of next turn": "endOfTurn",
      endofnextturn: "endOfTurn",
    };
    const lower = raw.toLowerCase();
    if (map[lower]) return map[lower];
    if (DURATIONS.includes(raw)) return raw;
    return "instantaneous";
  }

  function normalizePotencyLevel(value) {
    if (!value) return "weak";
    const lower = String(value).trim().toLowerCase();
    const map = { w: "weak", v: "average", s: "strong", weak: "weak", average: "average", avg: "average", strong: "strong" };
    return map[lower] || "weak";
  }

  function normalizeForcedMovementVerb(value) {
    if (!value) return "push";
    const trimmed = String(value).trim();
    if (FORCED_MOVEMENT_VERBS.includes(trimmed)) return trimmed;
    const lower = trimmed.toLowerCase();
    const map = {
      push: "push",
      pull: "pull",
      slide: "slide",
      "vertical push": "verticalPush",
      "vertical-push": "verticalPush",
      verticalpush: "verticalPush",
      "vertical pull": "verticalPull",
      "vertical-pull": "verticalPull",
      verticalpull: "verticalPull",
      "vertical slide": "verticalSlide",
      "vertical-slide": "verticalSlide",
      verticalslide: "verticalSlide",
    };
    return map[lower] || "push";
  }

  function normalizeTargetPredicate(value) {
    if (!value) return "creature";
    const trimmed = String(value).trim();
    if (TARGET_PREDICATES.includes(trimmed)) return trimmed;
    const lower = trimmed.toLowerCase().replace(/\s+/g, "");
    const map = {
      creature: "creature",
      enemy: "enemy",
      ally: "ally",
      object: "object",
      creatureorobject: "creatureOrObject",
      self: "self",
      selforally: "selfOrAlly",
      selfandally: "selfAndAlly",
      selfandallies: "selfAndAlly",
    };
    return map[lower] || "creature";
  }

  function normalizeTierKey(key) {
    if (!key) return "";
    const value = String(key).trim();
    if (TIER_KEYS.includes(value)) return value;
    if (LEGACY_TIER_KEYS[value]) return LEGACY_TIER_KEYS[value];
    return "";
  }

  function tierLabel(key) {
    return TIER_RANGES[key] || key || "";
  }

  function tierFromTotal(total) {
    if (total <= 11) return "tier1";
    if (total <= 16) return "tier2";
    return "tier3";
  }

  function shiftTierKey(key, shift) {
    const index = TIER_KEYS.indexOf(key);
    if (index === -1 || !shift) return key;
    return TIER_KEYS[Math.min(TIER_KEYS.length - 1, Math.max(0, index + shift))];
  }

  // Resolve a damage amount given character context (adds attribute bonus).
  function resolveDamageAmount(effect, ctx) {
    const base = Number.parseInt(effect.amount, 10) || 0;
    if (!effect.attribute || !ctx || typeof ctx.getAttributeBonus !== "function") return base;
    const bonus = Number.parseInt(ctx.getAttributeBonus(effect.attribute), 10) || 0;
    const mult = Number(effect.multiplier) || 1;
    return base + (bonus * mult);
  }

  // Resolve a forced-movement distance: literal `distance` plus, optionally,
  // an attribute bonus times a multiplier. e.g. "push twice your Reason score"
  // = { distance: 0, attribute: "Reason", multiplier: 2 }. Without ctx (no
  // character bound) it falls back to just the literal distance.
  function resolveForcedMovementDistance(effect, ctx) {
    const base = Number.parseInt(effect.distance, 10) || 0;
    if (!effect.attribute || !ctx || typeof ctx.getAttributeBonus !== "function") return base;
    const bonus = Number.parseInt(ctx.getAttributeBonus(effect.attribute), 10) || 0;
    const mult = Number(effect.multiplier) || 1;
    return base + (bonus * mult);
  }

  // Resolve a potency level (weak/average/strong) to its integer threshold using
  // the same formula the board uses: highest characteristic minus offset.
  function resolvePotencyThreshold(level, ctx) {
    if (!ctx || typeof ctx.getPotencyThreshold !== "function") return null;
    const value = ctx.getPotencyThreshold(level);
    return Number.isFinite(value) ? value : null;
  }

  // Describe an effect WITHOUT character context — the JSON-level form.
  // Compact text for an `amountFrom` rider (e.g. " + half triggering damage").
  function describeTriggerValue(amountFrom) {
    if (!amountFrom || typeof amountFrom !== "object") return "";
    const label = amountFrom.source === "triggeringForcedMovement"
      ? "triggering movement"
      : amountFrom.source === "damageDealt"
        ? "damage dealt"
        : amountFrom.source === "count"
          ? `each ${amountFrom.keyword || amountFrom.predicate || "creature"}${amountFrom.in === "targets" ? " targeted" : ` within ${amountFrom.within ?? 1}`}`
          : "triggering damage";
    const parts = [];
    if (amountFrom.multiplier && amountFrom.multiplier !== 1) parts.push(`${amountFrom.multiplier}×`);
    if (amountFrom.fraction && amountFrom.fraction !== 1) {
      parts.push(amountFrom.fraction === 0.5 ? "half" : `${amountFrom.fraction}×`);
    }
    const scale = parts.length ? `${parts.join(" ")} ` : "";
    return ` + ${scale}${label}`;
  }

  // Use describeEffectResolved when the runtime/inspector has the source character.
  // A target check in plain words: "prone or slowed", "size 1 or smaller and winded".
  // `userName`: who used the ability, for "next to an ally of Sharon" (left out: "of the user").
  function describeTargetTest(test, userName) {
    const t = test && typeof test === "object" ? test : {};
    const parts = [];
    const list = (value) => (Array.isArray(value) ? value : value ? [value] : []).join(" or ");
    if (t.condition && t.condition.length) parts.push(`${list(t.condition)}${t.conditionFrom === "self" ? " (from you)" : ""}`);
    if (t.sizeMax) parts.push(`size ${t.sizeMax} or smaller`);
    if (t.sizeMin) parts.push(`size ${t.sizeMin} or larger`);
    if (t.sizeVsSelf) {
      const words = { smaller: "smaller than you", sameOrSmaller: "your size or smaller", same: "your size", sameOrLarger: "your size or larger", larger: "larger than you" };
      parts.push(words[t.sizeVsSelf] || "your size or smaller");
    }
    if (t.stabilityMax != null) parts.push(`stability ${t.stabilityMax} or less`);
    if (t.stabilityMin != null) parts.push(`stability ${t.stabilityMin} or more`);
    if (t.stamina) {
      const words = { winded: "winded", notWinded: "not winded", full: "at full Stamina", belowFull: "below full Stamina", dying: "dying" };
      parts.push(words[t.stamina] || t.stamina);
    }
    if (t.keyword && t.keyword.length) parts.push(`a ${list(t.keyword)}`);
    if (t.notKeyword && t.notKeyword.length) parts.push(`not a ${list(t.notKeyword)}`);
    if (t.nearby) {
      const sided = !t.nearby.keyword && (t.nearby.predicate === "ally" || t.nearby.predicate === "enemy");
      // "One or more allies" is said whose they are: an ally is the user's ally, not the checked creature's (Brandon,
      // December 1, 2026, of I Work Better Alone: "is there an ally adjacent to the enemy, not to sharon").
      const who = sided && (t.nearby.min ?? 1) <= 1
        ? `${t.nearby.predicate === "ally" ? "an ally" : "an enemy"} of ${userName || "the user"}`
        : `${t.nearby.min ?? 1}+ ${t.nearby.keyword ? list(t.nearby.keyword) : t.nearby.predicate || "creature"}`;
      parts.push(`next to ${who}${t.nearby.within > 1 ? ` within ${t.nearby.within}` : ""}`);
    }
    return parts.join(" and ") || "anything";
  }

  // The accepted roll in plain words: "had an edge", "was a critical", "landed tier 3".
  function describeRollTest(test) {
    const t = test && typeof test === "object" ? test : {};
    const parts = [];
    const edgeWords = { edge: "had an edge", doubleEdge: "had a double edge", anyEdge: "had an edge or double edge", bane: "had a bane", doubleBane: "had a double bane", anyBane: "had a bane or double bane", none: "had no edge or bane" };
    if (t.edge) parts.push(edgeWords[t.edge] || t.edge);
    if (t.critical === true) parts.push("was a critical");
    if (Array.isArray(t.tier) && t.tier.length) parts.push(`landed ${t.tier.map((key) => tierLabel(key)).join(" or ")}`);
    return parts.join(" and ") || "was rolled";
  }

  function describeEffect(effect) {
    if (!effect || typeof effect !== "object") return "";
    switch (effect.kind) {
      case "damage": {
        const mult = Number(effect.multiplier) || 1;
        const parts = [Number(effect.amount) ? String(effect.amount) : "", effect.amountDice ? String(effect.amountDice) : "",
          effect.attribute ? `${mult !== 1 ? `${mult}× ` : ""}${effect.attribute}` : ""].filter(Boolean);
        const from = describeTriggerValue(effect.amountFrom);
        const type = Array.isArray(effect.damageTypeOptions) && effect.damageTypeOptions.length > 1
          ? ` [choose ${effect.damageTypeOptions.join(" / ")}]`
          : effect.damageType && effect.damageType !== "untyped" ? ` ${effect.damageType}` : "";
        const immunity = effect.ignoreImmunity === true
          ? " (ignores immunity)"
          : Number(effect.ignoreImmunity) > 0 ? ` (ignores ${effect.ignoreImmunity} immunity)` : "";
        // "5 + 2d6 + Might fire damage", or "psychic damage equal to triggering movement" when that is all of it.
        const amountText = parts.length ? parts.join(" + ") : from ? "" : "0";
        const tail = from ? (amountText ? from : ` equal to ${from.slice(3)}`) : "";
        return `${amountText}${type} damage${tail}${immunity}`.trim();
      }
      case "heal": {
        if (effect.recoveries) {
          const source = effect.recoverySource === "self" ? " from self" : "";
          return `spend ${effect.recoveries} recovery${source} → heal`;
        }
        const attr = effect.attribute ? ` + ${effect.attribute}` : "";
        return `heal ${effect.amount || 0}${attr}${describeTriggerValue(effect.amountFrom)}`;
      }
      case "temporaryStamina": {
        const attr = effect.attribute ? ` + ${effect.attribute}` : "";
        return `${effect.amount || 0}${attr}${describeTriggerValue(effect.amountFrom)} temporary Stamina`;
      }
      case "condition": {
        // The two durations that count the user's turn are said in words; the others keep their short names.
        const dur = effect.duration === "startOfTurn" ? ` (until the start of ${effect.turnOf === "target" ? "its" : "the user's"} next turn)`
          : effect.duration === "endOfTurn" && effect.turnOf === "source" ? " (until the end of the user's next turn)"
          : effect.duration && effect.duration !== "instantaneous" ? ` (${effect.duration})` : "";
        if (effect.name === "damageWeakness" || effect.name === "damageImmunity") {
          const verb = effect.name === "damageWeakness" ? "weakness" : "immunity";
          const amount = effect.amount || 0;
          const type = effect.damageType && effect.damageType !== "untyped" ? ` ${effect.damageType}` : "";
          return `${verb} ${amount}${type}${dur}`;
        }
        // A buff is a hidden effect with a label: it is said by its label ("No More Than a Breeze"), not "hiddenEffect".
        const name = effect.name === "other" && effect.text ? effect.text
          : effect.name === "hiddenEffect" && effect.label ? effect.label
          : effect.name || "condition";
        return `${name}${dur}`;
      }
      case "amendForcedMovement": {
        const mult = Number(effect.multiplier) || 1;
        const base = Number.parseInt(effect.distance, 10) || 0;
        const attrPart = effect.attribute ? `${mult !== 1 ? `${mult}× ` : ""}${effect.attribute}` : "";
        const amount = [base ? String(base) : "", attrPart].filter(Boolean).join(" + ") || "0";
        const spend = effect.spend ? ` (×${Number(effect.spend.multiplier) || 2} for ${effect.spend.amount || 1} ${effect.spend.resource || "resource"})` : "";
        return `add ${amount} to the forced move${spend}`;
      }
      case "forcedMovement": {
        const verb = effect.verb || "push";
        const upTo = effect.upTo ? "up to " : "";
        const stability = effect.ignoreStability === true
          ? " (ignores Stability)"
          : Number(effect.ignoreStability) > 0 ? ` (ignores ${effect.ignoreStability} Stability)` : "";
        if (effect.attribute) {
          const mult = Number(effect.multiplier) || 1;
          const base = Number.parseInt(effect.distance, 10) || 0;
          const attrPart = `${mult !== 1 ? `${mult}× ` : ""}${effect.attribute}`;
          return `${verb} ${upTo}${base ? `${base} + ` : ""}${attrPart}${stability}`;
        }
        return `${verb} ${upTo}${effect.distance || 0}${stability}`;
      }
      case "teleport":
        return `teleport ${effect.distance || 0}`;
      case "swap":
        return "swap places";
      case "abilityTest":
        return `${effect.label || "Test"} (${effect.attribute || "Strongest"})`;
      case "hide":
        return effect.mode === "auto" ? "hidden" : "hide (the Director says)";
      case "searchHidden":
        return `search for hidden creatures within ${effect.within || 10}`;
      case "resourceGain": {
        const amount = effect.amount || 0;
        if (effect.split) return "share " + amount + " Heroic Resource (up to " + effect.maxEach + " each)";
        const sign = amount >= 0 ? "+" : "";
        return `${sign}${amount} ${effect.resource || "resource"}`;
      }
      case "surgeGain": {
        if (effect.amount && typeof effect.amount === "object") return `surges equal to ${effect.amount.source === "attribute" ? effect.amount.name : effect.amount.source}`;
        const amount = effect.amount || 0;
        const sign = amount >= 0 ? "+" : "";
        return `${sign}${amount} surge${Math.abs(amount) === 1 ? "" : "s"}`;
      }
      case "freeStrike":
        return effect.text ? `free strike — ${effect.text}` : "free strike";
      case "shift": {
        const distance = effect.distance === "speed" ? "speed" : effect.distance || 0;
        if (effect.attribute) {
          const name = Array.isArray(effect.attribute) ? effect.attribute.join(" or ") : effect.attribute;
          return `shift up to ${distance ? `${distance} + ` : ""}${name}`;
        }
        return `shift up to ${distance}`;
      }
      case "cascade":
        return `cascade → ${effect.ability || "another ability"}`;
      case "note":
        return effect.text || "(note)";
      case "potency": {
        const failed = (effect.onFail || []).map(describeEffect).filter(Boolean).join(", ");
        const resisted = (effect.onResist || []).map(describeEffect).filter(Boolean).join(", ");
        const inner = [failed, resisted ? `resisted: ${resisted}` : ""].filter(Boolean).join("; ");
        return `${effect.attribute || "?"}<${effect.level || "?"} → ${inner || "(no effect)"}`;
      }
      case "spend": {
        const inner = (effect.effects || []).map(describeEffect).filter(Boolean).join(", ");
        const otherwise = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        return `Spend ${effect.allCurrent ? "all current" : effect.amount || 1} ${effect.resource === "own" ? "Heroic Resource" : effect.resource || ""}: ${inner}${effect.perSpent ? " for each one spent" : ""}${otherwise ? ` (otherwise ${otherwise})` : ""}`;
      }
      case "ifStrained": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        if (elseText) return `If strained → ${thenText || "(no effect)"} else → ${elseText}`;
        return `If strained → ${thenText || "(no effect)"}`;
      }
      case "ifPrompt": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        const question = effect.question || "Confirm?";
        const asked = effect.ask === "target" ? "Ask each target's player" : "Ask";
        if (elseText) return `${asked} "${question}" -> yes: ${thenText || "(no effect)"}; no: ${elseText}`;
        return `${asked} "${question}" -> yes: ${thenText || "(no effect)"}`;
      }
      case "ifMark": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        const label = effect.predicate || "targetJudgedBySelf";
        if (elseText) return `If ${label}: ${thenText || "(no effect)"} else: ${elseText}`;
        return `If ${label}: ${thenText || "(no effect)"}`;
      }
      case "ifDistance": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        const band = [];
        if (effect.min != null) band.push(`≥${effect.min}`);
        if (effect.max != null) band.push(`≤${effect.max}`);
        const label = `${effect.from || "self"}→${effect.to || effect.target || "target"} ${band.join(" & ") || "(any)"} sq`;
        if (elseText) return `If ${label}: ${thenText || "(no effect)"} else: ${elseText}`;
        return `If ${label}: ${thenText || "(no effect)"}`;
      }
      case "ifZone": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        const tags = (Array.isArray(effect.tags) && effect.tags.length ? effect.tags : effect.tag ? [effect.tag] : []).join(" or ") || "a zone";
        const label = `${effect.who === "self" ? "self" : "target"} ${effect.adjacent === true ? "in or next to" : "in"} ${tags}`;
        if (elseText) return `If ${label}: ${thenText || "(no effect)"} else: ${elseText}`;
        return `If ${label}: ${thenText || "(no effect)"}`;
      }
      case "ifTarget": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        const label = `${effect.who === "self" ? "self" : "target"} ${describeTargetTest(effect)}`;
        if (elseText) return `If ${label}: ${thenText || "(no effect)"} else: ${elseText}`;
        return `If ${label}: ${thenText || "(no effect)"}`;
      }
      case "ifRoll": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        const label = `the roll ${describeRollTest(effect)}`;
        if (elseText) return `If ${label}: ${thenText || "(no effect)"} else: ${elseText}`;
        return `If ${label}: ${thenText || "(no effect)"}`;
      }
      case "chooseForm":
        return "choose an animal, hybrid or true form";
      case "copyStrike":
        return "use an observed strike recorded this round";
      case "moveThenStrike":
        return "move up to " + (effect.distance === "speed" ? "speed" : effect.distance) + ", then make a melee free strike" + (effect.keyword ? " or use a " + effect.keyword + " ability" : "");
      case "move": {
        const how = effect.distance === "speed" ? "its speed" : effect.distance === "halfSpeed" ? "half its speed" : `${effect.distance || 0}`;
        return `${effect.verb || "shift"} up to ${how}${effect.bonus ? ` + ${effect.bonus}` : ""}`;
      }
      case "grantAction":
        return `grant ${effect.grant || "an action"}`;
      case "land":
        return "stops flying and falls";
      case "raiseTerrain":
        return `raises a pillar ${effect.height || 1}${effect.attribute ? ` + ${Array.isArray(effect.attribute) ? effect.attribute.join("/") : effect.attribute}` : ""} high ${effect.at === "self" ? "under the user" : effect.at === "target" ? "under each target" : "in the chosen square"}`;
      case "breakTerrain":
        return effect.area ? `destroys the ${effect.what === "wall" ? "walls" : effect.what === "floor" ? "floor" : "breakable pieces"} in the area`
          : `destroys ${effect.count === "all" ? "every" : `up to ${effect.count || 1}`} breakable ${effect.what === "floor" ? "floor square" : effect.what === "wall" ? "wall" : "piece"}${effect.count === 1 ? "" : "s"} within ${effect.within || 1}`;
      case "useAbility":
        return `${effect.who === "target" ? "target uses" : "use"} ${effect.ability || "an ability"}${effect.times > 1 ? ` ×${effect.times}` : ""}`;
      case "counter": {
        const amount = effect.amountDice || effect.amount || 1;
        if (effect.op === "set") return `${effect.name || "counter"} = ${amount}`;
        return `${effect.name || "counter"} ${effect.op === "spend" ? "-" : "+"}${amount}`;
      }
      case "ifCounter": {
        const thenText = (effect.then || []).map(describeEffect).filter(Boolean).join(", ");
        const elseText = (effect.else || []).map(describeEffect).filter(Boolean).join(", ");
        const band = [effect.min != null ? `≥${effect.min}` : "", effect.max != null ? `≤${effect.max}` : ""].filter(Boolean).join(" & ") || "(any)";
        const label = `${effect.who === "target" ? "target" : "self"} ${effect.name || "counter"} ${band}`;
        if (elseText) return `If ${label}: ${thenText || "(no effect)"} else: ${elseText}`;
        return `If ${label}: ${thenText || "(no effect)"}`;
      }
      case "buff": {
        const parts = [];
        if (effect.modifier) parts.push(effect.modifier.replace(/([A-Z])/g, " $1").toLowerCase());
        if (effect.damageBonus) parts.push(`+${effect.damageBonus} damage`);
        if (effect.potencyBonus) parts.push(`+${effect.potencyBonus} potency`);
        const rollers = { ally: " by the user's allies", selfOrAlly: " by the user and the user's allies", enemy: " by the user's enemies" }[effect.rolledBy] || "";
        const whose = effect.side === "against" ? ` on rolls against them${rollers}` : "";
        const when = effect.consume === "duration" ? "" : " (next roll)";
        return `${effect.label || "buff"}: ${parts.join(", ") || "buff"}${whose}${when}`;
      }
      case "maliceGain":
        return `gain ${effect.amountDice || effect.amount || 1} Malice`;
      case "loseStamina":
        return `lose ${effect.amountDice || effect.amount || 0} Stamina`;
      case "loseRecoveries":
        return `lose ${effect.amountDice || effect.amount || 1} Recover${(effect.amountDice || effect.amount || 1) === 1 ? "y" : "ies"}`;
      case "endCondition": {
        const which = Array.isArray(effect.condition) && effect.condition.length ? effect.condition.join(" or ") : effect.duration === "saveEnds" ? "save-ends effect" : "condition";
        const count = effect.pick === "all" ? "every" : effect.count > 1 ? `up to ${effect.count}` : "one";
        return `end ${count} ${which}`;
      }
      case "applyMark":
        return `apply ${effect.markType || "mark"}`;
      case "endMark":
        return `end ${effect.markType || "mark"}`;
      case "catchFall":
        return "prevent or return this fall's damage to the falling ally and catcher";
      case "answerStrike":
        return ({ redirect: "redirect the original strike", half: "halve the original damage", bane: "give the original strike a bane" })[effect.mode];
      case "halveTriggeringDamage":
        return "halve the triggering damage";
      case "reduceTriggeringDamage":
        return "reduce the triggering damage";
      case "moveArea":
        return `move ${effect.ability || "the area"}${effect.distance ? ` up to ${effect.distance}` : ""}`;
      case "potencyReduce":
        return `the potency of that damage is ${effect.amount || 1} lower for the target`;
      case "floatingText":
        return `floating text: ${effect.text || "message"}`;
      case "askNumber":
        return `asks: ${effect.question || "how many?"}`;
      case "choose":
        return `choose one: ${(effect.options || []).map((option) => option.label).join(" / ")}`;
      case "summon":
        return `summons ${effect.count > 1 ? `${effect.count} ` : ""}${effect.name || "a creature"}`;
      case "dismissSummons":
        return `${effect.name || "what was summoned"} leaves the map`;
      case "banish":
        return "banished from the map";
      case "negateTriggering":
        return "the triggering ability does nothing to you";
      case "reroll":
        return `the roll is rerolled (${effect.keep === "lower" ? "keep the lower" : effect.keep === "higher" ? "keep the higher" : "the new result stands"})`;
      case "kill":
        return effect.ifStaminaAtMost != null ? `the target dies if it has ${effect.ifStaminaAtMost === "winded" ? "its winded value" : effect.ifStaminaAtMost} Stamina or less` : "the target dies";
      case "restoreFallen":
        return "restore selected fallen creatures to the map";
      case "linkPortals":
        return "open two linked portals within " + effect.within + " squares";
      case "setStamina":
        return `Stamina becomes ${effect.to === "winded" ? "its winded value" : effect.to}`;
      case "staminaFloor":
        return `can't be reduced below ${effect.amount || 1} Stamina`;
      case "protect":
        return `takes ${effect.share === "half" ? "half the" : effect.share === "all" || !effect.share ? "the" : `${effect.share} of the`} damage for the target`;
      case "transferCondition":
        return "a condition moves to the target";
      case "grantAbility":
        return `the target can use ${effect.ability || effect.text || `${effect.which || "an"} ability`} now${effect.free ? " at no cost" : ""}`;
      case "extraAction":
        return `${effect.amount > 1 ? effect.amount : "an"} extra ${effect.action || "main"} action${effect.turn === "next" ? " next turn" : ""}`;
      case "tellDirector":
        return `the Director is told: ${effect.text || ""}`;
      case "startTurn":
        return `start ${effect.target || "self"} turn`;
      case "aura": {
        if (effect.enabled === false) return "turn off aura";
        const radius = effect.radius || 1;
        const triggers = Array.isArray(effect.triggers) && effect.triggers.length
          ? ` (${effect.triggers.map((trigger) => trigger.event || "trigger").join(", ")})`
          : "";
        return `aura ${radius}${triggers}`;
      }
      case "other":
        return effect.text || "(other)";
      default:
        return effect.kind ? `(${effect.kind})` : "";
    }
  }

  // Describe an effect WITH character context. Resolves attribute bonuses and
  // potency thresholds to integers. Used by the runner's tier preview and the
  // inspector when a hero is supplied.
  function describeEffectResolved(effect, ctx) {
    if (!effect || typeof effect !== "object") return "";
    if (!ctx) return describeEffect(effect);
    switch (effect.kind) {
      case "damage": {
        const total = resolveDamageAmount(effect, ctx);
        const type = Array.isArray(effect.damageTypeOptions) && effect.damageTypeOptions.length > 1
          ? ` [choose ${effect.damageTypeOptions.join(" / ")}]`
          : effect.damageType && effect.damageType !== "untyped" ? ` ${effect.damageType}` : "";
        const immunity = effect.ignoreImmunity === true
          ? " (ignores immunity)"
          : Number(effect.ignoreImmunity) > 0 ? ` (ignores ${effect.ignoreImmunity} immunity)` : "";
        return `${total}${type} damage${describeTriggerValue(effect.amountFrom)}${immunity}`;
      }
      case "potency": {
        // A monster's written number (M<2) wins over the level worked out from the user's stats.
        const threshold = Number.isFinite(Number(effect.threshold)) && effect.threshold !== "" && effect.threshold !== null
          ? Number(effect.threshold)
          : resolvePotencyThreshold(effect.level, ctx);
        const failed = (effect.onFail || []).map((eff) => describeEffectResolved(eff, ctx)).filter(Boolean).join(", ");
        const resisted = (effect.onResist || []).map((eff) => describeEffectResolved(eff, ctx)).filter(Boolean).join(", ");
        const inner = [failed, resisted ? `resisted: ${resisted}` : ""].filter(Boolean).join("; ");
        const tag = threshold !== null ? `${effect.attribute || "?"}<${threshold}` : `${effect.attribute || "?"}<${effect.level || "?"}`;
        return `${tag} → ${inner || "(no effect)"}`;
      }
      case "spend": {
        const inner = (effect.effects || []).map((eff) => describeEffectResolved(eff, ctx)).filter(Boolean).join(", ");
        return `Spend ${effect.allCurrent ? "all current" : effect.amount || 1} ${effect.resource === "own" ? "Heroic Resource" : effect.resource || ""}: ${inner}`;
      }
      case "amendForcedMovement": {
        if (!effect.attribute) return describeEffect(effect);
        return `add ${resolveForcedMovementDistance(effect, ctx)} to the forced move`;
      }
      case "forcedMovement": {
        if (!effect.attribute) return describeEffect(effect);
        const verb = effect.verb || "push";
        const upTo = effect.upTo ? "up to " : "";
        const total = resolveForcedMovementDistance(effect, ctx);
        return `${verb} ${upTo}${total}`;
      }
      // Everything else has no character-dependent fields — fall back to the raw form.
      default:
        return describeEffect(effect);
    }
  }

  function actionNumberSource(ref, { stats, level, currentResource, strongest, victories, ability, roll, trigger } = {}) {
    switch (ref.source) {
      case "level": return { source: "level", raw: level };
      case "currentResource": return { source: "current Heroic Resource", raw: currentResource };
      case "attribute": {
        if (ref.name.toLowerCase() !== "strongest") return { source: ref.name, raw: stats?.[ref.name.toLowerCase()] ?? stats?.[ref.name] };
        const scores = ["Might", "Agility", "Reason", "Intuition", "Presence"]
          .map(name => stats?.[name.toLowerCase()] ?? stats?.[name]).filter(v => v != null && v !== "" && Number.isFinite(Number(v)));
        return { source: "highest characteristic", raw: strongest?.bonus ?? (scores.length ? Math.max(...scores) : null) };
      }
      case "victories": return { source: "Victories", raw: victories };
      case "abilityRange": {
        const range = String(ability?.range || ability?.fields?.range || "");
        return { source: ref.name + " range", raw: range.match(/\branged\s+(\d+)\b/i)?.[1] ?? range.match(/^\s*(\d+)\s*$/)?.[1] };
      }
      case "rollTotal": return { source: "last roll total", raw: roll?.total };
      case "rollTier": return { source: "last roll tier", raw: roll?.tier?.match(/^tier([123])$/)?.[1] };
      case "triggerAmount": return { source: "triggering amount", raw: trigger?.amount };
      default: return { source: "unknown value", raw: null };
    }
  }

  function adjustActionNumber(ref, number) {
    return Math.max(0, ref.min ?? 0, Math.min(ref.max ?? Infinity, number * (ref.multiply ?? 1) + (ref.add ?? 0)));
  }

  // What a target predicate is shown as in a prompt. Only the names that are not words themselves are reworded
  // ("creatureOrObject"); "creature", "enemy", "ally", "object" and "self" are shown exactly as before.
  const TARGET_PREDICATE_WORDS = {
    creatureOrObject: ["creature or object", "creatures or objects"],
    selfOrAlly: ["ally (or yourself)", "allies (or yourself)"],
    selfAndAlly: ["ally (and yourself)", "allies (and yourself)"],
  };

  function hasTargetPredicateWords(predicate) {
    return Object.prototype.hasOwnProperty.call(TARGET_PREDICATE_WORDS, String(predicate ?? ""));
  }

  function targetPredicateWords(predicate, count = 1) {
    if (!hasTargetPredicateWords(predicate)) return String(predicate ?? "");
    const words = TARGET_PREDICATE_WORDS[predicate];
    return Number(count) > 1 ? words[1] : words[0];
  }

  global.AbilityAutomationPrimitives = {
    actionNumberSource,
    adjustActionNumber,
    hasTargetPredicateWords,
    targetPredicateWords,
    BLOCK_TYPES,
    EFFECT_KINDS,
    ONGOING_EFFECT_KINDS,
    buffRider,
    MOMENTS,
    MOMENT_ALIASES,
    normalizeMoment,
    AREA_HOOKS,
    AREA_HOOK_ALIASES,
    normalizeAreaHook,
    LIMIT_SCOPES,
    LIMIT_SCOPE_ALIASES,
    normalizeLimitScope,
    TRIGGER_VALUE_SOURCES,
    ATTRIBUTES,
    ATTRIBUTE_SHORT,
    POTENCY_LEVELS,
    DAMAGE_TYPES,
    CONDITIONS,
    NUMERIC_CONDITIONS,
    DURATIONS,
    FORCED_MOVEMENT_VERBS,
    TARGET_PREDICATES,
    TARGET_MODES,
    AREA_SHAPES,
    DISTANCE_FORMS,
    SPEND_TIMINGS,
    TIER_KEYS,
    TIER_RANGES,
    LEGACY_TIER_KEYS,
    normalizeAttribute,
    normalizeAttributeOrList,
    normalizeDamageType,
    normalizeDamageTypeOptions,
    normalizeCondition,
    normalizeDuration,
    normalizePotencyLevel,
    normalizeForcedMovementVerb,
    normalizeTargetPredicate,
    normalizeTierKey,
    tierLabel,
    tierFromTotal,
    shiftTierKey,
    describeEffect,
    describeEffectResolved,
    describeTargetTest,
    describeRollTest,
    describeTriggerValue,
    resolveDamageAmount,
    resolveForcedMovementDistance,
    resolvePotencyThreshold,
    KEYWORDS,
    normalizeKeyword,
    normalizeKeywordList,
    keywordsMatch,
  };
})(window);
