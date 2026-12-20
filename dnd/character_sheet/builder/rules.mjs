// Every screen and the sheet writer use this evaluator. Only reachable choices contribute.
export const STEPS = ['Identity', 'Ancestry', 'Background', 'Class', 'Training', 'Review'];
export const STATS = ['Might', 'Agility', 'Reason', 'Intuition', 'Presence'];
export const ARRAYS = [
  [2, 2, -1, -1],
  [2, 1, 1, -1],
  [2, 1, 0, 0],
  [1, 1, 1, 0],
];
const martialArrays = [
  [2, -1, -1],
  [1, 1, -1],
  [1, 0, 0],
];
export const CLASSES = {
  censor: {
    name: 'Censor',
    subclassLabel: 'Censor order',
    primary: ['Might', 'Presence'],
    potency: 'Presence',
    arrays: martialArrays,
    resource: 'Wrath',
  },
  conduit: {
    name: 'Conduit',
    primary: ['Intuition'],
    potency: 'Intuition',
    arrays: ARRAYS,
    resource: 'Piety',
  },
  elementalist: {
    name: 'Elementalist',
    subclassLabel: 'Elemental specialization',
    primary: ['Reason'],
    potency: 'Reason',
    arrays: ARRAYS,
    resource: 'Essence',
  },
  fury: {
    name: 'Fury',
    subclassLabel: 'Primordial aspect',
    primary: ['Might', 'Agility'],
    potency: 'Might',
    arrays: martialArrays,
    resource: 'Ferocity',
  },
  null: {
    name: 'Null',
    subclassLabel: 'Null tradition',
    primary: ['Agility', 'Intuition'],
    potency: 'Intuition',
    arrays: martialArrays,
    resource: 'Discipline',
  },
  shadow: {
    name: 'Shadow',
    subclassLabel: 'Shadow college',
    primary: ['Agility'],
    potency: 'Agility',
    arrays: ARRAYS,
    resource: 'Insight',
  },
  tactician: {
    name: 'Tactician',
    subclassLabel: 'Tactical doctrine',
    primary: ['Might', 'Reason'],
    potency: 'Reason',
    arrays: martialArrays,
    resource: 'Focus',
  },
  talent: {
    name: 'Talent',
    subclassLabel: 'Talent tradition',
    primary: ['Reason', 'Presence'],
    potency: 'Reason',
    arrays: martialArrays,
    resource: 'Clarity',
  },
  troubadour: {
    name: 'Troubadour',
    subclassLabel: 'Class act',
    primary: ['Agility', 'Presence'],
    potency: 'Presence',
    arrays: martialArrays,
    resource: 'Drama',
  },
};
export const newDraft = () => ({
  version: 1,
  classId: 'elementalist',
  name: '',
  level: 1,
  picks: { complication: ['none'] },
  exceptions: {},
});
const distinct = (values) => [...new Set(values)];
const option = (id, name, description = '', extra = {}) => ({ id, name, description, ...extra });
const entry = (x) => option(x.id ?? x.name, x.name, x.description);
const escapeWord = (value) => String(value ?? '').trim();
const plus = (n) => (n >= 0 ? '+' + n : String(n));
const labelWords = (s) => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2');
const perms = (a) =>
  a.length
    ? distinct(a).flatMap((n) => {
        const rest = a.slice();
        rest.splice(rest.indexOf(n), 1);
        return perms(rest).map((t) => [n, ...t]);
      })
    : [[]];

export function featureName(f) {
  return (
    f.name ||
    f.ability?.name ||
    f.characteristic ||
    f.field ||
    (f.modifiers || []).map((m) => m.damageType + ' ' + m.modifierType).join(', ') ||
    (f.conditions || []).join(', ') ||
    labelWords(f.kind)
  );
}
function modifierText(f) {
  return [
    f.value !== undefined && plus(f.value),
    f.valuePerLevel && plus(f.valuePerLevel) + ' for each level after 1st',
    f.valuePerEchelon && plus(f.valuePerEchelon) + ' per echelon',
    f.valueCharacteristics?.length && f.valueCharacteristics.join(' or '),
  ]
    .filter(Boolean)
    .join(', ');
}
// A paragraph of rules text as the rules hold it, without the stray blank lines and indents around it.
const paragraph = (text) =>
  String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
// The label a paragraph of an ability already carries in the rules ("Strained · ...", "Effect: ...", "**Special** ...").
const ownLabel = (text) =>
  /^([A-Z][A-Za-z ]{1,28}) · ([\s\S]+)$/.exec(text) ||
  /^(Effect|Special|Strained): ([\s\S]+)$/.exec(text) ||
  /^\*\*([A-Z][A-Za-z ]{1,28})\*\*:? ([\s\S]+)$/.exec(text);
/**
 * An ability's whole rules text, in the parts the rulebook prints it in and in the rulebook's order. Brandon,
 * December 1, 2026: "In the character builder, all abilities need to have the full ability text, not a summary."
 * Nothing of the ability in rules.json is left out or reworded: the flavour line, the keywords, the action type, the
 * distance, the target, the trigger, and then `body`, one entry for each section as it comes: a power roll
 * ({ label: "Power Roll + Reason", tiers: [≤11, 12–16, 17+] }) or a paragraph ({ label, text }) labelled as the
 * rulebook labels it ("Effect", "Strained", "Special", "Spend 2+ Drama", "Persistent 1"). `resource` is the heroic
 * resource a spend line names, for an ability that does not carry its own (the Elementalist's).
 */
export function abilityParts(a, { rangeBonus = 0, resource = a.resource || 'Essence' } = {}) {
  const body = [];
  for (const s of a.sections || []) {
    if (s.kind === 'PowerRoll') {
      body.push({
        label: (s.name ? s.name + ' · ' : '') + 'Power Roll + ' + (s.characteristic || []).join(' or '),
        tiers: [s.tier1, s.tier2, s.tier3].map((t) => String(t ?? '')),
      });
      continue;
    }
    if (s.kind === 'AbilitySectionSpend') {
      const amount = s.value ?? 1;
      body.push({
        // "Spend 2+ Drama" is a spend that can be made more than once; a persistent effect names no resource.
        label:
          s.name === 'Persist'
            ? 'Persistent ' + amount
            : (s.name || 'Spend') + ' ' + amount + (s.repeatable ? '+' : '') + ' ' + resource,
        text: paragraph(s.effect),
      });
      continue;
    }
    for (const raw of [s.title, s.text, ...(s.args || []), s.effect].filter((x) => typeof x === 'string')) {
      const text = paragraph(
        s.rangedDistance ? raw.replace('{distance}', String(s.rangedDistance + rangeBonus)) : raw,
      );
      if (!text) continue;
      const own = ownLabel(text);
      const last = body.at(-1);
      // Rules text with no label of its own is the ability's effect; a second paragraph of it carries on the first.
      if (own) body.push({ label: own[1], text: own[2] });
      else body.push({ label: last && !last.tiers && last.effect ? '' : 'Effect', text, effect: true });
    }
  }
  const cost =
    a.cost === 'signature' ? 'Signature' : typeof a.cost === 'number' ? a.cost + ' ' + resource : '';
  return {
    flavour: paragraph(a.description),
    keywords: [...(a.keywords || [])],
    action: [actionLabel(a), ...(a.type?.qualifiers || []).map((q) => '(' + q + ')')].filter(Boolean).join(' '),
    cost,
    distance: distanceText(a.distance),
    target: a.target || '',
    trigger: a.type?.kind === 'Trigger' ? a.type.args?.[0] || a.type.trigger || '' : '',
    body: body.map(({ label, text, tiers }) => (tiers ? { label, tiers } : { label, text })),
  };
}
export const TIER_RANGES = ['≤11', '12–16', '17+'];
/**
 * The sections of an ability as lines of plain text: each power roll with its three results, each paragraph with its
 * label ("Effect: ..."). `rolls: false` leaves the power rolls out, for the sheet, which holds them as rolls.
 */
