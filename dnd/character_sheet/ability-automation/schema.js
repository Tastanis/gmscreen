// Ability Automation — v3 Schema.
//
// JSON shape (saved on action.automation):
//   {
//     schema: "ability-automation/v3",
//     version: 3,
//     warnings: [string, ...],
//     cards: [
//       { type: "target",     id, name, mode, predicate, count, optional, distance, range, ... },
//       { type: "powerRoll",  id, attribute, bonus, target, tiers: { tier1, tier2, tier3 } },
//       { type: "effect",     id, target, effects: [Effect, ...] },
//       { type: "trigger",    id, condition, match, target, effects: [Effect, ...] },
//       { type: "persistent", id, cost, resource, effects: [Effect, ...] },
//       { type: "branch",     id, condition, then: [Block, ...], else: [Block, ...] },
//       { type: "choice",     id, prompt, options: [{ id, label, keywords, cards }] }
//     ]
//   }
//
// `cards` (the top-level array) is the runtime execution order. Block types are
// orthogonal — multiple targets, multiple effects, etc. are all allowed.
//
// Effect kinds: damage, heal, temporaryStamina, condition, forcedMovement,
// teleport, swap, resourceGain, surgeGain, freeStrike, cascade, note, potency,
// spend, floatingText, startTurn, other. Damage effects use either one
// `damageType` or a `damageTypeOptions` array when resolution requires a choice.
//
// Lenient by design: unknown fields are kept under `_extra` so the inspector can
// surface them; missing fields default; warnings are collected but never block save.