export function abilityLines(a, { rolls = true, ...options } = {}) {
  const { body } = abilityParts(a, options);
  return body
    .filter((part) => rolls || !part.tiers)
    .flatMap((part) =>
      part.tiers
        ? [part.label + ':', ...part.tiers.map((t, i) => TIER_RANGES[i] + ': ' + t)]
        : [(part.label ? part.label + ': ' : '') + part.text],
    );
}
export function distanceText(d) {
  return (d || [])
    .map((p) => {
      if (p.kind === 'Melee' && !p.args?.length) return 'Melee 1';
      if (p.type)
        return [
          p.count && p.count + ' ' + (p.type === 'Cube' && p.count > 1 ? 'cubes' : p.type.toLowerCase()) + ', each',
          p.value,
          p.value2 && '× ' + p.value2,
          !p.count && p.type,
          p.within && 'within ' + p.within,
        ]
          .filter(Boolean)
          .join(' ');
      return [p.kind === 'Special' ? '' : p.kind, ...(p.args || [])].filter(Boolean).join(' ') || 'Special';
    })
    .join(' or ');
}
export function featureText(f) {
  if (f.kind === 'GrantAbility') return abilityText(f.ability);
  const lines = [f.description];
  if (f.kind === 'Multiple')
    lines.push(...(f.features || []).map((x) => featureName(x) + ' · ' + featureText(x)));
  if (f.kind === 'Bonus' || f.kind === 'CharacteristicBonus')
    lines.push(featureName(f) + ' ' + modifierText(f));
  if (f.kind === 'DamageModifier')
    for (const m of f.modifiers)
      lines.push(
        [
          m.damageType,
          m.modifierType,
          m.kind === 'DamagePerLevel'
            ? m.value + ' × level'
            : m.kind === 'DamageCharacteristic'
              ? (m.multiplier > 1 ? m.multiplier + ' × ' : '') + m.characteristics?.join(' or ')
              : modifierText(m) + (m.perLevel ? ' + ' + m.perLevel + ' × level' : ''),
        ].join(' '),
      );
  if (f.id === 'elementalist-resource')
    lines.push(
      'At the start of combat, gain essence equal to your Victories. Remaining essence is lost when the encounter ends. Outside combat, use an essence ability or effect for free once until you earn a Victory or finish a respite. Outside combat, persistent effects last up to your Victories in rounds and unlimited essence spending is capped at your Victories.',
    );
  if (f.kind === 'HeroicResource' || f.kind === 'HeroicResourceGain')
    for (const g of f.gains ?? [f]) lines.push([g.trigger, g.value, g.frequency].filter(Boolean).join(' · '));
  if (f.kind === 'RollModifier')
    lines.push(
      [
        f.modifier,
        f.rollType,
        ...(f.characteristics || []),
        ...(f.skills || []),
        ...(f.skillLists || []),
        f.condition,
      ]
        .filter(Boolean)
        .join(' · '),
    );
  if (/^Ability(Damage|Distance)$/.test(f.kind))
    lines.push(
      plus(f.value) + ' ' + labelWords(f.kind).toLowerCase() + ' · ' + (f.keywords || []).join(', '),
    );
  if (f.kind === 'Proficiency') lines.push([...(f.armor || []), ...(f.weapons || [])].join(', '));
  if (f.kind === 'SurgeGain') lines.push([f.trigger, f.value, f.frequency].filter(Boolean).join(' · '));
  if (f.kind === 'ConditionImmunity') lines.push('Immune to ' + f.conditions.join(', '));
  if (f.kind === 'Size') lines.push('Size ' + f.sizeValue + (f.sizeMod || ''));
  if (f.kind === 'Speed') lines.push('Speed ' + f.speed);
  if (f.kind === 'MovementMode') lines.push(f.mode);
  if (f.kind === 'PotencyResistance')
    lines.push('Potency resistance · ' + (f.characteristics || []).join(', '));
  if (f.kind === 'SaveThreshold') lines.push('Saving throws succeed on ' + f.value + ' or higher.');
  return distinct(lines.filter(Boolean)).join('\n');
}
// Show the mechanical trade-offs while browsing. A career's description alone is only its backstory.
export function backgroundText(record) {
  const lines = [record.description?.trim()];
  for (const f of record.features) {
    const count = f.count || 1;
    if (f.kind === 'SkillChoice' && !f.description) {
      const pool = [...(f.options || []), ...(f.listOptions || [])];
      if (f.selected?.length) lines.push('Trained in ' + f.selected.join(', '));
      else lines.push('Choose ' + count + (count === 1 ? ' skill' : ' skills') +
        (pool.length ? ' from ' + pool.join(', ') : ''));
    } else if (f.kind === 'LanguageChoice' && !f.description) {
      lines.push('Choose ' + count + (count === 1 ? ' language' : ' languages'));
    } else if (f.kind === 'Perk') lines.push('Choose a perk from ' + f.lists.join(', '));
    else if (f.kind === 'Choice') lines.push('Choose one · ' + f.options.map((o) => featureText(o.feature)).join(' or '));
    else if (f.kind === 'Retainer') lines.push('Choose a butler retainer with the Director.');
    else {
      const label = f.name || f.ability?.name;
      const text = featureText(f);
      if (text) lines.push(label ? label + ' · ' + text : text);
    }
  }
  return lines.filter(Boolean).join('\n\n');
}
export function actionLabel(a) {
  if (a.activity) return a.activity;
  if (a.type?.kind === 'NoAction') return 'No action';
  if (a.type?.kind === 'Maneuver' && a.type.free) return 'Free maneuver';
  if (a.type?.kind === 'Trigger' && (a.type.free || a.type.args?.[1]?.free)) return 'Free triggered action';
  return { Main: 'Main action', Maneuver: 'Maneuver', Trigger: 'Triggered action', Move: 'Move action' }[
    a.type?.kind
  ];
}
function kitText(kit, level) {
  return [
    kit.description,
    kit.equipment,
    kit.stamina && '+' + kit.stamina + ' Stamina per echelon',
    ...['speed', 'stability', 'disengage'].filter((k) => kit[k]).map((k) => '+' + kit[k] + ' ' + k),
    ...['melee', 'ranged'].flatMap((reach) => [
      kit[reach + 'Damage'] && reach + ' damage ' + kit[reach + 'Damage'].map(plus).join('/'),
      kit[reach + 'Distance'] && reach + ' distance +' + kit[reach + 'Distance'],
    ]),
    kit.ability.name + ' · ' + abilityText(kit.ability),
    ...(kit.featuresByLevel || [])
      .filter((t) => t.level <= level)
      .flatMap((t) => t.features.map((f) => featureName(f) + ' · ' + featureText(f))),
  ]
    .filter(Boolean)
    .join('\n');
}
// Each printed signature already includes its original kit. Replace just those bonuses.
function arsenalSignature(kit, arsenal, enhancementTag = 'tactician-arsenal') {
  const ability = kit.ability;
  const modes = ability.distance.map((d) => d.kind);
  const damageChange = (mode) => {
    const field = mode.toLowerCase() + 'Damage';
    return [0, 1, 2].map((i) => (arsenal[field]?.[i] || 0) - (kit[field]?.[i] || 0));
  };
  const split = modes.length === 2 && damageChange(modes[0]).some((n, i) => n !== damageChange(modes[1])[i]);
  return {
    ...ability,
    enhancementTag,
    distance: ability.distance.map((d) => {
      const field = d.kind.toLowerCase() + 'Distance';
      return { ...d, args: [d.args[0] + arsenal[field] - kit[field]] };
    }),
    sections: ability.sections.flatMap((s) => {
      if (s.kind !== 'PowerRoll') return [s];
      return (split ? modes : modes.slice(0, 1)).map((mode) => {
        const delta = damageChange(mode);
        const roll = { ...s };
        if (split) roll.name = [s.name, mode].filter(Boolean).join(' · ');
        ['tier1', 'tier2', 'tier3'].forEach((key, i) => {
          roll[key] = s[key].replace(/^\d+/, (n) => String(Number(n) + delta[i]));
        });
        return roll;
      });
    }),
  };
}