(function (global) {
  "use strict";

  const SCHEMA_ID = "ability-automation/v3";
  const SCHEMA_VERSION = 3;

  const P = global.AbilityAutomationPrimitives;
  if (!P) {
    console.error("AbilityAutomationPrimitives must load before schema.js");
    return;
  }

  function createId(prefix = "id") {
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }

  function asInt(value, fallback = 0) {
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function asNonNegInt(value, fallback = 0) {
    return Math.max(0, asInt(value, fallback));
  }

  function asPosInt(value, fallback = 1) {
    return Math.max(1, asInt(value, fallback));
  }

  function asTrimmedString(value) {
    return value === undefined || value === null ? "" : String(value).trim();
  }

  function pickKnown(value, list, fallback) {
    return list.includes(value) ? value : fallback;
  }

  function asBool(value) {
    return Boolean(value);
  }

  function normalizeIgnoredResistance(value, warnings, path) {
    if (value === undefined || value === null || value === false || value === "") return undefined;
    if (value === true || String(value).trim().toLowerCase() === "all") return true;
    const numeric = Number(value);
    if (Number.isInteger(numeric) && numeric >= 0) {
      return numeric > 0 ? numeric : undefined;
    }
    warnings.push(`${path}: use true/"all" to ignore all, or a non-negative integer.`);
    return undefined;
  }

  function isExtraObject(value) {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
  }

  function mergeLegacyExtraChain(target, value) {
    if (!isExtraObject(value)) return;
    const layers = [];
    const seen = new Set();
    let current = value;
    while (isExtraObject(current) && !seen.has(current)) {
      seen.add(current);
      layers.push(current);
      current = current._extra;
    }
    // Merge deepest-first so the value closest to the real schema node wins
    // when malformed legacy layers repeat the same unknown key.
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      for (const key of Object.keys(layers[index])) {
        if (key !== "_extra") target[key] = layers[index][key];
      }
    }
  }

  function pickExtras(input, knownKeys) {
    if (!input || typeof input !== "object") return null;
    const extras = {};
    mergeLegacyExtraChain(extras, input._extra);
    // Some older editors left an exact copy of the routing field under
    // _extra. A different value is still an authoring warning.
    if (knownKeys.has("kind") && typeof input.target === "string" && extras.target === input.target) delete extras.target;
    for (const key of Object.keys(input)) {
      // `target` is a universal effect-routing field attached after the
      // kind-specific normalizer runs. `_extra` is reserved metadata, never an
      // unknown field; malformed legacy `_extra._extra...` chains are flattened
      // above before direct unknown fields are merged.
      const universalEffectTarget = key === "target" && knownKeys.has("kind");
      if (key !== "_extra" && !universalEffectTarget && !knownKeys.has(key)) {
        extras[key] = input[key];
      }
    }
    return Object.keys(extras).length ? extras : null;
  }

  function normalizeTextList(value) {
    if (Array.isArray(value)) {
      return value
        .map(asTrimmedString)
        .filter(Boolean);
    }
    const text = asTrimmedString(value);
    if (!text) return [];
    return text.split(/[,;]+/).map((entry) => entry.trim()).filter(Boolean);
  }

  function normalizeHiddenEffectRider(input, warnings, path) {
    if (!input || typeof input !== "object") return null;
    const rawType = asTrimmedString(input.type);
    if (rawType === "resourceLimit") {
      const resource = asTrimmedString(input.resource);
      if (!resource) warnings.push(path + ": a resourceLimit needs a resource name.");
      return { type: "resourceLimit", resource };
    }
    const type = rawType.toLowerCase() === "rollmodifier" ? "rollModifier" : rawType.toLowerCase() === "rollbuff" ? "rollBuff" : rawType;
    if (type !== "rollModifier" && type !== "rollBuff") {
      warnings.push(`${path}: hiddenEffect rider type "${type || "(blank)"}" is not supported yet.`);
      return JSON.parse(JSON.stringify(input));
    }
    const rawModifier = asTrimmedString(input.modifier).toLowerCase();
    const modifierMap = {
      edge: "edge",
      bane: "bane",
      doubleedge: "doubleEdge",
      "double-edge": "doubleEdge",
      doubleEdge: "doubleEdge",
      doublebane: "doubleBane",
      "double-bane": "doubleBane",
      doubleBane: "doubleBane",
    };
    const modifier = modifierMap[rawModifier] || "";
    // A rollBuff (the buff effect) may carry only +damage or +potency.
    if (!modifier && (type === "rollModifier" || rawModifier)) {
      warnings.push(`${path}: rollModifier rider needs modifier edge, bane, doubleEdge, or doubleBane.`);
    }
    const appliesToInput = input.appliesTo && typeof input.appliesTo === "object" ? input.appliesTo : {};
    const appliesTo = {};
    const rollEvent = asTrimmedString(appliesToInput.rollEvent);
    if (rollEvent) {
      appliesTo.rollEvent = pickKnown(rollEvent, ["powerRoll", "abilityTest", "abilityRoll"], rollEvent);
    }
    const actionKind = asTrimmedString(appliesToInput.actionKind);
    if (actionKind) appliesTo.actionKind = actionKind;
    if (appliesToInput.attribute) appliesTo.attribute = P.normalizeAttribute(appliesToInput.attribute);
    if (appliesToInput.exceptSkill) appliesTo.exceptSkill = asTrimmedString(appliesToInput.exceptSkill);
    const keywordsAny = normalizeTextList(appliesToInput.keywordsAny);
    if (keywordsAny.length) appliesTo.keywordsAny = keywordsAny;
    const keywordsAll = normalizeTextList(appliesToInput.keywordsAll);
    if (keywordsAll.length) appliesTo.keywordsAll = keywordsAll;
    const target = asTrimmedString(appliesToInput.target);
    if (target) appliesTo.target = target;
    const consume = asTrimmedString(input.consume) || "manual";
    const rider = type === "rollBuff" ? { type } : { type: "rollModifier", modifier: modifier || rawModifier || "edge" };
    if (type === "rollBuff") {
      if (modifier) rider.modifier = modifier;
      const damageBonus = asInt(input.damageBonus, 0);
      if (damageBonus) rider.damageBonus = damageBonus;
      const potencyBonus = asInt(input.potencyBonus, 0);
      if (potencyBonus) rider.potencyBonus = potencyBonus;
      // "The next ability roll automatically obtains a tier 3 outcome": the roll's tier is at least this.
      const tier = asInt(input.tier, 0);
      if (tier >= 1 && tier <= 3) rider.tier = tier;
      // "Can't be better than tier 2"; "roll three dice and keep the best (or worst) two".
      const tierCap = asInt(input.tierCap, 0);
      if (tierCap >= 1 && tierCap <= 3) rider.tierCap = tierCap;
      // "The outcome is one tier higher" (or lower).
      const tierShift = asInt(input.tierShift, 0);
      if (tierShift && Math.abs(tierShift) <= 2) rider.tierShift = tierShift;
      const dice = asTrimmedString(input.dice).toLowerCase();
      if (dice === "keephigh" || dice === "keeplow") rider.dice = dice === "keephigh" ? "keepHigh" : "keepLow";
    }
    if (asTrimmedString(input.side).toLowerCase() === "against") rider.side = "against";
    const riderRolledBy = rider.side === "against" ? normalizeRolledBy(input.rolledBy) : "";
    if (riderRolledBy) rider.rolledBy = riderRolledBy;
    if (Object.keys(appliesTo).length) rider.appliesTo = appliesTo;
    rider.consume = pickKnown(consume, ["manual", "nextMatchingRoll"], consume);
    return rider;
  }

  function normalizeConditionRiders(input, warnings, path) {
    if (input === undefined || input === null) return [];
    if (!Array.isArray(input)) {
      warnings.push(`${path}: must be an array.`);
      return [];
    }
    const ids = new Set();
    return input.map((raw, index) => {
      const itemPath = `${path}[${index}]`;
      if (!raw || typeof raw !== "object") {
        warnings.push(`${itemPath}: rider must be an object.`);
        return null;
      }
      const when = ["actionUsed","move"].includes(raw.when) ? raw.when
        : pickKnown(P.normalizeMoment(raw.when), ["turnStart", "turnEnd", "roundStart", "roundEnd"], "");
      if (!when) {
        warnings.push(`${itemPath}.when: use turnStart, turnEnd, roundStart, roundEnd, move or actionUsed.`);
        return null;
      }
      const target = pickKnown(raw.target, ["bearer", "source"], "bearer");
      const effects = normalizeEffectList(raw.effects || [], warnings, `${itemPath}.effects`)
        .filter((effect, effectIndex) => {
          if (!P.ONGOING_EFFECT_KINDS.includes(effect.kind)) {
            warnings.push(`${itemPath}.effects[${effectIndex}]: effect kind "${effect.kind}" is not supported in a condition rider.`);
            return false;
          }
          if (effect.damageTypeOptions?.length) {
            warnings.push(`${itemPath}.effects[${effectIndex}]: condition riders cannot open a damage-type picker; use one damageType.`);
            return false;
          }
          // A characteristic is allowed: it is the applier's, worked out once, when the condition is applied.
          if (effect.recoveries || effect.amountFrom) {
            warnings.push(`${itemPath}.effects[${effectIndex}]: condition riders support flat/dice amounts and a characteristic, not recoveries or captured values.`);
            return false;
          }
          return true;
        });
      if (!effects.length) {
        warnings.push(`${itemPath}: needs at least one supported persistent rider effect.`);
        return null;
      }
      let id = asTrimmedString(raw.id)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      if (!id) id = `rider-${index + 1}`;
      if (ids.has(id)) {
        warnings.push(`${itemPath}.id: duplicate rider id "${id}" removed.`);
        return null;
      }
      ids.add(id);
      const rider = { id, when, target, effects };
      if (when === "move" && raw.includeForced === true) rider.includeForced = true;
      if (when === "actionUsed") {
        const actionId = asTrimmedString(raw.actionId);
        const actionKind = pickKnown(raw.actionKind, ["main","maneuver","move","triggered","free","villain"], "");
        if ((!actionId && !actionKind) || (raw.actionKind && !actionKind)) {
          warnings.push(itemPath + ": an actionUsed rider needs an actionId or supported actionKind.");
          return null;
        }
        if (actionId) rider.actionId = actionId;
        if (actionKind) rider.actionKind = actionKind;
        const modifier = pickKnown(raw.modifier, ["edge","bane","doubleEdge","doubleBane"], "");
        if (modifier) rider.modifier = modifier;
      }
      const objectWhen = pickKnown(P.normalizeMoment(raw.objectWhen), ["roundStart", "roundEnd"], "");
      if (objectWhen) rider.objectWhen = objectWhen;
      else if (raw.objectWhen) warnings.push(itemPath + ".objectWhen needs roundStart or roundEnd.");
      // Whose turn `when` means: the creature that has the condition (the default), or the one that applied it
      // ("the target takes damage at the end of each of YOUR turns").
      const whose = asTrimmedString(raw.whose).toLowerCase();
      if (whose === "source") rider.whose = "source";
      else if (whose && whose !== "bearer") warnings.push(`${itemPath}.whose: use "bearer" or "source"; using bearer.`);
      const label = asTrimmedString(raw.label);
      if (label) rider.label = label;
      // Optional: the bearer must be in (or next to) a terrain zone for the rider to act. Tested
      // each time the rider comes up, so leaving the zone stops it and returning restarts it.
      if (raw.zone != null && raw.zone !== false) {
        const zoneInput = typeof raw.zone === "string" ? { tag: raw.zone } : raw.zone;
        const zoneTags = normalizeZoneTags(zoneInput);
        if (zoneTags.length) rider.zone = zoneInput.adjacent === true ? { tags: zoneTags, adjacent: true } : { tags: zoneTags };
        else warnings.push(`${itemPath}.zone: needs a tag, for example { "tag": "blood" }.`);
      }
      return rider;
    }).filter(Boolean);
  }

  // ---------- effects ----------

  function normalizeEffectList(input, warnings, path) {
    if (!Array.isArray(input)) return [];
    return input
      .map((effect, index) => {
        const normalized = normalizeEffect(effect, warnings, `${path}[${index}]`);
        return normalized ? attachEffectTarget(effect, normalized) : null;
      })
      .filter(Boolean);
  }

  function normalizeTargetRef(value) {
    if (Array.isArray(value)) {
      return value.map((item) => asTrimmedString(item)).filter(Boolean);
    }
    return asTrimmedString(value);
  }

  function attachEffectTarget(input, effect) {
    // Potency historically used numeric `target` for the literal
    // characteristic threshold (M<2, A<1, ...). Keep string/array targets as
    // normal effect-routing references, but do not turn a numeric potency
    // threshold into a target-group name such as "2".
    if (effect?.kind === "potency" && Number.isFinite(Number(input?.target))) {
      return effect;
    }
    const target = normalizeTargetRef(input?.target);
    if (Array.isArray(target) ? target.length : target) {
      effect.target = target;
    }
    return effect;
  }

  // Counting creatures: who counts (predicate relative to the user, keyword = kind of creature), where (within N
  // squares of the user or of each target; or among the ability's targets), what state (condition, Stamina), and
  // whether the user / the centre count. Used by amountFrom { source: "count" } and the ifTarget `nearby` check.
  function normalizeCountSpec(input) {
    const spec = {
      predicate: pickKnownLoose(input.predicate, ["ally", "enemy", "creature"], "creature"),
      within: asNonNegInt(input.within, 1),
      around: pickKnownLoose(input.around, ["self", "target"], "target"),
    };
    if (pickKnownLoose(input.in, ["area", "targets"], "area") === "targets") spec.in = "targets";
    const keyword = normalizeWordList(input.keyword);
    if (keyword.length) spec.keyword = keyword;
    const condition = normalizeWordList(input.condition);
    if (condition.length) spec.condition = condition;
    if (input.stamina !== undefined && input.stamina !== null && input.stamina !== "") spec.stamina = pickKnownLoose(input.stamina, ["winded", "notWinded", "full", "belowFull", "dying"], "winded");
    if (input.includeSelf === true) spec.includeSelf = true;
    if (input.max !== undefined && input.max !== null && input.max !== "") spec.max = asNonNegInt(input.max, 0);
    return spec;
  }

  // `amountFrom` lets a damage/heal amount scale off the captured trigger value
  // (e.g. "the enemy takes half the triggering damage"). The raw captured number
  // is multiplied by `multiplier` and `fraction`, then rounded (default down, the
  // Draw Steel convention). The resulting value is ADDED on top of the effect's
  // own `amount` / `attribute` / `amountDice`, so authors can express "amount + M"
  // or "half the triggering damage + 1d6" purely from existing fields.
  function normalizeAmountFrom(input, warnings, path) {
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: amountFrom must be an object.`);
      return null;
    }
    let rawSource = asTrimmedString(input.source) || "triggeringDamage";
    // The squares of the move that set the trigger off: the same field as forced movement's distance.
    if (rawSource === "triggeringMovement" || rawSource === "movedDistance") rawSource = "triggeringForcedMovement";
    // (The squares the user moved with this ability's own move are "movedSquares".)
    const sourceValid = P.TRIGGER_VALUE_SOURCES.includes(rawSource);
    if (!sourceValid) {
      warnings.push(`${path}.source: "${input.source}" not in ${P.TRIGGER_VALUE_SOURCES.join("/")}. Using triggeringDamage.`);
    }
    const amountFrom = { source: sourceValid ? rawSource : "triggeringDamage" };
    if (input.fraction !== undefined && input.fraction !== null && input.fraction !== "") {
      const fraction = Number(input.fraction);
      if (Number.isFinite(fraction) && fraction > 0) amountFrom.fraction = fraction;
      else warnings.push(`${path}.fraction: must be a positive number.`);
    }
    if (input.multiplier !== undefined && input.multiplier !== null && input.multiplier !== "") {
      const multiplier = Number(input.multiplier);
      if (Number.isFinite(multiplier) && multiplier > 0) amountFrom.multiplier = multiplier;
      else warnings.push(`${path}.multiplier: must be a positive number.`);
    }
    const rounding = asTrimmedString(input.rounding).toLowerCase();
    if (rounding) {
      if (rounding === "up" || rounding === "down") amountFrom.rounding = rounding;
      else warnings.push(`${path}.rounding: "${input.rounding}" must be "up" or "down".`);
    }
    if (amountFrom.source === "count") Object.assign(amountFrom, normalizeCountSpec(input));
    return amountFrom;
  }

  function normalizeEffect(input, warnings, path) {
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: effect must be an object.`);
      return null;
    }
    const kind = String(input.kind || "").trim();
    if (!P.EFFECT_KINDS.includes(kind)) {
      warnings.push(`${path}: unknown effect kind "${kind}". Treating as note.`);
      return { kind: "note", text: kind ? `(unknown kind: ${kind})` : "(empty effect)", _extra: input };
    }
    switch (kind) {
      case "damage": {
        const known = new Set(["kind", "amount", "amountDice", "markBonusDice", "markPredicate", "attribute", "multiplier", "damageType", "damageTypeOptions", "raw", "amountFrom", "ignoreImmunity", "perSquare", "onZero"]);
        const attribute = input.attribute !== undefined && input.attribute !== null
          ? (P.normalizeAttributeOrList ? P.normalizeAttributeOrList(input.attribute) : P.normalizeAttribute(input.attribute))
          : "";
        const rawDamageTypeOptions = input.damageTypeOptions;
        const damageTypeOptions = P.normalizeDamageTypeOptions
          ? P.normalizeDamageTypeOptions(rawDamageTypeOptions)
          : [];
        if (rawDamageTypeOptions !== undefined && !Array.isArray(rawDamageTypeOptions)) {
          warnings.push(`${path}.damageTypeOptions: must be an array of registered damage types.`);
        } else if (Array.isArray(rawDamageTypeOptions)) {
          const rawNonBlankCount = rawDamageTypeOptions.filter((value) => asTrimmedString(value)).length;
          if (damageTypeOptions.length !== rawNonBlankCount) {
            warnings.push(`${path}.damageTypeOptions: removed blank, duplicate, or unsupported damage types.`);
          }
          if (damageTypeOptions.length < 2) {
            warnings.push(`${path}.damageTypeOptions: needs at least two valid damage types; use damageType for a single type.`);
          }
        }
        const normalizedDamageType = P.normalizeDamageType(input.damageType || "untyped");
        const effect = {
          kind: "damage",
          amount: asInt(input.amount, 0),
          amountDice: asTrimmedString(input.amountDice),
          markBonusDice: asTrimmedString(input.markBonusDice),
          markPredicate: asTrimmedString(input.markPredicate),
          attribute,
          damageType: damageTypeOptions.length === 1 ? damageTypeOptions[0] : normalizedDamageType,
        };
        if (damageTypeOptions.length > 1) {
          effect.damageTypeOptions = damageTypeOptions;
          delete effect.damageType;
          if (input.damageType !== undefined && input.damageType !== null && asTrimmedString(input.damageType)) {
            warnings.push(`${path}.damageType: ignored because damageTypeOptions contains multiple valid types.`);
          }
        }
        // Optional attribute multiplier: total = amount + (attribute bonus × multiplier).
        // e.g. "holy damage equal to twice your Presence score" → attribute:"P", multiplier:2.
        // Only meaningful when an attribute is set; mirrors forcedMovement.
        if (attribute) {
          const mult = asInt(input.multiplier, 1);
          if (mult !== 1) effect.multiplier = mult;
        }
        // `raw` marks damage that ignores feature modifiers (e.g. a Talent's
        // self-inflicted strained backlash should not be boosted by the same
        // augmentation that buffs the attack). Preserved only when truthy.
        if (input.raw) effect.raw = true;
        // In an area's effects: the damage is for each square of the area the creature stands in (Wall of Fire).
        if (input.perSquare === true) effect.perSquare = true;
        if (Array.isArray(input.onZero)) effect.onZero = normalizeEffectList(input.onZero, warnings, path + ".onZero");
        const ignoreImmunity = normalizeIgnoredResistance(input.ignoreImmunity, warnings, `${path}.ignoreImmunity`);
        if (ignoreImmunity !== undefined) effect.ignoreImmunity = ignoreImmunity;
        if (input.amountFrom !== undefined && input.amountFrom !== null) {
          const amountFrom = normalizeAmountFrom(input.amountFrom, warnings, `${path}.amountFrom`);
          if (amountFrom) effect.amountFrom = amountFrom;
        }
        // "Level" is the user's level, added like a characteristic.
        const attrValid = !attribute
          || (Array.isArray(attribute) ? attribute.every((a) => P.ATTRIBUTES.includes(a) || a === "Level") : P.ATTRIBUTES.includes(attribute) || attribute === "Level");
        if (!attrValid) {
          warnings.push(`${path}: damage attribute "${JSON.stringify(input.attribute)}" not in registry.`);
        }
        if (effect.damageType && !P.DAMAGE_TYPES.includes(effect.damageType)) {
          warnings.push(`${path}: damage type "${input.damageType}" not in registry.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "heal": {
        const known = new Set(["kind", "amount", "recoveries", "recoverySource", "attribute", "multiplier", "amountFrom", "excessToTemp"]);
        const recoveries = asNonNegInt(input.recoveries, 0);
        const recoverySourceRaw = asTrimmedString(input.recoverySource || "");
        const recoverySource = ["self", "source", "caster"].includes(recoverySourceRaw.toLowerCase())
          ? "self"
          : "target";
        const amount = asNonNegInt(input.amount, 0);
        const attribute = input.attribute !== undefined && input.attribute !== null && input.attribute !== ""
          ? (P.normalizeAttributeOrList ? P.normalizeAttributeOrList(input.attribute) : P.normalizeAttribute(input.attribute))
          : "";
        const amountFrom = (input.amountFrom !== undefined && input.amountFrom !== null)
          ? normalizeAmountFrom(input.amountFrom, warnings, `${path}.amountFrom`)
          : null;
        if (!recoveries && !amount && !attribute && !amountFrom) {
          warnings.push(`${path}: heal has no amount, recoveries, attribute, or amountFrom; runtime will skip.`);
        }
        const effect = { kind: "heal" };
        if (input.excessToTemp === true) effect.excessToTemp = true;
        if (recoveries) effect.recoveries = recoveries;
        if (recoveries && recoverySource !== "target") effect.recoverySource = recoverySource;
        if (amount) effect.amount = amount;
        if (attribute) effect.attribute = attribute;
        if (attribute && asInt(input.multiplier, 1) > 1) effect.multiplier = asInt(input.multiplier, 1);
        if (amountFrom) effect.amountFrom = amountFrom;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "temporaryStamina": {
        const known = new Set(["kind", "amount", "attribute", "multiplier", "amountFrom"]);
        const attribute = input.attribute !== undefined && input.attribute !== null && input.attribute !== ""
          ? (P.normalizeAttributeOrList ? P.normalizeAttributeOrList(input.attribute) : P.normalizeAttribute(input.attribute))
          : "";
        const amountFrom = (input.amountFrom !== undefined && input.amountFrom !== null)
          ? normalizeAmountFrom(input.amountFrom, warnings, `${path}.amountFrom`)
          : null;
        const effect = { kind: "temporaryStamina", amount: asNonNegInt(input.amount, 0) };
        if (attribute) effect.attribute = attribute;
        // "Three times your Presence score".
        if (attribute && asInt(input.multiplier, 1) > 1) effect.multiplier = asInt(input.multiplier, 1);
        if (amountFrom) effect.amountFrom = amountFrom;
        if (!effect.amount && !attribute && !amountFrom) warnings.push(`${path}: temporary stamina has no amount.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "floatingText": {
        const known = new Set(["kind", "text", "audience", "tone", "durationMs"]);
        const audienceRaw = asTrimmedString(input.audience || "all").toLowerCase();
        const toneRaw = asTrimmedString(input.tone || "danger").toLowerCase();
        const effect = {
          kind: "floatingText",
          text: asTrimmedString(input.text),
          audience: pickKnown(audienceRaw, ["all", "self"], "all"),
          tone: pickKnown(toneRaw, ["danger", "gold", "ally", "neutral"], "danger"),
        };
        if (!effect.text) {
          warnings.push(`${path}.text: floatingText needs display text.`);
        }
        if (input.durationMs !== undefined && input.durationMs !== null && input.durationMs !== "") {
          effect.durationMs = asPosInt(input.durationMs, 2100);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      // Acting out of turn: another creature uses an ability now; an extra action; the Director is told what one of
      // their creatures is to do.
      // Stamina and death rules.
      case "kill": {
        const effect = { kind: "kill" };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (input.ifStaminaAtMost != null && input.ifStaminaAtMost !== "") {
          effect.ifStaminaAtMost = asTrimmedString(input.ifStaminaAtMost).toLowerCase() === "winded" ? "winded" : asNonNegInt(input.ifStaminaAtMost, 0);
        }
        return effect;
      }
      case "linkPortals": {
        const within = asInt(input.within, 0);
        if (within < 1) warnings.push(path + ": linkPortals needs a positive range.");
        return { kind: "linkPortals", within: Math.max(1, within), extendAtTurnStart: input.extendAtTurnStart === true };
      }
      case "restoreFallen": {
        const eligible = (Array.isArray(input.eligible) ? input.eligible : []).map(spec => ({
          id: asTrimmedString(spec?.id), max: asPosInt(spec?.max, 1),
        })).filter(spec => spec.id);
        if (!eligible.length) warnings.push(path + ": restoreFallen needs eligible monster IDs.");
        return { kind: "restoreFallen", eligible, prompt: asTrimmedString(input.prompt), destination: asTrimmedString(input.destination) };
      }
      case "setStamina": {
        const raw = asTrimmedString(input.to).toLowerCase();
        const effect = { kind: "setStamina", to: raw === "winded" ? "winded" : asNonNegInt(input.to, 0) };
        if (input.revive === true && Number.isInteger(effect.to) && effect.to > 0) effect.revive = true;
        if (asInt(input.lowerMultiple, 0) > 0) effect.lowerMultiple = asInt(input.lowerMultiple, 0);
        if (Array.isArray(input.then)) effect.then = normalizeEffectList(input.then, warnings, path + ".then");
        if (input.target) effect.target = normalizeTargetRef(input.target);
        return effect;
      }
      case "staminaFloor": {
        const effect = { kind: "staminaFloor", amount: Math.max(1, asNonNegInt(input.amount, 1)), duration: asTrimmedString(input.duration) || "endOfTurn" };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (input.turnOf) effect.turnOf = asTrimmedString(input.turnOf);
        if (input.label) effect.label = asTrimmedString(input.label);
        return effect;
      }
      case "protect": {
        const raw = asTrimmedString(input.share).toLowerCase();
        const effect = { kind: "protect", share: raw === "half" ? "half" : asNonNegInt(input.share, 0) > 0 ? asNonNegInt(input.share, 0) : "all", duration: asTrimmedString(input.duration) || "endOfEncounter" };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (input.by) effect.by = asTrimmedString(input.by);
        if (input.whole === true) effect.whole = true;
        if (input.turnOf) effect.turnOf = asTrimmedString(input.turnOf);
        if (input.label) effect.label = asTrimmedString(input.label);
        return effect;
      }
      case "transferCondition": {
        const effect = { kind: "transferCondition", which: asTrimmedString(input.which) || "choose" };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (input.from) effect.from = asTrimmedString(input.from);
        return effect;
      }
      case "reroll": {
        const effect = { kind: "reroll", keep: pickKnown(input.keep, ["new", "lower", "higher"], "new") };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        return effect;
      }
      // New things on the map: a creature or an object from the token library, and a creature taken off the map.
      // "Choose one of the following effects": options, each a label and its effects, picked from one popup.
      // A number only the table knows. "repeat": true runs `then` that many times; otherwise once, and an inner
      // effect reads it with "amountFrom": { "source": "asked" }.
      case "askNumber": {
        const effect = { kind: "askNumber", question: asTrimmedString(input.question) || "How many?", min: asNonNegInt(input.min, 0),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`) };
        if (input.max != null && input.max !== "") effect.max = asNonNegInt(input.max, 0);
        if (input.repeat === true) effect.repeat = true;
        if (input.runAtZero === true) effect.runAtZero = true;
        if (asTrimmedString(input.label)) effect.label = asTrimmedString(input.label);
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (!effect.then.length) warnings.push(`${path}: askNumber has no effects in "then".`);
        return effect;
      }
      case "choose": {
        const options = (Array.isArray(input.options) ? input.options : []).map((option, index) => ({
          id: asTrimmedString(option?.id) || `option-${index + 1}`,
          label: asTrimmedString(option?.label) || `Option ${index + 1}`,
          effects: normalizeEffectList(option?.effects || [], warnings, `${path}.options[${index}].effects`),
          ...(option?.cards?.length ? { cards: normalizeCardList(option.cards, warnings, `${path}.options[${index}].cards`) } : {}),
        }));
        if (options.length < 2) warnings.push(`${path}: choose needs two or more options.`);
        const effect = { kind: "choose", prompt: asTrimmedString(input.prompt) || "Choose one.", options };
        if (asTrimmedString(input.uniquePerRoll)) effect.uniquePerRoll = asTrimmedString(input.uniquePerRoll);
        if (input.perTarget === true) effect.perTarget = true;
        if (effect.perTarget && input.asActor === true) effect.asActor = true;
        if (effect.perTarget && input.ask === "target") {
          const count = options.filter(option => option.effects.length || option.cards?.length).length;
          if (count >= 2 && count <= 8) effect.ask = "target";
          else warnings.push(path + ".ask needs 2 to 8 player options, excluding skips.");
        }
        if (input.target) effect.target = normalizeTargetRef(input.target);
        return effect;
      }
      case "summon": {
        const effect = { kind: "summon", name: asTrimmedString(input.name || input.token), count: Math.max(1, asNonNegInt(input.count, 1)), at: asTrimmedString(input.at) || "self" };
        if (input.copySource) {
          // Copies are resolved from a real monster on the GM's map. Only
          // ability names and simple limits belong in this recipe.
          const spec = input.copySource;
          effect.copySource = {
            abilities: normalizeTextList(spec.abilities), stamina: asNonNegInt(spec.stamina, 1),
            halfDamage: spec.halfDamage === true, swap: spec.swap === true, removeOnDamage: spec.removeOnDamage === true,
          };
          if (spec.decoy === true) {
            effect.copySource.decoy = true;
            effect.copySource.abilities = [];
          }
          effect.within = asNonNegInt(input.within, 0);
          if ((!effect.copySource.decoy && (!effect.within || !effect.copySource.abilities.length)) || !effect.copySource.stamina || effect.count > 8)
            warnings.push(path + ": a copy needs abilities, positive stamina and range, and at most 8 destinations.");
        } else if (!effect.name) warnings.push(`${path}: summon needs the name of a token in the token library.`);
        const attribute = P.normalizeAttribute ? P.normalizeAttribute(input.attribute) : asTrimmedString(input.attribute);
        if (attribute) effect.attribute = attribute;
        if (input.target) effect.target = normalizeTargetRef(input.target);
        // The summoned tokens become a target group for the effects after ("summoned" unless named).
        if (asTrimmedString(input.group)) effect.group = asTrimmedString(input.group);
        // How long it stays: "encounter", "round", or "turn" (the end of the summoner's next turn).
        const lasts = pickKnownLoose(asTrimmedString(input.lasts).replace(/^endOf/i, ""), ["encounter", "round", "turn"], "");
        if (lasts) effect.lasts = lasts;
        else if (asTrimmedString(input.lasts)) warnings.push(`${path}: summon lasts "${input.lasts}" is not encounter, round or turn.`);
        if (asTrimmedString(input.atZero).toLowerCase() === "remove") effect.atZero = "remove";
        if (input.withSummoner === true) effect.withSummoner = true;
        if (input.replaces === true) effect.replaces = true;
        return effect;
      }
      case "dismissSummons": {
        const effect = { kind: "dismissSummons" };
        if (asTrimmedString(input.name)) effect.name = asTrimmedString(input.name);
        if (asTrimmedString(input.ability)) effect.ability = asTrimmedString(input.ability);
        if (asTrimmedString(input.group)) effect.group = asTrimmedString(input.group);
        if (input.any === true) effect.any = true;
        return effect;
      }
      case "banish": {
        const effect = { kind: "banish", duration: asTrimmedString(input.duration) || "endOfTurn" };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (input.turnOf) effect.turnOf = asTrimmedString(input.turnOf);
        if (input.label) effect.label = asTrimmedString(input.label);
        return effect;
      }
      case "grantAbility": {
        const effect = { kind: "grantAbility", which: pickKnown(input.which, ["signature", "heroic", "signatureOrHeroic", "main", "maneuver", "mainOrManeuver", "triggered", "any"], "any") };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (input.keyword) effect.keyword = asTrimmedString(input.keyword);
        if (input.ability) effect.ability = asTrimmedString(input.ability);
        if (input.maxCost != null && input.maxCost !== "") effect.maxCost = asNonNegInt(input.maxCost, 0);
        if (input.free === true) effect.free = true;
        if (asNonNegInt(input.discount, 0) > 0) effect.discount = asNonNegInt(input.discount, 0);
        if (input.text) effect.text = asTrimmedString(input.text);
        if (input.refundIfDeclined === false) effect.refundIfDeclined = false;
        return effect;
      }
      case "extraAction": {
        const effect = { kind: "extraAction", action: pickKnown(input.action, ["main", "maneuver", "move"], "main"), amount: Math.max(1, asNonNegInt(input.amount, 1)) };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (asTrimmedString(input.turn).toLowerCase() === "next") effect.turn = "next";
        return effect;
      }
      case "tellDirector": {
        const effect = { kind: "tellDirector", text: asTrimmedString(input.text) };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (!effect.text) warnings.push(`${path}: tellDirector needs text.`);
        return effect;
      }
      case "startTurn": {
        const known = new Set(["kind", "target", "condition", "confirmOnInvalid", "invalidMessage"]);
        const conditionRaw = asTrimmedString(input.condition || "enemyPickNoActive");
        const effect = {
          kind: "startTurn",
          target: normalizeTargetRef(input.target) || "self",
          condition: pickKnown(conditionRaw, ["enemyPickNoActive", "pickPhase", "any"], "enemyPickNoActive"),
          confirmOnInvalid: input.confirmOnInvalid === undefined ? true : asBool(input.confirmOnInvalid),
        };
        const invalidMessage = asTrimmedString(input.invalidMessage);
        if (invalidMessage) effect.invalidMessage = invalidMessage;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "condition": {
        const known = new Set([
          "kind",
          "name",
          "duration",
          "text",
          "label",
          "source",
          "link",
          "amount",
          "attribute",
          "multiplier",
          "damageType",
          "stacks",
          "onlyUntyped",
          "exceptDamageTypes",
          "untilDealsDamage",
          "tether",
          "hidden",
          "rider",
          "riders",
          "consume",
          "sourceId",
          "sourceName",
          "sourceAbility",
          "turnOf",
        ]);
        const rawName = asTrimmedString(input.name);
        const name = P.normalizeCondition(rawName) || "other";
        const effect = {
          kind: "condition",
          name,
          duration: P.normalizeDuration(input.duration || "instantaneous"),
        };
        // Whose turn ends it: "source" = the user's ("until the end of your next turn"), "target" = the bearer's.
        const conditionTurnOf = normalizeTurnOf(input.turnOf);
        if (conditionTurnOf) effect.turnOf = conditionTurnOf;
        if (name === "other") effect.text = asTrimmedString(input.text || rawName);
        if (rawName && !P.CONDITIONS.find((c) => c.toLowerCase() === rawName.toLowerCase()) && name === "other" && !effect.text) {
          warnings.push(`${path}: condition "${rawName}" mapped to "other" with no description.`);
        }
        // damageWeakness / damageImmunity carry numeric riders. Preserve them so
        // the board's damage adjuster can read amount + (optional) damageType.
        if ((P.NUMERIC_CONDITIONS || []).includes(name)) {
          // "all": immune to all of that damage. `stacks`: adds to the highest instead of competing with it.
          effect.amount = String(input.amount ?? "").trim().toLowerCase() === "all" ? "all" : asNonNegInt(input.amount, 0);
          if (input.stacks === true) effect.stacks = true;
          const dt = P.normalizeDamageType(input.damageType || "");
          // Empty / "untyped" means "applies to every type" for these riders.
          effect.damageType = dt === "untyped" ? "" : dt;
          if (input.onlyUntyped === true) effect.onlyUntyped = true;
          if (input.untilDealsDamage === true) effect.untilDealsDamage = true;
          const excluded = normalizeTextList(input.exceptDamageTypes).map((value) => P.normalizeDamageType(value))
            .filter((value) => value && value !== "untyped");
          if (excluded.length) effect.exceptDamageTypes = [...new Set(excluded)];
          // "Damage weakness equal to your Might score": the characteristic of whoever applies it is added to
          // `amount` when the condition is applied (twice it with "multiplier": 2).
          if (input.attribute && effect.amount !== "all") {
            effect.attribute = P.normalizeAttributeOrList ? P.normalizeAttributeOrList(input.attribute) : P.normalizeAttribute(input.attribute);
            const multiplier = asInt(input.multiplier, 1);
            if (multiplier > 1) effect.multiplier = multiplier;
          }
          if (!effect.amount && !effect.attribute) {
            warnings.push(`${path}: ${name} has amount 0 — runtime will ignore.`);
          }
        }
        if (name === "hiddenEffect") {
          effect.hidden = true;
          effect.label = asTrimmedString(input.label || input.text || "Hidden effect");
          const rider = normalizeHiddenEffectRider(input.rider, warnings, `${path}.rider`);
          if (rider) effect.rider = rider;
          const consume = asTrimmedString(input.consume);
          if (consume) effect.consume = consume;
          if (!effect.rider) {
            warnings.push(`${path}: hiddenEffect has no supported rider; it will display as a removable effect only.`);
          }
        }
        if (name !== "hiddenEffect") {
          if (input.rider !== undefined) {
            warnings.push(`${path}.rider: singular rider is reserved for hiddenEffect; use riders[] for timed condition effects.`);
          }
          const riders = normalizeConditionRiders(input.riders, warnings, `${path}.riders`);
          if (riders.length) effect.riders = riders;
        }
        // Who the condition is tied to, picked when the ability is used: a target group's name, or eventSource /
        // eventTarget / eventActor ("frightened of the ally", "taunted by a willing ally").
        if (asTrimmedString(input.source)) effect.source = asTrimmedString(input.source);
        if (input.tether) {
          const key = asTrimmedString(input.tether.key);
          const range = asNonNegInt(input.tether.range, 0);
          if (key && range) effect.tether = { key, range, exclusive: input.tether.exclusive === true };
          else warnings.push(path + ": a tether needs a key and a positive range.");
        }
        // Effects of one ability with the same `link` end together ("one save ends both").
        if (asTrimmedString(input.link)) effect.link = asTrimmedString(input.link);
        const sourceId = asTrimmedString(input.sourceId);
        const sourceName = asTrimmedString(input.sourceName);
        const sourceAbility = asTrimmedString(input.sourceAbility);
        if (sourceId) effect.sourceId = sourceId;
        if (sourceName) effect.sourceName = sourceName;
        if (sourceAbility) effect.sourceAbility = sourceAbility;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "forcedMovement": {
        const known = new Set(["kind", "verb", "distance", "upTo", "attribute", "multiplier", "ignoreStability", "ignoreRestrained", "afterTeleport", "from", "towardOrigin", "shiftIntoVacated", "onCollision", "up", "targetAttribute", "targetMultiplier", "target"]);
        const verb = P.normalizeForcedMovementVerb(input.verb || "push");
        const effect = {
          kind: "forcedMovement",
          verb,
          distance: asNonNegInt(input.distance, 0),
          upTo: asBool(input.upTo),
        };
        // Only a target this ability has just teleported is moved ("if the target can't be teleported this way, you
        // can't push them").
        if (input.afterTeleport === true) effect.afterTeleport = true;
        if (input.towardOrigin === true) effect.towardOrigin = true;
        if (input.shiftIntoVacated === true) effect.shiftIntoVacated = true;
        // Optional attribute scaling: total distance = distance + (attribute bonus × multiplier).
        // e.g. "push twice your Reason score" → distance:0, attribute:"R", multiplier:2.
        const attribute = P.normalizeAttribute ? P.normalizeAttribute(input.attribute) : asTrimmedString(input.attribute);
        if (attribute) {
          effect.attribute = attribute;
          const mult = asInt(input.multiplier, 1);
          if (mult !== 1) effect.multiplier = mult;
        }
        const ignoreStability = normalizeIgnoredResistance(input.ignoreStability, warnings, `${path}.ignoreStability`);
        if (ignoreStability !== undefined) effect.ignoreStability = ignoreStability;
        // "A target restrained by a dwarf can be force moved by this ability": no restrained warning.
        if (input.ignoreRestrained === true) effect.ignoreRestrained = true;
        // Measured from somewhere other than the user: a group's first creature ("from": "primary"), or the middle of
        // an area this ability placed ("from": "area", or { "area": "<its name>" }).
        if (input.from && typeof input.from === "object" && asTrimmedString(input.from.area)) effect.from = { area: asTrimmedString(input.from.area) };
        else if (asTrimmedString(input.from) && asTrimmedString(input.from) !== "self") effect.from = asTrimmedString(input.from);
        // Effects that follow a collision; their groups "moved" and "collided" are the creature moved and what it hit.
        if (Array.isArray(input.onCollision) && input.onCollision.length) effect.onCollision = normalizeEffectList(input.onCollision, warnings, `${path}.onCollision`);
        // A vertical move that all goes up, with no question ("lifted 3 squares").
        if (asTrimmedString(input.up).toLowerCase() === "all") effect.up = "all";
        // The target's own characteristic changes the distance ("reduced by the target's Might score": multiplier -1).
        const targetAttribute = P.normalizeAttribute ? P.normalizeAttribute(input.targetAttribute) : asTrimmedString(input.targetAttribute);
        if (targetAttribute) {
          effect.targetAttribute = targetAttribute;
          effect.targetMultiplier = asInt(input.targetMultiplier, -1) || -1;
        }
        if (!effect.distance && !effect.attribute) warnings.push(`${path}: forced movement has 0 distance.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "amendForcedMovement": {
        // Adds to the forced move the target was just given, as it was written down on the creature: the total grows,
        // Stability comes off once, and the one who made the move places what is left.
        //   distance / attribute / multiplier: the squares added, as on forcedMovement.
        //   spend { resource, amount, multiplier, prompt }: an optional spend that multiplies the squares ("spend 1
        //     essence: the bonus is twice your Reason instead").
        //   fallbackVerb: what the squares are placed as when there is no such move to add to (slide).
        const known = new Set(["kind", "distance", "attribute", "multiplier", "spend", "fallbackVerb"]);
        const effect = {
          kind: "amendForcedMovement",
          distance: asNonNegInt(input.distance ?? input.bonus, 0),
        };
        const attribute = P.normalizeAttribute ? P.normalizeAttribute(input.attribute) : asTrimmedString(input.attribute);
        if (attribute) {
          effect.attribute = attribute;
          const mult = asInt(input.multiplier, 1);
          if (mult !== 1) effect.multiplier = mult;
        }
        if (input.spend && typeof input.spend === "object") {
          effect.spend = {
            resource: asTrimmedString(input.spend.resource),
            amount: Math.max(1, asInt(input.spend.amount, 1)),
            multiplier: Math.max(2, asInt(input.spend.multiplier, 2)),
            prompt: asTrimmedString(input.spend.prompt),
          };
        }
        const fallbackVerb = asTrimmedString(input.fallbackVerb);
        if (fallbackVerb) effect.fallbackVerb = P.normalizeForcedMovementVerb(fallbackVerb);
        if (!effect.distance && !effect.attribute) warnings.push(`${path}: nothing is added to the forced move (0 squares).`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "shift": {
        const known = new Set(["kind", "distance", "attribute", "pool", "label"]);
        const rawDistance = String(input.distance ?? "").trim().toLowerCase();
        const effect = {
          kind: "shift",
          distance: rawDistance === "speed" ? "speed" : asNonNegInt(input.distance, 0),
          pool: asTrimmedString(input.pool),
          label: asTrimmedString(input.label),
        };
        // "Shift up to your Agility score": the characteristic is added to `distance`.
        if (input.attribute && effect.distance !== "speed") {
          effect.attribute = P.normalizeAttributeOrList ? P.normalizeAttributeOrList(input.attribute) : P.normalizeAttribute(input.attribute);
        }
        if (!effect.distance && !effect.attribute) warnings.push(`${path}: shift has 0 distance.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "teleport": {
        const known = new Set(["kind", "distance", "spend", "rangeOrigin", "previewTargets", "duringMove", "to"]);
        const effect = { kind: "teleport", distance: normalizeActionNumber(input.distance, warnings, path + ".distance") };
        // In a trigger on a move: the creature may leave from any square of the move that set it off.
        if (input.duringMove === true) effect.duringMove = true;
        // "to": "opposite": the one square adjacent to the user and opposite where the target stands (no distance).
        if (asTrimmedString(input.to).toLowerCase() === "opposite") effect.to = "opposite";
        if (asTrimmedString(input.rangeOrigin)) effect.rangeOrigin = asTrimmedString(input.rangeOrigin);
        if (input.previewTargets && typeof input.previewTargets === "object") {
          effect.previewTargets = { within: asNonNegInt(input.previewTargets.within, 1), predicate: P.normalizeTargetPredicate(input.previewTargets.predicate || "creature") };
        }
        if (input.spend && typeof input.spend === "object") {
          effect.spend = normalizeSpendConfig(input.spend, warnings, `${path}.spend`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      // Hiding (Chapter 9). "mode": "ask" (the Director says whether the creature may hide, and may ask for the test)
      // or "auto" (hidden outright: the ability says so).
      case "hide": {
        const effect = { kind: "hide", mode: pickKnown(input.mode, ["ask", "auto"], "ask") };
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (input.duration) effect.duration = asTrimmedString(input.duration);
        return effect;
      }
      case "searchHidden": {
        const effect = { kind: "searchHidden", within: asNonNegInt(input.within, 10) || 10 };
        for (const key of ["attribute", "skill", "hideAttribute", "hideSkill"]) if (input[key]) effect[key] = asTrimmedString(input[key]);
        return effect;
      }
      case "abilityTest": {
        const known = new Set(["kind", "label", "attribute", "skill", "bonus", "rollFormula", "text", "choose", "assist"]);
        const effect = {
          kind: "abilityTest",
          label: asTrimmedString(input.label) || "Test",
          attribute: P.normalizeAttributeOrList
            ? P.normalizeAttributeOrList(input.attribute || "Strongest")
            : P.normalizeAttribute(input.attribute || "Strongest"),
          skill: asTrimmedString(input.skill),
          bonus: asInt(input.bonus, 0),
          rollFormula: asTrimmedString(input.rollFormula) || "2d10",
          text: asTrimmedString(input.text),
        };
        if (input.choose === true) effect.choose = true;
        if (input.assist) {
          const mods = ["edge", "bane", "doubleEdge", "doubleBane"];
          if (["tier1", "tier2", "tier3"].every(key => mods.includes(input.assist[key]))) {
            effect.choose = true;
            effect.assist = { tier1: input.assist.tier1, tier2: input.assist.tier2, tier3: input.assist.tier3 };
          } else warnings.push(`${path}.assist: each tier needs an edge or bane modifier.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "swap": {
        const known = new Set(["kind","then"]);
        const effect = { kind: "swap" };
        if (Array.isArray(input.then)) effect.then = normalizeEffectList(input.then, warnings, path + ".then");
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "resourceGain": {
        const known = new Set(["kind", "resource", "amount", "who", "target", "split", "maxEach"]);
        const effect = {
          kind: "resourceGain",
          resource: asTrimmedString(input.resource),
          amount: asInt(input.amount, 0),
        };
        // "who": "target": each target's own Heroic Resource (no name needed). Otherwise the user's; "own" for the
        // user's bar whatever it is called.
        if (asTrimmedString(input.who).toLowerCase() === "target") effect.who = "target";
        if (input.split === true) {
          effect.split = true;
          effect.maxEach = asInt(input.maxEach, effect.amount);
          if (effect.who !== "target" || effect.amount <= 0 || effect.maxEach <= 0) {
            warnings.push(path + ": shared gains need who:target, a positive pool and a positive maximum per target.");
          }
        }
        if (input.target) effect.target = normalizeTargetRef(input.target);
        if (!effect.resource && effect.who !== "target") warnings.push(`${path}: resourceGain missing resource name.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "surgeGain": {
        const known = new Set(["kind", "amount"]);
        // A number, or one read when it happens ({ "source": "victories" }: Disciple of Fire).
        const effect = {
          kind: "surgeGain",
          amount: input.amount && typeof input.amount === "object" ? normalizeActionNumber(input.amount, warnings, `${path}.amount`) : asInt(input.amount, 0),
        };
        if (!effect.amount) warnings.push(`${path}: surgeGain amount is 0.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "freeStrike": {
        const known = new Set(["kind", "against", "text", "asPowerRoll", "autoTarget", "ask", "each", "then"]);
        const effect = {
          kind: "freeStrike",
          against: asTrimmedString(input.against),
          text: asTrimmedString(input.text),
          asPowerRoll: input.asPowerRoll === true,
        };
        if (input.each === true) {
          if (effect.asPowerRoll) warnings.push(`${path}: each is for the selected creatures' strikes, not a power roll by the user.`);
          else effect.each = true;
        }
        // autoTarget "eventSource": the free strike goes at whoever caused the trigger ("a free strike against a
        // creature who damaged you"), with no target to pick. Only with asPowerRoll, in a trigger being resolved.
        if (asTrimmedString(input.autoTarget).toLowerCase() === "eventsource") effect.autoTarget = "eventSource";
        // "ask": "target": the creature that makes the strike is somebody else's (the effect's target), and its own
        // player picks whom it strikes, on their page. Without it whoever clicked the ability picks.
        if (asTrimmedString(input.ask).toLowerCase() === "target") effect.ask = "target";
        if (Array.isArray(input.then)) {
          if (effect.asPowerRoll || effect.ask) warnings.push(path + ".then requires a locally resolved free strike.");
          else effect.then = normalizeEffectList(input.then, warnings, path + ".then");
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "cascade": {
        const known = new Set(["kind", "ability", "by", "text"]);
        const effect = {
          kind: "cascade",
          ability: asTrimmedString(input.ability),
          by: asTrimmedString(input.by),
          text: asTrimmedString(input.text),
        };
        if (!effect.ability && !effect.text) {
          warnings.push(`${path}: cascade has no ability name or text.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "note": {
        const known = new Set(["kind", "text", "eligibleTurns"]);
        const effect = { kind: "note", text: asTrimmedString(input.text) };
        if (["targets", "team"].includes(input.eligibleTurns)) effect.eligibleTurns = input.eligibleTurns;
        else if (input.eligibleTurns) warnings.push(path + ".eligibleTurns must be targets or team.");
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "potency": {
        const known = new Set(["kind", "attribute", "level", "threshold", "target", "onFail", "onResist"]);
        const attribute = P.normalizeAttribute(input.attribute || "Might");
        if (!P.ATTRIBUTES.includes(attribute) || attribute === "Strongest") {
          warnings.push(`${path}: potency attribute should be M/A/R/I/P (got "${input.attribute}").`);
        }
        const rawThreshold = input.threshold ?? input.target;
        const numericThreshold = rawThreshold !== "" && rawThreshold !== null && rawThreshold !== undefined
          ? Number(rawThreshold)
          : Number.NaN;
        const level = P.normalizePotencyLevel(input.level || "weak");
        const onFail = normalizeEffectList(input.onFail || input.effects || [], warnings, `${path}.onFail`);
        const effect = { kind: "potency", attribute, level, onFail };
        const onResist = normalizeEffectList(input.onResist || [], warnings, `${path}.onResist`);
        if (onResist.length) effect.onResist = onResist;
        if (Number.isFinite(numericThreshold)) effect.threshold = numericThreshold;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "spend": {
        const known = new Set(["kind", "resource", "amount", "maxAmount", "timing", "effects", "prompt", "else", "perSpent", "allCurrent", "perSpentCap"]);
        const effect = {
          kind: "spend",
          resource: asTrimmedString(input.resource),
          amount: asPosInt(input.amount, 1),
          maxAmount: normalizeSpendMaxAmount(input.maxAmount),
          timing: pickKnown(input.timing, P.SPEND_TIMINGS, "postResult"),
          prompt: asTrimmedString(input.prompt),
          effects: normalizeEffectList(input.effects || [], warnings, `${path}.effects`),
        };
        // "... instead": what happens when nothing is spent. "For each one spent": the numbers are for one.
        if (Array.isArray(input.else) && input.else.length) effect.else = normalizeEffectList(input.else, warnings, `${path}.else`);
        if (input.perSpent === true || input.perSpent === "dice") effect.perSpent = input.perSpent;
        if (input.allCurrent === true) effect.allCurrent = true;
        if (input.perSpentCap != null) {
          const limits = Array.isArray(input.perSpentCap) ? input.perSpentCap : [input.perSpentCap];
          if (!effect.perSpent || !limits.length || limits.some(v => !Number.isInteger(v) && !v?.source)) {
            warnings.push(path + ".perSpentCap needs perSpent and a number or list of action values.");
          } else {
            effect.perSpentCap = limits.map((v, i) => normalizeActionNumber(v, warnings, path + ".perSpentCap[" + i + "]"));
          }
        }

        if (!effect.resource) warnings.push(`${path}: spend missing resource name.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifKeyword": {
        const known = new Set(["kind", "all", "any", "none", "then", "else"]);
        const effect = {
          kind: "ifKeyword",
          all: Array.isArray(input.all) ? input.all.map((k) => P.normalizeKeyword?.(k) || String(k || "").trim()).filter(Boolean) : [],
          any: Array.isArray(input.any) ? input.any.map((k) => P.normalizeKeyword?.(k) || String(k || "").trim()).filter(Boolean) : [],
          none: Array.isArray(input.none) ? input.none.map((k) => P.normalizeKeyword?.(k) || String(k || "").trim()).filter(Boolean) : [],
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        if (!effect.all.length && !effect.any.length && !effect.none.length) {
          warnings.push(`${path}: ifKeyword has no all/any/none — predicate always passes.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifStrained": {
        // Branches on whether the caster is currently strained (heroic resource
        // value < 0). The Talent class uses this — Clarity below 0 = strained.
        // Other classes that overload their resource into negative territory
        // will also trip this.
        const known = new Set(["kind", "then", "else"]);
        const effect = {
          kind: "ifStrained",
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        if (!effect.then.length && !effect.else.length) {
          warnings.push(`${path}: ifStrained has no then/else effects.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifPrompt": {
        const known = new Set(["kind", "question", "yesLabel", "noLabel", "target", "ask", "then", "else"]);
        const effect = {
          kind: "ifPrompt",
          question: asTrimmedString(input.question),
          yesLabel: asTrimmedString(input.yesLabel) || "Yes",
          noLabel: asTrimmedString(input.noLabel) || "No",
          target: asTrimmedString(input.target),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        // "ask": "target": each target's own player answers, on their own screen. Left out: whoever clicked answers.
        const ask = asTrimmedString(input.ask);
        if (ask === "target") effect.ask = "target";
        else if (ask && ask !== "clicker") warnings.push(`${path}: ifPrompt ask "${ask}" is not known (use "target"); the clicker is asked.`);
        if (!effect.question) warnings.push(`${path}: ifPrompt missing question.`);
        if (!effect.then.length && !effect.else.length) {
          warnings.push(`${path}: ifPrompt has no then/else effects.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifMark": {
        const known = new Set(["kind", "predicate", "markType", "target", "then", "else"]);
        const predicate = pickKnown(input.predicate, [
          "targetJudgedBySelf",
          "targetJudgedByAny",
          "actorIsMyJudgedTarget",
          "sourceIsJudgingTarget",
          "targetInPersistentZoneJudgedByZoneCaster",
        ], "targetJudgedBySelf");
        const effect = {
          kind: "ifMark",
          predicate,
          markType: asTrimmedString(input.markType) || "judgment",
          target: asTrimmedString(input.target),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        if (!effect.then.length && !effect.else.length) {
          warnings.push(`${path}: ifMark has no then/else effects.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifScopedFlag": {
        const known = new Set(["kind", "scope", "key", "source", "target", "mode", "then", "else", "afterTeleport"]);
        const effect = {
          kind: "ifScopedFlag",
          ...(input.afterTeleport === true ? { afterTeleport: true } : {}),
          scope: pickKnown(P.normalizeLimitScope(input.scope), ["round", "turn", "encounter"], "round"),
          key: asTrimmedString(input.key),
          source: pickKnown(input.source, ["self", "eventSource"], "self"),
          target: pickKnown(input.target, ["target", "judgedTarget", "eventTarget"], "target"),
          mode: pickKnown(input.mode, ["set", "notSet"], "notSet"),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        if (!effect.key) warnings.push(`${path}: ifScopedFlag missing key.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifZone": {
        const known = new Set(["kind", "tag", "tags", "adjacent", "who", "target", "question", "then", "else"]);
        const tags = normalizeZoneTags(input);
        const effect = {
          kind: "ifZone",
          tags,
          ...(input.adjacent === true ? { adjacent: true } : {}),
          who: pickKnown(input.who, ["target", "self"], "target"),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const question = asTrimmedString(input.question);
        if (question) effect.question = question;
        if (!tags.length) warnings.push(`${path}: ifZone has no tag; the user will be asked every time.`);
        if (!effect.then.length && !effect.else.length) warnings.push(`${path}: ifZone has no then/else effects.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifTarget": {
        const known = new Set(["kind", ...TARGET_TEST_KEYS, "then", "else"]);
        const effect = {
          kind: "ifTarget",
          ...normalizeTargetTest(input, warnings, path, "ifTarget"),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        if (!effect.then.length && !effect.else.length) warnings.push(`${path}: ifTarget has no then/else effects.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "copyStrike": {
        const attribute = P.normalizeAttribute(input.attribute);
        const damageType = P.normalizeDamageType(input.damageType);
        if (!P.ATTRIBUTES.includes(attribute) || !P.DAMAGE_TYPES.includes(damageType) || !Number.isInteger(input.maxCost) || input.maxCost < 0) {
          warnings.push(path + ": copyStrike needs a characteristic, damage type and maximum cost.");
          return null;
        }
        return { kind: "copyStrike", attribute, damageType, maxCost: input.maxCost };
      }
      case "chooseForm": {
        const animals = {};
        for (const [kit, animal] of Object.entries(input.kits || {})) {
          if (kit && asTrimmedString(animal)) animals[kit] = asTrimmedString(animal);
        }
        return { kind: "chooseForm", kits: animals, ...(input.keepCurrent === true ? {keepCurrent:true} : {}) };
      }
      case "moveThenStrike": {
        const effect = {
          kind: "moveThenStrike",
          distance: input.distance === "speed" ? "speed" : asNonNegInt(input.distance, 0),
          keyword: asTrimmedString(input.keyword),
          straightLine: input.straightLine === true,
          avoidDifficultTerrain: input.avoidDifficultTerrain === true,
        };
        return effect;
      }
      case "move": {
        const known = new Set(["kind", "verb", "distance", "bonus", "heroesMove", "then", "target", "alongPath", "attribute", "multiplier"]);
        const effect = { kind: "move", verb: pickKnownLoose(input.verb, ["shift", "move", "teleport"], "shift") };
        const distanceText = asTrimmedString(input.distance).toLowerCase().replace(/[\s_-]+/g, "");
        if (distanceText === "speed") effect.distance = "speed";
        else if (distanceText === "halfspeed" || distanceText === "half") effect.distance = "halfSpeed";
        else effect.distance = asNonNegInt(input.distance, 0);
        const bonus = asInt(input.bonus, 0);
        if (bonus) effect.bonus = bonus;
        // "Shifts up to your Reason score": the user's characteristic is added to the distance.
        const moveAttribute = P.normalizeAttribute ? P.normalizeAttribute(input.attribute) : asTrimmedString(input.attribute);
        if (moveAttribute) {
          effect.attribute = moveAttribute;
          if (asInt(input.multiplier, 1) > 1) effect.multiplier = asInt(input.multiplier, 1);
        }
        if (input.heroesMove === false) effect.heroesMove = false;
        const then = normalizeEffectList(input.then || [], warnings, `${path}.then`);
        if (then.length) effect.then = then;
        // Trample, blazing charge: effects on each creature the mover went through (`through`) or came next to
        // (`adjacent`). They are shown pre-picked to confirm (click to drop one), unless `confirm: false`.
        if (input.alongPath && typeof input.alongPath === "object") {
          const along = {};
          const through = normalizeEffectList(input.alongPath.through || [], warnings, `${path}.alongPath.through`);
          const adjacent = normalizeEffectList(input.alongPath.adjacent || [], warnings, `${path}.alongPath.adjacent`);
          if (through.length) along.through = through;
          if (adjacent.length) along.adjacent = adjacent;
          if (input.alongPath.predicate) along.predicate = pickKnownLoose(input.alongPath.predicate, ["ally", "enemy", "creature"], "creature");
          if (input.alongPath.confirm === false) along.confirm = false;
          // The creatures on the path as target groups for the cards that follow (one power roll against them).
          for (const key of ["throughGroup", "adjacentGroup", "group"]) {
            const name = asTrimmedString(input.alongPath[key]);
            if (name) along[key] = name;
          }
          if (through.length || adjacent.length || along.throughGroup || along.adjacentGroup || along.group) effect.alongPath = along;
        }
        if (effect.distance === 0 && !bonus && !effect.attribute) warnings.push(`${path}: move has no distance.`);
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "useAbility": {
        const known = new Set(["kind", "ability", "who", "times", "edge", "sameTargets", "target"]);
        const effect = {
          kind: "useAbility",
          ability: asTrimmedString(input.ability),
          who: pickKnownLoose(input.who, ["self", "target"], "self"),
          times: asPosInt(input.times, 1),
        };
        if (!effect.ability) warnings.push(`${path}: useAbility needs the ability's name (or "signature").`);
        const edge = asInt(input.edge, 0);
        if (edge) effect.edge = Math.max(-2, Math.min(2, edge));
        if (input.sameTargets === true) effect.sameTargets = true;
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "raiseTerrain": {
        // "A pillar of earth rises out of the ground in that square, with a height in squares up to your Reason score."
        // `at`: "self" (under the user), "target" (under each target) or the name of an area target card (every
        // square of the placed area). `height` blocks, plus the user's characteristic when `attribute` is given.
        // `material`: stone, dirt, metal or ice (what it is made of says how hard it is to break).
        const known = new Set(["kind", "height", "attribute", "at", "material", "label"]);
        const effect = { kind: "raiseTerrain", height: Math.max(0, asInt(input.height, input.attribute ? 0 : 1)), at: asTrimmedString(input.at) || "self",
          material: pickKnownLoose(input.material, ["stone", "dirt", "metal", "ice"], "stone") };
        if (input.attribute) effect.attribute = P.normalizeAttributeOrList ? P.normalizeAttributeOrList(input.attribute) : P.normalizeAttribute(input.attribute);
        if (!effect.height && !effect.attribute) effect.height = 1;
        const label = asTrimmedString(input.label);
        if (label) effect.label = label;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "breakTerrain": {
        // The user destroys pieces of the map: `count` of them picked within `within` squares of the user, or (with
        // `area`: the name of an area target card) everything breakable in that area with nothing to pick. `what`:
        // "any", "wall" (walls, objects, cubes of summoned walls) or "floor" (squares of a breakable floor).
        const known = new Set(["kind", "count", "within", "what", "area", "label"]);
        const all = asTrimmedString(input.count).toLowerCase() === "all";
        const effect = { kind: "breakTerrain", count: all ? "all" : Math.max(1, asInt(input.count, 1)), within: Math.max(0, asInt(input.within, 1)),
          what: pickKnownLoose(input.what, ["any", "wall", "floor"], "any") };
        if (effect.what === "floor" && input.beforeFall && typeof input.beforeFall === "object") {
          known.add("beforeFall");
          known.add("unreducedTier");
          effect.beforeFall = normalizePowerRollBlock(input.beforeFall, warnings, path + ".beforeFall");
          effect.unreducedTier = pickKnown(input.unreducedTier, ["tier1", "tier2", "tier3"], "");
        }
        const area = asTrimmedString(input.area);
        if (area) { effect.area = area; effect.count = "all"; effect.within = 0; }
        const label = asTrimmedString(input.label);
        if (label) effect.label = label;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "land": {
        const effect = { kind: "land" };
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        return effect;
      }
      case "grantAction": {
        const known = new Set(["kind", "grant", "text", "target"]);
        const effect = { kind: "grantAction", grant: asTrimmedString(input.grant) || "a main action" };
        const text = asTrimmedString(input.text);
        if (text) effect.text = text;
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "counter": {
        const known = new Set(["kind", "name", "label", "op", "amount", "amountDice", "min", "max", "target"]);
        const effect = {
          kind: "counter",
          name: normalizeCounterName(input.name),
          op: pickKnownLoose(input.op, ["add", "set", "spend"], "add"),
          amount: input.op === "set" ? asInt(input.amount, 0) : asInt(input.amount, 1),
        };
        if (!effect.name) warnings.push(`${path}: counter needs a name such as "rage".`);
        const dice = asTrimmedString(input.amountDice);
        if (dice) effect.amountDice = dice;
        const label = asTrimmedString(input.label);
        if (label) effect.label = label;
        if (input.min !== undefined && input.min !== null && input.min !== "") effect.min = asInt(input.min, 0);
        if (input.max !== undefined && input.max !== null && input.max !== "") effect.max = asInt(input.max, 0);
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifCounter": {
        const known = new Set(["kind", "name", "min", "max", "who", "target", "then", "else"]);
        const effect = {
          kind: "ifCounter",
          ...normalizeCounterTest(input, warnings, path, "ifCounter"),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "buff": {
        const known = new Set(["kind", "label", "modifier", "damageBonus", "potencyBonus", "multiplier", "tier", "tierCap", "tierShift", "dice", "link", "surgeDamageType", "speedSet", "speedHalved", "noShift", "noTriggeredActions", "conditionImmunity", "removeImmunity", "side", "againstSource", "bySourceOrMonsters", "unlessTaunting", "rolledBy", "appliesTo", "keywordsAny", "keywordsAll", "duration", "consume", "target", "speedBonus", "ignoreDifficultTerrain", "noOpportunityAttacks", "moveThroughCreatures", "fly", "moveThroughWalls", "stabilityBonus", "saveBonus", "potencyResist", "attribute", "turnOf", "stacks"]);
        const effect = { kind: "buff", label: asTrimmedString(input.label) || "Buff" };
        if (input.modifier !== undefined && input.modifier !== null && input.modifier !== "") effect.modifier = pickKnownLoose(input.modifier, ["edge", "bane", "doubleEdge", "doubleBane"], "edge");
        const damageBonus = asInt(input.damageBonus, 0);
        // With "attribute" a 0 is kept: "extra damage equal to your Reason" is damageBonus 0 plus Reason.
        if (damageBonus || (input.damageBonus !== undefined && input.damageBonus !== null && input.attribute)) effect.damageBonus = damageBonus;
        const potencyBonus = asInt(input.potencyBonus, 0);
        if (potencyBonus) effect.potencyBonus = potencyBonus;
        // "tier": 3 = the roll this buff applies to automatically obtains at least that tier (Make Peace With Your God!).
        const buffTier = asInt(input.tier, 0);
        if (buffTier >= 1 && buffTier <= 3) effect.tier = buffTier;
        // "tierCap": 2 = the roll can't come out better than tier 2. "dice": "keepHigh" / "keepLow" = three dice,
        // the best or the worst two kept.
        const buffCap = asInt(input.tierCap, 0);
        if (buffCap >= 1 && buffCap <= 3) effect.tierCap = buffCap;
        // "tierShift": 1 or -1 = the outcome is one tier higher or lower than the roll gives.
        const buffShift = asInt(input.tierShift, 0);
        if (buffShift && Math.abs(buffShift) <= 2) effect.tierShift = buffShift;
        const buffDice = pickKnownLoose(input.dice, ["keepHigh", "keepLow"], "");
        if (buffDice) effect.dice = buffDice;
        // Rules that last the buff's duration (buff-rules.js): "speed is 0", "speed is halved", "can't shift",
        // "can't use triggered actions", "can't be made dazed or slowed", "loses its fire immunity".
        if (input.speedSet !== undefined && input.speedSet !== null && input.speedSet !== "") effect.speedSet = asNonNegInt(input.speedSet, 0);
        if (input.speedHalved === true) effect.speedHalved = true;
        // Ends together with the other effects of this ability that carry the same link.
        if (asTrimmedString(input.link)) effect.link = asTrimmedString(input.link);
        // "Your surges deal poison damage" while the buff lasts.
        const buffSurgeType = asTrimmedString(input.surgeDamageType).toLowerCase();
        if (buffSurgeType) effect.surgeDamageType = buffSurgeType;
        if (input.noShift === true) effect.noShift = true;
        if (input.noTriggeredActions === true) effect.noTriggeredActions = true;
        const buffNoConditions = normalizeTextList(input.conditionImmunity).map((entry) => entry.toLowerCase());
        if (buffNoConditions.length) effect.conditionImmunity = buffNoConditions;
        const buffNoImmunity = normalizeTextList(input.removeImmunity).map((entry) => entry.toLowerCase());
        if (buffNoImmunity.length) effect.removeImmunity = buffNoImmunity;
        effect.side = pickKnownLoose(input.side, ["own", "against"], "own");
        if (input.unlessTaunting === true) effect.unlessTaunting = true;
        if (input.againstSource === true && effect.side === "own") effect.againstSource = true;
        const allowedMonsters = normalizeTextList(input.bySourceOrMonsters);
        if (allowedMonsters.length && effect.side === "against") effect.bySourceOrMonsters = allowedMonsters;
        // "rolledBy": whose rolls against the bearer it is for, counted from the user of the ability: "ally" (the user's
        // allies, not the user), "selfOrAlly", "enemy". Unsaid: anybody's rolls against the bearer.
        const buffRolledBy = normalizeRolledBy(input.rolledBy);
        if (buffRolledBy && effect.side === "against") effect.rolledBy = buffRolledBy;
        else if (input.rolledBy !== undefined && input.rolledBy !== null && input.rolledBy !== "") {
          warnings.push(buffRolledBy ? `${path}: rolledBy is for a buff with "side": "against"; it is left out.` : `${path}: rolledBy must be ally, selfOrAlly or enemy.`);
        }
        effect.appliesTo = pickKnownLoose(input.appliesTo, ["abilityRolls", "allRolls", "strikes", "melee", "ranged", "tests", "resistanceTests"], "abilityRolls");
        // Any kind of roll: the ability must have one (keywordsAny) or all (keywordsAll) of these keywords as well.
        const buffAny = normalizeTextList(input.keywordsAny);
        if (buffAny.length) effect.keywordsAny = buffAny;
        const buffAll = normalizeTextList(input.keywordsAll);
        if (buffAll.length) effect.keywordsAll = buffAll;
        effect.duration = P.normalizeDuration ? P.normalizeDuration(input.duration || "endOfTurn") : (asTrimmedString(input.duration) || "endOfTurn");
        const buffTurnOf = normalizeTurnOf(input.turnOf);
        if (buffTurnOf) effect.turnOf = buffTurnOf;
        // "This benefit is cumulative": a second one of the same name from the same creature adds its numbers to the
        // first. Unsaid, a second one changes nothing while the first lasts.
        if (input.stacks === true) effect.stacks = true;
        // Movement in a buff ("+2 speed until the end of your turn"): it lasts its duration, not one roll.
        normalizeMovementFields(input, effect);
        // The creature's own numbers for a while: Stability ("your stability increases by 1 until the start of your
        // next turn"), saving throws, and its characteristics for resisting potencies. They last their duration too.
        // "attribute" adds the user's characteristic to each number written ("stability +Reason"): 0 + Reason.
        STAT_BONUS_FIELDS.forEach((field) => {
          const amount = asInt(input[field], 0);
          if (amount || (input[field] !== undefined && input.attribute)) effect[field] = amount;
        });
        const buffAttribute = P.normalizeAttribute ? P.normalizeAttribute(input.attribute) : asTrimmedString(input.attribute);
        // "Speed equal to your Presence" too: a speed bonus of 0 with an attribute is kept.
        if (buffAttribute && input.speedBonus !== undefined && input.speedBonus !== null && effect.speedBonus === undefined) effect.speedBonus = 0;
        if (buffAttribute && [...STAT_BONUS_FIELDS, "damageBonus", "speedBonus"].some((field) => effect[field] !== undefined)) {
          effect.attribute = buffAttribute;
          // "Twice your Reason"; -1 for a penalty ("minus your Presence").
          const buffMultiplier = asInt(input.multiplier, 1);
          if (buffMultiplier && buffMultiplier !== 1) effect.multiplier = buffMultiplier;
        }
        const sized = Boolean(effect.attribute && (effect.damageBonus !== undefined || effect.speedBonus !== undefined));
        const moves = Boolean(effect.speedBonus || (effect.attribute && effect.speedBonus !== undefined) || MOVEMENT_FLAGS.some((flag) => effect[flag]) || STAT_BONUS_FIELDS.some((field) => effect[field] !== undefined)
          || effect.surgeDamageType || effect.speedSet !== undefined || effect.speedHalved || effect.noShift || effect.noTriggeredActions || effect.conditionImmunity || effect.removeImmunity);
        effect.consume = pickKnownLoose(input.consume, ["nextRoll", "duration"], moves && !effect.modifier && !effect.damageBonus && !effect.potencyBonus && !effect.tier && !effect.tierCap && !effect.tierShift && !effect.dice ? "duration" : "nextRoll");
        if (!effect.modifier && !effect.damageBonus && !effect.potencyBonus && !effect.tier && !effect.tierCap && !effect.tierShift && !effect.dice && !moves && !sized) warnings.push(`${path}: buff has no modifier, damageBonus, potencyBonus or tier.`);
        if (!asTrimmedString(input.label)) warnings.push(`${path}: buff has no label; the token and roll window will say "Buff".`);
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "maliceGain": {
        const known = new Set(["kind", "amount", "amountDice", "target"]);
        // A negative amount takes Malice away ("the Director loses 2 Malice").
        const effect = { kind: "maliceGain", amount: asInt(input.amount, 1) || 1 };
        const dice = asTrimmedString(input.amountDice);
        if (dice) effect.amountDice = dice;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "loseStamina": {
        const dice = asTrimmedString(input.amountDice);
        const amount = asNonNegInt(input.amount, 0);
        if (!(amount > 0 || /^[1-9]\d?d[1-9]\d{0,2}$/i.test(dice))) {
          warnings.push(path + ": loseStamina requires a positive amount or dice.");
          return null;
        }
        return { kind: "loseStamina", ...(amount ? {amount} : {amountDice:dice}),
          ...(input.target ? {target:normalizeTargetRef(input.target)} : {}) };
      }
      case "loseRecoveries": {
        const known = new Set(["kind", "amount", "amountDice", "target"]);
        const effect = { kind: "loseRecoveries", amount: asPosInt(input.amount, 1) };
        const dice = asTrimmedString(input.amountDice);
        if (dice) effect.amountDice = dice;
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "endCondition": {
        const known = new Set(["kind", "condition", "conditions", "duration", "pick", "count", "target"]);
        const effect = { kind: "endCondition" };
        const names = normalizeWordList(input.conditions !== undefined ? input.conditions : input.condition);
        if (names.length) effect.condition = names;
        effect.duration = pickKnownLoose(input.duration, ["any", "saveEnds", "endOfTurn", "endOfEncounter"], "any");
        if (Array.isArray(input.duration)) {
          const allowed = input.duration.filter(d => ["saveEnds", "endOfTurn", "endOfEncounter"].includes(d));
          if (allowed.length) effect.duration = allowed;
          else warnings.push(path + ".duration needs at least one valid duration.");
        }
        effect.pick = pickKnownLoose(input.pick, ["choose", "all"], "choose");
        effect.count = asPosInt(input.count, 1);
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifRoll": {
        const known = new Set(["kind", ...ROLL_TEST_KEYS, "target", "then", "else"]);
        const effect = {
          kind: "ifRoll",
          ...normalizeRollTest(input, warnings, path, "ifRoll"),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        const target = asTrimmedString(input.target);
        if (target) effect.target = target;
        if (!effect.then.length && !effect.else.length) warnings.push(`${path}: ifRoll has no then/else effects.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "ifDistance": {
        const known = new Set(["kind", "from", "to", "fromGroup", "toGroup", "min", "max", "target", "then", "else"]);
        const effect = {
          kind: "ifDistance",
          from: normalizeDistanceEndpoint(input.from, "self"),
          to: normalizeDistanceEndpoint(input.to, "target"),
          target: asTrimmedString(input.target),
          then: normalizeEffectList(input.then || [], warnings, `${path}.then`),
          else: normalizeEffectList(input.else || [], warnings, `${path}.else`),
        };
        const fromGroup = asTrimmedString(input.fromGroup);
        if (fromGroup) effect.fromGroup = fromGroup;
        const toGroup = asTrimmedString(input.toGroup);
        if (toGroup) effect.toGroup = toGroup;
        if (input.max != null && input.max !== "") effect.max = asNonNegInt(input.max, 0);
        if (input.min != null && input.min !== "") effect.min = asNonNegInt(input.min, 0);
        if (effect.max == null && effect.min == null) {
          warnings.push(`${path}: ifDistance has no min/max; condition always passes when both tokens are on the board.`);
        }
        if (!effect.then.length && !effect.else.length) {
          warnings.push(`${path}: ifDistance has no then/else effects.`);
        }
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "setScopedFlag": {
        const known = new Set(["kind", "scope", "key", "source", "target"]);
        const effect = {
          kind: "setScopedFlag",
          scope: pickKnown(P.normalizeLimitScope(input.scope), ["round", "turn", "encounter"], "round"),
          key: asTrimmedString(input.key),
          source: pickKnown(input.source, ["self", "eventSource"], "self"),
          target: pickKnown(input.target, ["target", "judgedTarget", "eventTarget"], "target"),
        };
        if (!effect.key) warnings.push(`${path}: setScopedFlag missing key.`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "applyMark": {
        const known = new Set(["kind", "markType", "target", "duration", "exclusivePerSource", "exclusivePerTarget", "transfer", "text"]);
        const effect = {
          kind: "applyMark",
          markType: asTrimmedString(input.markType) || "judgment",
          target: asTrimmedString(input.target),
          duration: pickKnown(input.duration, ["endOfEncounter"], "endOfEncounter"),
          exclusivePerSource: input.exclusivePerSource !== false,
          exclusivePerTarget: input.exclusivePerTarget !== false,
          transfer: input.transfer !== false,
          text: asTrimmedString(input.text),
        };
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "endMark": {
        const known = new Set(["kind", "markType", "scope", "target", "text"]);
        const effect = {
          kind: "endMark",
          markType: asTrimmedString(input.markType) || "judgment",
          scope: pickKnown(input.scope, ["selfOwned", "target"], "selfOwned"),
          target: asTrimmedString(input.target),
          text: asTrimmedString(input.text),
        };
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "moveArea": {
        // Moves an area this creature placed earlier ("you can move it up to 5 squares": Storm of Sands). `ability`
        // names the ability that placed it, when it is not this one.
        const known = new Set(["kind", "distance", "ability", "tag", "count"]);
        const effect = { kind: "moveArea", distance: asNonNegInt(input.distance, 0) };
        if (asTrimmedString(input.tag)) {
          effect.tag = asTrimmedString(input.tag).toLowerCase();
          effect.count = Math.min(8, Math.max(1, asNonNegInt(input.count, 1)));
        }
        if (asTrimmedString(input.ability)) effect.ability = asTrimmedString(input.ability);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "potencyReduce": {
        // In a trigger on damage: the potency of that damage is `amount` lower for the target. Conditions the target
        // got from it that it would now have resisted are ended.
        const known = new Set(["kind", "amount", "oneEffect"]);
        const effect = { kind: "potencyReduce", amount: Math.max(1, asInt(input.amount, 1)) };
        if (input.oneEffect === true) effect.oneEffect = true;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "negateTriggering": {
        // In a trigger: the ability that set it off does nothing to the one who reacts. "damage": false keeps the
        // damage; "effects": false keeps its conditions and forced movement.
        const effect = { kind: "negateTriggering" };
        if (input.damage === false) effect.damage = false;
        if (input.effects === false) effect.effects = false;
        return effect;
      }
      case "catchFall":
        return { kind: "catchFall" };
      case "answerStrike":
        return { kind: "answerStrike", mode: pickKnown(input.mode, ["redirect", "half", "bane"], ""),
          ...(["target","self"].includes(input.replacement) ? {replacement:input.replacement} : {}),
          ...(input.halfOnRedirect === true ? {halfOnRedirect:true} : {}) };
      case "reduceTriggeringDamage":
        return { kind: input.kind, amount: normalizeActionNumber(input.amount, warnings, path + ".amount") };
      case "halveTriggeringDamage": {
        // Used inside a `trigger` block to soak half of the damage that fired
        // the trigger. Requires a `damage`-event match on the trigger block.
        // The runner reads the captured triggering damage payload from state.
        const known = new Set(["kind", "rounding"]);
        const rounding = pickKnown(input.rounding, ["up", "down"], "down");
        const effect = { kind: "halveTriggeringDamage", rounding };
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "aura": {
        // Switches the caster's token aura on (or off) when the ability runs.
        // Token auras are a VTT placement feature; the runner forwards this to
        // the board via the setAura context hook. radius is clamped 1-20.
        const known = new Set(["kind", "enabled", "radius", "radiusAttribute", "color", "target", "text", "affects", "triggers", "trigger", "effects", "expires", "lifetime", "requires", "toggle", "potency", "followsAura", "autoOn", "id", "occupants", "marker", "excludeCaster"]);
        const enabled = input.enabled !== false;
        // radius: a number of squares, or a characteristic ("Reason": Mantle of Essence's "distance equal to your Reason").
        const ATTRIBUTES = { m: "Might", might: "Might", a: "Agility", agility: "Agility", r: "Reason", reason: "Reason", i: "Intuition", intuition: "Intuition", p: "Presence", presence: "Presence" };
        const radiusAttribute = ATTRIBUTES[asTrimmedString(input.radiusAttribute || (Number.isFinite(Number(input.radius)) ? "" : input.radius)).toLowerCase()] || "";
        const radius = Math.min(20, Math.max(1, asPosInt(input.radius, 1)));
        const effect = {
          kind: "aura",
          enabled,
          radius,
          target: pickKnown(input.target, ["self", "target"], "self"),
        };
        if (input.marker === true) effect.marker = true;
        if (input.excludeCaster === true) effect.excludeCaster = true;
        if (radiusAttribute) effect.radiusAttribute = radiusAttribute;
        // A name of its own, so that one ability can carry two auras (enemies in it take damage; allies in it gain
        // a surge). Without one, an ability has one aura and a second replaces the first.
        if (asTrimmedString(input.id)) effect.id = asTrimmedString(input.id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        // followsAura: inside = inside that aura of the user's at its size now (no ring of its own). autoOn: "combatStart".
        if (asTrimmedString(input.followsAura)) effect.followsAura = asTrimmedString(input.followsAura);
        if (asTrimmedString(input.autoOn).toLowerCase() === "combatstart") effect.autoOn = "combatStart";
        // potency: {occupants: -1} the potencies of creatures inside that it affects (Null Field); {against: 1} potencies
        // used by the owner and allies against creatures inside (Synaptic Break).
        if (input.potency && typeof input.potency === "object") {
          const potency = {};
          const occupants = Number.parseInt(input.potency.occupants, 10);
          const against = Number.parseInt(input.potency.against, 10);
          if (Number.isFinite(occupants) && occupants) potency.occupants = occupants;
          if (Number.isFinite(against) && against) potency.against = against;
          if (Object.keys(potency).length) effect.potency = potency;
        }
        // occupants: what holds for whoever is inside it right now (that it `affects`), and stops when they leave:
        // an edge or a bane on their rolls ("side": "against" for rolls made against them), concealment, speed,
        // ignoring difficult terrain.
        if (input.occupants && typeof input.occupants === "object") {
          const raw = input.occupants;
          const occupants = {};
          const modifier = pickKnownLoose(raw.modifier, ["edge", "bane", "doubleEdge", "doubleBane"], "");
          if (modifier) { occupants.modifier = modifier; if (asTrimmedString(raw.side).toLowerCase() === "against") occupants.side = "against"; }
          // Whose rolls against an occupant it is for, counted from the aura's owner ("enemies take a bane on ability
          // rolls made against you or any ally adjacent to you").
          const occupantsRolledBy = occupants.side === "against" ? normalizeRolledBy(raw.rolledBy) : "";
          if (occupantsRolledBy) occupants.rolledBy = occupantsRolledBy;
          const appliesTo = pickKnownLoose(raw.appliesTo, ["strikes", "melee", "ranged", "tests"], "");
          if (appliesTo) occupants.appliesTo = appliesTo;
          if (raw.concealed === true) occupants.concealed = true;
          if (raw.ignoreDifficultTerrain === true) occupants.ignoreDifficultTerrain = true;
          if (asInt(raw.speedBonus, 0)) occupants.speedBonus = asInt(raw.speedBonus, 0);
          if (asInt(raw.saveBonus, 0)) {
            const check = raw.ifBelow;
            const attribute = P.normalizeAttribute(check?.attribute || "");
            if (!check) occupants.saveBonus = asInt(raw.saveBonus, 0);
            else if (["Might", "Agility", "Reason", "Intuition", "Presence"].includes(attribute)
                && Number.isInteger(check.threshold)) {
              occupants.saveBonus = asInt(raw.saveBonus, 0);
              occupants.ifBelow = { attribute, threshold: check.threshold };
            } else warnings.push(path + ".occupants.ifBelow requires a characteristic and an integer threshold.");
          }
          if (Object.keys(occupants).length) effect.occupants = occupants;
          else warnings.push(`${path}.occupants: nothing in it is a standing rule (modifier, concealed, ignoreDifficultTerrain, speedBonus, saveBonus).`);
        }
        if (input.toggle === true) effect.toggle = true;
        // requires: the aura does nothing while it is not met (checked each time it would act).
        if (input.requires && typeof input.requires === "object") {
          const requires = {};
          const resourceMin = asNonNegInt(input.requires.resourceMin, 0);
          if (resourceMin) requires.resourceMin = resourceMin;
          if (input.requires.notDying === true) requires.notDying = true;
          if (Object.keys(requires).length) effect.requires = requires;
        }
        const color = asTrimmedString(input.color);
        if (color) effect.color = color;
        const text = asTrimmedString(input.text);
        if (text) effect.text = text;
        const affects = P.normalizeTargetPredicate(input.affects || input.creature || "");
        if (affects) effect.affects = affects;
        const auraTriggers = normalizeAuraTriggers(input.triggers || input.trigger, warnings, `${path}.triggers`);
        if (auraTriggers.length) effect.triggers = auraTriggers;
        if (Array.isArray(input.effects)) {
          effect.effects = normalizeEffectList(input.effects, warnings, `${path}.effects`);
          effect.effects.forEach((inner, innerIndex) => {
            if (inner && !P.ONGOING_EFFECT_KINDS.includes(inner.kind)) {
              warnings.push(`${path}.effects[${innerIndex}]: an aura cannot run "${inner.kind}" by itself; it is skipped. An aura runs: ${P.ONGOING_EFFECT_KINDS.join(", ")}.`);
            }
          });
        }
        const expires = normalizeTriggerLifetime(input.expires || input.lifetime, warnings, `${path}.expires`);
        if (expires) effect.expires = expires;
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      case "endConditionChoice": {
        // Choose one effect to end, a save-ends or end-of-turn one, on the user or a creature in its aura (Reorder).
        const among = input.among && typeof input.among === "object" ? input.among : {};
        return { kind: "endConditionChoice", among: { includeSelf: among.includeSelf !== false, whose: asTrimmedString(among.whose) === "any" ? "any" : "ally", ...(among.aura ? { aura: among.aura === true ? true : asTrimmedString(among.aura) } : {}) } };
      }
      case "auraSize": {
        // A named aura of the user's grows or shrinks until combatEnd or the user's next turnStart.
        const effect = { kind: "auraSize", aura: asTrimmedString(input.aura || input.name), by: Number.parseInt(input.by ?? input.amount, 10) || 0, until: asTrimmedString(input.until) || "combatEnd" };
        if (!effect.aura) warnings.push(`${path}: auraSize needs the aura's ability name ("aura": "Null Field").`);
        if (!effect.by) warnings.push(`${path}: auraSize needs "by" (e.g. 1).`);
        return effect;
      }
      case "other": {
        const known = new Set(["kind", "text"]);
        const effect = { kind: "other", text: asTrimmedString(input.text) };
        if (!effect.text) warnings.push(`${path}: "other" effect has no text — runtime will print as "(other)".`);
        const extras = pickExtras(input, known);
        if (extras) effect._extra = extras;
        return effect;
      }
      default:
        return null;
    }
  }

  function normalizeSpendMaxAmount(value) {
    const text = asTrimmedString(value).toLowerCase();
    if (text === "available") return "available";
    const parsed = asPosInt(value, 0);
    return parsed > 0 ? parsed : 0;
  }

  function normalizeSpendConfig(input, warnings, path) {
    const config = {
      resource: asTrimmedString(input.resource),
      amount: asPosInt(input.amount ?? input.minAmount, 1),
      maxAmount: normalizeSpendMaxAmount(input.maxAmount),
      perAmount: asPosInt(input.perAmount, 1),
      prompt: asTrimmedString(input.prompt),
    };
    if (input.allowOverride === true) config.allowOverride = true;
    // Squares for each point spent equal to a characteristic ("twice your Reason instead": Reason more for 1).
    const perAttribute = input.perAttribute ? P.normalizeAttribute(input.perAttribute) : "";
    if (perAttribute) config.perAttribute = perAttribute;
    if (!config.resource) warnings.push(`${path}: spend missing resource name.`);
    return config;
  }

  // ---------- blocks ----------

  function normalizeCount(value) {
    if (typeof value === "number" || (typeof value === "string" && /^\d+$/.test(String(value).trim()))) {
      return { value: Math.max(0, asInt(value, 1)), mode: "exact" };
    }
    if (value && typeof value === "object") {
      // After a power roll: how many, by the tier it landed on ([1, 2, 3]).
      if (Array.isArray(value.byTier) && value.byTier.length === 3) {
        return { value: Math.max(1, asInt(value.byTier[2], 1)), mode: pickKnown(value.mode, ["exact", "upTo", "all"], "upTo"), byTier: value.byTier.map((n) => Math.max(0, asInt(n, 0))) };
      }
      if (value.upTo !== undefined) return { value: Math.max(0, asInt(value.upTo, 1)), mode: "upTo" };
      if (value.exact !== undefined) return { value: Math.max(0, asInt(value.exact, 1)), mode: "exact" };
      if (value.value !== undefined) {
        return {
          value: Math.max(0, asInt(value.value, 1)),
          mode: pickKnown(value.mode, ["exact", "upTo", "all"], "exact"),
        };
      }
    }
    if (typeof value === "string") {
      const lower = value.trim().toLowerCase();
      if (lower === "one") return { value: 1, mode: "exact" };
      if (lower === "self") return { value: 1, mode: "exact" };
      if (lower === "each" || lower === "all") return { value: 0, mode: "all" };
    }
    return { value: 1, mode: "exact" };
  }

  // Numeric fields can read a bounded value at use time while old recipes keep their literals.
  function normalizeActionNumber(value, warnings, path) {
    if (!value || typeof value !== "object") return asNonNegInt(value, 0);
    const sources = ["attribute", "level", "currentResource", "victories", "abilityRange", "rollTotal", "rollTier", "triggerAmount"];
    if (!sources.includes(value.source) || (["attribute", "abilityRange"].includes(value.source) && !asTrimmedString(value.name))) {
      warnings.push(path + ": expected a numeric reference with a supported source and name.");
      return 0;
    }
    const ref = { source: value.source };
    if (["attribute", "abilityRange"].includes(value.source)) ref.name = asTrimmedString(value.name);
    for (const key of ["multiply", "add", "min", "max"]) {
      if (Number.isSafeInteger(value[key])) ref[key] = value[key];
    }
    return ref;
  }

  function normalizeDistance(value, warnings, path) {
    if (!value) return null;
    if (typeof value === "string") {
      return { form: "ranged", value: 0, raw: value.trim() };
    }
    if (typeof value !== "object") return null;
    const form = pickKnown(value.form, P.DISTANCE_FORMS, "ranged");
    if (!P.DISTANCE_FORMS.includes(value.form) && value.form) {
      warnings.push(`${path}: unknown distance form "${value.form}", defaulting to ranged.`);
    }
    return {
      form,
      value: normalizeActionNumber(value.value, warnings, path + ".value"),
      secondary: asNonNegInt(value.secondary, 0),
      within: normalizeActionNumber(value.within, warnings, path + ".within"),
    };
  }

  function normalizeTargetBlock(input, warnings, path) {
    const known = new Set([
      "type", "id", "name", "mode", "predicate", "creature", "count", "optional",
      "distance", "range", "selectionGuide", "shape", "size", "width", "height", "length", "note",
      "promptTitle", "promptText", "excludeGroups", "excludeGroup",
      "rangeOrigin", "structure", "wallColor", "wallType", "wallStamina", "wallRule", "near", "oncePer",
    ]);
    known.add("eligible");
    known.add("extraCost");
    const mode = pickKnown(input.mode, P.TARGET_MODES, "token");
    const predicateRaw = input.predicate || input.creature || "creature";
    const predicate = P.normalizeTargetPredicate(predicateRaw);
    const count = normalizeCount(input.count);
    if (input.count?.value && typeof input.count.value === "object") count.value = normalizeActionNumber(input.count.value, warnings, path + ".count.value");
    const block = {
      type: "target",
      id: input.id || createId("target"),
      name: asTrimmedString(input.name) || "primary",
      mode,
      predicate,
      count,
      optional: asBool(input.optional),
    };
    if (input.extraCost) {
      const { after, amount, resource } = input.extraCost;
      if (mode === "token" && Number.isInteger(after) && after >= 0 && Number.isInteger(amount)
          && amount > 0 && asTrimmedString(resource).toLowerCase() === "malice") {
        block.extraCost = { after, amount, resource: "Malice" };
      } else warnings.push(path + ".extraCost needs token selection, a nonnegative number of included targets and a positive Malice price.");
    }
    if (Array.isArray(input.eligible)) {
      block.eligible = input.eligible.flatMap(rule => {
        if (!rule || typeof rule !== "object") return [];
        const clause = {};
        if (["ally", "enemy", "self"].includes(rule.relation)) clause.relation = rule.relation;
        if (["object", "creature"].includes(rule.kind)) clause.kind = rule.kind;
        if (rule.casterSizeOrSmaller === true) clause.casterSizeOrSmaller = true;
        if (rule.grounded === true) clause.grounded = true;
        if (rule.maxSizeFrom?.attribute && P.ATTRIBUTES.includes(rule.maxSizeFrom.attribute)) {
          clause.maxSizeFrom = { attribute: rule.maxSizeFrom.attribute, minimum: asNonNegInt(rule.maxSizeFrom.minimum, 0) };
        }
        for (const key of ["condition", "role"]) if (asTrimmedString(rule[key])) clause[key] = asTrimmedString(rule[key]).toLowerCase();
        return Object.keys(clause).length ? [clause] : [];
      });
      if (block.eligible.length !== input.eligible.length) warnings.push(path + ".eligible contains an empty target rule.");
    }
    const promptTitle = asTrimmedString(input.promptTitle);
    const promptText = asTrimmedString(input.promptText);
    if (promptTitle) block.promptTitle = promptTitle;
    if (promptText) block.promptText = promptText;
    // Splash: the creatures near an earlier group ("each enemy adjacent to the target"), pre-picked for the user to
    // confirm. Token mode only.
    if (input.near !== undefined && input.near !== null) {
      if (typeof input.near !== "object" || Array.isArray(input.near)) {
        warnings.push(`${path}.near: must be an object such as { "group": "primary", "within": 1 }.`);
      } else if (mode !== "token") {
        warnings.push(`${path}.near: only works on a token target block.`);
      } else {
        // `teleport: true`: next to the square this ability's last teleport left or landed in (Burning Ash), not a group.
        const near = input.near.teleport === true || input.near.teleport === "landing"
          ? { teleport: input.near.teleport, within: asNonNegInt(input.near.within, 1) }
          : { group: asTrimmedString(input.near.group) || "primary", within: asNonNegInt(input.near.within, 1) };
        if (input.near.includeSelf === true) near.includeSelf = true;
        // `max`: at most that many (none: everyone who fits). Burning Ash: 1 (November 11, 2026).
        const max = asNonNegInt(input.near.max, 0);
        if (max > 0) near.max = max;
        // confirm false: when there is nothing to choose (no more fit than `max`), they are taken with no
        // "confirm the targets" step. More fit than `max`: the user still picks.
        if (input.near.confirm === false) near.confirm = false;
        block.near = near;
      }
    }
    // "The first time on a turn..." (Brandon, November 10, 2026, Sharon's Burning Ash): once per turn/round/encounter,
    // for the user (default) or for each creature. Defaults: scope "turn", key the block's name, per "user".
    if (input.oncePer !== undefined && input.oncePer !== null) {
      if (typeof input.oncePer !== "object" || Array.isArray(input.oncePer)) {
        warnings.push(`${path}.oncePer: must be an object such as { "scope": "turn", "key": "burning-ash" }.`);
      } else if (mode !== "token") {
        warnings.push(`${path}.oncePer: only works on a token target block.`);
      } else {
        const scopeRaw = P.normalizeLimitScope(input.oncePer.scope) || asTrimmedString(input.oncePer.scope).toLowerCase();
        if (scopeRaw && !["turn", "round", "encounter"].includes(scopeRaw)) {
          warnings.push(`${path}.oncePer.scope: "${scopeRaw}" is not turn, round or encounter; using turn.`);
        }
        const perRaw = asTrimmedString(input.oncePer.per).toLowerCase();
        if (perRaw && !["user", "target"].includes(perRaw)) {
          warnings.push(`${path}.oncePer.per: "${perRaw}" is not user or target; using user.`);
        }
        block.oncePer = {
          scope: ["turn", "round", "encounter"].includes(scopeRaw) ? scopeRaw : "turn",
          key: asTrimmedString(input.oncePer.key) || block.name,
          per: perRaw === "target" ? "target" : "user",
        };
      }
    }
    if (input.rangeOrigin !== undefined && input.rangeOrigin !== null) {
      const rangeOrigin = typeof input.rangeOrigin === "string" ? input.rangeOrigin.trim() : "";
      if (rangeOrigin) {
        block.rangeOrigin = rangeOrigin;
      } else if (input.rangeOrigin !== "") {
        warnings.push(`${path}.rangeOrigin: must be "self" or the name of an earlier target/area block.`);
      }
    }
    const excludeGroups = Array.isArray(input.excludeGroups)
      ? input.excludeGroups.map((group) => asTrimmedString(group)).filter(Boolean)
      : asTrimmedString(input.excludeGroup)
        ? [asTrimmedString(input.excludeGroup)]
        : [];
    if (excludeGroups.length) block.excludeGroups = excludeGroups;
    let distance = normalizeDistance(input.distance, warnings, `${path}.distance`);
    const legacyRange = asNonNegInt(input.range, 0);
    const rawGuide = input.selectionGuide && typeof input.selectionGuide === "object"
      ? input.selectionGuide
      : null;
    const guideRange = asNonNegInt(rawGuide?.range, 0);
    if (!distance && (guideRange || legacyRange)) {
      distance = {
        form: mode === "area" ? pickKnown(input.shape, P.AREA_SHAPES, "cube") : "ranged",
        value: mode === "area" ? 0 : (guideRange || legacyRange),
        secondary: 0,
        within: mode === "area" ? (guideRange || legacyRange) : 0,
      };
    }
    if (distance) block.distance = distance;
    if (legacyRange) block.range = legacyRange;
    if (guideRange) {
      block.selectionGuide = {
        range: guideRange,
        form: asTrimmedString(rawGuide?.form) || distance?.form || (mode === "area" ? "cube" : "ranged"),
        enforce: false,
      };
    }
    if (mode === "area") {
      block.shape = pickKnown(input.shape, P.AREA_SHAPES, "cube");
      if (input.shape && !P.AREA_SHAPES.includes(input.shape)) {
        warnings.push(`${path}: unknown area shape "${input.shape}", defaulting to cube.`);
      }
      block.size = asPosInt(input.size, 3);
      if (block.shape === "rectangle") {
        block.width = asPosInt(input.width, block.size);
        block.height = asPosInt(input.height, block.size);
      }
      if (block.shape === "line" || block.shape === "wall") {
        block.length = asPosInt(input.length, block.size);
      }
      if (block.shape === "wall") {
        if (asBool(input.structure)) block.structure = true;
        if (input.wallRule && block.structure) {
          const raw = input.wallRule;
          const rule = {};
          for (const key of ["passAllies", "clearOccupied", "untilDying", "untilEncounterEnd"]) {
            if (raw[key] === true) rule[key] = true;
          }
          for (const key of ["onAdjacent", "onForcedContact"]) {
            const check = raw[key];
            if (!check) continue;
            const attribute = P.normalizeAttribute(check.attribute);
            const condition = P.normalizeCondition(check.condition);
            if (!P.ATTRIBUTES.includes(attribute) || attribute === "Strongest" || !P.CONDITIONS.includes(condition)
              || !["weak", "average", "strong"].includes(check.level) || check.duration !== "saveEnds") {
              warnings.push(path + ".wallRule." + key + " needs a characteristic, potency level and saveEnds condition.");
              continue;
            }
            rule[key] = { attribute, level: check.level, condition, duration: "saveEnds" };
          }
          if (Object.keys(rule).length) block.wallRule = rule;
        }
        const wallColor = asTrimmedString(input.wallColor);
        if (wallColor) block.wallColor = wallColor;
        // What it takes to break the wall, when the ability's text says: "a wall of stone" is
        // wallType "stone" (glass, wood, stone or metal); "each square has 15 Stamina" is
        // wallStamina 15. Used only by a wall with structure: true. Neither means not breakable.
        const wallType = asTrimmedString(input.wallType).toLowerCase();
        if (["glass", "wood", "stone", "metal"].includes(wallType)) block.wallType = wallType;
        else if (wallType) warnings.push(`${path}: wallType "${wallType}" is not glass, wood, stone or metal; ignored.`);
        const wallStamina = Number(input.wallStamina);
        if (Number.isInteger(wallStamina) && wallStamina >= 1 && wallStamina <= 999) block.wallStamina = wallStamina;
        else if (input.wallStamina !== undefined && input.wallStamina !== null && input.wallStamina !== "") warnings.push(`${path}: wallStamina must be a whole number from 1 to 999; ignored.`);
      }
    }
    if (input.note) block.note = asTrimmedString(input.note);
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  function normalizeTier(input, warnings, path) {
    if (!input || typeof input !== "object") return { effects: [] };
    return { effects: normalizeEffectList(input.effects, warnings, `${path}.effects`) };
  }

  // A bonus written on the roll itself, given when something is true of the target (or of the user): an edge against a
  // prone target, +2 damage with an ally next to it. `when` takes the facts `ifTarget` takes; without `when` it is
  // always given. It shows in the roll window as a lit chip the user can switch off (or on, when the board cannot tell).
  function normalizeRollBonus(input, warnings, path) {
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: a roll bonus must be an object.`);
      return null;
    }
    const word = asTrimmedString(input.modifier || input.give).toLowerCase().replace(/[^a-z]/g, "");
    const modifier = { edge: "edge", bane: "bane", doubleedge: "doubleEdge", doublebane: "doubleBane" }[word] || "";
    const damage = asInt(input.damage !== undefined ? input.damage : input.damageBonus, 0);
    const potency = asInt(input.potency !== undefined ? input.potency : input.potencyBonus, 0);
    const tierRaw = asInt(input.tier, 0);
    const tier = tierRaw >= 1 && tierRaw <= 3 ? tierRaw : 0;
    if (!modifier && !damage && !potency && !tier) {
      warnings.push(`${path}: give "modifier" (edge, bane, doubleEdge, doubleBane), "damage", "potency" or "tier".`);
      return null;
    }
    const bonus = { label: asTrimmedString(input.label) || "Bonus" };
    if (tier) bonus.tier = tier;
    if (modifier) bonus.modifier = modifier;
    if (damage) bonus.damage = damage;
    if (potency) bonus.potency = potency;
    if (input.when && typeof input.when === "object") bonus.when = normalizeTargetTest(input.when, warnings, `${path}.when`, "bonus");
    return bonus;
  }

  function normalizePowerRollBlock(input, warnings, path) {
    const known = new Set(["type", "id", "attribute", "bonus", "flatBonus", "target", "tiers", "rollFormula", "note", "whenWinded"]);
    for (const key of ["targetTiers", "rollMode", "allowCritical", "oncePerRoll", "edge", "bane", "bonuses"]) known.add(key);
    const tiersInput = input.tiers && typeof input.tiers === "object" ? input.tiers : {};
    const tiers = {};
    for (const key of P.TIER_KEYS) {
      const legacy = Object.entries(P.LEGACY_TIER_KEYS).find(([, mapped]) => mapped === key)?.[0];
      const source = tiersInput[key] || (legacy && tiersInput[legacy]) || {};
      tiers[key] = normalizeTier(source, warnings, `${path}.tiers.${key}`);
    }
    const attribute = P.normalizeAttributeOrList
      ? P.normalizeAttributeOrList(input.attribute || "Strongest")
      : P.normalizeAttribute(input.attribute || "Strongest");
    const block = {
      type: "powerRoll",
      id: input.id || createId("powerroll"),
      attribute,
      bonus: asInt(input.bonus, 0),
      target: normalizeTargetRef(input.target),
      rollFormula: asTrimmedString(input.rollFormula) || "2d10",
      tiers,
    };
    if (input.targetTiers === true) block.targetTiers = true;
    // The roll starts with this many edges or banes (the runner always read these; the schema used to drop them).
    const startEdge = Math.min(2, asNonNegInt(input.edge, 0));
    const startBane = Math.min(2, asNonNegInt(input.bane, 0));
    if (startEdge) block.edge = startEdge;
    if (startBane) block.bane = startBane;
    if (Array.isArray(input.bonuses)) {
      const bonuses = input.bonuses
        .map((raw, index) => normalizeRollBonus(raw, warnings, `${path}.bonuses[${index}]`))
        .filter(Boolean);
      if (bonuses.length) block.bonuses = bonuses;
    }
    if (input.rollMode === "individual") block.rollMode = "individual";
    if (input.allowCritical === false) block.allowCritical = false;
    if (input.oncePerRoll && typeof input.oncePerRoll === "object") {
      block.oncePerRoll = {};
      for (const tier of P.TIER_KEYS) {
        if (Array.isArray(input.oncePerRoll[tier])) block.oncePerRoll[tier] = normalizeEffectList(input.oncePerRoll[tier], warnings, path + ".oncePerRoll." + tier);
      }
    }
    // Monster-friendly: literal roll bonus. When present, runner uses this
    // INSTEAD of resolving `attribute` via context.getAttributeBonus(). PCs
    // continue using the attribute path; they don't author this field.
    if (input.flatBonus !== undefined && input.flatBonus !== null && input.flatBonus !== "") {
      block.flatBonus = asInt(input.flatBonus, 0);
    }
    // Optional override values used when the actor is winded (HP <= floor(maxHP/2)).
    // Shallow-merged over the base block at runtime. Both PCs and monsters can use it.
    const wWinded = normalizeWhenWinded(input.whenWinded, warnings, `${path}.whenWinded`, "powerRoll");
    if (wWinded) block.whenWinded = wWinded;
    if (input.note) block.note = asTrimmedString(input.note);
    const attrValid = Array.isArray(attribute)
      ? attribute.every((a) => P.ATTRIBUTES.includes(a))
      : P.ATTRIBUTES.includes(attribute);
    if (!attrValid) {
      warnings.push(`${path}: attribute "${JSON.stringify(attribute)}" not in registry.`);
    }
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  // Normalize a `whenWinded` override sub-object. Allowed fields differ by host
  // block type. We intentionally keep validation light: unknown fields stay in
  // _extra so authors can experiment, but we surface a warning.
  function normalizeWhenWinded(input, warnings, path, hostType) {
    if (!input || typeof input !== "object") return null;
    const out = {};
    if (hostType === "powerRoll") {
      if (input.bonus !== undefined && input.bonus !== null) out.bonus = asInt(input.bonus, 0);
      if (input.flatBonus !== undefined && input.flatBonus !== null && input.flatBonus !== "") {
        out.flatBonus = asInt(input.flatBonus, 0);
      }
      if (input.attribute) {
        out.attribute = P.normalizeAttributeOrList
          ? P.normalizeAttributeOrList(input.attribute)
          : P.normalizeAttribute(input.attribute);
      }
      if (input.target !== undefined && input.target !== null) out.target = normalizeTargetRef(input.target);
      if (input.tiers && typeof input.tiers === "object") {
        const tiers = {};
        for (const key of P.TIER_KEYS) {
          if (input.tiers[key]) tiers[key] = normalizeTier(input.tiers[key], warnings, `${path}.tiers.${key}`);
        }
        if (Object.keys(tiers).length) out.tiers = tiers;
      }
    } else if (hostType === "effect") {
      if (Array.isArray(input.effects)) {
        out.effects = normalizeEffectList(input.effects, warnings, `${path}.effects`);
      }
      if (input.target !== undefined && input.target !== null) out.target = normalizeTargetRef(input.target);
    }
    return Object.keys(out).length ? out : null;
  }

  function normalizeEffectBlock(input, warnings, path) {
    const known = new Set(["type", "id", "target", "effects", "note", "whenWinded"]);
    const block = {
      type: "effect",
      id: input.id || createId("effect"),
      target: normalizeTargetRef(input.target),
      effects: normalizeEffectList(input.effects, warnings, `${path}.effects`),
    };
    if (!block.effects.length) warnings.push(`${path}: effect block has no effects.`);
    if (input.note) block.note = asTrimmedString(input.note);
    const wWinded = normalizeWhenWinded(input.whenWinded, warnings, `${path}.whenWinded`, "effect");
    if (wWinded) block.whenWinded = wWinded;
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  // Recognized event keys for trigger blocks. The board's AbilityTriggerBus
  // fires these names — keep this list in sync with the fan-out sites in
  // board-interactions.js (handleAutomationDamageRequest, transitionToActiveTurn,
  // end-of-turn flow, vtt:token-moved listener).
  const TRIGGER_EVENTS = [
    "fall",
    "damage",
    "damageDealt",
    "staminaChange",
    "staminaZero",
    "turnStart",
    "turnEnd",
    "roundStart",
    "roundEnd",
    "combatStart",
    "combatEnd",
    "move",
    "forcedMovement",
    "forcedMovementDealt",
    "actionUsed",
    "powerRoll",
    "abilityTest",
    "abilityRoll",
    // The dice of an ability roll or a test are on the table and nothing is accepted yet: the moment to react to
    // somebody's roll. What a reaction puts on the roller reaches the open roll window.
    "rollMade",
    "potency",
    "markApplied",
    // Phase 6: a creature is picked as a target (before any roll; "when targeted" interrupts); a condition is
    // gained or ends on a creature; a save against a condition fails or succeeds.
    "targeted",
    "conditionGained",
    "conditionEnded",
    "saveFailed",
    "saveSucceeded",
    // A creature moves onto this token's squares (within 0) or comes within N squares of it, by any movement
    // (walks, shifts, pushes, teleports): traps, pressure plates, hazards.
    "entersSpace",
    // Stamina first drops to half or less; to 0 or less; the Director spends Malice. The board has always sent these
    // (heroic resource rules use them); a trigger card can now watch for them too.
    "winded",
    "dying",
    "maliceSpent",
  ];

  // The `whose` filter answers "whose event is this?" relative to the caster
  // and the runner's previously-named target groups.
  const WHOSE_VALUES = ["self", "ally", "enemy", "target", "judgedTarget", "markSource", "any"];
  const TRIGGER_LIFETIME_WHOSE_VALUES = ["self", "ally", "enemy", "target", "any"];
  const STAMINA_DIRECTIONS = ["down", "up", "either"];
  const TRIGGER_LIFETIME_EVENTS = ["turnStart", "turnEnd", "roundStart", "roundEnd", "combatStart", "combatEnd"];
  const AURA_TRIGGER_EVENTS = [...TRIGGER_EVENTS, "enter", "occupantTurnStart", "occupantTurnEnd"];

  function normalizeWhoseValue(value) {
    const raw = asTrimmedString(value);
    if (!raw) return "";
    const match = WHOSE_VALUES.find((item) => item.toLowerCase() === raw.toLowerCase());
    return match || "";
  }

  function normalizeTriggerMatch(input, warnings, path) {
    if (!input || typeof input !== "object") return null;
    const rawEvent = asTrimmedString(input.event).toLowerCase();
    if (!rawEvent) return null;
    const event = TRIGGER_EVENTS.find((e) => e.toLowerCase() === rawEvent) || P.normalizeMoment(rawEvent);
    if (!event) {
      warnings.push(`${path}.event: unknown trigger event "${input.event}". Known: ${TRIGGER_EVENTS.join(", ")}.`);
      return null;
    }
    const filterInput = input.filter && typeof input.filter === "object" ? input.filter : {};
    const filter = {};
    const whoseRaw = asTrimmedString(filterInput.whose);
    if (whoseRaw) {
      const whose = normalizeWhoseValue(whoseRaw);
      if (whose) {
        filter.whose = whose;
      } else {
        warnings.push(`${path}.filter.whose: "${filterInput.whose}" not in ${WHOSE_VALUES.join("/")}.`);
        filter.whose = "any";
      }
    }
    if (filter.whose === "target") {
      const ref = asTrimmedString(filterInput.targetGroup) || asTrimmedString(filterInput.group);
      if (ref) filter.targetGroup = ref;
    }
    const targetWhoseRaw = asTrimmedString(filterInput.targetWhose);
    if (targetWhoseRaw) {
      const targetWhose = normalizeWhoseValue(targetWhoseRaw);
      if (targetWhose) {
        filter.targetWhose = targetWhose;
      } else {
        warnings.push(`${path}.filter.targetWhose: "${filterInput.targetWhose}" not in ${WHOSE_VALUES.join("/")}.`);
      }
    }
    // Distance band (Layer 1): event fires only when the caster is within /
    // beyond N squares of the other token in the event. Works for any event.
    if (filterInput.withinSquares != null && filterInput.withinSquares !== "") {
      filter.withinSquares = normalizeActionNumber(filterInput.withinSquares, warnings, path + ".filter.withinSquares");
    }
    if (filterInput.minSquares != null && filterInput.minSquares !== "") {
      filter.minSquares = asNonNegInt(filterInput.minSquares, 0);
    }
    if (filterInput.includeResisted === true) filter.includeResisted = true;
    // Only when the caster (includeSelf) or a creature in its aura ("aura": "Null Field") has an effect a save ends or
    // that ends at the end of its turn (Reorder).
    if (filterInput.endableConditionIn && typeof filterInput.endableConditionIn === "object") {
      const spec = filterInput.endableConditionIn;
      filter.endableConditionIn = { includeSelf: spec.includeSelf !== false, whose: asTrimmedString(spec.whose) === "any" ? "any" : "ally", ...(spec.aura ? { aura: spec.aura === true ? true : asTrimmedString(spec.aura) } : {}) };
    }
    // Only while the caster has N or more heroic resource (the most it was this turn).
    if (filterInput.resourceMin != null && filterInput.resourceMin !== "") {
      filter.resourceMin = asNonNegInt(filterInput.resourceMin, 0);
    }
    // The creature in the event is inside one of the caster's auras (true) or the named one ("Null Field").
    if (filterInput.insideAura) {
      filter.insideAura = filterInput.insideAura === true ? true : asTrimmedString(filterInput.insideAura);
    }
    // Universal caster-state gates (any event). `excludeSelf` skips events the
    // caster themself caused ("another hero..." triggers — whose:"ally" is a
    // pure team check and includes self). `casterHasNotActed` only arms while
    // the caster has not yet taken their turn this combat round.
    if (filterInput.excludeSelf === true) filter.excludeSelf = true;
    if (filterInput.casterHasNotActed === true) filter.casterHasNotActed = true;
    if (event === "damage" || event === "damageDealt") {
      const minAmount = asNonNegInt(filterInput.minAmount, 0);
      if (minAmount) filter.minAmount = minAmount;
      const maxAmount = asNonNegInt(filterInput.maxAmount, 0);
      if (maxAmount) filter.maxAmount = maxAmount;
      // Only damage that has (true) or has not (false) a surge in it. (The guide listed it; only heroic resource
      // rules read it.)
      if (filterInput.includesSurge !== undefined && filterInput.includesSurge !== null) filter.includesSurge = Boolean(filterInput.includesSurge);
      const dtList = Array.isArray(filterInput.damageType)
        ? filterInput.damageType
        : filterInput.damageType !== undefined && filterInput.damageType !== null
          ? [filterInput.damageType]
          : [];
      const damageTypes = dtList
        .map((t) => asTrimmedString(t).toLowerCase())
        .filter(Boolean);
      if (damageTypes.length) filter.damageType = damageTypes;
      const actionKind = asTrimmedString(filterInput.actionKind);
      if (actionKind) filter.actionKind = actionKind;
      const costIncludes = asTrimmedString(filterInput.costIncludes || filterInput.resourceCostIncludes);
      if (costIncludes) filter.costIncludes = costIncludes;
      const keywordsAny = Array.isArray(filterInput.keywordsAny)
        ? filterInput.keywordsAny.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean)
        : [];
      if (keywordsAny.length) filter.keywordsAny = keywordsAny;
    }
    if (event === "staminaChange" || event === "staminaZero") {
      const dirRaw = asTrimmedString(filterInput.direction).toLowerCase();
      if (dirRaw && !STAMINA_DIRECTIONS.includes(dirRaw)) {
        warnings.push(`${path}.filter.direction: "${filterInput.direction}" not in ${STAMINA_DIRECTIONS.join("/")}.`);
      }
      filter.direction = STAMINA_DIRECTIONS.includes(dirRaw) ? dirRaw : "either";
    }
    if (event === "actionUsed") {
      const actionKind = asTrimmedString(filterInput.actionKind);
      if (actionKind) filter.actionKind = actionKind;
      const costIncludes = asTrimmedString(filterInput.costIncludes || filterInput.resourceCostIncludes);
      if (costIncludes) filter.costIncludes = costIncludes;
      if (filterInput.lineOfEffectTo) filter.lineOfEffectTo = asTrimmedString(filterInput.lineOfEffectTo);
      const keywordsAny = Array.isArray(filterInput.keywordsAny)
        ? filterInput.keywordsAny.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean)
        : [];
      if (keywordsAny.length) filter.keywordsAny = keywordsAny;
    }
    if (event === "targeted") {
      const actionKind = asTrimmedString(filterInput.actionKind);
      if (actionKind) filter.actionKind = actionKind;
      const costIncludes = asTrimmedString(filterInput.costIncludes || filterInput.resourceCostIncludes);
      if (costIncludes) filter.costIncludes = costIncludes;
      if (filterInput.lineOfEffectTo) filter.lineOfEffectTo = asTrimmedString(filterInput.lineOfEffectTo);
      const keywordsAny = Array.isArray(filterInput.keywordsAny)
        ? filterInput.keywordsAny.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean)
        : [];
      if (keywordsAny.length) filter.keywordsAny = keywordsAny;
    }
    if (event === "entersSpace") {
      filter.within = asNonNegInt(filterInput.within, 0);
      if (asTrimmedString(filterInput.alsoWithinName)) filter.alsoWithinName = asTrimmedString(filterInput.alsoWithinName);
    }
    if (["conditionGained", "conditionEnded", "saveFailed", "saveSucceeded"].includes(event)) {
      // Which condition (name, the text of an "other" condition, or a buff's label); none = any.
      const conditionName = normalizeTextList(filterInput.conditionName ?? filterInput.condition);
      if (conditionName.length) filter.conditionName = conditionName;
    }
    if (event === "powerRoll" || event === "abilityTest" || event === "abilityRoll" || event === "rollMade") {
      const actionKind = asTrimmedString(filterInput.actionKind);
      if (actionKind) filter.actionKind = actionKind;
      const costIncludes = asTrimmedString(filterInput.costIncludes || filterInput.resourceCostIncludes);
      if (costIncludes) filter.costIncludes = costIncludes;
      const attribute = asTrimmedString(filterInput.attribute);
      if (attribute) filter.attribute = attribute;
      const tier = asTrimmedString(filterInput.tier);
      if (tier) filter.tier = tier;
      const minTotal = asNonNegInt(filterInput.minTotal, 0);
      if (minTotal) filter.minTotal = minTotal;
      const maxTotal = asNonNegInt(filterInput.maxTotal, 0);
      if (maxTotal) filter.maxTotal = maxTotal;
      const keywordsAny = Array.isArray(filterInput.keywordsAny)
        ? filterInput.keywordsAny.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean)
        : [];
      if (keywordsAny.length) filter.keywordsAny = keywordsAny;
    }
    if (event === "potency") {
      const attribute = asTrimmedString(filterInput.attribute);
      if (attribute) filter.attribute = attribute;
      const level = asTrimmedString(filterInput.level);
      if (level) filter.level = level;
      const maxTargets = asNonNegInt(filterInput.maxTargets, 0);
      if (maxTargets) filter.maxTargets = maxTargets;
      const minTargets = asNonNegInt(filterInput.minTargets, 0);
      if (minTargets) filter.minTargets = minTargets;
    }
    if (event === "markApplied") {
      const markType = asTrimmedString(filterInput.markType);
      if (markType) filter.markType = markType;
    }
    if (event === "markApplied" || event === "damage" || event === "targeted") {
      const source = asTrimmedString(filterInput.source);
      if (source) {
        filter.source = normalizeWhoseValue(source) || source;
        if (!normalizeWhoseValue(source)) warnings.push(`${path}.filter.source: unknown source "${source}".`);
      }
    }
    if (filterInput.rangeToTarget === true) filter.rangeToTarget = true;
    if (event === "forcedMovement" && filterInput.rangeAtStart === true) {
      filter.rangeAtStart = true;
      filter.rangeToTarget = true;
    }
    if (event === "damage" && filterInput.byAnother === true) filter.byAnother = true;
    if (["damage","staminaChange"].includes(event) && ["alreadyWinded","notDying"].includes(filterInput.targetStamina)) {
      filter.targetStamina = filterInput.targetStamina;
    }
    if (event === "damage" && asTrimmedString(filterInput.targetName)) filter.targetName = asTrimmedString(filterInput.targetName);
    if ((event === "damage" || event === "damageDealt") && Array.isArray(filterInput.keywordsAll)) {
      const all = filterInput.keywordsAll.map(k => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean);
      if (all.length) filter.keywordsAll = all;
    }
    if (asTrimmedString(filterInput.unlessCondition)) filter.unlessCondition = asTrimmedString(filterInput.unlessCondition);
    if (event === "targeted" && asNonNegInt(filterInput.approachMin, 0)) filter.approachMin = asNonNegInt(filterInput.approachMin, 0);
    if (event === "move") {
      if (asTrimmedString(filterInput.endsNextTo)) filter.endsNextTo = asTrimmedString(filterInput.endsNextTo);
      if (filterInput.leavesAdjacency) filter.leavesAdjacency = true;
      if (filterInput.entersAdjacency) filter.entersAdjacency = true;
      // A teleport counts as a move for this watch. (The board has always looked for this; the schema dropped it.)
      if (filterInput.teleport === true) filter.teleport = true;
    }
    if (event === "move" || event === "forcedMovement" || event === "forcedMovementDealt") {
      if (filterInput.vertical === true) filter.vertical = true;
      if (filterInput.byAnother === true) filter.byAnother = true;
      if (filterInput.sizeOne === true) filter.sizeOne = true;
      if (filterInput.rangeToMover === true) filter.rangeToMover = true;
      const minDistance = asNonNegInt(filterInput.minDistance, 0);
      if (minDistance) filter.minDistance = minDistance;
      const maxDistance = asNonNegInt(filterInput.maxDistance, 0);
      if (maxDistance) filter.maxDistance = maxDistance;
      const verb = asTrimmedString(filterInput.verb);
      if (verb) filter.verb = verb;
    }
    return { event, filter };
  }

  function normalizeTriggerLifetime(input, warnings, path) {
    if (!input || typeof input !== "object") return null;
    const rawEvent = asTrimmedString(input.event).toLowerCase();
    if (!rawEvent) return null;
    const event = TRIGGER_LIFETIME_EVENTS.find((e) => e.toLowerCase() === rawEvent) || P.normalizeMoment(rawEvent);
    if (!event) {
      warnings.push(`${path}.event: "${input.event}" not in ${TRIGGER_LIFETIME_EVENTS.join("/")}.`);
      return null;
    }
    const expires = {
      event,
      whose: "any",
      count: Math.max(1, asNonNegInt(input.count, 1)),
    };
    const whoseRaw = asTrimmedString(input.whose);
    if (whoseRaw) {
      const whose = normalizeWhoseValue(whoseRaw);
      if (whose && TRIGGER_LIFETIME_WHOSE_VALUES.includes(whose)) {
        expires.whose = whose;
      } else {
        warnings.push(`${path}.whose: "${input.whose}" not in ${TRIGGER_LIFETIME_WHOSE_VALUES.join("/")}.`);
      }
    }
    if (input.skipCurrent === true) expires.skipCurrent = true;
    if (input.whenDying === true) expires.whenDying = true;
    return expires;
  }

  function normalizeAuraTrigger(input, warnings, path) {
    if (typeof input === "string") {
      input = { event: input };
    }
    if (!input || typeof input !== "object") return null;
    const rawEvent = asTrimmedString(input.event || input.when).toLowerCase();
    const eventAliases = {
      ownerturnstart: "turnStart",
      selfturnstart: "turnStart",
      ownerturnend: "turnEnd",
      selfturnend: "turnEnd",
      occupantturnstart: "occupantTurnStart",
      targetturnstart: "occupantTurnStart",
      occupantturnend: "occupantTurnEnd",
      targetturnend: "occupantTurnEnd",
      onenter: "enter",
      enters: "enter",
      enter: "enter",
    };
    const compact = rawEvent.replace(/[^a-z0-9]/g, "");
    const event = eventAliases[compact] || AURA_TRIGGER_EVENTS.find((item) => item.toLowerCase() === rawEvent)
      || P.normalizeAreaHook(compact) || P.normalizeMoment(compact);
    if (!event) {
      warnings.push(`${path}.event: "${input.event || input.when || ""}" not in ${AURA_TRIGGER_EVENTS.join("/")}.`);
      return null;
    }
    const trigger = { event };
    const filterInput = input.filter && typeof input.filter === "object" ? input.filter : input;
    const target = asTrimmedString(input.target || input.effectTarget || input.resolveTarget);
    if (target) trigger.target = target;
    // Read back from its own saved form, `whose` sits beside `filter`, not in it.
    const whoseRaw = asTrimmedString(filterInput.whose || input.whose || input.on || "");
    if (event === "enter" || event === "occupantTurnStart" || event === "occupantTurnEnd") {
      trigger.whose = "occupant";
      return trigger;
    }
    if (whoseRaw) {
      const whose = whoseRaw.toLowerCase() === "occupant" ? "occupant" : normalizeWhoseValue(whoseRaw);
      trigger.whose = whose || "self";
      if (!whose) warnings.push(`${path}.whose: "${whoseRaw}" not in ${WHOSE_VALUES.join("/")}.`);
    } else if (!TRIGGER_LIFETIME_EVENTS.includes(event)) {
      trigger.whose = "occupant";
    } else {
      trigger.whose = "self";
    }
    const filter = {};
    const actionKind = asTrimmedString(filterInput.actionKind);
    if (actionKind) filter.actionKind = actionKind;
    const costIncludes = asTrimmedString(filterInput.costIncludes || filterInput.resourceCostIncludes);
    if (costIncludes) filter.costIncludes = costIncludes;
    const keywordsAny = Array.isArray(filterInput.keywordsAny)
      ? filterInput.keywordsAny.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean)
      : [];
    if (keywordsAny.length) filter.keywordsAny = keywordsAny;
    const minAmount = asNonNegInt(filterInput.minAmount, 0);
    if (minAmount) filter.minAmount = minAmount;
    const maxAmount = asNonNegInt(filterInput.maxAmount, 0);
    if (maxAmount) filter.maxAmount = maxAmount;
    const damageTypes = (Array.isArray(filterInput.damageType)
      ? filterInput.damageType
      : filterInput.damageType !== undefined && filterInput.damageType !== null
        ? [filterInput.damageType]
        : [])
      .map((t) => asTrimmedString(t).toLowerCase())
      .filter(Boolean);
    if (damageTypes.length) filter.damageType = damageTypes;
    const verb = asTrimmedString(filterInput.verb);
    if (verb) filter.verb = verb;
    if (filterInput.rolledOnly === true) filter.rolledOnly = true;
    if (Object.keys(filter).length) trigger.filter = filter;
    return trigger;
  }

  function normalizeAuraTriggers(input, warnings, path) {
    const source = Array.isArray(input) ? input : input ? [input] : [];
    return source
      .map((item, index) => normalizeAuraTrigger(item, warnings, `${path}[${index}]`))
      .filter(Boolean);
  }

  function normalizeRequestedTestBlock(input, warnings, path) {
    const known = new Set([
      "type", "id", "target", "attribute", "rollMode", "rollFormula",
      "label", "prompt", "bonus", "edge", "bane", "tiers", "note", "opposed", "skill", "autoRollUnowned", "zones",
    ]);
    const tiersInput = input.tiers && typeof input.tiers === "object" ? input.tiers : {};
    const tiers = {};
    for (const key of P.TIER_KEYS) {
      const legacy = Object.entries(P.LEGACY_TIER_KEYS).find(([, mapped]) => mapped === key)?.[0];
      tiers[key] = normalizeTier(tiersInput[key] || (legacy && tiersInput[legacy]) || {}, warnings, `${path}.tiers.${key}`);
    }
    const attribute = P.normalizeAttribute(input.attribute || "Might");
    if (!P.ATTRIBUTES.includes(attribute) || attribute === "Strongest") {
      warnings.push(`${path}: requestedTest attribute must be Might, Agility, Reason, Intuition, or Presence.`);
    }
    const rollMode = pickKnown(input.rollMode, ["individual", "singleHighest", "groupByAttribute"], "individual");
    const block = {
      type: "requestedTest",
      id: input.id || createId("requested-test"),
      target: normalizeTargetRef(input.target),
      attribute,
      rollMode,
      rollFormula: asTrimmedString(input.rollFormula) || "2d10",
      label: asTrimmedString(input.label) || `${attribute} test`,
      prompt: asTrimmedString(input.prompt),
      bonus: asInt(input.bonus, 0),
      edge: Math.max(0, Math.min(2, asNonNegInt(input.edge, 0))),
      bane: Math.max(0, Math.min(2, asNonNegInt(input.bane, 0))),
      tiers,
    };
    if (!block.target) warnings.push(`${path}: requestedTest needs a target group.`);
    // A skill the test uses (+2 for a hero trained in it), and creatures with no player rolled without a window.
    if (input.skill) block.skill = asTrimmedString(input.skill);
    if (input.autoRollUnowned === true) block.autoRollUnowned = true;
    if (Array.isArray(input.zones)) {
      block.zones = input.zones.filter(z => z && typeof z === "object").map((area, i) =>
        normalizePersistentBlock(area, warnings, path + ".zones[" + i + "]"));
    }
    if (input.note) block.note = asTrimmedString(input.note);
    // Opposed test: the user rolls the same test too; the higher total wins. `win` / `lose` / `tie` effects land on
    // each opponent (instead of the tiers). `true` = compare and say so in chat only.
    if (input.opposed) {
      const raw = input.opposed && typeof input.opposed === "object" ? input.opposed : {};
      block.opposed = {
        win: normalizeEffectList(raw.win || [], warnings, `${path}.opposed.win`),
        lose: normalizeEffectList(raw.lose || [], warnings, `${path}.opposed.lose`),
        tie: normalizeEffectList(raw.tie || [], warnings, `${path}.opposed.tie`),
      };
      // The user's own side of it, where it differs from the opponents' (Search against Hide).
      if (raw.attribute) block.opposed.attribute = P.normalizeAttribute(raw.attribute);
      if (raw.skill) block.opposed.skill = asTrimmedString(raw.skill);
      if (raw.label) block.opposed.label = asTrimmedString(raw.label);
    }
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  // The effects a trigger can resolve by itself: the same list an aura, an area and a condition rider run.
  // Less forced movement: somebody has to place a forced move, and a trigger that resolves itself has nobody.
  const AUTO_RESOLVE_EFFECT_KINDS = new Set(P.ONGOING_EFFECT_KINDS.filter((kind) => kind !== "forcedMovement"));

  function validateAutoResolveEffects(effects, warnings, path) {
    (Array.isArray(effects) ? effects : []).forEach((effect, index) => {
      const effectPath = `${path}[${index}]`;
      if (!AUTO_RESOLVE_EFFECT_KINDS.has(effect?.kind)) {
        warnings.push(`${effectPath}: "${effect?.kind || "(blank)"}" is not supported by trigger autoResolve; resolve this trigger manually.`);
        return;
      }
      // An amount taken from the squares of the move that set the trigger off IS worked out when it resolves by
      // itself (Thorn In Foot: 1 damage for each square moved). Other amountFrom sources are not.
      const fromTheMove = ["triggeringForcedMovement", "triggeringMovement", "movedDistance"].includes(effect?.amountFrom?.source);
      if ((effect?.kind === "heal" && effect?.recoveries) || (effect?.amountFrom && !fromTheMove)) {
        warnings.push(`${effectPath}: recovery and amountFrom calculations are not supported by trigger autoResolve; resolve this trigger manually.`);
      }
      if (effect?.kind === "ifMark") {
        validateAutoResolveEffects(effect.then, warnings, `${effectPath}.then`);
        validateAutoResolveEffects(effect.else, warnings, `${effectPath}.else`);
      }
    });
  }

  function normalizeTriggerBlock(input, warnings, path) {
    const known = new Set(["type", "id", "condition", "match", "target", "effectTarget", "resolveTarget", "effects", "note", "expires", "lifetime", "autoResolve", "automatic", "resolveAutomatically", "resolve", "usesTriggeredAction"]);
    const block = {
      type: "trigger",
      id: input.id || createId("trigger"),
      condition: asTrimmedString(input.condition),
      target: asTrimmedString(input.target),
      effectTarget: asTrimmedString(input.effectTarget || input.resolveTarget),
      effects: normalizeEffectList(input.effects, warnings, `${path}.effects`),
    };
    const match = normalizeTriggerMatch(input.match, warnings, `${path}.match`);
    if (match) block.match = match;
    known.add("armAfter");
    known.add("trackStrike");
    if (input.trackStrike === true && block.match?.event === "targeted") block.trackStrike = true;
    if (asTrimmedString(input.armAfter)) block.armAfter = asTrimmedString(input.armAfter);
    const expires = normalizeTriggerLifetime(input.expires || input.lifetime, warnings, `${path}.expires`);
    if (expires) block.expires = expires;
    // How a matched trigger is resolved: "click" (the "!" on the token; use it from the abilities list), "popup" (the
    // GM is asked at once; "when it dies" triggers default to this), "auto" (= autoResolve: its effects run by
    // themselves), "run" (the whole ability runs on the GM's page at once, rolls and pickers included, with a chat
    // line: traps). Left out: auto with autoResolve, popup for a creature's own "dies", else click.
    if (input.resolve !== undefined && input.resolve !== null && input.resolve !== "") {
      const resolve = pickKnownLoose(input.resolve, ["click", "popup", "auto", "run"], "click");
      block.resolve = resolve;
      if (resolve === "auto") block.autoResolve = true;
    }
    if (input.autoResolve || input.automatic || input.resolveAutomatically) block.autoResolve = true;
    if (block.autoResolve) validateAutoResolveEffects(block.effects, warnings, `${path}.effects`);
    // A popup trigger does not use up the creature's triggered action unless this says it does.
    if (input.usesTriggeredAction === true) block.usesTriggeredAction = true;
    else if (input.usesTriggeredAction === false) block.usesTriggeredAction = false;
    if (!block.condition && !match) {
      warnings.push(`${path}: trigger has no condition text or match config.`);
    }
    if (input.note) block.note = asTrimmedString(input.note);
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  function normalizePersistentBlock(input, warnings, path) {
    const known = new Set(["type", "id", "cost", "resource", "tickAt", "expiresAt", "triggers", "effects", "note", "target", "label", "difficultTerrain", "terrainCost", "terrainFor", "tag", "expires", "askBeforeEnd",
      "center", "applyOnCreate", "affects", "excludeCaster", "excludeMonsterIds", "departureCube"]);
    const validTriggers = new Set(["onEnter", "onOccupantTurnStart", "onOccupantTurnEnd"]);
    // "enter" and "occupantTurnStart" (an aura's words) are read as "onEnter" and "onOccupantTurnStart", and
    // "turnStart" / "turnEnd" as "startOfTurn" / "endOfTurn": one vocabulary (primitives.js).
    const areaHookWord = { enter: "onEnter", occupantTurnStart: "onOccupantTurnStart", occupantTurnEnd: "onOccupantTurnEnd" };
    const turnWord = (value) => {
      const moment = typeof value === "string" ? P.normalizeMoment(value) : "";
      return moment === "turnStart" ? "startOfTurn" : moment === "turnEnd" ? "endOfTurn" : value;
    };
    input = { ...input, tickAt: turnWord(input.tickAt), expiresAt: turnWord(input.expiresAt) };
    const triggers = Array.isArray(input.triggers)
      ? input.triggers.map((t) => areaHookWord[P.normalizeAreaHook(t)] || t).filter((t) => {
          if (validTriggers.has(t)) return true;
          warnings.push(`${path}: unknown persistent trigger "${t}" — dropping.`);
          return false;
        })
      : [];
    const block = {
      type: "persistent",
      id: input.id || createId("persistent"),
      cost: asNonNegInt(input.cost, 0),
      resource: asTrimmedString(input.resource),
      tickAt: pickKnown(input.tickAt, ["startOfTurn", "endOfTurn", "never"], "startOfTurn"),
      expiresAt: pickKnownLoose(input.expiresAt, ["startOfTurn", "endOfTurn", "never"], "never"),
      triggers,
      effects: normalizeEffectList(input.effects, warnings, `${path}.effects`),
    };
    if (input.target) block.target = asTrimmedString(input.target);
    if (input.center === true) block.center = true;
    if (asNonNegInt(input.departureCube, 0)) block.departureCube = Math.min(30, asNonNegInt(input.departureCube, 0));
    if (input.applyOnCreate === true) block.applyOnCreate = true;
    if (P.TARGET_PREDICATES.includes(input.affects)) block.affects = input.affects;
    if (input.excludeCaster === true) block.excludeCaster = true;
    if (Array.isArray(input.excludeMonsterIds)) block.excludeMonsterIds = input.excludeMonsterIds.filter(id => typeof id === "string" && id);
    // Shown on the zone instead of the ability's name ("Burning ground").
    const label = asTrimmedString(input.label);
    if (label) block.label = label;
    // The area is difficult terrain: true = costs 2 per square; a number = that cost.
    // (Saved JSON holds what this wrote, `terrainCost`; read back, it was put aside as unknown and the area lost its
    // difficult terrain. Both spellings are read.)
    const terrainIn = input.difficultTerrain !== undefined ? input.difficultTerrain : input.terrainCost;
    if (terrainIn !== undefined && terrainIn !== false && terrainIn !== null) {
      const cost = terrainIn === true ? 2 : Math.min(10, asNonNegInt(terrainIn, 2));
      if (cost > 1) block.terrainCost = cost;
      // "The area is difficult terrain for enemies": only that side pays ("enemies" or "allies" of the user).
      const terrainFor = asTrimmedString(input.terrainFor).toLowerCase();
      if (cost > 1 && ["enemies", "enemy", "foes"].includes(terrainFor)) block.terrainFor = "enemies";
      else if (cost > 1 && ["allies", "ally", "friends"].includes(terrainFor)) block.terrainFor = "allies";
    }
    // A terrain word for `ifZone` ("fire", "web").
    const tag = asTrimmedString(input.tag).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
    if (tag) block.tag = tag;
    // How long it lasts beyond its owner's turn: "endOfRound", "endOfEncounter", or a lifetime
    // { event, whose, count } like an aura's. "expiresAt" takes the same words.
    const lasting = input.expires !== undefined ? input.expires : (input.expiresAt && !["startOfTurn", "endOfTurn", "never"].includes(input.expiresAt) ? input.expiresAt : undefined);
    if (lasting !== undefined && lasting !== null && lasting !== "") {
      const words = { endofround: { event: "roundEnd" }, roundend: { event: "roundEnd" }, startofround: { event: "roundStart" }, endofencounter: { event: "combatEnd" }, endofcombat: { event: "combatEnd" }, combatend: { event: "combatEnd" }, encounter: { event: "combatEnd" } };
      const compact = typeof lasting === "string" ? lasting.toLowerCase().replace(/[^a-z]/g, "") : "";
      if (compact === "startofturn" || compact === "endofturn") block.expiresAt = compact === "startofturn" ? "startOfTurn" : "endOfTurn";
      else {
        const lifetime = normalizeTriggerLifetime(typeof lasting === "string" ? words[compact] || { event: P.normalizeMoment(lasting) || lasting } : lasting, warnings, `${path}.expires`);
        if (lifetime) block.expires = lifetime;
      }
    }
    if (!["startOfTurn", "endOfTurn", "never"].includes(block.expiresAt)) block.expiresAt = "never";
    // When its time is up the Director is asked before it goes; false removes it straight away.
    if (input.askBeforeEnd === false) block.askBeforeEnd = false;
    if (input.note) block.note = asTrimmedString(input.note);
    // An area that only is terrain (tickAt "never", nothing to set off) is as written: nothing to warn about.
    if (!block.cost && !block.triggers.length && block.tickAt !== "never") {
      warnings.push(`${path}: persistent has cost 0 with no triggers; reads as "always-on at owner turn".`);
    }
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  const BRANCH_CONDITION_KINDS = ["strained", "winded", "keyword", "prompt", "mark", "scopedFlag", "distance", "zone", "target", "roll", "counter", "resource"];

  // ---------- target checks (ifTarget, branch "target") and roll checks (ifRoll, branch "roll") ----------
  const TARGET_STAMINA_STATES = ["winded", "notWinded", "full", "belowFull", "dying"];
  const SIZE_VS_SELF = ["smaller", "sameOrSmaller", "same", "sameOrLarger", "larger"];
  const ROLL_EDGE_STATES = ["edge", "doubleEdge", "anyEdge", "bane", "doubleBane", "anyBane", "none"];
  const TARGET_TEST_KEYS = ["who", "condition", "conditions", "conditionFrom", "sizeMax", "sizeMin", "sizeVsSelf", "stabilityMax", "stabilityMin", "stamina", "keyword", "keywords", "notKeyword", "nearby", "target", "question"];
  const ROLL_TEST_KEYS = ["edge", "critical", "tier", "naturalMin"];

  // Matches a word from a list in any case ("Winded" -> "winded").
  function pickKnownLoose(value, list, fallback) {
    const text = asTrimmedString(value).toLowerCase().replace(/[\s_-]+/g, "");
    return list.find((item) => item.toLowerCase() === text) || fallback;
  }

  // A Draw Steel size: 1T, 1S, 1M, 1L, 2, 3... A bare 1 means any size 1.
  function normalizeSizeBound(value) {
    if (value === null || value === undefined || value === "") return "";
    const text = String(value).trim().toUpperCase().replace(/\s+/g, "");
    return /^\d+[TSML]?$/.test(text) ? text : "";
  }

  function normalizeWordList(value) {
    const raw = Array.isArray(value) ? value : value !== null && value !== undefined && value !== "" ? String(value).split(/[,;]+/) : [];
    return [...new Set(raw.map((item) => String(item == null ? "" : item).trim().toLowerCase()).filter(Boolean))];
  }

  function normalizeTargetTest(input, warnings, path, label) {
    const test = { who: pickKnownLoose(input.who, ["target", "self"], "target") };
    const conditions = normalizeWordList(input.conditions !== undefined ? input.conditions : input.condition);
    if (conditions.length) {
      test.condition = conditions;
      const from = pickKnownLoose(input.conditionFrom, ["any", "self"], "any");
      if (from === "self") test.conditionFrom = "self";
    }
    for (const key of ["sizeMax", "sizeMin"]) {
      if (input[key] === undefined || input[key] === null || input[key] === "") continue;
      const size = normalizeSizeBound(input[key]);
      if (size) test[key] = size;
      else warnings.push(`${path}.${key}: write a size such as 1, "1S" or 2.`);
    }
    if (input.sizeVsSelf !== undefined && input.sizeVsSelf !== null && input.sizeVsSelf !== "") {
      test.sizeVsSelf = pickKnownLoose(input.sizeVsSelf, SIZE_VS_SELF, "sameOrSmaller");
    }
    for (const key of ["stabilityMax", "stabilityMin"]) {
      if (input[key] !== undefined && input[key] !== null && input[key] !== "") test[key] = asInt(input[key], 0);
    }
    if (input.stamina !== undefined && input.stamina !== null && input.stamina !== "") {
      test.stamina = pickKnownLoose(input.stamina, TARGET_STAMINA_STATES, "winded");
    }
    const keyword = normalizeWordList(input.keywords !== undefined ? input.keywords : input.keyword);
    if (keyword.length) test.keyword = keyword;
    const notKeyword = normalizeWordList(input.notKeyword);
    if (notKeyword.length) test.notKeyword = notKeyword;
    // "Adjacent to 3 or more ghoul cravers": creatures counted around the checked creature.
    if (input.nearby && typeof input.nearby === "object") {
      const nearby = normalizeCountSpec({ ...input.nearby, around: "target" });
      delete nearby.around;
      nearby.min = asNonNegInt(input.nearby.min, 1);
      if (input.nearby.max !== undefined && input.nearby.max !== null && input.nearby.max !== "") nearby.max = asNonNegInt(input.nearby.max, 0);
      test.nearby = nearby;
    }
    const target = asTrimmedString(input.target);
    if (target) test.target = target;
    const question = asTrimmedString(input.question);
    if (question) test.question = question;
    const checks = ["condition", "sizeMax", "sizeMin", "sizeVsSelf", "stabilityMax", "stabilityMin", "stamina", "keyword", "notKeyword", "nearby"];
    if (!checks.some((key) => test[key] !== undefined)) warnings.push(`${path}: ${label} checks nothing, so it always passes.`);
    return test;
  }

  // Counter names are lower case words: "rage", "deathcount", "charges".
  function normalizeCounterName(value) {
    return asTrimmedString(value).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function normalizeCounterTest(input, warnings, path, label) {
    const test = { name: normalizeCounterName(input.name), who: pickKnownLoose(input.who, ["self", "target"], "self") };
    if (!test.name) warnings.push(`${path}: ${label} needs a counter name.`);
    if (input.min !== undefined && input.min !== null && input.min !== "") test.min = asInt(input.min, 0);
    if (input.max !== undefined && input.max !== null && input.max !== "") test.max = asInt(input.max, 0);
    if (test.min === undefined && test.max === undefined) warnings.push(`${path}: ${label} has no min or max, so it always passes.`);
    return test;
  }

  function normalizeRollTest(input, warnings, path, label) {
    const test = {};
    if (input.edge !== undefined && input.edge !== null && input.edge !== "") test.edge = pickKnownLoose(input.edge, ROLL_EDGE_STATES, "anyEdge");
    if (input.critical === true) test.critical = true;
    if (asInt(input.naturalMin, 0) > 0) test.naturalMin = asInt(input.naturalMin, 0);
    const tiers = (Array.isArray(input.tier) ? input.tier : input.tier !== undefined && input.tier !== null && input.tier !== "" ? [input.tier] : [])
      .map((value) => (P.normalizeTierKey ? P.normalizeTierKey(value) : value)).filter((value) => P.TIER_KEYS.includes(value));
    if (tiers.length) test.tier = [...new Set(tiers)];
    if (!test.edge && !test.critical && !test.tier && !test.naturalMin) warnings.push(`${path}: ${label} checks nothing, so it always passes.`);
    return test;
  }

  // Zone tags as the map writes them: lower case, letters, digits, "-" and "_".
  function normalizeZoneTags(input) {
    const raw = Array.isArray(input?.tags) ? input.tags : input?.tag != null ? [input.tag] : [];
    const seen = new Set();
    for (const value of raw) {
      const tag = String(value == null ? "" : value).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
      if (tag) seen.add(tag);
    }
    return [...seen];
  }
  const DISTANCE_ENDPOINTS = ["self", "source", "eventSource", "eventTarget", "target"];

  // A distance endpoint is either a known keyword (self/source/eventSource/
  // eventTarget/target) or an arbitrary target-group name. Keywords are
  // normalized to canonical casing; group names pass through unchanged.
  function normalizeDistanceEndpoint(value, fallback) {
    const raw = asTrimmedString(value);
    if (!raw) return fallback;
    const canonical = DISTANCE_ENDPOINTS.find((k) => k.toLowerCase() === raw.toLowerCase());
    return canonical || raw;
  }

  function normalizeBranchCondition(input, warnings, path) {
    if (typeof input === "string") {
      input = { kind: input };
    }
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: branch condition missing; defaulting to prompt.`);
      return { kind: "prompt", question: "Use the first branch?", yesLabel: "Yes", noLabel: "No" };
    }
    const rawKind = asTrimmedString(input.kind || input.type || input.if).toLowerCase().replace(/\s+/g, "");
    const kindMap = {
      strained: "strained",
      resource: "resource",
      resourcemin: "resource",
      ifstrained: "strained",
      heroicresourcebelowzero: "strained",
      herolevel: "heroLevel",
      winded: "winded",
      ifwinded: "winded",
      keyword: "keyword",
      ifkeyword: "keyword",
      prompt: "prompt",
      ifprompt: "prompt",
      mark: "mark",
      ifmark: "mark",
      scopedflag: "scopedFlag",
      ifscopedflag: "scopedFlag",
      distance: "distance",
      ifdistance: "distance",
      zone: "zone",
      ifzone: "zone",
      inzone: "zone",
      target: "target",
      iftarget: "target",
      roll: "roll",
      ifroll: "roll",
      counter: "counter",
      ifcounter: "counter",
    };
    const mappedKind = kindMap[rawKind];
    const kind = mappedKind || "prompt";
    if (rawKind && !mappedKind) {
      warnings.push(`${path}.kind: unknown branch condition "${input.kind}". Defaulting to prompt.`);
    }
    if (kind === "heroLevel") return { kind, min: Math.max(1, asNonNegInt(input.min, 1)) };
    if (kind === "strained" || kind === "winded") {
      return { kind };
    }
    // "You have N or more" of your heroic resource (the most it was this turn).
    if (kind === "resource") {
      return { kind, min: asNonNegInt(input.min ?? input.resourceMin ?? input.amount, 1) };
    }
    if (kind === "keyword") {
      const condition = {
        kind,
        all: Array.isArray(input.all) ? input.all.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean) : [],
        any: Array.isArray(input.any) ? input.any.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean) : [],
        none: Array.isArray(input.none) ? input.none.map((k) => P.normalizeKeyword?.(k) || asTrimmedString(k)).filter(Boolean) : [],
      };
      if (!condition.all.length && !condition.any.length && !condition.none.length) {
        warnings.push(`${path}: keyword branch condition has no all/any/none; predicate always passes.`);
      }
      return condition;
    }
    if (kind === "mark") {
      return {
        kind,
        predicate: pickKnown(input.predicate, [
          "targetJudgedBySelf",
          "targetJudgedByAny",
          "actorIsMyJudgedTarget",
          "sourceIsJudgingTarget",
          "targetInPersistentZoneJudgedByZoneCaster",
        ], "targetJudgedBySelf"),
        markType: asTrimmedString(input.markType) || "judgment",
        target: asTrimmedString(input.target),
      };
    }
    if (kind === "scopedFlag") {
      return {
        kind,
        scope: pickKnown(P.normalizeLimitScope(input.scope), ["round", "turn", "encounter"], "round"),
        key: asTrimmedString(input.key),
        source: pickKnown(input.source, ["self", "eventSource"], "self"),
        target: pickKnown(input.target, ["target", "judgedTarget", "eventTarget"], "target"),
        mode: pickKnown(input.mode, ["set", "notSet"], "notSet"),
      };
    }
    if (kind === "target") {
      return { kind, ...normalizeTargetTest(input, warnings, path, "target branch condition") };
    }
    if (kind === "roll") {
      return { kind, ...normalizeRollTest(input, warnings, path, "roll branch condition") };
    }
    if (kind === "counter") {
      const condition = { kind, ...normalizeCounterTest(input, warnings, path, "counter branch condition") };
      const target = asTrimmedString(input.target);
      if (target) condition.target = target;
      return condition;
    }
    if (kind === "zone") {
      const condition = { kind, tags: normalizeZoneTags(input), who: pickKnown(input.who, ["target", "self"], "target") };
      if (input.adjacent === true) condition.adjacent = true;
      const target = asTrimmedString(input.target);
      if (target) condition.target = target;
      const question = asTrimmedString(input.question);
      if (question) condition.question = question;
      if (!condition.tags.length) warnings.push(`${path}: zone branch condition has no tag; the user will be asked every time.`);
      return condition;
    }
    if (kind === "distance") {
      const condition = {
        kind,
        from: normalizeDistanceEndpoint(input.from, "self"),
        to: normalizeDistanceEndpoint(input.to, "target"),
      };
      const fromGroup = asTrimmedString(input.fromGroup);
      if (fromGroup) condition.fromGroup = fromGroup;
      const toGroup = asTrimmedString(input.toGroup);
      if (toGroup) condition.toGroup = toGroup;
      if (input.max != null && input.max !== "") condition.max = asNonNegInt(input.max, 0);
      if (input.min != null && input.min !== "") condition.min = asNonNegInt(input.min, 0);
      if (condition.max == null && condition.min == null) {
        warnings.push(`${path}: distance branch condition has no min/max; predicate always passes when both tokens are on the board.`);
      }
      return condition;
    }
    return {
      kind: "prompt",
      question: asTrimmedString(input.question) || "Use the first branch?",
      yesLabel: asTrimmedString(input.yesLabel) || "Yes",
      noLabel: asTrimmedString(input.noLabel) || "No",
      target: normalizeTargetRef(input.target),
    };
  }

  function normalizeCardList(input, warnings, path) {
    if (!Array.isArray(input)) return [];
    return input
      .map((block, index) => normalizeBlock(block, warnings, `${path}[${index}]`))
      .filter(Boolean);
  }

  function normalizeBranchBlock(input, warnings, path) {
    const known = new Set(["type", "id", "condition", "if", "then", "else", "note"]);
    const block = {
      type: "branch",
      id: input.id || createId("branch"),
      condition: normalizeBranchCondition(input.condition || input.if, warnings, `${path}.condition`),
      then: normalizeCardList(input.then || [], warnings, `${path}.then`),
      else: normalizeCardList(input.else || [], warnings, `${path}.else`),
    };
    if (!block.then.length && !block.else.length) {
      warnings.push(`${path}: branch has no then/else cards.`);
    }
    if (input.note) block.note = asTrimmedString(input.note);
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  function normalizeChoiceOption(input, warnings, path) {
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: choice option must be an object.`);
      return null;
    }
    const known = new Set(["id", "value", "label", "description", "keywords", "cards", "then", "set", "cost"]);
    const id = asTrimmedString(input.id || input.value || input.label) || createId("option");
    const option = {
      id,
      label: asTrimmedString(input.label || input.value || input.id) || id,
      description: asTrimmedString(input.description),
      keywords: P.normalizeKeywordList ? P.normalizeKeywordList(input.keywords || input.set?.keywords) : [],
      cards: normalizeCardList(input.cards || input.then || [], warnings, `${path}.cards`),
    };
    if (input.cost) {
      const resource = asTrimmedString(input.cost.resource);
      const amount = asNonNegInt(input.cost.amount, 0);
      if (amount && resource) option.cost = { resource, amount };
      else warnings.push(path + ".cost needs a resource and a positive amount.");
    }
    const extras = pickExtras(input, known);
    if (extras) option._extra = extras;
    return option;
  }

  function normalizeChoiceBlock(input, warnings, path) {
    const known = new Set(["type", "id", "name", "prompt", "question", "options", "note", "fromHero"]);
    const rawOptions = Array.isArray(input.options) ? input.options : [];
    const options = rawOptions
      .map((option, index) => normalizeChoiceOption(option, warnings, `${path}.options[${index}]`))
      .filter(Boolean);
    if (!options.length) warnings.push(`${path}: choice block has no options.`);
    const block = {
      type: "choice",
      id: input.id || createId("choice"),
      name: asTrimmedString(input.name) || asTrimmedString(input.id) || "choice",
      prompt: asTrimmedString(input.prompt || input.question) || "Choose one option.",
      options,
    };
    if (input.fromHero === "classTrack") block.fromHero = input.fromHero;
    else if (input.fromHero) warnings.push(`${path}: unknown hero choice field "${input.fromHero}".`);
    if (input.note) block.note = asTrimmedString(input.note);
    const extras = pickExtras(input, known);
    if (extras) block._extra = extras;
    return block;
  }

  function normalizeBlock(input, warnings, index) {
    const path = typeof index === "string" ? index : `cards[${index}]`;
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: block must be an object — skipping.`);
      return null;
    }
    const type = String(input.type || "").trim();
    if (!P.BLOCK_TYPES.includes(type)) {
      warnings.push(`${path}: unknown block type "${type}" — skipping.`);
      return null;
    }
    switch (type) {
      case "target":
        return normalizeTargetBlock(input, warnings, path);
      case "powerRoll":
        return normalizePowerRollBlock(input, warnings, path);
      case "requestedTest":
        return normalizeRequestedTestBlock(input, warnings, path);
      case "effect":
        return normalizeEffectBlock(input, warnings, path);
      case "trigger":
        return normalizeTriggerBlock(input, warnings, path);
      case "persistent":
        return normalizePersistentBlock(input, warnings, path);
      case "branch":
        return normalizeBranchBlock(input, warnings, path);
      case "choice":
        return normalizeChoiceBlock(input, warnings, path);
      default:
        return null;
    }
  }

  // ---------- feature modifiers ----------

  // A modifier rule on a feature. `match` is the predicate against the
  // running ability; `apply` is the set of bonuses to fold into it. Used
  // by feature.automation.modifiers — applied in-memory at the start of
  // runner.open() BEFORE any UI renders.
  function normalizeModifier(input, warnings, path) {
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: modifier must be an object — skipping.`);
      return null;
    }
    const match = input.match && typeof input.match === "object" ? input.match : {};
    const apply = input.apply && typeof input.apply === "object" ? input.apply : {};
    const out = {
      match: {
        keywordsAll: Array.isArray(match.keywordsAll) ? match.keywordsAll.map((k) => P.normalizeKeyword?.(k) || String(k || "").trim()).filter(Boolean) : [],
        keywordsAny: Array.isArray(match.keywordsAny) ? match.keywordsAny.map((k) => P.normalizeKeyword?.(k) || String(k || "").trim()).filter(Boolean) : [],
        keywordsNone: Array.isArray(match.keywordsNone) ? match.keywordsNone.map((k) => P.normalizeKeyword?.(k) || String(k || "").trim()).filter(Boolean) : [],
        damageType: asTrimmedString(match.damageType),
        attribute: asTrimmedString(match.attribute),
        // Melee or ranged only: judged per target when the damage lands (runner reachBonusFor).
        ...(["melee", "ranged"].includes(String(match.reach || "").toLowerCase()) ? { reach: String(match.reach).toLowerCase() } : {}),
      },
      apply: {
        damageBonus: asInt(apply.damageBonus, 0),
        // A kit's weapon damage: one number for each tier of the roll ("+2/+2/+2", "+0/+0/+4"). Added to the first
        // damage of that tier; with match.reach it is judged per target, as a reach damage bonus is.
        ...(Array.isArray(apply.damageBonusByTier) && apply.damageBonusByTier.some((n) => asInt(n, 0))
          ? { damageBonusByTier: [0, 1, 2].map((i) => asInt(apply.damageBonusByTier[i], 0)) } : {}),
        rangeBonus: asInt(apply.rangeBonus, 0),
        forcedMovementBonus: asInt(apply.forcedMovementBonus, 0),
        // Damage-type override (e.g. an elemental kit that recolors all weapon damage):
        damageType: asTrimmedString(apply.damageType),
        // Free-text rider for the inspector — what the modifier intends to do.
        note: asTrimmedString(apply.note),
      },
      label: asTrimmedString(input.label),
    };
    if (match.reach !== undefined && match.reach !== "" && !out.match.reach) {
      warnings.push(`${path}.match.reach: "${match.reach}" is not melee or ranged; the bonus applies at any distance.`);
    }
    if (input.note) out.note = asTrimmedString(input.note);
    const extras = pickExtras(input, new Set(["match", "apply", "label", "note"]));
    if (extras) out._extra = extras;
    return out;
  }

  // Solo/leader End Effect: take `damage` at the end of a turn to end a save-ends effect (the save popup offers it).
  function normalizeEndEffectPassive(input, warnings, path) {
    const passive = {
      kind: "endEffect",
      label: asTrimmedString(input.label || input.name) || "End Effect",
      damage: asNonNegInt(input.damage ?? input.amount, 0),
      count: asPosInt(input.count, 1),
    };
    if (!passive.damage) warnings.push(`${path}: endEffect has no damage.`);
    const extras = pickExtras(input, new Set(["kind", "type", "passive", "id", "label", "name", "damage", "amount", "count"]));
    if (extras) passive._extra = extras;
    return passive;
  }

  // Always-on edge/bane traits ("while winded, it has an edge and strikes against it have an edge"; "strikes against
  // allies within 2 take a bane"). The roll window shows them ticked, named after the trait.
  const ROLL_MODIFIERS = ["edge", "bane", "doubleEdge", "doubleBane"];
  const ROLL_MODIFIER_SIDES = ["own", "against", "both"];
  const ROLL_MODIFIER_APPLIES = ["abilityRolls", "strikes", "melee", "ranged", "tests"];
  function normalizeRollModifierPassive(input, warnings, path) {
    const passive = {
      kind: "rollModifier",
      label: asTrimmedString(input.label || input.name),
      modifier: pickKnownLoose(input.modifier, ROLL_MODIFIERS, "edge"),
      side: pickKnownLoose(input.side, ROLL_MODIFIER_SIDES, "own"),
      appliesTo: pickKnownLoose(input.appliesTo, ROLL_MODIFIER_APPLIES, "abilityRolls"),
    };
    if (input.modifier !== undefined && !ROLL_MODIFIERS.some((value) => value.toLowerCase() === asTrimmedString(input.modifier).toLowerCase().replace(/[\s_-]+/g, ""))) {
      warnings.push(`${path}.modifier: use edge, bane, doubleEdge or doubleBane.`);
    }
    const scope = pickKnownLoose(input.scope, ["self", "alliesWithin"], "self");
    if (scope === "alliesWithin") {
      passive.scope = scope;
      passive.within = asNonNegInt(input.within, 1);
      if (passive.side === "own") passive.side = "against";
    }
    const raw = input.when && typeof input.when === "object" ? input.when : {};
    const when = {};
    for (const key of ["winded", "notWinded", "targetWinded", "adjacentAlly"]) if (raw[key] === true) when[key] = true;
    if (raw.resourceMin != null && raw.resourceMin !== "") when.resourceMin = asNonNegInt(raw.resourceMin, 0);
    for (const key of ["selfCondition", "targetCondition"]) {
      const names = normalizeWordList(raw[key]);
      if (names.length) when[key] = names;
    }
    const note = asTrimmedString(raw.note);
    if (note) when.note = note;
    if (Object.keys(when).length) passive.when = when;
    const rmAny = normalizeTextList(input.keywordsAny);
    if (rmAny.length) passive.keywordsAny = rmAny;
    const rmAll = normalizeTextList(input.keywordsAll);
    if (rmAll.length) passive.keywordsAll = rmAll;
    const extras = pickExtras(input, new Set(["kind", "type", "passive", "id", "label", "name", "modifier", "side", "appliesTo", "keywordsAny", "keywordsAll", "scope", "within", "when"]));
    if (extras) passive._extra = extras;
    return passive;
  }

  // "Rise again": when damage drops the creature to 0 Stamina, it is set back instead. Defaults are the book's usual
  // undead rule (1 Stamina, prone, once per combat); every part can be changed in the JSON.
  function normalizeDeathRulePassive(input, warnings, path) {
    const passive = {
      kind: "deathRule",
      label: asTrimmedString(input.label || input.name) || "Rise Again",
      setStamina: asNonNegInt(input.setStamina ?? input.stamina, 1),
      conditions: input.conditions === undefined && input.condition === undefined
        ? ["prone"]
        : normalizeWordList(input.conditions !== undefined ? input.conditions : input.condition),
      conditionDuration: pickKnownLoose(input.conditionDuration, ["endOfEncounter", "saveEnds", "endOfTurn", "untilDying"], "endOfEncounter"),
    };
    const uses = asTrimmedString(input.uses).toLowerCase();
    passive.uses = uses === "unlimited" || uses === "0" || uses === "always" ? "unlimited" : asPosInt(input.uses, 1);
    passive.resetAt = pickKnownLoose(input.resetAt, ["combatEnd", "never"], "combatEnd");
    const notWhen = normalizeWordList(input.notWhenDamageTypes);
    if (notWhen.length) passive.notWhenDamageTypes = notWhen;
    const onlyWhen = normalizeWordList(input.onlyWhenDamageTypes);
    if (onlyWhen.length) passive.onlyWhenDamageTypes = onlyWhen;
    const banner = asTrimmedString(input.banner);
    if (banner) passive.banner = banner;
    const extras = pickExtras(input, new Set(["kind", "type", "passive", "id", "label", "name", "setStamina", "stamina", "conditions", "condition", "conditionDuration", "uses", "resetAt", "notWhenDamageTypes", "onlyWhenDamageTypes", "banner"]));
    if (extras) passive._extra = extras;
    return passive;
  }

  // Movement rules: "+2 speed", "ignores difficult terrain", "moving doesn't provoke opportunity attacks", "can move
  // through creatures"; with gates like an edge/bane trait (winded, its own conditions).
  // `fly` on a buff: the creature flies while the buff lasts (and falls when it ends).
  // moveThroughWalls: "can move through solid matter" (No More Than a Breeze): a walk a wall is in the way of goes
  // straight through it.
  const MOVEMENT_FLAGS = ["ignoreDifficultTerrain", "noOpportunityAttacks", "moveThroughCreatures", "fly", "moveThroughWalls"];
  // A buff's timed changes to the creature's own numbers (vtt/assets/js/ui/stat-bonuses.mjs reads them).
  const STAT_BONUS_FIELDS = ["stabilityBonus", "saveBonus", "potencyResist"];
  // "rolledBy" on an "against" buff, hidden effect or aura rule: whose rolls against the bearer it is for, counted from
  // the creature that put it there. "" when unsaid (anybody's) or not one of the three.
  function normalizeRolledBy(value) {
    const text = asTrimmedString(value).toLowerCase().replace(/[^a-z]/g, "");
    return { ally: "ally", allies: "ally", selforally: "selfOrAlly", selfandally: "selfOrAlly", selfandallies: "selfOrAlly", enemy: "enemy", enemies: "enemy" }[text] || "";
  }

  // "turnOf" on a condition or buff: whose turn its duration counts ("source", "target"; anything else: the default).
  function normalizeTurnOf(value) {
    const word = asTrimmedString(value).toLowerCase();
    if (["source", "self", "caster", "user", "yours", "your"].includes(word)) return "source";
    if (["target", "bearer", "theirs", "their"].includes(word)) return "target";
    return "";
  }
  function normalizeMovementFields(input, into) {
    const speedBonus = asInt(input.speedBonus, 0);
    if (speedBonus) into.speedBonus = speedBonus;
    // Squares added to the shift of the Disengage move action (Enchantment of Celerity).
    const disengageBonus = asInt(input.disengageBonus, 0);
    if (disengageBonus) into.disengageBonus = disengageBonus;
    MOVEMENT_FLAGS.forEach((flag) => { if (input[flag] === true) into[flag] = true; });
    // How many creatures it can have grabbed at once (default 1; more only warns).
    const grabLimit = asNonNegInt(input.grabLimit, 0);
    if (grabLimit) into.grabLimit = grabLimit;
    return into;
  }
  function normalizeMovementPassive(input, warnings, path) {
    const passive = normalizeMovementFields(input, { kind: "movement", label: asTrimmedString(input.label || input.name) || "Movement" });
    const raw = input.when && typeof input.when === "object" ? input.when : {};
    const when = {};
    for (const key of ["winded", "notWinded"]) if (raw[key] === true) when[key] = true;
    const selfCondition = normalizeWordList(raw.selfCondition);
    if (selfCondition.length) when.selfCondition = selfCondition;
    if (Object.keys(when).length) passive.when = when;
    if (input.stopAdjacentShifts === true) passive.stopAdjacentShifts = true;
    if (!passive.speedBonus && !passive.disengageBonus && !passive.grabLimit && !passive.stopAdjacentShifts && !MOVEMENT_FLAGS.some((flag) => passive[flag])) warnings.push(`${path}: movement passive changes nothing.`);
    const extras = pickExtras(input, new Set(["kind", "type", "passive", "id", "label", "name", "speedBonus", "disengageBonus", "grabLimit", "stopAdjacentShifts", ...MOVEMENT_FLAGS, "when"]));
    if (extras) passive._extra = extras;
    return passive;
  }

  // Turns a round: a solo monster takes 2 (the default for one whose organization or role is Solo, even with no
  // passive). `turns: 3` for three; `turns: 1` turns it off.
  function normalizeSoloTurnsPassive(input, warnings, path) {
    const passive = { kind: "soloTurns", label: asTrimmedString(input.label || input.name) || "Solo Turns", turns: asPosInt(input.turns, 2) };
    if (input.backToBackReminder === false) passive.backToBackReminder = false;
    const extras = pickExtras(input, new Set(["kind", "type", "passive", "id", "label", "name", "turns", "backToBackReminder"]));
    if (extras) passive._extra = extras;
    return passive;
  }

  // A counter this creature keeps (rage, deathcount): shown on its token and panel from the start.
  function normalizeCounterPassive(input, warnings, path) {
    const passive = {
      kind: "counter",
      name: normalizeCounterName(input.name || input.label),
      label: asTrimmedString(input.label || input.name),
      start: asInt(input.start, 0),
      min: input.min === undefined || input.min === null || input.min === "" ? 0 : asInt(input.min, 0),
      resetAt: pickKnownLoose(input.resetAt, ["combatEnd", "roundStart", "turnStart", "never"], "combatEnd"),
    };
    if (input.max !== undefined && input.max !== null && input.max !== "") passive.max = asInt(input.max, 0);
    if (input.showWhenZero === false) passive.showWhenZero = false;
    if (!passive.name) warnings.push(`${path}: counter passive needs a name.`);
    const extras = pickExtras(input, new Set(["kind", "type", "passive", "id", "label", "name", "start", "min", "max", "resetAt", "showWhenZero"]));
    if (extras) passive._extra = extras;
    return passive;
  }

  // A named custom condition's rules ("wet", "slagged", "dragonsealed"), on the monster whose abilities give it.
  // Whenever a condition of that name is put on a creature (by an ability), it carries these: a roll `rider`
  // (edge / bane / +damage / +potency, own rolls or rolls against it), movement fields (speedBonus, fly...),
  // `weakness` / `immunity` ({ type, amount }), and `riders` (effects at the bearer's turn start / end).
  function normalizeConditionRulePassive(input, warnings, path) {
    const name = asTrimmedString(input.name || input.condition);
    if (!name) {
      warnings.push(`${path}: conditionRule needs a name — skipping.`);
      return null;
    }
    const rule = { kind: "conditionRule", name: name.toLowerCase() };
    const description = asTrimmedString(input.description || input.text);
    if (description) rule.description = description;
    if (input.rider && typeof input.rider === "object") {
      const rider = normalizeHiddenEffectRider(input.rider, warnings, `${path}.rider`);
      if (rider) rule.rider = rider;
    }
    const moves = normalizeMovementFields(input, {});
    if (Object.keys(moves).length) rule.rider = { ...(rule.rider || { type: "rollModifier" }), ...moves };
    const defense = (value, label) => {
      if (!value || typeof value !== "object") return null;
      const amount = String(value.amount ?? value.value ?? "").trim().toLowerCase() === "all" ? "all" : asNonNegInt(value.amount ?? value.value, 0);
      if (!amount) { warnings.push(`${path}.${label}: needs an amount.`); return null; }
      const type = asTrimmedString(value.type || value.damageType).toLowerCase();
      return { amount, ...(type && type !== "untyped" ? { type } : {}) };
    };
    const weakness = defense(input.weakness, "weakness");
    if (weakness) rule.weakness = weakness;
    const immunity = defense(input.immunity, "immunity");
    if (immunity) rule.immunity = immunity;
    if (Array.isArray(input.riders)) {
      const riders = normalizeConditionRiders(input.riders, warnings, `${path}.riders`);
      if (riders.length) rule.riders = riders;
    }
    return rule;
  }

  function normalizePassive(input, warnings, path) {
    if (!input || typeof input !== "object") {
      warnings.push(`${path}: passive must be an object — skipping.`);
      return null;
    }
    const rawKind = asTrimmedString(input.kind || input.type || input.passive || input.id || input.label || input.name);
    const key = rawKind.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (key === "endeffect") return normalizeEndEffectPassive(input, warnings, path);
    if (key === "rollmodifier") return normalizeRollModifierPassive(input, warnings, path);
    if (key === "deathrule") return normalizeDeathRulePassive(input, warnings, path);
    if (key === "counter") return normalizeCounterPassive(input, warnings, path);
    if (key === "soloturns") return normalizeSoloTurnsPassive(input, warnings, path);
    if (key === "movement") return normalizeMovementPassive(input, warnings, path);
    if (key === "conditionrule") return normalizeConditionRulePassive(input, warnings, path);
    // Senses that hiding and concealment do nothing against (Brandon, November 29, 2026: "certain types of senses
    // could literally be hide doesn't work on it. Or it doesn't get the bane or edge"). "ignores": any of "hidden",
    // "concealed", "invisible". Read by the roll window (power-roll-suggestions.js).
    if (key === "senses") {
      const ignores = (Array.isArray(input.ignores) ? input.ignores : [input.ignores]).map((value) => asTrimmedString(value).toLowerCase())
        .filter((value) => ["hidden", "concealed", "invisible", "flanking"].includes(value));
      if (!ignores.length) { warnings.push(`${path}: senses needs "ignores": hidden, concealed or invisible.`); return null; }
      return { kind: "senses", ignores, label: asTrimmedString(input.label || input.name) || "Senses" };
    }
    // Damage the creature takes from being force moved is cut (the Null's Inertial Sink: "reduce that damage by an
    // amount equal to your level"): reduce "level" or a number. Read by the board's slam damage (forcedMovementDamageReduction).
    // Every fall counts as that many squares shorter (Inertial Sink: 5), forced down or not. Read by the fall review.
    // An effective size for forced movement (Inertial Sink: "add your Intuition score to your effective size"): a number
    // or a characteristic. The size shown on the sheet and the token stays as it is.
    if (key === "size") {
      const named = asTrimmedString(input.bonus ?? input.amount);
      const attribute = { m: "Might", might: "Might", a: "Agility", agility: "Agility", r: "Reason", reason: "Reason", i: "Intuition", intuition: "Intuition", p: "Presence", presence: "Presence" }[named.toLowerCase()];
      return { kind: "size", bonus: attribute || (Number.parseInt(named, 10) || 0), label: asTrimmedString(input.label || input.name) || "Effective size" };
    }
    if (key === "fall") {
      return { kind: "fall", reduce: asNonNegInt(input.reduce ?? input.amount, 0), label: asTrimmedString(input.label || input.name) || "Shorter fall" };
    }
    if (key === "forcedmovementdamage") {
      const level = asTrimmedString(input.reduce ?? input.amount).toLowerCase() === "level";
      return { kind: "forcedMovementDamage", reduce: level ? "level" : asNonNegInt(input.reduce ?? input.amount, 0), label: asTrimmedString(input.label || input.name) || "Forced movement damage" };
    }
    if (key === "object") {
      // A trap, hazard or siege engine (object-tokens.mjs). `inTracker: true` gives it turns; `object: false` says
      // a creature whose organization reads like an object is not one.
      const passive = { kind: "object", label: asTrimmedString(input.label || input.name) || "Object" };
      if (input.inTracker === true) passive.inTracker = true;
      if (input.object === false) passive.object = false;
      return passive;
    }
    if (key !== "standfirm") {
      warnings.push(`${path}: unknown passive "${rawKind || "(missing)"}" — skipping.`);
      return null;
    }
    const rawPrevented = Array.isArray(input.preventConditions)
      ? input.preventConditions
      : Array.isArray(input.preventedConditions)
        ? input.preventedConditions
        : ["prone", "frightened"];
    const preventConditions = rawPrevented
      .map((name) => P.normalizeCondition?.(name) || asTrimmedString(name).toLowerCase())
      .filter((name) => name === "prone" || name === "frightened");
    const passive = {
      kind: "standFirm",
      label: asTrimmedString(input.label || input.name || "Stand Firm"),
      condition: { kind: "adjacentAlly" },
      stabilityBonus: Math.max(0, asInt(input.stabilityBonus ?? input.stability ?? input.amount, 3)),
      preventConditions: preventConditions.length ? Array.from(new Set(preventConditions)) : ["prone", "frightened"],
    };
    const extras = pickExtras(input, new Set([
      "kind", "type", "passive", "id", "label", "name", "condition",
      "preventConditions", "preventedConditions",
      "stabilityBonus", "stability", "amount",
    ]));
    if (extras) passive._extra = extras;
    return passive;
  }

  // ---------- top-level ----------

  function emptyAutomation() {
    return {
      schema: SCHEMA_ID,
      version: SCHEMA_VERSION,
      cards: [],
      modifiers: [],
      passives: [],
      usageLimit: null,
      warnings: [],
    };
  }

  function normalizeAutomation(input) {
    if (!input || typeof input !== "object") return emptyAutomation();
    const warnings = [];

    const rawCards = Array.isArray(input.cards)
      ? input.cards
      : Array.isArray(input.blocks)
        ? input.blocks
        : [];

    if (!input.schema) {
      warnings.push(`Missing schema id; expected "${SCHEMA_ID}". Treating as v3.`);
    }
    if (input.schema && input.schema !== SCHEMA_ID && input.schema !== "ability-automation/v2") {
      warnings.push(`Unknown schema "${input.schema}" — treating as v3.`);
    }
    if (input.schema === "ability-automation/v2") {
      warnings.push("v2 automation data was discarded. Re-author this ability as v3 JSON.");
      return { ...emptyAutomation(), warnings };
    }

    const cards = rawCards
      .map((block, index) => normalizeBlock(block, warnings, index))
      .filter(Boolean);
    let stateChangingCardSeen = false;
    cards.forEach((block, index) => {
      if (block?.type === "requestedTest" && stateChangingCardSeen) {
        warnings.push(`cards[${index}]: requestedTest must appear before state-changing cards so cancellation can refund and restart the whole ability safely.`);
      }
      if (["powerRoll", "effect", "persistent", "trigger"].includes(block?.type)) {
        stateChangingCardSeen = true;
      }
    });

    const rawModifiers = Array.isArray(input.modifiers) ? input.modifiers : [];
    const modifiers = rawModifiers
      .map((mod, index) => normalizeModifier(mod, warnings, `modifiers[${index}]`))
      .filter(Boolean);

    const rawPassives = Array.isArray(input.passives) ? input.passives : [];
    const passives = rawPassives
      .map((passive, index) => normalizePassive(passive, warnings, `passives[${index}]`))
      .filter(Boolean);

    // Top-level ability keywords. Optional. The runner uses these for
    // ifKeyword predicates and feature-modifier matching. If absent, the
    // runner falls back to the action's `keywords` / `tags` field on the
    // character sheet.
    const keywords = P.normalizeKeywordList
      ? P.normalizeKeywordList(input.keywords)
      : Array.isArray(input.keywords) ? input.keywords.filter(Boolean).map(String) : [];

    const usageLimit = normalizeUsageLimit(input.usageLimit || input.limit || input.oncePer, warnings, "usageLimit");

    const normalized = {
      schema: SCHEMA_ID,
      version: SCHEMA_VERSION,
      cards,
      modifiers,
      passives,
      keywords,
      usageLimit,
      warnings,
    };
    // The user stays hidden after this ability (most abilities end it).
    if (input.keepsHidden === true) normalized.keepsHidden = true;
    if (Number.isInteger(input.windedMalice) && input.windedMalice > 0) normalized.windedMalice = input.windedMalice;
    // The original Night Watch was saved inline before the catalog was linked.
    // Upgrade only that card pair and branch shape. Never infer this from an
    // ability's name or promote an unrelated mid-action question.
    let confirmation = input.confirmTrigger;
    const legacy = cards[1]?.effects?.[0];
    if (!confirmation && cards.length === 2 && cards[0]?.id === "trigger_1782851020300_e9c258e4e6d358"
        && cards[0]?.match?.event === "damage" && cards[1]?.id === "effect_1782851020300_01f4411a796eb"
        && cards[1]?.effects?.length === 1 && legacy?.kind === "ifPrompt" && legacy.question && !legacy.ask
        && !legacy.else.length && legacy.then.length === 2 && legacy.then[0].kind === "halveTriggeringDamage"
        && legacy.then[1].kind === "note") {
      confirmation = legacy;
      normalized.keepsHidden = true;
      cards[1].effects = legacy.then;
    }
    if (confirmation) {
      const question = asTrimmedString(confirmation.question);
      if (question) normalized.confirmTrigger = {
        question, yesLabel: asTrimmedString(confirmation.yesLabel) || "Yes",
        noLabel: asTrimmedString(confirmation.noLabel) || "No",
      };
      else warnings.push("confirmTrigger needs a question.");
    }
    if (input.maintenance && typeof input.maintenance === "object") {
      const raw = input.maintenance;
      const mode = pickKnown(raw.mode, ["extend", "repeat", "targets", "steps"], "extend");
      const cost = asNonNegInt(raw.cost, 0);
      const steps = [...new Set((Array.isArray(raw.steps) ? raw.steps : []).map(asTrimmedString).filter(Boolean))];
      const upkeepCards = normalizeCardList(raw.cards || [], warnings, "maintenance.cards");
      if (!cost || (mode === "steps" && (!steps.length && !upkeepCards.length || steps.some(id => !cards.some(card => card.id === id))))) {
        warnings.push("maintenance needs positive upkeep and valid card IDs for steps.");
      } else {
        normalized.maintenance = { cost, mode, action: pickKnown(raw.action, ["free", "maneuver", "main"], "free"), ...(steps.length ? { steps } : {}), ...(upkeepCards.length ? { cards: upkeepCards } : {}) };
        if (raw.breakOnTurnDamage != null) normalized.maintenance.breakOnTurnDamage = normalizeActionNumber(raw.breakOnTurnDamage, warnings, "maintenance.breakOnTurnDamage");
      }
    }
    const topLevelKnown = new Set([
      "windedMalice",
      "maintenance",
      "keepsHidden",
      "confirmTrigger",
      "schema",
      "version",
      "cards",
      "blocks",
      "modifiers",
      "passives",
      "keywords",
      "usageLimit",
      "limit",
      "oncePer",
      "warnings",
    ]);
    const extras = pickExtras(input, topLevelKnown);
    if (extras) normalized._extra = extras;
    return normalized;
  }

  function normalizeUsageLimit(input, warnings, path) {
    if (!input || typeof input !== "object") return null;
    const scopeRaw = P.normalizeLimitScope(input.scope || input.per || "round") || asTrimmedString(input.scope || input.per || "round").toLowerCase();
    const scope = ["round", "turn", "encounter"].includes(scopeRaw) ? scopeRaw : "round";
    const key = asTrimmedString(input.key || input.id || input.name);
    const source = pickKnown(input.source, ["self"], "self");
    const target = pickKnown(input.target, ["self"], "self");
    const message = asTrimmedString(input.message || input.blockedMessage);
    if (!key) {
      warnings.push(`${path}.key: usageLimit needs a key.`);
      return null;
    }
    const usageLimit = {
      scope,
      key,
      source,
      target,
      message,
    };
    // warn: used again, it asks ("Use it anyway?") instead of refusing.
    if (input.warn === true) usageLimit.warn = true;
    const extras = pickExtras(input, new Set([
      "scope", "per", "key", "id", "name", "source", "target", "message", "blockedMessage", "warn",
    ]));
    if (extras) usageLimit._extra = extras;
    return usageLimit;
  }

  function hasAutomation(input) {
    return Boolean(
      input &&
        typeof input === "object" &&
        ((Array.isArray(input.cards) && input.cards.length) ||
          (Array.isArray(input.modifiers) && input.modifiers.length) ||
          (Array.isArray(input.passives) && input.passives.length))
    );
  }

  function describeOne(effect, ctx) {
    return ctx && P.describeEffectResolved ? P.describeEffectResolved(effect, ctx) : P.describeEffect(effect);
  }

  function describeBranchCondition(condition) {
    if (!condition || typeof condition !== "object") return "condition";
    switch (condition.kind) {
      case "strained":
        return "strained";
      case "winded":
        return "winded";
      case "keyword": {
        const parts = [];
        if (condition.all?.length) parts.push(`all keywords: ${condition.all.join(", ")}`);
        if (condition.any?.length) parts.push(`any keyword: ${condition.any.join(", ")}`);
        if (condition.none?.length) parts.push(`no keywords: ${condition.none.join(", ")}`);
        return parts.join("; ") || "keyword";
      }
      case "prompt":
        return `prompt: ${condition.question || "Use the first branch?"}`;
      case "mark":
        return condition.predicate || "mark";
      case "scopedFlag":
        return `${condition.scope || "round"} flag ${condition.key || "(missing key)"} ${condition.mode || "notSet"}`;
      case "distance": {
        const band = [];
        if (condition.min != null) band.push(`≥${condition.min}`);
        if (condition.max != null) band.push(`≤${condition.max}`);
        return `${condition.from || "self"}→${condition.to || "target"} ${band.join(" & ") || "(any)"} sq`;
      }
      default:
        return condition.kind || "condition";
    }
  }

  function summarizeBlock(block, ctx) {
    if (!block || typeof block !== "object") return "";
    switch (block.type) {
      case "target": {
        if (block.mode === "area") {
          const sizeText =
            block.shape === "rectangle"
              ? `${block.width || block.size}x${block.height || block.size}`
              : block.shape === "line" || block.shape === "wall"
                ? `${block.length || block.size}-square ${block.shape}`
                : `${block.size}-square ${block.shape}`;
          const within = block.distance?.within ? ` within ${block.distance.within}` : "";
          return `Place ${sizeText}${within} affecting ${P.targetPredicateWords(block.predicate, 2)}${block.optional ? " (optional)" : ""}.`;
        }
        const count = block.count?.mode === "upTo" ? `up to ${block.count.value}` : `${block.count?.value ?? 1}`;
        const distance = block.distance?.value ? ` within ${block.distance.value}` : "";
        const origin = block.rangeOrigin && block.rangeOrigin !== "self" ? ` from ${block.rangeOrigin}` : "";
        return `Pick ${count} ${P.targetPredicateWords(block.predicate, block.count?.mode === "all" ? 2 : block.count?.value)}${distance}${origin}${block.optional ? " (optional)" : ""}.`;
      }
      case "powerRoll":
        return `Roll ${block.rollFormula || "2d10"} + ${block.attribute || "Strongest"}${block.bonus ? ` ${block.bonus >= 0 ? "+" : ""}${block.bonus}` : ""}.`;
      case "effect": {
        const inner = (block.effects || []).map((e) => describeOne(e, ctx)).filter(Boolean).join(", ");
        return `Effect: ${inner || "(none)"}`;
      }
      case "trigger":
        return `Trigger: ${block.condition || "(no condition)"}`;
      case "persistent":
        return `Persistent ${block.cost || 0}${block.resource ? ` ${block.resource}` : ""}${block.expiresAt && block.expiresAt !== "never" ? `, expires ${block.expiresAt}` : ""}: ${(block.effects || []).map((e) => describeOne(e, ctx)).filter(Boolean).join(", ") || "(no effects)"}`;
      case "branch":
        return `If ${describeBranchCondition(block.condition)}, run ${block.then?.length || 0} card(s); otherwise run ${block.else?.length || 0} card(s).`;
      case "choice":
        return `Choose ${block.name || "option"}: ${(block.options || []).map((o) => o.label).join(", ") || "(no options)"}.`;
      default:
        return "";
    }
  }

  function describeBlockSteps(block, ctx) {
    if (!block || typeof block !== "object") return [];
    switch (block.type) {
      case "target": {
        return [summarizeBlock(block, ctx)];
      }
      case "powerRoll": {
        const lines = [`Roll ${block.rollFormula || "2d10"} + ${block.attribute || "Strongest"}.`];
        for (const tier of P.TIER_KEYS) {
          const effects = block.tiers?.[tier]?.effects || [];
          const text = effects.map((e) => describeOne(e, ctx)).filter(Boolean).join("; ");
          lines.push(`  ${P.tierLabel(tier)}: ${text || "(no effects)"}`);
        }
        return lines;
      }
      case "effect":
        return [`Apply: ${(block.effects || []).map((e) => describeOne(e, ctx)).filter(Boolean).join("; ") || "(no effects)"}`];
      case "trigger":
        return [
          `Trigger: ${block.condition || "(no condition)"}`,
          `  → ${(block.effects || []).map((e) => describeOne(e, ctx)).filter(Boolean).join("; ") || "(no effects)"}`,
        ];
      case "persistent":
        return [
          `Persistent ${block.cost || 0} ${block.resource || ""} at ${block.tickAt}:`,
          block.expiresAt && block.expiresAt !== "never" ? `  Expires at owner ${block.expiresAt}.` : "",
          `  ${(block.effects || []).map((e) => describeOne(e, ctx)).filter(Boolean).join("; ") || "(no effects)"}`,
        ].filter(Boolean);
      case "branch": {
        const lines = [`Branch on ${describeBranchCondition(block.condition)}.`];
        (block.then || []).forEach((child, index) => {
          lines.push(`  Then ${index + 1}: ${summarizeBlock(child, ctx) || child.type || "card"}`);
        });
        (block.else || []).forEach((child, index) => {
          lines.push(`  Else ${index + 1}: ${summarizeBlock(child, ctx) || child.type || "card"}`);
        });
        return lines;
      }
      case "choice": {
        const lines = [`Choose ${block.name || "option"}: ${block.prompt || "Choose one option."}`];
        (block.options || []).forEach((option, index) => {
          const keywords = option.keywords?.length ? ` [${option.keywords.join(", ")}]` : "";
          lines.push(`  Option ${index + 1}: ${option.label}${keywords}`);
          (option.cards || []).forEach((child, childIndex) => {
            lines.push(`    ${childIndex + 1}: ${summarizeBlock(child, ctx) || child.type || "card"}`);
          });
        });
        return lines;
      }
      default:
        return [];
    }
  }

  function describeAutomationSteps(automation, ctx) {
    const norm = normalizeAutomation(automation);
    const lines = [];
    norm.cards.forEach((block, index) => {
      lines.push(`${index + 1}. [${block.type}] ${summarizeBlock(block, ctx)}`);
      describeBlockSteps(block, ctx).slice(1).forEach((line) => lines.push(`   ${line}`));
    });
    return lines;
  }

  global.AbilityAutomationSchema = {
    SCHEMA_ID,
    SCHEMA_VERSION,
    createId,
    emptyAutomation,
    normalizeAutomation,
    normalizeBlock,
    normalizeEffect,
    summarizeBlock,
    describeBlockSteps,
    describeAutomationSteps,
    hasAutomation,
  };
})(window);