function fieldArsenal(kits, chooseBonus) {
  const arsenal = {
    name: kits.map((k) => k.name).join(' and '),
    armor: distinct(kits.flatMap((k) => k.armor)),
    weapon: distinct(kits.flatMap((k) => k.weapon)),
    signatureIds: kits.map((k) => k.ability.id),
  };
  for (const field of [
    'stamina',
    'speed',
    'stability',
    'disengage',
    'meleeDistance',
    'rangedDistance',
    'meleeDamage',
    'rangedDamage',
  ]) {
    const sources = kits.filter((k) => k[field]);
    if (sources.length === 2 && String(sources[0][field]) !== String(sources[1][field])) {
      const choices = sources.map((k) =>
        option(k.id, k.name, '', {
          summary: [k[field]].flat().map(plus).join('/') + (field === 'stamina' ? ' per echelon' : ''),
        }),
      );
      const [id] = chooseBonus(field, choices);
      arsenal[field] = sources.find((k) => k.id === id)?.[field];
    } else {
      arsenal[field] = sources[0]?.[field] || 0;
    }
  }
  return Object.values(arsenal).includes(undefined) ? undefined : arsenal;
}

function stormAbility(a, kit) {
  if (!a.usesStormDamage || !kit?.stormDamage) return a;
  const damage = kit.stormDamage.toLowerCase();
  return {
    ...a,
    description: a.description + ' Your primordial damage type is ' + damage + '.',
    sections: a.sections.map((s) =>
      s.kind === 'PowerRoll'
        ? {
            ...s,
            ...Object.fromEntries(
              ['tier1', 'tier2', 'tier3'].map((k) => [k, s[k].replace(/\bdamage\b/, damage + ' damage')]),
            ),
          }
        : s,
    ),
  };
}
// Following in the Footsteps can name a later heroic ability without learning it.
// Shared abilities, the selected subclass and the two Conduit domains have separate level gates.
function heroicProgression(catalog, subclass, domains, kit) {
  const progression = [];
  const add = (a, level) => {
    if (typeof a?.cost === 'number' && a.cost > 0 && level > 1)
      progression.push({ ability: stormAbility(a, kit), level });
  };
  for (const a of catalog.abilities) add(a, a.minLevel || 1);
  for (const tier of [...catalog.featuresByLevel, ...(subclass?.featuresByLevel || [])]) {
    for (const f of tier.features) {
      if (f.kind === 'GrantAbility') add(f.ability, tier.level);
      if (f.kind === 'Choice')
        for (const o of f.options) add(o.feature.ability, tier.level);
    }
  }
  for (const domain of domains)
    for (const a of domain.abilities || []) add(a.ability, a.level);
  return progression.sort((a, b) => a.level - b.level);
}
/**
 * An ability's whole rules text as plain lines, for the places that show a rule as text (a kit's signature inside
 * the kit's rule, a feature that grants an ability, the hero file). The choice screen draws the same parts as a card
 * (builder.mjs). One line each: the flavour, "keywords · action type · cost", the distance, the target, the trigger,
 * then every section.
 */
export function abilityText(a, options = {}) {
  const p = abilityParts(a, options);
  return [
    p.flavour,
    [p.keywords.join(', '), p.action, p.cost].filter(Boolean).join(' · '),
    p.distance && 'Distance: ' + p.distance,
    p.target && 'Target: ' + p.target,
    p.trigger && 'Trigger: ' + p.trigger,
    ...abilityLines(a, options),
  ]
    .filter(Boolean)
    .join('\n');
}

export function evaluate(db, draft) {
  const slots = [],
    grants = [],
    actions = [],
    skills = new Map(),
    languages = new Set(['Caelian']);
  const skillQueue = [],
    languageQueue = [],
    cancelQueue = [],
    languageCancelQueue = [],
    focusQueue = [],
    respiteSkills = [],
    skillBonuses = new Map(),
    lostSkills = new Set(),
    usedPerks = new Set(),
    usedAbilities = new Set();
  const stats = Object.fromEntries(STATS.map((s) => [s, 0]));
  const errors = [],
    warnings = [];
  const picks = draft.picks || {},
    exceptions = draft.exceptions || {};
  // Drafts created before class selection are Elementalists.
  const requested = draft.classId ?? 'elementalist';
  const classId = Object.hasOwn(CLASSES, requested) ? requested : 'elementalist';
  const heroClass = CLASSES[classId],
    catalog = db[classId];
  if (classId !== requested) errors.push({ step: 'Identity', field: 'hero-class', message: 'Choose a supported class.' });
  const level = Number(draft.level);
  if (!Number.isInteger(level) || level < 1 || level > 10)
    errors.push({ step: 'Identity', field: 'hero-level', message: 'Choose a level from 1 to 10.' });
  if (!escapeWord(draft.name))
    errors.push({ step: 'Identity', field: 'hero-name', message: 'Enter your hero’s name.' });
  function choose(step, key, title, choices, config = {}) {
    const {
      count = 1,
      minimum = count,
      source = '',
      points = false,
      flexible = false,
      description = '',
    } = config;
    const byId = new Map(choices.map((o) => [o.id, o]));
    const input = Array.isArray(picks[key]) ? distinct(picks[key]) : [];
    const selected = [];
    let total = 0;
    for (const id of input) {
      const o = byId.get(id);
      if (!o || o.unavailable ||
        (o.warning && (!flexible || !Array.isArray(exceptions[key]) || !exceptions[key].includes(id)))) continue;
      const cost = points ? o.cost : 1;
      if (total + cost > count || (o.family && selected.some((v) => byId.get(v)?.family === o.family)))
        continue;
      selected.push(id);
      total += cost;
      if (o.warning)
        warnings.push({ step, key, value: id, message: title + ' · ' + o.name + ' — ' + o.warning });
    }
    const slot = {
      step,
      key,
      title,
      choices,
      source,
      description,
      count,
      minimum,
      points,
      flexible,
      selected,
      total,
      complete: total >= minimum,
    };
    slots.push(slot);
    if (!slot.complete)
      errors.push({
        step,
        key,
        message: title + ' · ' + (minimum - total) +
          (points ? (minimum - total === 1 ? ' point remaining' : ' points remaining') : ' to choose'),
      });
    return selected;
  }
  function pickRecord(step, key, title, records, config) {
    const [id] = choose(step, key, title, records.map(entry), config);
    return records.find((x) => (x.id ?? x.name) === id);
  }
  let ancestry, former, career, complication, subclass, incident, deity, kit, battleGear;
  let domains = [];
  const dramaEvents = new Map();
  const firstDomainAtTier = new Map();
  const heroSize = () => {
    const size = grants.find((g) => g.kind === 'Size') || former?.features.find((x) => x.kind === 'Size');
    return size ? String(size.sizeValue) + (size.sizeMod || '') : '1M';
  };
  function visit(f, step, source, prefix = '', earnedAt = 1) {
    const key = prefix + (f.id || f.ability?.id || f.kind);
    const title = featureName(f),
      description = featureText(f);
    const config = { source, description: f.description || '' };
    if (f.kind === 'Drama') {
      for (const event of f.events) dramaEvents.set(event.id, { ...event });
      grants.push({
        ...f,
        source,
        earnedAt,
        description: [description, ...f.events.map((e) => e.trigger + ' · +' + e.value + ' Drama')].join(
          '\n',
        ),
      });
      return;
    }
    if (f.kind === 'Melodrama') {
      const selections = [];
      for (let n = 1; n <= 2; n++) {
        const available = [
          ...f.events
            .filter((e) => !dramaEvents.has(e.id))
            .map((e) =>
              option('add-' + e.id, 'Add · ' + e.name, e.trigger + ' · +' + e.value + ' Drama', { event: e }),
            ),
          ...Array.from(dramaEvents.values(), (e) =>
            option(
              'improve-' + e.id,
              'Improve · ' + e.name,
              e.trigger + ' · +' + e.value + ' → +' + (e.value + 1) + ' Drama',
              { event: e },
            ),
          ),
        ];
        const [id] = choose(step, key + '-' + n, 'Melodrama · choice ' + n, available, config);
        if (!id) break;
        const chosen = available.find((o) => o.id === id);
        const event = chosen.event;
        selections.push(chosen.name + ' · ' + chosen.description);
        dramaEvents.set(event.id, { ...event, value: event.value + Number(id.startsWith('improve-')) });
      }
      grants.push({ ...f, source, earnedAt, description: [description, ...selections].join('\n') });
      return;
    }
    if (f.kind === 'Masterwork') {
      const owned = actions.filter((a) => a.cost === 'signature');
      const retained = db.kits.find(
        (k) => k.id === draft.masterworkKitId && k.ability.id === picks[key]?.[0],
      );
      if (retained && kit?.id !== retained.id)
        owned.push(
          kit ? { ...arsenalSignature(retained, kit, ''), includesKitBonuses: true } : retained.ability,
        );
      const [id] = choose(
        step,
        key,
        'Masterwork signature',
        owned.map((a) =>
          option(a.id, a.name, abilityText(a), {
            ability: a,
            kitId: a.id === kit?.ability.id ? kit.id : a.id === retained?.ability.id ? retained.id : '',
          }),
        ),
        config,
      );
      const chosen = owned.find((a) => a.id === id);
      if (chosen) {
        const named = {
          ...chosen,
          name: escapeWord(draft.masterworkName) || (escapeWord(draft.name) || 'Hero') + '’s ' + chosen.name,
          description:
            chosen.name +
            ' · ' +
            chosen.description +
            '\nMasterwork · Gain an edge and 1 surge usable only on this ability.',
        };
        const index = actions.findIndex((a) => a.id === id);
        if (index < 0) actions.push(named);
        else actions[index] = named;
      }
    }
    if (f.kind === 'SkillChoice') {
      const queue = f.selectAt === 'respite' ? respiteSkills : skillQueue;
      queue.push({ f, key, source, earnedAt });
      return;
    }
    if (f.kind === 'SkillFocus' || f.kind === 'SpiritSkills') {
      focusQueue.push({ f, key, source });
      return;
    }
    if (f.kind === 'LanguageChoice') {
      languageQueue.push({ f, key, source });
      return;
    }
    if (f.kind === 'SkillCancelChoice') {
      cancelQueue.push({ f, key, source });
      return;
    }
    if (f.kind === 'LanguageCancelChoice') {
      languageCancelQueue.push({ f, key, source });
      return;
    }
    if (f.kind === 'Ancestry') {
      former = pickRecord(
        step,
        key,
        'Former life',
        db.ancestries.filter((a) => a.id !== ancestry.id),
        config,
      );
      return;
    }
    if (f.kind === 'DamageChoice') {
      const [type] = choose(step, key, 'Signature damage type', f.options.map((t) => option(t, t)), config);
      if (type) grants.push({ id: key, kind: 'Text', name: title + ' · ' + type, source, description });
      return;
    }
    if (f.kind === 'DragonTraits') {
      // Dragon Dreams unlocks at five Victories. Record the full rules without granting permanent attacks or immunity.
      const dragon = db.ancestries.find((a) => a.id === 'ancestry-dragon-knight');
      const owned = new Set(slots.filter((s) => s.points).flatMap((s) => s.selected.map((id) => id.replace(/^former-/, ''))));
      const pool = dragon.features.find((x) => x.count === 'ancestry').options.map(({ feature, value }) => {
        const name = featureName(feature);
        return option(feature.id || feature.ability.id, name, featureText(feature), {
          cost: value, ability: feature.ability, family: name.startsWith('Prismatic Scales') ? 'prismatic' : undefined,
        });
      });
      const choices = pool.filter((o) => !owned.has(o.id) &&
        (!o.family || !pool.some((p) => p.family === o.family && owned.has(p.id))));
      const selected = choose(step, key, 'Dragon Dreams traits', choices, { ...config, points: true, count: 2 });
      for (const id of selected) {
        const trait = choices.find((o) => o.id === id);
        grants.push({ id: key + '-' + id, name: trait.name + ' · 5+ Victories', source, kind: 'Text',
          description: 'Available only with at least 5 Victories.\n' + trait.description });
      }
      return;
    }
    if (f.kind === 'DomainChoice') {
      const records = db.deities.map((d) => ({ ...d, description: d.domains.join(', ') }));
      deity = pickRecord(
        step,
        key,
        'God or saint',
        [
          ...records,
          {
            id: 'custom',
            name: 'Custom deity (Director-approved)',
            description:
              'Name your deity and choose four domains for their portfolio with your Director’s permission.',
          },
        ],
        config,
      );
      if (!deity) return;
      if (deity.id === 'custom') {
        const name = escapeWord(draft.deityName);
        if (!name) errors.push({ step, field: 'deity-name', message: 'Name your custom deity.' });
        const domains = choose(
          step,
          classId + '-portfolio',
          'Deity’s four domains',
          catalog.domains.map((d) => option(d.name, d.name)),
          { source: name, count: 4 },
        );
        deity = { ...deity, name, domains };
      }
      if (deity.id === 'custom' && deity.domains.length !== 4) return;
      const count = f.count || 1;
      const available = catalog.domains.filter((d) => deity.domains.includes(d.name));
      const selected = choose(
        step,
        classId + '-domain',
        count === 1 ? 'Domain' : 'Your two domains',
        available.map((d) => ({
          id: d.id,
          name: d.name,
          description: [
            d.piety,
            d.prayer && classId === 'conduit' && d.prayer,
            ...d.featuresByLevel.flatMap((t) =>
              t.features.map(
                (f) =>
                  'Level ' +
                  t.level +
                  ' · ' +
                  (f.kind === 'SkillChoice'
                    ? 'One ' + f.listOptions.join(' or ').toLowerCase() + ' skill'
                    : featureName(f) + '\n' + featureText(f)),
              ),
            ),
          ]
            .filter(Boolean)
            .join('\n\n'),
        })),
        { source: deity.name, count },
      );
      domains = selected.map((id) => available.find((d) => d.id === id));
      if (domains.length === count) {
        grants.push({
          id: key,
          name: count === 1 ? 'Deity and domain' : 'Deity and domains',
          kind: 'Text',
          source,
          description:
            deity.name +
            ' · ' +
            domains.map((d) => d.name).join(' and ') +
            '\nPortfolio · ' +
            deity.domains.join(', '),
        });
        if (classId === 'conduit')
          for (const d of domains)
            grants.push({
              id: 'conduit-piety-' + d.id,
              name: d.name + ' domain',
              kind: 'Text',
              source: deity.name,
              description: d.piety + '\nPrayer effect · ' + d.prayer,
            });
      }
      return;
    }
    if (f.kind === 'DomainFeature') {
      let domain = domains[0];
      if (classId === 'conduit') {
        if (domains.length !== 2) return;
        if (earnedAt === f.level) {
          const [id] = choose(
            step,
            key,
            'Level ' + f.level + ' domain feature',
            domains.map((d) => {
              const features = d.featuresByLevel.find((t) => t.level === f.level).features;
              return option(
                d.id,
                d.name,
                features
                  .map((child) =>
                    child.kind === 'SkillChoice'
                      ? 'One ' + child.listOptions.join(' or ') + ' skill'
                      : featureName(child) + '\n' + featureText(child),
                  )
                  .join('\n'),
              );
            }),
            config,
          );
          firstDomainAtTier.set(f.level, id);
          domain = domains.find((d) => d.id === id);
        } else {
          const first = firstDomainAtTier.get(f.level);
          domain = first && domains.find((d) => d.id !== first);
        }
      }
      const tier = domain?.featuresByLevel.find((t) => t.level === f.level);
      tier?.features.forEach((child) =>
        visit(child, step, domain.name + ' · Level ' + earnedAt, prefix, earnedAt),
      );
      return;
    }
    if (f.kind === 'DomainAbility') {
      if (domains.length !== 2) return;
      const pool = domains.map((d) => d.abilities.find((v) => v.level === earnedAt).ability);
      const [id] = choose(
        step,
        key,
        'Level ' + earnedAt + ' domain ability',
        pool.map((a, i) =>
          // `from` is the domain the ability comes with, said above its text (the button keeps the ability's name).
          option(a.id, a.name, domains[i].name + '\n' + abilityText(a), {
            ability: a,
            from: domains[i].name,
          }),
        ),
        config,
      );
      if (id) actions.push(pool.find((a) => a.id === id));
      return;
    }
    if (f.kind === 'FieldArsenal') {
      const ids = choose(
        step,
        key,
        'Field Arsenal kits',
        db.kits.map((k) => option(k.id, k.name, kitText(k, level))),
        { ...config, count: 2 },
      );
      if (ids.length !== 2) return;
      const kits = ids.map((id) => db.kits.find((k) => k.id === id));
      kit = fieldArsenal(kits, (field, choices) =>
        choose(
          step,
          key + '-' + field,
          'Choose your ' + labelWords(field).toLowerCase() + ' bonus',
          choices,
          { source: title, description: 'Keep one kit’s full bonus until your next respite.' },
        ),
      );
      if (!kit) return;
      actions.push(...kits.map((k) => arsenalSignature(k, kit)));
      grants.push({ ...f, source, description: kit.name + '\n' + f.description });
      return;
    }
    if (f.kind === 'KitChoice') {
      const isStormwight = f.group === 'stormwight';
      const kits = isStormwight ? catalog.stormwightKits : db.kits;
      const [id] = choose(
        step,
        key,
        isStormwight ? 'Stormwight kit' : 'Kit',
        kits.map((k) => option(k.id, k.name, kitText(k, level))),
        config,
      );
      kit = kits.find((k) => k.id === id);
      if (kit) {
        actions.push(kit.ability);
        for (const t of kit.featuresByLevel || []) {
          if (t.level <= level) t.features.forEach((child) => visit(child, step, kit.name, prefix, t.level));
        }
      }
      return;
    }
    if (f.kind === 'Choice') {
      const isBudget = f.count === 'ancestry';
      const opts = [];
      for (const { feature: child, value } of f.options) {
        // Previous Life can buy two distinct one-point traits in the same build.
        if (child.kind === 'AncestryFeature') {
          const pool = former?.features.find((x) => x.count === 'ancestry')?.options ?? [];
          for (const o of pool.filter((o) => o.value === child.value))
            opts.push({ child: o.feature, value, id: 'former-' + (o.feature.id || o.feature.ability.id) });
        } else opts.push({ child, value, id: child.id || child.ability?.id });
      }
      const selected = choose(
        step,
        key,
        title,
        opts.map((o) =>
          option(
            o.id,
            featureName(o.child),
            o.child.ability?.usesStormDamage
              ? abilityText(stormAbility(o.child.ability, kit))
              : featureText(o.child),
            {
              cost: o.value,
              family: /^Prismatic Scales/.test(featureName(o.child)) ? 'prismatic' : undefined,
              // A choice that is an ability is drawn as that ability's card, with its whole text.
              ...(o.child.kind === 'GrantAbility' ? { ability: stormAbility(o.child.ability, kit) } : {}),
            },
          ),
        ),
        {
          ...config,
          // A budget can depend on size: a revenant whose former life was size 1S has 3 points, not 2.
          count: isBudget
            ? (ancestry.ancestryPointsBySize?.[heroSize()] ?? ancestry.ancestryPoints)
            : f.count || 1,
          points: isBudget,
          ...(f.id === 'conduit-prayer' && level >= 10 ? { count: 3, minimum: 1 } : {}),
        },
      );
      for (const id of selected) visit(opts.find((o) => o.id === id).child, step, source, prefix, earnedAt);
      return;
    }
    if (f.kind === 'ClassAbilityChoice') {
      const list = catalog.abilities.filter(
        (a) =>
          a.cost === f.cost &&
          (a.minLevel || 1) <= Math.min(earnedAt, f.maxLevel || earnedAt) &&
          (a.minLevel || 1) >= (f.minLevel || 1) &&
          !usedAbilities.has(a.id),
      );
      const label =
        f.cost === 'signature'
          ? 'Signature abilities'
          : f.cost + '-' + heroClass.resource.toLowerCase() + ' ability';
      const selected = choose(
        step,
        key,
        label,
        list.map((a) => option(a.id, a.name, abilityText(a), { ability: a })),
        { ...config, count: f.count || 1 },
      );
      for (const id of selected) {
        usedAbilities.add(id);
        actions.push(list.find((a) => a.id === id));
      }
      return;
    }
    if (f.kind === 'Perk') {
      const available = db.perks.filter((p) => !usedPerks.has(p.id));
      const allowed = (p) => !f.lists?.length || f.lists.includes(p.list);
      const flexible = step === 'Background';
      const choices = available
        .filter((p) => flexible || allowed(p))
        .map((p) =>
          option(p.id, p.name, p.description, {
            warning: allowed(p) ? '' : 'This source grants a ' + f.lists.join(' or ') + ' perk.',
          }),
        );
      for (const id of choose(step, key, 'Perk', choices, { ...config, flexible, count: f.count || 1 })) {
        const perk = available.find((p) => p.id === id);
        usedPerks.add(id);
        grants.push({ id, name: perk.name, description: perk.description, source, kind: 'Perk' });
        perk.features.forEach((child) => visit(child, step, perk.name, prefix, earnedAt));
      }
      return;
    }
    if (f.kind === 'ItemChoice') {
      const items = db.items.filter((i) => f.types.includes(i.type));
      const chosen = choose(
        step,
        key,
        title,
        items.map((i) =>
          option(i.name, i.name, i.type, {
            warning: i.supplemental ? 'This treasure is outside the Heroes treasure list.' : '',
          }),
        ),
        { ...config, flexible: true },
      );
      // Older drafts could select supplemental treasure before the builder asked for approval.
      // Retain the draft choice for confirmation without granting the item or assuming consent.
      const old = Array.isArray(picks[key]) && items.find((i) => i.supplemental && picks[key].includes(i.name));
      if (!chosen.length && old) {
        const slot = slots.at(-1);
        slot.pendingChoice = old.name;
        slot.help = 'Your previous choice, ' + old.name + ', is outside Heroes. Confirm it under House rules or choose another item.';
      }
      for (const id of chosen)
        grants.push({ id: key, name: id, source, description: f.description, kind: 'Item' });
      return;
    }
    if (f.kind === 'Retainer') {
      grants.push({
        id: key,
        name: 'Butler retainer',
        description: 'The Director and player choose a retainer appropriate to the campaign.',
        source,
        kind: f.kind,
      });
      return;
    }
    if (f.kind === 'GrantAbility') {
      actions.push(stormAbility(f.ability, kit));
      return;
    }
    grants.push({ ...f, id: key, name: title, description, source, earnedAt });
    if (f.language) languages.add(f.language);
    if (f.requiresLightGear || f.id === 'elementalist-1-7a' || f.id === 'conduit-prayer-of-soldiers-skill') {
      const gearKey = classId === 'elementalist' ? 'battle-' : classId + '-gear-';
      const [armor] = choose(
        step,
        gearKey + 'armor',
        'Wearing light armor?',
        [option('yes', 'Light armor'), option('no', 'Unarmored')],
        { source: title },
      );
      const [weapon] = choose(
        step,
        gearKey + 'weapon',
        'Wielding a light weapon?',
        [option('yes', 'Light weapon'), option('no', 'Other weapon or implement')],
        { source: title },
      );
      battleGear = {
        armor: armor === 'yes' ? 'Light armor' : '',
        weapon: weapon === 'yes' ? 'Light weapon' : '',
      };
      f.features
        .filter(
          (child) =>
            (child.kind !== 'Bonus' || armor === 'yes') &&
            (child.kind !== 'AbilityDamage' || weapon === 'yes'),
        )
        .forEach((child) => visit(child, step, title, prefix, earnedAt));
    } else if (f.kind === 'Multiple')
      f.features.forEach((child) => visit(child, step, title, prefix, earnedAt));
    const domain = domains[0];
    if (f.id === 'censor-10-4' && domain)
      grants.push({
        id: 'censor-templar-prayer',
        name: domain.name + ' domain effect',
        description: domain.prayer,
        kind: 'Text',
        source: 'Templar',
      });
    if (f.id === 'censor-10-5' && domain) {
      for (const d of catalog.domains.filter((d) => d.id !== domain.id && deity.domains.includes(d.name))) {
        const rules = d.featuresByLevel
          .flatMap((t) => t.features.filter((f) => f.kind !== 'SkillChoice'))
          .map((f) => featureName(f) + ' · ' + featureText(f));
        grants.push({
          id: 'virtue-reference-' + d.id,
          name: 'Virtue option · ' + d.name,
          kind: 'Text',
          source: 'Virtue',
          description: [
            'Spend 3 virtue to access this domain until your next respite.',
            ...rules,
            'Domain effect · ' + d.prayer,
          ].join('\n'),
        });
      }
    }
  }
  ancestry = pickRecord('Ancestry', 'ancestry', 'Ancestry', db.ancestries);
  ancestry?.features.forEach((f) => visit(f, 'Ancestry', ancestry.name));
  // Chapter 8 bars two combinations. Recheck after editing either side, including a Revenant's former traits.
  const barred = new Map();
  const immune = grants.find((g) => g.kind === 'ConditionImmunity' && g.conditions.includes('Dazed'));
  if (immune) {
    const trait = slots.find((s) => s.points && s.selected.some((id) => id.replace(/^former-/, '') === immune.id));
    barred.set('comp-gnollMauled', {
      reason: 'Gnoll-Mauled requires a hero who can be dazed. ' + immune.name + ' prevents this.',
      revisit: trait && { step: 'Ancestry', key: trait.key, label: 'Change ancestry traits' },
    });
  }
  if (classId === 'fury' && Array.isArray(picks.subclass) &&
      picks.subclass.find((id) => catalog.subclasses.some((s) => s.id === id)) === 'fury-stormwight')
    barred.set('comp-slightCaseOfLycanthropy', {
      reason: 'A Stormwight Fury cannot take Slight Case of Lycanthropy.',
      revisit: { step: 'Class', key: 'subclass', label: 'Change primordial aspect' },
    });
  const complicationId = choose('Background', 'complication', 'Complication', [
    option('none', 'No complication'),
    ...db.complications.map((c) => ({ ...entry(c), unavailable: barred.get(c.id)?.reason })),
  ])[0];
  if (!complicationId && barred.has(picks.complication?.[0])) {
    const slot = slots.at(-1);
    const conflict = barred.get(picks.complication[0]);
    slot.pendingChoice = picks.complication[0];
    slot.help = conflict.reason + ' Choose another complication or select No complication.';
    slot.revisit = conflict.revisit;
    errors.at(-1).message = conflict.reason;
  }
  complication = db.complications.find((c) => c.id === complicationId);
  const culture = {};
  if (!complication?.noCulture) {
    for (const [key, list] of [
      ['environment', db.environments],
      ['organization', db.organizations],
      ['upbringing', db.upbringings],
    ]) {
      const found = pickRecord('Background', key, labelWords(key[0].toUpperCase() + key.slice(1)), list, {
        source: 'Culture',
      });
      culture[key] = found?.name || '';
      if (found) visit(found, 'Background', found.name);
    }
    grants.push({
      id: 'culture-edge',
      name: 'Culture',
      kind: 'Text',
      source: 'Culture',
      description:
        'Gain an edge on tests to recall lore about your culture and to influence or interact with its people.',
    });
    languageQueue.push({ f: { count: 1 }, key: 'culture-language', source: 'Culture' });
  }
  career = pickRecord('Background', 'career', 'Career', db.careers);
  if (career) {
    incident = pickRecord(
      'Background',
      'incident-' + career.id,
      'Inciting incident',
      [...career.incidents, { id: 'original', name: 'My own incident' }],
      { source: career.name },
    );
    if (incident?.id === 'original' && !escapeWord(draft.incident))
      errors.push({ step: 'Background', field: 'incident', message: 'Describe your inciting incident.' });
    career.features.forEach((f) => visit(f, 'Background', career.name));
  }
  complication?.features.forEach((f) => visit(f, 'Background', complication.name));
  const detail = complication?.detailLabel && escapeWord(draft.complicationDetails?.[complication.id]);
  if (detail) grants.push({ id: complication.id + '-detail', kind: 'Text', source: complication.name,
    name: complication.detailLabel, description: detail });
  if (catalog.subclasses)
    subclass = pickRecord('Class', 'subclass', heroClass.subclassLabel, catalog.subclasses);
  const otherStats = STATS.filter((stat) => !heroClass.primary.includes(stat));
  const statPrefix = classId === 'elementalist' ? '' : classId + '-';
  const [arrayId] = choose(
    'Class',
    statPrefix + 'array',
    'Starting characteristics',
    heroClass.arrays.map((a, i) =>
      option(
        String(i),
        a.map(plus).join(' / '),
        heroClass.primary.join(' and ') +
          (heroClass.primary.length === 1 ? ' starts' : ' start') +
          ' at +2. Assign the remaining scores.',
      ),
    ),
  );
  if (arrayId !== undefined) {
    const arrangements = perms(heroClass.arrays[Number(arrayId)]);
    const [assigned] = choose(
      'Class',
      statPrefix + 'assign-' + arrayId,
      'Assign the array',
      arrangements.map((p) =>
        option(p.join(','), otherStats.map((s, i) => s + ' ' + plus(p[i])).join(' · ')),
      ),
    );
    if (assigned) otherStats.forEach((s, i) => (stats[s] = Number(assigned.split(',')[i])));
  }
  for (const stat of heroClass.primary) stats[stat] = 2;
  for (const tier of catalog.featuresByLevel.filter((t) => t.level <= level)) {
    const source = heroClass.name + ' · Level ' + tier.level;
    for (const f of tier.features) visit(f, 'Class', source, '', tier.level);
    const specialized = subclass?.featuresByLevel.find((t) => t.level === tier.level);
    specialized?.features.forEach((f) =>
      visit(f, 'Class', subclass.name + ' · Level ' + tier.level, '', tier.level),
    );
  }
  if (complication?.id === 'comp-followingInTheFootsteps') {
    const source = complication.name;
    const saved = draft.footsteps;
    const future = heroicProgression(catalog, subclass, domains, kit).filter(({ ability, level: at }) =>
      at > level || (saved?.classId === classId && saved.ability === ability.id &&
        Number.isInteger(saved.level) && saved.level > 0 && saved.level < at &&
        picks['footsteps-future']?.[0] === ability.id));
    const [discount] = future.length ? choose('Class', 'footsteps-future', 'Future heroic ability',
      future.map(({ ability, level: at }) => option(ability.id, ability.name, abilityText(ability), {
        ability, from: 'Level ' + at, selectedAt: level,
      })), { source, description: 'Choose a higher-level ability. It costs 2 less once you learn it, to a minimum of 1.' }) : [];
    const known = actions.filter((a) => typeof a.cost === 'number' && a.cost > 0 && a.id !== discount);
    const [penalty] = choose('Class', 'footsteps-known', 'Known heroic ability',
      known.map((a) => option(a.id, a.name, abilityText(a), { ability: a })),
      { source, description: 'Choose a heroic ability you know. It permanently costs 1 more.' });
    const benefit = grants.find((f) => f.id === 'comp-followingInTheFootsteps-b');
    const drawback = grants.find((f) => f.id === 'comp-followingInTheFootsteps-d');
    if (discount) benefit.description += '\nChosen ability · ' + future.find((a) => a.ability.id === discount).ability.name;
    else if (!future.length) benefit.description += '\nNo higher-level ability is available for this build.';
    if (penalty) drawback.description += '\nChosen ability · ' + known.find((a) => a.id === penalty).name;
    for (const [i, a] of actions.entries()) {
      if (a.id !== discount && a.id !== penalty) continue;
      actions[i] = { ...a, cost: a.id === penalty ? a.cost + 1 : Math.max(1, a.cost - 2) };
    }
  }
  // A later feature can take over an earlier one's number ("replaces": the earlier feature's id). The earlier
  // feature keeps its card, and its number is no longer counted (Master of Fire takes over Acolyte of Fire's bonus).
  for (const g of grants.filter((g) => g.replaces)) {
    const earlier = grants.find((x) => x.id === g.replaces);
    if (earlier) earlier.replacedBy = g.id;
  }
  for (const f of grants.filter((g) => g.kind === 'CharacteristicBonus' && !g.replacedBy))
    stats[f.characteristic] += f.value;
  const trainingChoices = (list, already, allowed, why) =>
    list
      .filter((o) => !already.has(o.name))
      .map((o) =>
        option(o.name, o.name, [o.list || o.type, o.description].filter(Boolean).join(' · '), {
          warning: allowed(o) ? '' : why,
        }),
      );
  const openSkill = (q, count, allowed, why) => {
    const choices = trainingChoices(db.skills, skills, allowed, why).filter((o) => !lostSkills.has(o.id));
    for (const name of choose(
      'Training',
      q.key,
      q.f.name && !q.f.listOptions ? q.f.name : 'Skill training',
      choices,
      { source: q.source, count, flexible: true, description: why },
    )) {
      skills.set(name, q.source);
    }
    const slot = slots.at(-1);
    if (!slot.complete && choices.filter((o) => !o.warning).length < count) {
      // Other *choices* are reversible. Only duplicate fixed grants earn a free replacement.
      const occupied = db.skills.filter((s) => allowed(s) && skills.has(s.name));
      const prior = slots.find((s) =>
        s !== slot && s.step === 'Training' && occupied.some((o) => s.selected.includes(o.name)),
      );
      slot.help = 'Earlier choices used the available skills. Change a previous skill or ask your Director about a house rule.';
      if (prior) slot.revisit = { step: prior.step, key: prior.key, label: 'Change ' + prior.source + ' training' };
    }
  };
  function resolveTraining(queue) {
    const replacements = [];
    for (const q of queue)
      for (const fixed of q.f.selected || []) {
        if (skills.has(fixed))
          replacements.push({
            ...q,
            key: q.key + '-replace-' + fixed,
            source: q.source + ' · duplicate ' + fixed,
          });
        else skills.set(fixed, q.source);
      }
    // Offer narrow pools (e.g. Performer requires Music or Perform) before broad ones can exhaust them.
    const elective = queue.filter((q) => !q.f.selected?.length);
    const priority = ({ f }) => f.options?.length && !f.listOptions?.length ? 0 : 1;
    for (const q of elective.sort((a, b) => priority(a) - priority(b))) {
      const allowed = (s) =>
        (!q.f.options?.length && !q.f.listOptions?.length) ||
        q.f.options?.includes(s.name) ||
        q.f.listOptions?.includes(s.list);
      openSkill(
        q,
        q.f.count || 1,
        allowed,
        q.f.listOptions?.length || q.f.options?.length
          ? 'Choose from ' + [...(q.f.listOptions || []), ...(q.f.options || [])].join(', ') + '.'
          : 'Choose any available skill.',
      );
    }
    for (const q of replacements)
      openSkill(q, 1, () => true, 'A duplicate fixed grant can be replaced by any skill.');
  }
  const library = grants.find((f) => f.id === 'domain-knowledge-7');
  resolveTraining(library ? skillQueue.filter((q) => q.earnedAt < library.earnedAt) : skillQueue);
  for (const q of cancelQueue) {
    const eligible = db.skills.filter((s) =>
      q.f.knownSkillsOnly
        ? skills.has(s.name) && (q.key !== 'comp-ivoryTower-d' || skills.get(s.name) === q.source)
        : true,
    );
    for (const id of choose('Training', q.key, q.f.name || 'Lose a skill', eligible.map(entry), {
      source: q.source, description: q.f.description,
    })) {
      skills.delete(id);
      lostSkills.add(id);
      grants.push({
        id: q.key,
        name: featureName(q.f),
        description: q.f.description + ' Lost skill: ' + id,
        source: q.source,
        kind: 'Text',
      });
    }
  }
  if (library) {
    const lore = db.skills.filter((s) => s.list === 'Lore');
    const known = lore.filter((s) => skills.has(s.name)).length;
    for (const s of lore) if (!skills.has(s.name) && !lostSkills.has(s.name)) skills.set(s.name, library.name);
    if (known)
      openSkill(
        { f: {}, key: classId + '-library-skills', source: library.name },
        known,
        (s) => s.list !== 'Lore',
        'Choose one non-lore skill for each lore skill you already knew.',
      );
    resolveTraining(skillQueue.filter((q) => q.earnedAt >= library.earnedAt));
  }
  for (const [perk, group] of [
    ['perk-area-of-expertise', 'Crafting'],
    ['perk-specialist', 'Lore'],
  ]) {
    if (!usedPerks.has(perk)) continue;
    const record = db.perks.find((p) => p.id === perk);
    focusQueue.push({ key: perk + '-focus', source: record.name, perk,
      f: { ...record, list: group, name: record.name + ' focus' } });
  }
  // These choices refer to trained skills, so resolve them after gains, losses, and Gods’ Library.
  for (const { f, key, source, perk } of focusQueue) {
    const spirit = f.kind === 'SpiritSkills';
    const eligible = db.skills.filter((s) => !lostSkills.has(s.name) &&
      (spirit ? !skills.has(s.name) : skills.has(s.name)) && (!f.list || s.list === f.list));
    const selected = choose('Training', key, f.name, eligible.map(entry), {
      source, count: f.count || 1,
      description: perk ? 'Choose a trained ' + f.list.toLowerCase() + ' skill.' : f.description,
    });
    if (!eligible.length && f.list) {
      const slot = slots.at(-1);
      const possible = new Set(db.skills.filter((s) => s.list === f.list).map((s) => s.name));
      const training = slots.find((s) => s.step === 'Training' && s.flexible &&
        s.choices.some((o) => !o.warning && possible.has(o.id)));
      const origin = perk && slots.find((s) => s.selected.includes(perk));
      slot.help = source + ' needs a trained ' + f.list.toLowerCase() + ' skill. ' +
        (training ? 'Change an earlier skill' + (origin ? ' or choose another perk.' : '.') :
          origin ? 'Choose another perk or change your training options.' : 'Change a previous skill.');
      if (training) slot.revisit = { step: training.step, key: training.key, label: 'Change ' + training.source + ' training' };
      if (origin) slot.replacePerk = { step: origin.step, key: origin.key, label: 'Change perk' };
    }
    if (!selected.length) continue;
    for (const name of selected) if (f.extraBonus) skillBonuses.set(name, f.extraBonus);
    grants.push({ id: key, name: (perk ? source : f.name) + ' · ' + selected.join(', '),
      description: f.description, source, kind: 'Text' });
  }
  // Respite skills can be left unchosen at creation and never qualify as permanent training for a focus.
  for (const { f, key, source } of respiteSkills) {
    const available = db.skills.filter((s) => !skills.has(s.name) && !lostSkills.has(s.name) &&
      (!f.listOptions?.length || f.listOptions.includes(s.list)));
    const description = f.description || 'Choose one temporary lore skill when you finish a respite.';
    const [name] = available.length ? choose('Training', key, 'Current respite skill', available.map(entry),
      { source, description, minimum: 0 }) : [];
    if (name) skills.set(name, source);
    if (name || f.description) grants.push({ id: key, source, kind: 'Text',
      name: source + (name ? ' · ' + name + ' until next respite' : ' · Respite skill'), description });
  }
  for (const q of languageQueue) {
    const types = q.f.allowedTypes?.length ? q.f.allowedTypes :
      q.key === 'culture-language' ? ['Common', 'Regional', 'Cultural'] : ['Common', 'Regional', 'Cultural', 'Dead'];
    const choices = trainingChoices(
      db.languages,
      languages,
      (l) => types.includes(l.type),
      'This source grants a language from ' + types.join(', ') + '.',
    );
    // Heroes, ch. 2, "I Speak Their Language". Open choices are a reminder, never a known language.
    const count = q.f.count || 1;
    const description = 'Choose during play from ' + types.join(', ') + ' languages.';
    for (let i = 1; i <= count; ++i) {
      choices.push(option('defer-language-' + i, 'Decide later', description, {
        deferred: true,
        summary: count > 1 ? 'Language ' + i + ' of ' + count : '',
      }));
    }
    const picked = choose('Training', q.key, 'Language', choices, {
      source: q.source,
      count,
      flexible: true,
    });
    let open = 0;
    for (const id of picked) {
      if (choices.find((o) => o.id === id).deferred) open++;
      else languages.add(id);
    }
    if (open) grants.push({
      id: q.key + '-open',
      kind: 'OpenLanguage',
      source: q.source,
      name: q.source + ' · ' + open + (open === 1 ? ' language open' : ' languages open'),
      description,
    });
  }
  // A drawback that makes the hero forget a language they know (Shipwrecked). Caelian is offered last.
  for (const q of languageCancelQueue) {
    const known = [...languages].sort((a, b) => (a === 'Caelian') - (b === 'Caelian'));
    for (const id of choose(
      'Training',
      q.key,
      q.f.name || 'Forget a language',
      known.map((name) => option(name, name, db.languages.find((l) => l.name === name)?.type || '')),
      { source: q.source, description: q.f.description || '' },
    )) {
      languages.delete(id);
      grants.push({
        id: q.key,
        name: featureName(q.f),
        description: q.f.description + ' Forgotten language: ' + id,
        source: q.source,
        kind: 'Text',
      });
    }
  }
  return {
    slots,
    errors,
    warnings,
    complete: !errors.length,
    level,
    stats,
    ancestry,
    former,
    career,
    incident,
    complication,
    subclass,
    classTrack: subclass?.name || domains.map((d) => d.name).join(' and '),
    deity,
    domain: domains[0],
    domains,
    kit,
    battleGear,
    dramaEvents: [...dramaEvents.values()],
    culture,
    skills,
    skillBonuses,
    languages,
    actions: actions.map((a) => {
      if (a.keywords?.includes('Performance') && classId === 'troubadour') {
        return {
          ...a,
          distance: level >= 10 ? [{ kind: 'Encounter map within line of effect' }] : a.distance,
          sections: a.sections.map((s) =>
            s.levelDamage
              ? {
                  ...s,
                  ...Object.fromEntries(
                    s.levelDamage.map((bonus, i) => ['tier' + (i + 1), level + bonus + ' lightning damage']),
                  ),
                }
              : s,
          ),
        };
      }
      if (!a.enhancementTag) return a;
      const upgrades = grants.filter((f) => f.tag === a.enhancementTag);
      return {
        ...a,
        target: upgrades.findLast((f) => f.abilityTarget)?.abilityTarget || a.target,
        sections: [
          ...a.sections,
          ...upgrades.map((f) => ({ kind: 'AbilitySectionText', args: [f.name + ' · ' + f.description] })),
        ],
      };
    }),
    heroClass,
    classId,
    grants,
  };
}

export function setPick(draft, slot, id, accepted = false) {
  const o = slot.choices.find((o) => o.id === id);
  if (!o || o.unavailable) return false;
  const previous = slot.selected;
  if (previous.includes(id)) {
    draft.picks[slot.key] = previous.filter((v) => v !== id);
    if (slot.key === 'troubadour-masterwork') delete draft.masterworkKitId;
    if (slot.key === 'footsteps-future') delete draft.footsteps;
    return true;
  }
  if (o.warning && !accepted) return false;
  if (slot.count === 1) {
    draft.picks[slot.key] = [id];
  } else {
    const family = slot.choices.find((c) => previous.includes(c.id) && c.family && c.family === o.family);
    if (family || slot.total + (slot.points ? o.cost : 1) > slot.count) return false;
    draft.picks[slot.key] = [...previous, id];
  }
  if (o.warning) draft.exceptions[slot.key] = distinct([...(draft.exceptions[slot.key] || []), id]);
  if (slot.key === 'troubadour-masterwork') draft.masterworkKitId = o.kitId;
  if (slot.key === 'footsteps-future')
    draft.footsteps = { classId: draft.classId ?? 'elementalist', level: o.selectedAt, ability: id };
  return true;
}
