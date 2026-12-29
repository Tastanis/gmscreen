const SKILL_GROUPS = {
  "Crafting Skills": [
    "Alchemy",
    "Architecture",
    "Blacksmithing",
    "Carpentry",
    "Cooking",
    "Fletching",
    "Forgery",
    "Jewelry",
    "Mechanics",
    "Tailoring",
  ],
  "Exploration Skills": [
    "Climb",
    "Drive",
    "Endurance",
    "Gymnastics",
    "Heal",
    "Jump",
    "Lift",
    "Navigate",
    "Ride",
    "Swim",
  ],
  "Interpersonal Skills": [
    "Brag",
    "Empathize",
    "Flirt",
    "Gamble",
    "Handle Animals",
    "Interrogate",
    "Intimidate",
    "Lead",
    "Lie",
    "Music",
    "Perform",
    "Persuade",
    "Read Person",
  ],
  "Intrigue Skills": [
    "Alertness",
    "Conceal Object",
    "Disguise",
    "Eavesdrop",
    "Escape Artist",
    "Hide",
    "Pick Lock",
    "Pick Pocket",
    "Sabotage",
    "Search",
    "Sneak",
    "Track",
  ],
  "Lore Skills": [
    "Culture",
    "Criminal Underworld",
    "History",
    "Magic",
    "Monsters",
    "Nature",
    "Psionics",
    "Religion",
    "Rumors",
    "Society",
    "Strategy",
    "Timescape",
  ],
};

const SORTED_SKILL_GROUPS = Object.fromEntries(
  Object.entries(SKILL_GROUPS).map(([group, skills]) => [
    group,
    [...skills].sort((a, b) => a.localeCompare(b)),
  ])
);

const ALL_SKILLS = Object.values(SORTED_SKILL_GROUPS).flat().sort((a, b) => a.localeCompare(b));

function getSkillGroup(skill) {
  return (
    Object.entries(SKILL_GROUPS).find(([, skills]) => skills.includes(skill))?.[0] ||
    "Other"
  );
}

const DEFAULT_CULTURE_FIELDS = {
  culture: "",
  environment: "",
  organization: "",
  upbringing: "",
};

const DEFAULT_CAREER_FIELDS = {
  career: "",
  incitingIncident: "",
};

const DEFAULT_KIT_FIELDS = {
  name: "",
  weapon: "",
  armor: "",
  speed: "",
  disengage: "",
  stamina: "",
  stability: "",
  meleeDistance: "",
  rangedDistance: "",
  meleeDamageLow: "",
  meleeDamageMid: "",
  meleeDamageHigh: "",
  rangedDamageLow: "",
  rangedDamageMid: "",
  rangedDamageHigh: "",
};

// The kit's feature card: a feature whose title names a kit ("Shining Armor Kit", "Kit- Warrior Priest"), the one with
// automation modifiers first. Its values are what the Kit box shows for the fields it carries (one source).
function kitFeatureOf(state = sheetState) {
  const features = Array.isArray(state?.features) ? state.features : [];
  const isKit = (feature) => /\bkit\b/i.test(String(feature?.title || feature?.name || ""));
  return features.find((feature) => isKit(feature) && feature?.automation?.modifiers?.length) || features.find(isKit) || null;
}

/** The Kit box values a kit card carries: its name, and +N damage and distance for melee and for ranged. */
function kitValuesFromFeature(feature) {
  if (!feature) return {};
  const values = {};
  const name = String(feature.title || feature.name || "").replace(/\bkit\b/gi, "").replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, "").replace(/\s+/g, " ").trim();
  if (name) values.name = name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  const modifiers = Array.isArray(feature.automation?.modifiers) ? feature.automation.modifiers : [];
  const reachOf = (modifier) => {
    if (modifier?.match?.reach === "melee" || modifier?.match?.reach === "ranged") return modifier.match.reach;
    const keywords = [...(modifier?.match?.keywordsAll || []), ...(modifier?.match?.keywordsAny || [])].map((k) => String(k).toLowerCase());
    return keywords.includes("melee") ? "melee" : keywords.includes("ranged") ? "ranged" : "";
  };
  for (const reach of ["melee", "ranged"]) {
    const mine = modifiers.filter((modifier) => reachOf(modifier) === reach);
    const damage = mine.reduce((sum, modifier) => sum + (Number(modifier?.apply?.damageBonus) || 0), 0);
    const distance = mine.reduce((sum, modifier) => sum + (Number(modifier?.apply?.rangeBonus) || 0), 0);
    if (damage) ["Low", "Mid", "High"].forEach((tier) => { values[`${reach}Damage${tier}`] = `+${damage}`; });
    if (distance) values[`${reach}Distance`] = `+${distance}`;
  }
  return values;
}

/** The Kit box as shown, printed and exported: its own fields, with what the kit card carries over them. */
function effectiveKit(state = sheetState) {
  const card = kitFeatureOf(state);
  const fromCard = kitValuesFromFeature(card);
  return { values: { ...DEFAULT_KIT_FIELDS, ...(state?.hero?.kit || {}), ...fromCard }, fromCard, card };
}

function defaultCommonThing() {
  return {
    id: createId("common"),
    title: "",
    details: "",
  };
}

function defaultBonus() {
  return {
    id: createId("bonus"),
    bonus: "",
    source: "",
  };
}

function defaultHireling() {
  return {
    id: createId("hireling"),
    name: "",
    image: "",
    skills: [],
    bonus: 0,
    notes: "",
  };
}

const DEFAULT_VITALS = {
  size: "",
  speed: "",
  stability: "",
  disengage: "",
  save: "",
  staminaMax: 0,
  recoveriesMax: 0,
  currentStamina: 0,
  currentRecoveries: 0,
  recoveryValue: "",
  staminaHistory: [],
};

const STAMINA_SYNC_INTERVAL_MS = 4000;
const STAMINA_SYNC_CHANNEL = "vtt-stamina-sync";
const HERO_TOKEN_SYNC_INTERVAL_MS = 4000;
const HERO_TOKEN_SYNC_CHANNEL = "vtt-hero-token-sync";
const CHARACTER_SHEET_SYNC_INTERVAL_MS = 4000;
const CHARACTER_SHEET_SYNC_CHANNEL = "vtt-character-sheet-sync";

const EMPHASIZED_LABELS = new Set([
  "wealth",
  "renown",
  "xp",
  "victories",
  "surges",
  "resource",
  "size",
  "speed",
  "stability",
  "disengage",
  "save",
  "stamina",
  "recoveries",
  "recovery value",
]);

const defaultSheet = {
  hero: {
    name: "",
    level: 1,
    class: "",
    complication: "",
    ancestry: "",
    culture: { ...DEFAULT_CULTURE_FIELDS },
    career: { ...DEFAULT_CAREER_FIELDS },
    kit: { ...DEFAULT_KIT_FIELDS },
    classTrack: "",
    wealth: "",
    renown: "",
    xp: "",
    victories: "",
    surges: "",
    surgesUsed: 0,
    resource: {
      title: "Resource",
      value: 0,
      autoDice: "",
      allowNegative: false,
      discountOnPowerRollEdge: false,
      automation: null,
    },
    heroTokens: [false, false],
    stats: {
      might: 0,
      agility: 0,
      reason: 0,
      intuition: 0,
      presence: 0,
    },
    vitals: { ...DEFAULT_VITALS },
    bonuses: [],
    hirelings: [],
  },
  sidebar: {
    lists: {
      common: [],
      vulnerability: [],
      immunity: [],
      languages: [],
    },
    skills: {},
    resource: { title: "Resource", text: "" },
  },
  features: [],
  actions: {
    mains: [],
    maneuvers: [],
    triggers: [],
    freeStrikes: [],
  },
};

const ACTION_CONTAINER_IDS = {
  mains: "mains-pane",
  maneuvers: "maneuvers-pane",
  triggers: "triggers-pane",
  freeStrikes: "free-strikes-pane",
};

const TEST_TIERS = [
  { key: "low", label: "\u2264 11" },
  { key: "mid", label: "12-16" },
  { key: "high", label: "17+" },
];

const ATTRIBUTES = ["Might", "Agility", "Reason", "Intuition", "Presence"];

const SKILL_MODAL_ID = "skill-picker-modal";

function hasAbilityAutomation(automation) {
  if (!automation || typeof automation !== "object") return false;
  // Ability automation lives in `cards`; feature automation (kit modifiers)
  // lives in `modifiers`. Both shapes count as "has automation" — without
  // this, kit JSONs were being discarded on save by normalizeAutomationBlock.
  const hasCards = (Array.isArray(automation.cards) && automation.cards.length > 0)
    || (Array.isArray(automation.blocks) && automation.blocks.length > 0);
  const hasModifiers = Array.isArray(automation.modifiers) && automation.modifiers.length > 0;
  // A feature whose automation is only passives (Stand Firm) was dropped on save.
  const hasPassives = Array.isArray(automation.passives) && automation.passives.length > 0;
  return hasCards || hasModifiers || hasPassives;
}

function normalizeAutomationBlock(automation) {
  if (!hasAbilityAutomation(automation)) return null;
  if (window.AbilityAutomationSchema?.normalizeAutomation) {
    return window.AbilityAutomationSchema.normalizeAutomation(automation);
  }
  return deepClone(automation);
}

function hasResourceAutomation(automation) {
  if (!automation || typeof automation !== "object") return false;
  return Array.isArray(automation.rules) && automation.rules.length > 0;
}

function formatResourceAutomationJson(automation) {
  if (!automation || typeof automation !== "object") {
    return '{\n  "schema": "heroic-resource/v1",\n  "rules": []\n}';
  }
  return JSON.stringify(automation, null, 2);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function createId(prefix = "id") {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function formatBonusValue(value) {
  if (value === null || value === undefined) return "—";
  const trimmed = String(value).trim();
  return trimmed === "" ? "—" : trimmed;
}

function defaultTestTier() {
  return {
    damage: "",
    damageType: "",
    notes: "",
    attributeCheck: {
      enabled: false,
      attribute: "",
      threshold: "",
      effect: "",
    },
  };
}

function defaultTest() {
  return {
    id: createId("test"),
    label: "",
    rollMod: "",
    beforeEffect: "",
    tiers: {
      low: defaultTestTier(),
      mid: defaultTestTier(),
      high: defaultTestTier(),
    },
    additionalEffect: "",
  };
}

function normalizeTestTier(tier = {}) {
  return {
    damage: tier.damage || "",
    damageType: tier.damageType || "",
    notes: tier.notes || "",
    attributeCheck: {
      enabled: Boolean(tier.attributeCheck?.enabled),
      attribute: tier.attributeCheck?.attribute || "",
      threshold: tier.attributeCheck?.threshold || "",
      effect: tier.attributeCheck?.effect || "",
    },
  };
}

function normalizeTestTiers(tiers = {}) {
  const isArray = Array.isArray(tiers);
  return {
    low: normalizeTestTier(isArray ? tiers[0] : tiers.low),
    mid: normalizeTestTier(isArray ? tiers[1] : tiers.mid),
    high: normalizeTestTier(isArray ? tiers[2] : tiers.high),
  };
}

function normalizeTest(test = {}) {
  return {
    id: test.id || createId("test"),
    label: test.label || "",
    rollMod: test.rollMod ?? "",
    beforeEffect: test.beforeEffect || "",
    tiers: normalizeTestTiers(test.tiers || {}),
    additionalEffect: test.additionalEffect || "",
  };
}

function normalizeIdentityGroup(value, defaults) {
  if (typeof value === "string") {
    const primaryKey = Object.keys(defaults)[0];
    return { ...defaults, [primaryKey]: value };
  }

  if (!value || typeof value !== "object") {
    return { ...defaults };
  }

  return { ...defaults, ...value };
}

function normalizeVitals(vitals = {}) {
  const normalized = { ...DEFAULT_VITALS };
  if (!vitals || typeof vitals !== "object") return normalized;

  const legacyStamina = vitals.stamina;
  const legacyRecoveries = vitals.recoveries;

  normalized.size = vitals.size ?? normalized.size;
  normalized.speed = vitals.speed ?? normalized.speed;
  normalized.stability = vitals.stability ?? normalized.stability;
  normalized.disengage = vitals.disengage ?? normalized.disengage;
  normalized.save = vitals.save ?? normalized.save;
  normalized.recoveryValue = vitals.recoveryValue ?? normalized.recoveryValue;

  const staminaMax = vitals.staminaMax ?? legacyStamina;
  const recoveriesMax = vitals.recoveriesMax ?? legacyRecoveries;

  normalized.staminaMax = staminaMax === "" ? "" : Number(staminaMax || 0);
  normalized.recoveriesMax = recoveriesMax === "" ? "" : Number(recoveriesMax || 0);
  normalized.currentStamina =
    vitals.currentStamina === ""
      ? ""
      : Number(vitals.currentStamina ?? legacyStamina ?? 0);
  normalized.currentRecoveries =
    vitals.currentRecoveries === ""
      ? ""
      : Number(vitals.currentRecoveries ?? legacyRecoveries ?? 0);

  const history = Array.isArray(vitals.staminaHistory)
    ? vitals.staminaHistory
        .map((entry) => Number(entry))
        .filter((entry) => Number.isFinite(entry))
    : [];
  if (history.length === 0 && Number.isFinite(normalized.currentStamina)) {
    history.push(normalized.currentStamina);
  }
  normalized.staminaHistory = history.slice(-4);

  return normalized;
}

function computeRecoveryValue(vitals) {
  const raw = vitals.recoveryValue;
  if (raw !== "" && raw !== null && raw !== undefined && Number(raw) !== 0) {
    return Math.floor(Number(raw)) || raw;
  }
  const staminaMax = Number(vitals.staminaMax) || 0;
  if (staminaMax <= 0) return "";
  return Math.floor(staminaMax / 3);
}

function normalizeSkillsState(skills = {}) {
  const normalized = {};
  if (!skills || typeof skills !== "object") return normalized;

  Object.entries(skills).forEach(([skill, value]) => {
    const entry = { bonus: "" };

    if (typeof value === "string") {
      entry.level = value;
    } else if (value && typeof value === "object") {
      entry.level = value.level || "Trained";
      entry.bonus = value.bonus ?? "";
    }

    if (entry.level && entry.level !== "Untrained") {
      normalized[skill] = entry;
    }
  });

  return normalized;
}

function convertLegacyEffectsToTests(effects = []) {
  return effects.map((effect) => {
    const test = defaultTest();
    test.label = effect?.label || "";
    test.additionalEffect = effect?.text || "";
    return test;
  });
}

function normalizeCommonThings(list) {
  if (!Array.isArray(list)) return [];

  return list.map((item) => {
    if (typeof item === "string") {
      return { ...defaultCommonThing(), title: item };
    }

    return {
      ...defaultCommonThing(),
      ...(item || {}),
      id: item?.id || createId("common"),
      title: item?.title || "",
      details: item?.details || item?.text || "",
    };
  });
}

let sheetState = deepClone(defaultSheet);
// The sheet as this page last knew the server to hold it. A save sends only the fields in which sheetState differs
// from it (sheet-changes.mjs), so a page that is behind cannot roll back or blank a field it never touched.
// It is brought up to date wherever server data is taken in, when Edit mode begins, and after each save.
let sheetBaseline = deepClone(defaultSheet);
// Loaded by its own script tag just before this one (index.php), which puts it on the window. It must NOT be
// waited for here: a wait at this level makes the rest of this file run after the browser has already said the
// page is ready, and the sheet starts on that signal. Build 491 waited, and the sheet page came up blank.
const { diffSheet, applyChanges } = window.SheetChanges;
let activeCharacter = "";
let sheetLoadBlocked = false;
const expandedActionCards = new Set();

function mergeWithDefaults(data) {
  const merged = deepClone(defaultSheet);
  if (!data || typeof data !== "object") return merged;

  const inputHero = data.hero || {};
  merged.hero = { ...merged.hero, ...inputHero };
  merged.hero.resource = { ...merged.hero.resource, ...(inputHero.resource || {}) };
  merged.hero.resource.value = normalizeResourceValue(
    inputHero.resource?.value ?? merged.hero.resource.value
  );
  merged.hero.resource.allowNegative = Boolean(merged.hero.resource.allowNegative);
  merged.hero.resource.discountOnPowerRollEdge = Boolean(
    merged.hero.resource.discountOnPowerRollEdge
  );
  merged.hero.stats = { ...merged.hero.stats, ...(inputHero.stats || {}) };
  merged.hero.vitals = normalizeVitals(inputHero.vitals);
  merged.hero.culture = normalizeIdentityGroup(inputHero.culture, DEFAULT_CULTURE_FIELDS);
  merged.hero.career = normalizeIdentityGroup(inputHero.career, DEFAULT_CAREER_FIELDS);
  merged.hero.kit = normalizeIdentityGroup(inputHero.kit, DEFAULT_KIT_FIELDS);
  merged.hero.heroTokens = [
    Boolean(inputHero.heroTokens?.[0]),
    Boolean(inputHero.heroTokens?.[1]),
  ];

  merged.hero.bonuses = Array.isArray(inputHero.bonuses)
    ? inputHero.bonuses.map((b) => ({
        id: b.id || createId("bonus"),
        bonus: b.bonus || "",
        source: b.source || "",
      }))
    : [];

  merged.sidebar = { ...merged.sidebar, ...(data.sidebar || {}) };
  merged.sidebar.lists = { ...merged.sidebar.lists, ...(data.sidebar?.lists || {}) };
  merged.sidebar.lists.common = normalizeCommonThings(data.sidebar?.lists?.common || []);
  if (data.sidebar?.lists?.weaknesses && !data.sidebar?.lists?.vulnerability) {
    merged.sidebar.lists.vulnerability = data.sidebar.lists.weaknesses;
  }
  if (data.sidebar?.lists?.vulnerabilities && !data.sidebar?.lists?.immunity) {
    merged.sidebar.lists.immunity = data.sidebar.lists.vulnerabilities;
  }
  merged.sidebar.skills = normalizeSkillsState(data.sidebar?.skills);
  merged.sidebar.resource = {
    ...merged.sidebar.resource,
    ...(data.sidebar?.resource || {}),
  };

  merged.features = Array.isArray(data.features) ? data.features : [];
  merged.actions = { ...merged.actions, ...(data.actions || {}) };
  ["mains", "maneuvers", "triggers", "freeStrikes"].forEach((key) => {
    merged.actions[key] = (merged.actions[key] || []).map((action) => {
      const normalizedAction = {
        id: action.id || createId("action"),
        name: action.name || "",
        actionLabel: action.actionLabel || "",
        tags: Array.isArray(action.tags) ? action.tags : [],
        range: action.range || "",
        target: action.target || "",
        cost: action.cost || "",
        description: action.description || "",
        useWhen: action.useWhen || "",
        tests: Array.isArray(action.tests)
          ? action.tests.map(normalizeTest)
          : convertLegacyEffectsToTests(action.effects).map(normalizeTest),
        automation: normalizeAutomationBlock(action.automation),
      };
      if (key === "triggers") {
        normalizedAction.trigger = action.trigger || "";
      }
      return normalizedAction;
    });
  });

  merged.features = merged.features.map((feature) => ({
    id: feature.id || createId("feature"),
    title: feature.title || "",
    useWhen: feature.useWhen || "",
    tags: Array.isArray(feature.tags) ? feature.tags : [],
    text: feature.text || "",
    isWide: Boolean(feature.isWide),
    // Preserve any saved automation (kit modifiers etc.) — without this the
    // feature normalize loop drops the field on every reload.
    automation: normalizeAutomationBlock(feature.automation),
  }));

  return merged;
}

function setByPath(path, value) {
  const parts = path.split(".");
  let current = sheetState;
  while (parts.length > 1) {
    const part = parts.shift();
    if (!(part in current)) current[part] = {};
    current = current[part];
  }
  current[parts[0]] = value;
}

function getValue(path) {
  const parts = path.split(".");
  let current = sheetState;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = current[part];
    } else {
      return "";
    }
  }
  return current ?? "";
}

function normalizeResourceValue(value) {
  if (value === "" || value === null || value === undefined) return 0;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function getHeroResourceFloor(hero = sheetState.hero) {
  const resource = hero?.resource;
  if (!resource || !resource.allowNegative) return 0;
  const reason = Number(hero?.stats?.reason) || 0;
  return -(1 + reason);
}

function getResourceValue() {
  return normalizeResourceValue(sheetState.hero.resource?.value);
}

function formatResourceValue() {
  const value = getResourceValue();
  return Number.isFinite(value) ? value : 0;
}

function persistResourceValue() {
  if (document.body.classList.contains("edit-mode")) {
    queueAutoSave();
  } else {
    saveSheet();
  }
}

function updateResourceDisplays() {
  const value = formatResourceValue();
  const targets = [
    ...document.querySelectorAll("[data-resource-display]"),
    ...document.querySelectorAll("[data-resource-value-display]"),
    ...document.querySelectorAll("[data-resource-value-input]"),
  ];

  targets.forEach((el) => {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.value = value;
    } else {
      el.textContent = value;
    }
  });
}

function setResourceValue(value) {
  sheetState.hero.resource.value = Math.max(getHeroResourceFloor(), normalizeResourceValue(value));
  updateResourceDisplays();
  persistResourceValue();
}

function parseAutoDice(die) {
  if (!die) return null;
  const match = /^d(\d+)$/i.exec(die.trim());
  if (!match) return null;
  const sides = Number(match[1]);
  return Number.isFinite(sides) && sides > 0 ? sides : null;
}

function rollAutoDice() {
  const autoGain = resolveAutoResourceGain(sheetState.hero.resource?.autoDice || "");
  if (!autoGain) return null;
  return autoGain;
}

function parseStaticAutoResource(value) {
  const match = /^\+?(\d+)$/.exec(String(value || "").trim());
  if (!match) return null;
  const amount = Number(match[1]);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function resolveAutoResourceGain(value) {
  const raw = String(value || "").trim();
  const sides = parseAutoDice(raw);
  if (sides) {
    const roll = Math.floor(Math.random() * sides) + 1;
    return { amount: roll, label: `rolled ${raw.toLowerCase()} = ${roll}` };
  }
  const staticAmount = parseStaticAutoResource(raw);
  if (staticAmount) {
    return { amount: staticAmount, label: `static +${staticAmount}` };
  }
  return null;
}

function getLabelClass(label) {
  return EMPHASIZED_LABELS.has(label.toLowerCase()) ? "label--emphasis" : "";
}

let tempStaminaFlashUntil = 0;
let tempStaminaFlashTimeout;
let tempStaminaFlashId = 0;
let staminaSyncIntervalId = null;
let staminaSyncInFlight = false;
let staminaSyncChannel = null;
let staminaVisibilityHandler = null;
let heroTokenSyncIntervalId = null;
let heroTokenSyncInFlight = false;
let heroTokenSyncChannel = null;
let heroTokenVisibilityHandler = null;
let sheetSyncIntervalId = null;
let sheetSyncInFlight = false;
let pendingSheetWrites = 0;
let sheetWriteEpoch = 0;
let sheetSyncChannel = null;
let sheetSyncVisibilityHandler = null;

function triggerTempStaminaFlash() {
  tempStaminaFlashId = Date.now();
  tempStaminaFlashUntil = tempStaminaFlashId + 1500;
  clearTimeout(tempStaminaFlashTimeout);
  tempStaminaFlashTimeout = setTimeout(() => {
    if (Date.now() >= tempStaminaFlashUntil) {
      renderBars();
    }
  }, 1600);
}

function isTempStaminaFlashing() {
  return Date.now() < tempStaminaFlashUntil;
}

function updateStaminaHistory(newValue) {
  const history = Array.isArray(sheetState.hero.vitals.staminaHistory)
    ? [...sheetState.hero.vitals.staminaHistory]
    : [];
  const numericValue = Number(newValue);
  if (!Number.isFinite(numericValue)) return;
  // Stamina that did not change is not a new point in its history. (Turning Edit mode off used to add the same
  // number again, which made the page write the sheet when nothing had been changed.)
  if (history.length && Number(history[history.length - 1]) === numericValue) return;
  history.push(numericValue);
  sheetState.hero.vitals.staminaHistory = history.slice(-4);
}

function getStaminaSyncChannel() {
  if (typeof BroadcastChannel !== "function") return null;
  if (!staminaSyncChannel) {
    staminaSyncChannel = new BroadcastChannel(STAMINA_SYNC_CHANNEL);
  }
  return staminaSyncChannel;
}

function broadcastStaminaToVtt() {
  const channel = getStaminaSyncChannel();
  if (!channel || !activeCharacter) return;
  const vitals = sheetState.hero.vitals;
  channel.postMessage({
    type: "stamina-sync",
    source: "sheet",
    character: activeCharacter,
    currentStamina: Number.isFinite(Number(vitals.currentStamina)) ? Number(vitals.currentStamina) : 0,
    staminaMax: Number.isFinite(Number(vitals.staminaMax)) ? Number(vitals.staminaMax) : 0,
  });
}

function applyStaminaSync({ currentStamina, staminaMax }) {
  const normalizedVitals = normalizeVitals(sheetState.hero.vitals);
  const nextCurrent = Number.isFinite(Number(currentStamina))
    ? Number(currentStamina)
    : normalizedVitals.currentStamina;
  const nextMax = Number.isFinite(Number(staminaMax))
    ? Number(staminaMax)
    : normalizedVitals.staminaMax;
  const hasChanges =
    normalizedVitals.currentStamina !== nextCurrent || normalizedVitals.staminaMax !== nextMax;

  if (!hasChanges) {
    return;
  }

  sheetState.hero.vitals = {
    ...sheetState.hero.vitals,
    currentStamina: nextCurrent,
    staminaMax: nextMax,
  };
  // These came from the server (or the board): they are not a change of this page's to send back.
  sheetBaseline.hero.vitals = { ...sheetBaseline.hero.vitals, currentStamina: nextCurrent, staminaMax: nextMax };

  if (Number.isFinite(nextCurrent)) {
    updateStaminaHistory(nextCurrent);
    if (Number.isFinite(nextMax) && nextCurrent > nextMax) {
      triggerTempStaminaFlash();
    }
  }

  if (document.body.classList.contains("edit-mode")) {
    renderBars();
  } else {
    renderAll();
  }
}

function handleStaminaBroadcast(event) {
  const payload = event?.data;
  if (!payload || payload.type !== "stamina-sync") return;
  // Ignore broadcasts that originated from the character sheet itself to prevent loops
  if (payload.source === "sheet") return;
  const payloadCharacter =
    typeof payload.character === "string" ? payload.character.trim().toLowerCase() : "";
  const activeKey = typeof activeCharacter === "string" ? activeCharacter.trim().toLowerCase() : "";

  if (!activeKey || (payloadCharacter && payloadCharacter !== activeKey)) {
    return;
  }

  applyStaminaSync({
    currentStamina: payload.currentStamina,
    staminaMax: payload.staminaMax,
  });
}

async function pollStaminaSync() {
  if (!activeCharacter) return;
  if (document.visibilityState === "hidden") return;
  if (staminaSyncInFlight) return;
  if (pendingSheetWrites) return;

  staminaSyncInFlight = true;
  const character = activeCharacter, readEpoch = sheetWriteEpoch;
  try {
    const response = await fetch(
      `handler.php?action=sync-stamina&character=${encodeURIComponent(activeCharacter)}`,
      { credentials: "same-origin", cache: "no-store" }
    );
    if (!response.ok) {
      throw new Error(`Stamina sync failed (${response.status})`);
    }
    const data = await response.json();
    if (!data || data.error || character !== activeCharacter || readEpoch !== sheetWriteEpoch || pendingSheetWrites) return;
    applyStaminaSync({
      currentStamina: data.currentStamina,
      staminaMax: data.staminaMax,
    });
  } catch (error) {
    console.warn("Failed to sync stamina", error);
  } finally {
    staminaSyncInFlight = false;
  }
}

function startStaminaSync() {
  if (staminaSyncIntervalId || !activeCharacter) return;
  const channel = getStaminaSyncChannel();
  if (channel) {
    channel.addEventListener("message", handleStaminaBroadcast);
  }

  staminaVisibilityHandler = () => {
    if (document.visibilityState === "visible") {
      pollStaminaSync();
    }
  };
  document.addEventListener("visibilitychange", staminaVisibilityHandler);

  pollStaminaSync();
  staminaSyncIntervalId = window.setInterval(pollStaminaSync, STAMINA_SYNC_INTERVAL_MS);
}

function stopStaminaSync() {
  if (staminaSyncIntervalId && typeof window?.clearInterval === "function") {
    window.clearInterval(staminaSyncIntervalId);
  }
  staminaSyncIntervalId = null;

  if (staminaVisibilityHandler) {
    document.removeEventListener("visibilitychange", staminaVisibilityHandler);
  }
  staminaVisibilityHandler = null;

  if (staminaSyncChannel) {
    staminaSyncChannel.close();
    staminaSyncChannel = null;
  }
}

function getHeroTokenSyncChannel() {
  if (typeof BroadcastChannel !== "function") return null;
  if (!heroTokenSyncChannel) {
    heroTokenSyncChannel = new BroadcastChannel(HERO_TOKEN_SYNC_CHANNEL);
  }
  return heroTokenSyncChannel;
}

function normalizeHeroTokens(tokens) {
  return [Boolean(tokens?.[0]), Boolean(tokens?.[1])];
}

function applyHeroTokenSync(tokens) {
  const normalized = normalizeHeroTokens(tokens);
  const current = normalizeHeroTokens(sheetState.hero.heroTokens);
  if (normalized[0] === current[0] && normalized[1] === current[1]) return;
  sheetState.hero.heroTokens = normalized;
  renderHeroTokens();
  bindTokenButtons();
}

function handleHeroTokenBroadcast(event) {
  const payload = event?.data;
  if (!payload || payload.type !== "hero-token-sync") return;
  applyHeroTokenSync(payload.heroTokens);
}

async function pollHeroTokenSync() {
  if (!activeCharacter) return;
  if (document.visibilityState === "hidden") return;
  if (heroTokenSyncInFlight) return;

  heroTokenSyncInFlight = true;
  try {
    const response = await fetch(
      `handler.php?action=sync-hero-tokens&character=${encodeURIComponent(activeCharacter)}`,
      { credentials: "same-origin", cache: "no-store" }
    );
    if (!response.ok) {
      throw new Error(`Hero token sync failed (${response.status})`);
    }
    const data = await response.json();
    if (!data || data.error) return;
    applyHeroTokenSync(data.heroTokens);
  } catch (error) {
    console.warn("Failed to sync hero tokens", error);
  } finally {
    heroTokenSyncInFlight = false;
  }
}

function startHeroTokenSync() {
  if (heroTokenSyncIntervalId || !activeCharacter) return;
  const channel = getHeroTokenSyncChannel();
  if (channel) {
    channel.addEventListener("message", handleHeroTokenBroadcast);
  }

  heroTokenVisibilityHandler = () => {
    if (document.visibilityState === "visible") {
      pollHeroTokenSync();
    }
  };
  document.addEventListener("visibilitychange", heroTokenVisibilityHandler);

  pollHeroTokenSync();
  heroTokenSyncIntervalId = window.setInterval(pollHeroTokenSync, HERO_TOKEN_SYNC_INTERVAL_MS);
}

function stopHeroTokenSync() {
  if (heroTokenSyncIntervalId && typeof window?.clearInterval === "function") {
    window.clearInterval(heroTokenSyncIntervalId);
  }
  heroTokenSyncIntervalId = null;

  if (heroTokenVisibilityHandler) {
    document.removeEventListener("visibilitychange", heroTokenVisibilityHandler);
  }
  heroTokenVisibilityHandler = null;

  if (heroTokenSyncChannel) {
    heroTokenSyncChannel.close();
    heroTokenSyncChannel = null;
  }
}

function getSheetSyncChannel() {
  if (typeof BroadcastChannel !== "function") return null;
  if (!sheetSyncChannel) {
    sheetSyncChannel = new BroadcastChannel(CHARACTER_SHEET_SYNC_CHANNEL);
  }
  return sheetSyncChannel;
}

function broadcastSheetSync(change = "sheet") {
  const channel = getSheetSyncChannel();
  if (!channel || !activeCharacter) return;
  channel.postMessage({
    type: "character-sheet-sync",
    source: "sheet",
    character: activeCharacter,
    change,
  });
}

function applyRemoteSheetSync(data) {
  if (!data || typeof data !== "object") return;
  if (document.body.classList.contains("edit-mode")) return;
  if (pendingSheetWrites) return;
  const nextState = mergeWithDefaults(data);
  if (JSON.stringify(sheetState) === JSON.stringify(nextState)) return;
  sheetState = nextState;
  sheetBaseline = deepClone(sheetState);
  renderAll();
}

async function pollSheetSync() {
  if (!activeCharacter) return;
  if (document.visibilityState === "hidden") return;
  if (document.body.classList.contains("edit-mode")) return;
  if (sheetSyncInFlight) return;
  if (pendingSheetWrites) return;

  sheetSyncInFlight = true;
  const character = activeCharacter, readEpoch = sheetWriteEpoch;
  try {
    const response = await fetch(
      `handler.php?action=load&character=${encodeURIComponent(activeCharacter)}`,
      { credentials: "same-origin", cache: "no-store" }
    );
    if (!response.ok) {
      throw new Error(`Sheet sync failed (${response.status})`);
    }
    const result = await response.json();
    if (result?.success && result.data && character === activeCharacter && readEpoch === sheetWriteEpoch && !pendingSheetWrites) {
      applyRemoteSheetSync(result.data);
    }
  } catch (error) {
    console.warn("Failed to sync character sheet", error);
  } finally {
    sheetSyncInFlight = false;
  }
}

function handleSheetBroadcast(event) {
  const payload = event?.data;
  if (!payload || payload.type !== "character-sheet-sync") return;
  if (payload.source === "sheet") return;
  const payloadCharacter =
    typeof payload.character === "string" ? payload.character.trim().toLowerCase() : "";
  const activeKey = typeof activeCharacter === "string" ? activeCharacter.trim().toLowerCase() : "";
  if (!activeKey || (payloadCharacter && payloadCharacter !== activeKey)) {
    return;
  }
  pollSheetSync();
}

function startSheetSync() {
  if (sheetSyncIntervalId || !activeCharacter) return;
  const channel = getSheetSyncChannel();
  if (channel) {
    channel.addEventListener("message", handleSheetBroadcast);
  }
  sheetSyncVisibilityHandler = () => {
    if (document.visibilityState === "visible") {
      pollSheetSync();
    }
  };
  document.addEventListener("visibilitychange", sheetSyncVisibilityHandler);
  sheetSyncIntervalId = window.setInterval(pollSheetSync, CHARACTER_SHEET_SYNC_INTERVAL_MS);
}

function stopSheetSync() {
  if (sheetSyncIntervalId && typeof window?.clearInterval === "function") {
    window.clearInterval(sheetSyncIntervalId);
  }
  sheetSyncIntervalId = null;
  if (sheetSyncVisibilityHandler) {
    document.removeEventListener("visibilitychange", sheetSyncVisibilityHandler);
  }
  sheetSyncVisibilityHandler = null;
  if (sheetSyncChannel) {
    sheetSyncChannel.close();
    sheetSyncChannel = null;
  }
}

function parseTrackerInput(rawValue) {
  const trimmed = String(rawValue ?? "").trim();
  if (trimmed === "") return null;

  const deltaMatch = trimmed.match(/^([+-])\s*(\d+(?:\.\d+)?)$/);
  if (deltaMatch) {
    const amount = Number(deltaMatch[2]);
    if (!Number.isFinite(amount)) return null;
    return {
      type: "delta",
      delta: deltaMatch[1] === "-" ? -amount : amount,
    };
  }

  const absoluteValue = Number(trimmed);
  if (!Number.isFinite(absoluteValue)) return null;
  return {
    type: "set",
    value: absoluteValue,
  };
}

function applyTrackerChange(path, rawValue) {
  const parsed = parseTrackerInput(rawValue);
  if (!parsed) {
    renderBars();
    return;
  }

  const isStamina = path.endsWith("currentStamina");
  const vitals = sheetState.hero.vitals;
  const rawCurrent = Number(getValue(path));
  const currentValue = Number.isFinite(rawCurrent) ? rawCurrent : 0;
  const maxValue = isStamina ? Number(vitals.staminaMax) || 0 : Number(vitals.recoveriesMax) || 0;

  let newValue = currentValue;

  if (parsed.type === "delta") {
    newValue = currentValue + parsed.delta;
    if (isStamina) {
      const ceiling = Math.max(maxValue, currentValue);
      newValue = Math.min(newValue, ceiling);
    }
  } else {
    newValue = parsed.value;
  }

  // Stamina can go negative; recoveries cannot
  if (!isStamina) {
    newValue = Math.max(0, newValue);
    const delta = newValue - currentValue;
    if (delta < 0) {
      const amount = Math.abs(delta);
      if (!window.confirm(`Spend ${amount} recover${amount === 1 ? "y" : "ies"}?`)) {
        renderBars();
        return;
      }
    } else if (delta > 0) {
      if (!window.confirm(`Add back ${delta} recover${delta === 1 ? "y" : "ies"}?`)) {
        renderBars();
        return;
      }
    }
  }

  if (isStamina) {
    const overflow = Math.max(0, newValue - maxValue);
    if (parsed.type === "set" && overflow > 0) {
      triggerTempStaminaFlash();
    }
  }

  setByPath(path, newValue);

  if (isStamina) {
    updateStaminaHistory(newValue);
  }

  renderBars();
  saveSheet();

  if (isStamina) {
    broadcastStaminaToVtt();
  }
}

function renderSurgesBox(hero, isEditMode) {
  const surges = Math.max(0, Number(hero.surges) || 0);

  if (isEditMode) {
    return `
      <div class="field-card vital-card compact surges-card">
        <label class="${getLabelClass("Surges")}">Surges</label>
        <input class="edit-field" type="number" min="0" data-model="hero.surges" value="${hero.surges ?? ""}" />
      </div>`;
  }

  return `
    <div class="field-card vital-card compact surges-card">
      <label class="${getLabelClass("Surges")}">Surges</label>
      <div class="surges-count-control">
        <button class="surge-step" data-surge-delta="-1" type="button" aria-label="Spend a surge">-</button>
        <span class="display-value surges-count">${surges}</span>
        <button class="surge-step" data-surge-delta="1" type="button" aria-label="Add a surge">+</button>
      </div>
    </div>`;
}

function renderXpWithRespite(hero, isEditMode) {
  const xpValue = hero.xp || "";
  return `
    <div class="field-card xp-card">
      <label class="${getLabelClass("XP")}">XP</label>
      <div class="display-value xp-display-row">
        <span>${xpValue}</span>
        <button class="text-btn respite-btn" data-respite type="button">Respite</button>
      </div>
      <input class="edit-field" type="text" data-model="hero.xp" value="${xpValue}" />
    </div>`;
}

function renderHeroPane() {
  const hero = sheetState.hero;
  const pane = document.getElementById("hero-pane");
  const isEditMode = document.body.classList.contains("edit-mode");
  const resourceAutomationConfigured = hasResourceAutomation(hero.resource?.automation);
  const statCard = (label, key) => `
    <div class="stat-card">
      <label class="card__label">${label}</label>
      <div class="card__value display-value">${hero.stats[key] ?? 0}</div>
      <input class="edit-field" type="number" data-model="hero.stats.${key}" value="${hero.stats[key] ?? 0}" />
    </div>
  `;

  const vitalField = (label, path, type = "text") => {
    const value = getValue(path);
    return `
    <div class="field-card vital-card compact">
      <label class="${getLabelClass(label)}">${label}</label>
      <div class="display-value">${value ?? ""}</div>
      <input class="edit-field" type="${type}" data-model="${path}" value="${value ?? ""}" />
    </div>
  `;
  };

  const identityField = (label, path) => {
    const value = getValue(path);
    return `
      <div class="field-card">
        <label class="${getLabelClass(label)}">${label}</label>
        <div class="display-value">${value || ""}</div>
        <input class="edit-field" type="text" data-model="${path}" value="${value || ""}" />
      </div>
    `;
  };

  const kit = effectiveKit();
  const kitItem = (label, key) => {
    // From the kit's feature card: shown, not typed (change the card to change it).
    if (Object.prototype.hasOwnProperty.call(kit.fromCard, key)) {
      return `
      <div class="detail-item kit-from-card" title="From the kit card: ${escapeHtml(kit.card?.title || kit.card?.name || "")}">
        <div class="detail-item__label">${label}</div>
        <div class="display-value">${escapeHtml(kit.fromCard[key])}</div>
      </div>
    `;
    }
    const value = hero.kit?.[key] ?? "";
    return `
      <div class="detail-item">
        <div class="detail-item__label">${label}</div>
        <div class="display-value">${value || ""}</div>
        <input class="edit-field" type="text" data-model="hero.kit.${key}" value="${value || ""}" />
      </div>
    `;
  };

  const detailGroup = (title, entries, basePath) => `
    <div class="field-card detail-card">
      <label>${title}</label>
      <div class="detail-grid">
        ${entries
          .map(({ label, key }) => {
            const path = `${basePath}.${key}`;
            const value = getValue(path);
            return `
              <div class="detail-item">
                <div class="detail-item__label">${label}</div>
                <div class="display-value">${value || ""}</div>
                <input class="edit-field" type="text" data-model="${path}" value="${value || ""}" />
              </div>
            `;
          })
          .join("")}
      </div>
    </div>
  `;

  pane.innerHTML = `
    <section class="hero-grid">
      ${isEditMode ? `
      <div class="identity-edit-row">
        <div class="field-card">
          <label>Name</label>
          <input class="edit-field" type="text" data-model="hero.name" value="${hero.name || ""}" />
        </div>
        <div class="field-card">
          <label>Level</label>
          <input class="edit-field" type="number" min="1" data-model="hero.level" value="${hero.level || ""}" />
        </div>
        <div class="field-card">
          <label>Class</label>
          <input class="edit-field" type="text" data-model="hero.class" value="${hero.class || ""}" />
        </div>
        <div class="field-card">
          <label>Class Track</label>
          <input class="edit-field" type="text" data-model="hero.classTrack" value="${hero.classTrack || ""}" />
        </div>
      </div>
      ` : ""}

      <div class="marip-block">
        <div class="stat-grid">
          ${statCard("Might", "might")}
          ${statCard("Agility", "agility")}
          ${statCard("Reason", "reason")}
          ${statCard("Intuition", "intuition")}
          ${statCard("Presence", "presence")}
        </div>
      </div>

      <div class="key-vitals-row">
        <div class="field-card vital-card compact victories-card">
          <label class="${getLabelClass("Victories")}">Victories</label>
          <div class="display-value victories-display-row">
            <span>${hero.victories ?? ""}</span>
            <button class="text-btn add-victory-btn" data-add-victory type="button">+1</button>
          </div>
          <input class="edit-field" type="number" data-model="hero.victories" value="${hero.victories ?? ""}" />
        </div>
        ${renderSurgesBox(hero, isEditMode)}
        ${vitalField("Stability", "hero.vitals.stability")}
        ${vitalField("Speed", "hero.vitals.speed")}
      </div>

      <div class="quick-resources">
        ${identityField("Wealth", "hero.wealth")}
        ${identityField("Renown", "hero.renown")}
        ${renderXpWithRespite(hero, isEditMode)}
        ${
          isEditMode
            ? `<div class="field-card resource-card edit-only">
                <div class="resource-editor">
                  <input
                    class="edit-field resource-name-input"
                    type="text"
                    data-model="hero.resource.title"
                    value="${hero.resource.title || "Resource"}"
                    placeholder="Resource Name"
                  />
                  <div class="auto-dice-input-row">
                    <span class="auto-dice-label">Auto Dice</span>
                    <input
                      class="edit-field resource-auto-dice-input"
                      type="text"
                      data-model="hero.resource.autoDice"
                      value="${hero.resource.autoDice || ""}"
                      placeholder="e.g. d6"
                    />
                  </div>
                  <label class="resource-allow-negative" title="For Talent's Clarity: spends go below 0 down to -(1 + Reason).">
                    <input
                      type="checkbox"
                      data-model="hero.resource.allowNegative"
                      ${hero.resource.allowNegative ? "checked" : ""}
                    />
                    <span>Allow negative (Talent)</span>
                  </label>
                  <label class="resource-allow-negative" title="For Shadow's Insight: refund 1 spent resource after a heroic ability resolves with an accepted edge or double edge power roll.">
                    <input
                      type="checkbox"
                      data-model="hero.resource.discountOnPowerRollEdge"
                      ${hero.resource.discountOnPowerRollEdge ? "checked" : ""}
                    />
                    <span>Edge costs 1 less (Shadow)</span>
                  </label>
                  <button
                    class="text-btn resource-automation-btn ${resourceAutomationConfigured ? "automation-action-btn--configured" : ""}"
                    type="button"
                    data-resource-automation
                  >${resourceAutomationConfigured ? "Edit Resource Automation" : "Automate Resource"}</button>
                </div>
              </div>`
            : ""
        }
      </div>

      <div class="vital-grid">
        ${vitalField("Size", "hero.vitals.size")}
        ${vitalField("Disengage", "hero.vitals.disengage")}
        ${vitalField("Save", "hero.vitals.save")}
        ${vitalField("Stamina", "hero.vitals.staminaMax", "number")}
        ${vitalField("Recoveries", "hero.vitals.recoveriesMax", "number")}
        <div class="field-card vital-card compact">
          <label class="${getLabelClass("Recovery Value")}">Recovery Value</label>
          <div class="display-value">${computeRecoveryValue(hero.vitals)}</div>
          <input class="edit-field" type="text" data-model="hero.vitals.recoveryValue" value="${hero.vitals.recoveryValue ?? ""}" />
        </div>
      </div>

      <div class="bottom-details">
        <div class="identity identity--secondary" style="position:relative;">
          <span class="chat-dot-wrap" style="position:absolute;top:4px;right:4px;"><button class="chat-dot chat-dot--section" type="button" aria-label="Post background to chat" data-chat-type="background"></button></span>
          ${identityField("Ancestry", "hero.ancestry")}
          ${detailGroup(
            "Culture",
            [
              { label: "Culture", key: "culture" },
              { label: "Environment", key: "environment" },
              { label: "Organization", key: "organization" },
              { label: "Upbringing", key: "upbringing" },
            ],
            "hero.culture"
          )}
          ${detailGroup(
            "Career",
            [
              { label: "Career", key: "career" },
              { label: "Inciting Incident", key: "incitingIncident" },
            ],
            "hero.career"
          )}
          ${identityField("Complication", "hero.complication")}
        </div>
      </div>

      <div class="bottom-details">
        <div class="field-card detail-card kit-card">
          <label>Kit${kit.card ? ` <span class="kit-card-source">from ${escapeHtml(kit.card.title || kit.card.name || "the kit card")}</span>` : ""}</label>
          <div class="detail-grid kit-grid">
            ${kitItem("Kit Name", "name")}
            ${kitItem("Weapon / Implement", "weapon")}
            ${kitItem("Armor / Ward", "armor")}
          </div>
          <div class="detail-grid kit-grid kit-grid--mods">
            ${kitItem("Speed", "speed")}
            ${kitItem("Disengage", "disengage")}
            ${kitItem("Stamina", "stamina")}
            ${kitItem("Stability", "stability")}
            ${kitItem("Melee Dist.", "meleeDistance")}
            ${kitItem("Ranged Dist.", "rangedDistance")}
          </div>
          <div class="detail-grid kit-grid kit-grid--damage">
            ${kitItem("Melee Dmg ≤11", "meleeDamageLow")}
            ${kitItem("Melee Dmg 12–16", "meleeDamageMid")}
            ${kitItem("Melee Dmg 17+", "meleeDamageHigh")}
            ${kitItem("Ranged Dmg ≤11", "rangedDamageLow")}
            ${kitItem("Ranged Dmg 12–16", "rangedDamageMid")}
            ${kitItem("Ranged Dmg 17+", "rangedDamageHigh")}
          </div>
        </div>
      </div>

      <div id="bonuses-section" class="bonuses-section"></div>
      <div id="hirelings-section" class="hirelings-section"></div>
    </section>
  `;
  bindChatDots();
  renderBonuses();
  renderHirelings();
}

function renderListSection(containerId, title, key, placeholder) {
  const container = document.getElementById(containerId);
  const values = sheetState.sidebar.lists[key] || [];
  const chatType = key === "languages" ? "languages" : null;
  const dotMarkup = chatType
    ? ` <span class="chat-dot-wrap"><button class="chat-dot chat-dot--section" type="button" aria-label="Post ${title.toLowerCase()} to chat" data-chat-type="${chatType}"></button></span>`
    : "";
  container.innerHTML = `
    <div class="sidebar__header">${title}${dotMarkup}</div>
    <div class="sidebar__content">
      <ul class="display-list">
        ${values.map((item) => `<li>${item}</li>`).join("") || `<li class="muted">${placeholder}</li>`}
      </ul>
      <textarea class="edit-field" rows="4" data-list="${key}" placeholder="${placeholder}">${values.join("\n")}</textarea>
    </div>
  `;
  bindChatDots();
}

function renderCommonThingCard(thing) {
  const displayTitle = thing.title || "Common Thing";
  const displayDetails = thing.details || "";

  return `
    <article class="common-card" data-common-id="${thing.id}">
      <span class="chat-dot-wrap"><button class="chat-dot" type="button" aria-label="Post to chat" data-chat-type="common" data-chat-id="${thing.id}"></button></span>
      <header class="common-card__header">
        <div class="common-card__title-group">
          <div class="display-value common-card__title">${displayTitle}</div>
          <input
            class="edit-field"
            type="text"
            data-common-field="title"
            value="${thing.title || ""}"
            placeholder="Common thing title"
          />
        </div>
        <button class="icon-btn edit-only" data-remove-common="${thing.id}" aria-label="Remove common thing">✕</button>
      </header>
      <div class="common-card__body">
        <div class="display-value rich-text-display">${renderRichText(displayDetails || "")}</div>
        <div class="rich-text-wrapper">
          <div class="rich-toolbar edit-only" role="toolbar" aria-label="Common thing formatting">
            <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="bold" aria-label="Bold">
              <strong>B</strong>
            </button>
          </div>
          <div
            class="rich-text-editor edit-field"
            data-common-field="details"
            contenteditable="true"
            data-placeholder="Details or reminders"
          >${renderRichText(displayDetails || "")}</div>
        </div>
      </div>
    </article>
  `;
}

function renderCommonThings() {
  const container = document.getElementById("sidebar-common");
  if (!container) return;

  const commonThings = normalizeCommonThings(sheetState.sidebar.lists.common || []);
  sheetState.sidebar.lists.common = commonThings;
  const hasItems = commonThings.length > 0;

  container.innerHTML = `
    <div class="sidebar__header common-header">
      <span>Common Things</span>
      <button class="text-btn edit-only" data-add-common>+ Add Common Thing</button>
    </div>
    <div class="sidebar__content common-content">
      ${
        hasItems
          ? commonThings.map((thing) => renderCommonThingCard(thing)).join("")
          : '<div class="muted">Quick reminders go here.</div>'
      }
    </div>
  `;

  bindCommonAdds();
  bindCommonRemovals();
  bindRichTextToolbars();
  bindChatDots();
}

function renderBonusCard(item) {
  return `
    <div class="bonus-row" data-bonus-id="${item.id}">
      <div class="bonus-row__cell bonus-row__cell--bonus">
        <div class="display-value rich-text-display">${renderRichText(item.bonus || "")}</div>
        <div class="rich-text-wrapper">
          <div class="rich-toolbar edit-only" role="toolbar" aria-label="Bonus formatting">
            <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="bold" aria-label="Bold">
              <strong>B</strong>
            </button>
            <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="underline" aria-label="Underline">
              <span class="rich-toolbar__underline">U</span>
            </button>
          </div>
          <div
            class="rich-text-editor edit-field"
            data-bonus-field="bonus"
            contenteditable="true"
            data-placeholder="Describe the bonus"
          >${renderRichText(item.bonus || "")}</div>
        </div>
      </div>
      <div class="bonus-row__cell bonus-row__cell--source">
        <div class="display-value rich-text-display">${renderRichText(item.source || "")}</div>
        <div class="rich-text-wrapper">
          <div class="rich-toolbar edit-only" role="toolbar" aria-label="Source formatting">
            <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="bold" aria-label="Bold">
              <strong>B</strong>
            </button>
            <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="underline" aria-label="Underline">
              <span class="rich-toolbar__underline">U</span>
            </button>
          </div>
          <div
            class="rich-text-editor edit-field"
            data-bonus-field="source"
            contenteditable="true"
            data-placeholder="Where does this bonus come from?"
          >${renderRichText(item.source || "")}</div>
        </div>
      </div>
      <button class="icon-btn edit-only bonus-row__remove" data-remove-bonus="${item.id}" aria-label="Remove bonus">\u2715</button>
    </div>
  `;
}

function renderBonuses() {
  const container = document.getElementById("bonuses-section");
  if (!container) return;

  const bonuses = Array.isArray(sheetState.hero.bonuses) ? sheetState.hero.bonuses : [];
  sheetState.hero.bonuses = bonuses;

  container.innerHTML = `
    <div class="bonuses-header">
      <span class="bonuses-title">Bonuses</span>
      <button class="text-btn edit-only" data-add-bonus title="Add bonus">+ Add Bonus</button>
    </div>
    <div class="bonuses-body">
      ${bonuses.length > 0 ? `
        <div class="bonuses-column-headers">
          <div class="bonuses-col-label">Bonuses</div>
          <div class="bonuses-col-label">Source</div>
        </div>
        ${bonuses.map((item) => renderBonusCard(item)).join("")}
      ` : '<div class="muted bonuses-empty">No bonuses added yet.</div>'}
    </div>
  `;

  bindBonusAdds();
  bindBonusRemovals();
  bindRichTextToolbars();
}

function bindBonusAdds() {
  document.querySelectorAll("[data-add-bonus]").forEach((btn) => {
    btn.onclick = () => {
      if (!Array.isArray(sheetState.hero.bonuses)) {
        sheetState.hero.bonuses = [];
      }
      captureBonuses();
      sheetState.hero.bonuses.push(defaultBonus());
      renderBonuses();
      queueAutoSave();
    };
  });
}

function bindBonusRemovals() {
  document.querySelectorAll("[data-remove-bonus]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-remove-bonus");
      captureBonuses();
      sheetState.hero.bonuses = sheetState.hero.bonuses.filter((b) => b.id !== id);
      renderBonuses();
      queueAutoSave();
    };
  });
}

function captureBonuses() {
  const rows = document.querySelectorAll(".bonus-row");
  const updated = [];

  rows.forEach((row) => {
    const id = row.getAttribute("data-bonus-id") || createId("bonus");
    const bonusEl = row.querySelector('[data-bonus-field="bonus"]');
    const sourceEl = row.querySelector('[data-bonus-field="source"]');
    updated.push({
      id,
      bonus: sanitizeRichText(normalizeRichText(bonusEl?.innerHTML || "")),
      source: sanitizeRichText(normalizeRichText(sourceEl?.innerHTML || "")),
    });
  });

  sheetState.hero.bonuses = updated;
}

/* ─── Hirelings System ─── */

const MAX_HIRELING_SKILLS = 10;
const MAX_HIRELING_BONUS = 5;

function openHirelingLightbox(src, alt) {
  let overlay = document.getElementById("hireling-lightbox");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "hireling-lightbox";
    overlay.className = "hireling-lightbox";
    overlay.innerHTML = '<img class="hireling-lightbox__img" />';
    overlay.addEventListener("click", () => {
      overlay.classList.remove("hireling-lightbox--visible");
    });
    document.body.appendChild(overlay);
  }
  const img = overlay.querySelector("img");
  img.src = src;
  img.alt = alt || "Hireling";
  overlay.classList.add("hireling-lightbox--visible");
}

function renderHirelingCard(hireling) {
  const selectedSkills = Array.isArray(hireling.skills) ? hireling.skills : [];
  const bonusVal = Math.min(Math.max(parseInt(hireling.bonus) || 0, 0), MAX_HIRELING_BONUS);
  const imageSrc = hireling.image || "";
  const hasImage = imageSrc !== "";

  const skillCheckboxes = ALL_SKILLS.map((skill) => {
    const checked = selectedSkills.includes(skill) ? "checked" : "";
    const disabled = !checked && selectedSkills.length >= MAX_HIRELING_SKILLS ? "disabled" : "";
    return `<label class="hireling-skill-option ${checked ? "hireling-skill-option--checked" : ""}" title="${skill}">
      <input type="checkbox" class="hireling-skill-checkbox edit-field" data-hireling-skill="${skill}" ${checked} ${disabled} />
      <span class="hireling-skill-label">${skill}</span>
    </label>`;
  }).join("");

  const skillTags = selectedSkills.length > 0
    ? selectedSkills.map((s) => `<span class="hireling-skill-tag">${s}</span>`).join("")
    : '<span class="muted">No skills selected</span>';

  const bonusDisplay = bonusVal > 0 ? `+${bonusVal}` : "0";

  return `
    <div class="hireling-card" data-hireling-id="${hireling.id}">
      <div class="hireling-card__top">
        <div class="hireling-card__image-area">
          ${hasImage
            ? `<img class="hireling-card__image" src="${imageSrc}" alt="${hireling.name || 'Hireling'}" onclick="openHirelingLightbox(this.src, this.alt)" style="cursor:pointer" />`
            : `<div class="hireling-card__image-placeholder">No Image</div>`
          }
          <label class="text-btn edit-only hireling-card__upload-btn">
            Upload
            <input type="file" class="hireling-card__file-input" accept="image/*" data-hireling-upload="${hireling.id}" hidden />
          </label>
        </div>
        <div class="hireling-card__info">
          <div class="hireling-card__name-row">
            <div class="display-value hireling-card__name-display">${hireling.name || '<span class="muted">Unnamed Hireling</span>'}</div>
            <input class="edit-field hireling-card__name-input" type="text" data-hireling-field="name" value="${(hireling.name || "").replace(/"/g, "&quot;")}" placeholder="Hireling name" />
          </div>
          <div class="hireling-card__bonus-row">
            <span class="hireling-card__bonus-label">Bonus:</span>
            <span class="hireling-card__bonus-display display-value">${bonusDisplay}</span>
            <div class="hireling-card__bonus-controls edit-only">
              <button class="icon-btn hireling-bonus-step" data-hireling-bonus-delta="-1" aria-label="Decrease bonus">&#9660;</button>
              <span class="hireling-card__bonus-value">${bonusDisplay}</span>
              <button class="icon-btn hireling-bonus-step" data-hireling-bonus-delta="1" aria-label="Increase bonus">&#9650;</button>
            </div>
          </div>
          <div class="hireling-card__skills-display display-value">
            <span class="hireling-card__skills-label">Skills:</span>
            <div class="hireling-skill-tags">${skillTags}</div>
          </div>
        </div>
      </div>
      <div class="hireling-card__skills-picker edit-only">
        <div class="hireling-skills-heading">Select Skills (${selectedSkills.length}/${MAX_HIRELING_SKILLS})</div>
        <div class="hireling-skills-grid">${skillCheckboxes}</div>
      </div>
      <div class="hireling-card__notes-section">
        <div class="hireling-notes-label">Notes</div>
        <div class="hireling-card__notes-display display-value rich-text-display">${renderRichText(hireling.notes || "")}</div>
        <div class="rich-text-wrapper">
          <div class="rich-toolbar edit-only" role="toolbar" aria-label="Hireling notes formatting">
            <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="bold" aria-label="Bold">
              <strong>B</strong>
            </button>
            <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="underline" aria-label="Underline">
              <span class="rich-toolbar__underline">U</span>
            </button>
          </div>
          <div
            class="rich-text-editor edit-field"
            data-hireling-field="notes"
            contenteditable="true"
            data-placeholder="Notes about this hireling..."
          >${renderRichText(hireling.notes || "")}</div>
        </div>
      </div>
      <button class="icon-btn edit-only hireling-card__remove" data-remove-hireling="${hireling.id}" aria-label="Remove hireling">\u2715</button>
    </div>
  `;
}

function renderHirelings() {
  const container = document.getElementById("hirelings-section");
  if (!container) return;

  const hirelings = Array.isArray(sheetState.hero.hirelings) ? sheetState.hero.hirelings : [];
  sheetState.hero.hirelings = hirelings;

  container.innerHTML = `
    <div class="hirelings-header">
      <span class="hirelings-title">Hirelings</span>
      <button class="text-btn edit-only" data-add-hireling title="Add hireling">+ Add Hireling</button>
    </div>
    <div class="hirelings-body">
      ${hirelings.length > 0
        ? hirelings.map((h) => renderHirelingCard(h)).join("")
        : '<div class="muted hirelings-empty">No hirelings added yet.</div>'}
    </div>
  `;

  bindHirelingAdds();
  bindHirelingRemovals();
  bindHirelingSkillPickers();
  bindHirelingBonusControls();
  bindHirelingUploads();
  bindRichTextToolbars();
}

function bindHirelingAdds() {
  document.querySelectorAll("[data-add-hireling]").forEach((btn) => {
    btn.onclick = () => {
      if (!Array.isArray(sheetState.hero.hirelings)) {
        sheetState.hero.hirelings = [];
      }
      captureHirelings();
      sheetState.hero.hirelings.push(defaultHireling());
      renderHirelings();
      queueAutoSave();
    };
  });
}

function bindHirelingRemovals() {
  document.querySelectorAll("[data-remove-hireling]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-remove-hireling");
      captureHirelings();
      sheetState.hero.hirelings = sheetState.hero.hirelings.filter((h) => h.id !== id);
      renderHirelings();
      queueAutoSave();
    };
  });
}

function bindHirelingSkillPickers() {
  document.querySelectorAll(".hireling-card").forEach((card) => {
    const hirelingId = card.getAttribute("data-hireling-id");
    card.querySelectorAll(".hireling-skill-checkbox").forEach((cb) => {
      cb.addEventListener("change", () => {
        captureHirelings();
        renderHirelings();
        queueAutoSave();
      });
    });
  });
}

function bindHirelingBonusControls() {
  document.querySelectorAll(".hireling-card").forEach((card) => {
    const hirelingId = card.getAttribute("data-hireling-id");
    card.querySelectorAll("[data-hireling-bonus-delta]").forEach((btn) => {
      btn.onclick = () => {
        const delta = parseInt(btn.getAttribute("data-hireling-bonus-delta"));
        captureHirelings();
        const hireling = sheetState.hero.hirelings.find((h) => h.id === hirelingId);
        if (!hireling) return;
        const current = parseInt(hireling.bonus) || 0;
        hireling.bonus = Math.min(Math.max(current + delta, 0), MAX_HIRELING_BONUS);
        renderHirelings();
        queueAutoSave();
      };
    });
  });
}

function bindHirelingUploads() {
  document.querySelectorAll("[data-hireling-upload]").forEach((input) => {
    input.addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;

      const hirelingId = input.getAttribute("data-hireling-upload");
      const formData = new FormData();
      formData.append("image", file);
      formData.append("character", activeCharacter);
      formData.append("hireling_id", hirelingId);

      try {
        const response = await fetch("upload_hireling_image.php", {
          method: "POST",
          body: formData,
          credentials: "same-origin",
        });
        const result = await response.json();
        if (result.success) {
          captureHirelings();
          const hireling = sheetState.hero.hirelings.find((h) => h.id === hirelingId);
          if (hireling) {
            hireling.image = result.image_path;
          }
          renderHirelings();
          queueAutoSave();
        } else {
          console.warn("Hireling image upload failed:", result.error);
        }
      } catch (err) {
        console.error("Error uploading hireling image:", err);
      }
    });
  });
}

function captureHirelings() {
  const cards = document.querySelectorAll(".hireling-card");
  const updated = [];

  cards.forEach((card) => {
    const id = card.getAttribute("data-hireling-id") || createId("hireling");
    const nameEl = card.querySelector('[data-hireling-field="name"]');
    const notesEl = card.querySelector('[data-hireling-field="notes"]');
    const imgEl = card.querySelector(".hireling-card__image");

    const skills = [];
    card.querySelectorAll(".hireling-skill-checkbox:checked").forEach((cb) => {
      skills.push(cb.getAttribute("data-hireling-skill"));
    });

    const existing = sheetState.hero.hirelings.find((h) => h.id === id);
    const bonusVal = existing ? (parseInt(existing.bonus) || 0) : 0;
    const imagePath = imgEl ? imgEl.getAttribute("src") : (existing?.image || "");

    updated.push({
      id,
      name: nameEl?.value || "",
      image: imagePath,
      skills: skills.slice(0, MAX_HIRELING_SKILLS),
      bonus: Math.min(Math.max(bonusVal, 0), MAX_HIRELING_BONUS),
      notes: sanitizeRichText(normalizeRichText(notesEl?.innerHTML || "")),
    });
  });

  sheetState.hero.hirelings = updated;
}

function renderSidebarResource() {
  const container = document.getElementById("sidebar-resource");
  const resource = sheetState.sidebar.resource;
  const title = resource.title || sheetState.hero.resource.title || "Resource";
  const resourceValue = formatResourceValue();
  const autoDice = (sheetState.hero.resource.autoDice || "").trim();
  const showAutoDice = Boolean(parseAutoDice(autoDice));

  container.innerHTML = `
    <div class="sidebar__header sidebar-resource-header">
      <div class="resource-title-stack">
        <div class="resource-title-text">${title}</div>
        <input
          class="edit-field resource-name-input"
          type="text"
          data-model="sidebar.resource.title"
          value="${title}"
        />
      </div>
      <div class="resource-value-wrapper">
        <button class="resource-step" data-resource-delta="1" aria-label="Increase resource">▲</button>
        <input
          class="resource-value-display"
          data-resource-value-input
          type="text"
          inputmode="numeric"
          value="${resourceValue}"
          aria-label="Resource value"
        />
        <button class="resource-step" data-resource-delta="-1" aria-label="Decrease resource">▼</button>
        ${
          showAutoDice
            ? `<button class="auto-dice-button" data-auto-dice-roll aria-label="Roll ${autoDice}">${autoDice}</button>`
            : ""
        }
      </div>
    </div>
    <div class="sidebar__content sidebar-resource-content">
      <div class="resource-text display-value rich-text-display">${renderRichText(resource.text || "")}</div>
      <div class="rich-text-wrapper">
        <div class="rich-toolbar edit-only" role="toolbar" aria-label="Resource formatting">
          <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="bold" aria-label="Bold">
            <strong>B</strong>
          </button>
        </div>
        <div
          class="rich-text-editor edit-field"
          data-model="sidebar.resource.text"
          contenteditable="true"
          data-placeholder="Describe the resource"
        >${renderRichText(resource.text || "")}</div>
      </div>
    </div>
  `;
}

function renderHeroTokens() {
  const container = document.getElementById("sidebar-hero-tokens");
  if (!container) return;

  container.innerHTML = `
    <div class="sidebar__header token-header">
      <span>Hero Tokens</span>
      <div class="token-row">
        ${sheetState.hero.heroTokens
          .map(
            (state, index) => `
              <span class="token-button-wrap">
                <button class="token-dot ${state ? "is-spent" : "is-ready"}" data-token-index="${index}" aria-label="Toggle hero token ${
              index + 1
            }"></button>
              </span>
            `
          )
          .join("")}
      </div>
    </div>
  `;
}

function clearHeroTokenConfirmations() {
  document.querySelectorAll(".token-confirmation").forEach((el) => el.remove());
}

function showHeroTokenConfirmation(btn, index) {
  clearHeroTokenConfirmations();
  const wrapper = btn.closest(".token-button-wrap");
  if (!wrapper) return;

  const confirm = document.createElement("div");
  confirm.className = "token-confirmation";
  confirm.innerHTML = `
    <div class="token-confirmation__text">Does everyone agree to use a hero token?</div>
    <div class="token-confirmation__actions">
      <button class="text-btn" data-confirm-hero-token>Yes</button>
      <button class="text-btn" data-cancel-hero-token>Cancel</button>
    </div>
  `;
  wrapper.appendChild(confirm);

  confirm.querySelector("[data-cancel-hero-token]")?.addEventListener("click", () => {
    confirm.remove();
  });

  confirm.querySelector("[data-confirm-hero-token]")?.addEventListener("click", async () => {
    confirm.remove();
    await toggleHeroToken(index);
  });
}

async function toggleHeroToken(index) {
  const current = sheetState.hero.heroTokens[index];
  const nextState = !current;
  try {
    const payload = new URLSearchParams();
    payload.append("action", "sync-hero-tokens");
    if (activeCharacter) {
      payload.append("character", activeCharacter);
    }
    payload.append("tokenIndex", String(index));
    payload.append("tokenState", nextState ? "1" : "0");

    const response = await fetch("handler.php", {
      method: "POST",
      body: payload,
      credentials: "same-origin",
    });
    const result = await response.json();
    if (!result || result.error) {
      throw new Error(result?.error || "Failed to sync hero token");
    }
    applyHeroTokenSync(result.heroTokens);
    const channel = getHeroTokenSyncChannel();
    if (channel) {
      channel.postMessage({ type: "hero-token-sync", heroTokens: result.heroTokens });
    }
  } catch (error) {
    console.warn("Failed to toggle hero token", error);
  }
}

function bindResourceControls() {
  document.querySelectorAll("[data-resource-delta]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const delta = Number(btn.dataset.resourceDelta) || 0;
      setResourceValue(getResourceValue() + delta);
    });
  });

  const inlineInput = document.querySelector("[data-resource-value-input]");
  if (inlineInput) {
    const commitValue = () => setResourceValue(inlineInput.value);

    inlineInput.addEventListener("focus", () => {
      inlineInput.select();
    });

    inlineInput.addEventListener("blur", commitValue);

    inlineInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitValue();
        inlineInput.blur();
      }
      if (event.key === "Escape") {
        inlineInput.value = formatResourceValue();
        inlineInput.blur();
      }
    });
  }

  document.querySelectorAll("[data-auto-dice-roll]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const result = rollAutoDice();
      if (result === null) return;
      const current = getResourceValue();
      setResourceValue(current + result.amount);
      window.alert(`${sheetState.hero.resource?.title || "Resource"} ${result.label}: +${result.amount} (${current} -> ${getResourceValue()}).`);
    });
  });

  // The "Allow negative (Talent)" checkbox is not an `.edit-field` (that class
  // would stretch it to 100% width and style it like a text box), so the global
  // autosave handler never fires for it. Without this binding the toggle is
  // never written to state or saved, and the next hero-pane re-render (sheet
  // sync poll / broadcast) rebuilds the checkbox from the stored `false`,
  // making it visually snap back to unchecked a moment after clicking.
  const allowNegativeToggle = document.querySelector('[data-model="hero.resource.allowNegative"]');
  if (allowNegativeToggle) {
    allowNegativeToggle.addEventListener("change", () => {
      setByPath("hero.resource.allowNegative", Boolean(allowNegativeToggle.checked));
      queueAutoSave();
    });
  }

  const edgeDiscountToggle = document.querySelector(
    '[data-model="hero.resource.discountOnPowerRollEdge"]'
  );
  if (edgeDiscountToggle) {
    edgeDiscountToggle.addEventListener("change", () => {
      setByPath(
        "hero.resource.discountOnPowerRollEdge",
        Boolean(edgeDiscountToggle.checked)
      );
      queueAutoSave();
    });
  }

  document.querySelectorAll("[data-resource-automation]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openResourceAutomationEditor();
    });
  });
}

function closeResourceAutomationEditor() {
  document.getElementById("resource-automation-modal")?.remove();
}

function openResourceAutomationEditor() {
  closeResourceAutomationEditor();
  const modal = document.createElement("div");
  modal.id = "resource-automation-modal";
  modal.classList.add("modal-overlay");
  const currentJson = formatResourceAutomationJson(sheetState.hero.resource?.automation);
  modal.innerHTML = `
    <div class="modal resource-automation-modal" role="dialog" aria-modal="true">
      <header class="modal__header">
        <h2 class="modal__title">Heroic Resource Automation</h2>
        <button class="icon-btn" type="button" data-close-resource-automation aria-label="Close resource automation editor">✕</button>
      </header>
      <div class="modal__body">
        <textarea
          class="resource-automation-textarea"
          rows="18"
          spellcheck="false"
          data-resource-automation-json
        >${escapeHtml(currentJson)}</textarea>
        <div class="resource-automation-error" data-resource-automation-error hidden></div>
        <div class="resource-automation-actions">
          <button class="text-btn" type="button" data-clear-resource-automation>Clear</button>
          <button class="text-btn" type="button" data-save-resource-automation>Save Automation</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const close = () => closeResourceAutomationEditor();
  modal.addEventListener("click", (event) => {
    if (event.target === modal) close();
  });
  modal.querySelectorAll("[data-close-resource-automation]").forEach((button) => {
    button.addEventListener("click", close);
  });
  modal.querySelector("[data-clear-resource-automation]")?.addEventListener("click", async () => {
    sheetState.hero.resource.automation = null;
    close();
    renderHeroPane();
    bindResourceControls();
    await saveSheet();
  });
  modal.querySelector("[data-save-resource-automation]")?.addEventListener("click", async () => {
    const textarea = modal.querySelector("[data-resource-automation-json]");
    const errorBox = modal.querySelector("[data-resource-automation-error]");
    const raw = textarea?.value?.trim() || "";
    let parsed = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        if (errorBox) {
          errorBox.hidden = false;
          errorBox.textContent = `Invalid JSON: ${error.message}`;
        }
        return;
      }
    }
    const rules = Array.isArray(parsed?.rules) ? parsed.rules : [];
    sheetState.hero.resource.automation = rules.length ? parsed : null;
    close();
    renderHeroPane();
    bindResourceControls();
    await saveSheet();
  });
  modal.querySelector("[data-resource-automation-json]")?.focus();
}

function renderBars() {
  const container = document.getElementById("sidebar-bars");
  const vitals = normalizeVitals(sheetState.hero.vitals);
  sheetState.hero.vitals = vitals;
  const staminaMax = Number(vitals.staminaMax) || 0;
  const recoveriesMax = Number(vitals.recoveriesMax) || 0;
  const currentStamina = Number.isFinite(Number(vitals.currentStamina)) ? Number(vitals.currentStamina) : 0;
  const currentRecoveries = Number(vitals.currentRecoveries) || 0;
  const recoveryValue = vitals.recoveryValue || "";
  const staminaHistory = Array.isArray(vitals.staminaHistory) ? vitals.staminaHistory : [];
  const staminaMaxDisplay = vitals.staminaMax === "" ? "—" : staminaMax;
  const recoveriesMaxDisplay = vitals.recoveriesMax === "" ? "—" : recoveriesMax;
  const currentStaminaDisplay = vitals.currentStamina === "" ? 0 : currentStamina;
  const currentRecoveriesDisplay = vitals.currentRecoveries === "" ? 0 : currentRecoveries;

  // Positive stamina fills left-to-right; negative fills right-to-left
  const isNegativeStamina = currentStamina < 0;
  const staminaWidth = staminaMax > 0
    ? Math.min(100, (Math.abs(currentStamina) / staminaMax) * 100)
    : 0;
  const recoveryWidth =
    recoveriesMax > 0
      ? Math.max(0, Math.min(100, (currentRecoveries / recoveriesMax) * 100))
      : 0;
  const staminaOverflow = Math.max(0, currentStamina - staminaMax);
  const staminaOverflowWidth =
    staminaMax > 0
      ? Math.max(0, Math.min(100, (staminaOverflow / staminaMax) * 100))
      : staminaOverflow > 0
        ? 100
        : 0;
  const shouldFlashTemp = staminaOverflow > 0 && isTempStaminaFlashing();
  const staminaHistoryDisplay = staminaHistory.slice(-4).join(" -> ");

  container.innerHTML = `
    <div class="sidebar__header">Vitals</div>
    <div class="sidebar__content bars">
      <div class="meter meter--stamina">
        <div class="meter__label-row">
          <span class="tracker-label tracker-label--stamina tracker-label--prominent">Stamina</span>
          ${shouldFlashTemp
            ? `<span class="tracker-label tracker-label--temp tracker-label--prominent" data-flash-id="${tempStaminaFlashId}">TEMP STAMINA</span>`
            : ""}
        </div>
        <div class="meter__track${isNegativeStamina ? ' meter__track--negative' : ''}">
          <div class="meter__fill meter__fill--stamina${isNegativeStamina ? ' meter__fill--negative' : ''}" style="width:${staminaWidth}%;"></div>
          ${staminaOverflowWidth > 0
            ? `<div class="meter__overflow" style="width:${staminaOverflowWidth}%;"></div>`
            : ""}
        </div>
        ${staminaHistoryDisplay
          ? `<div class="meter__history">${staminaHistoryDisplay}</div>`
          : ""}
        <div class="meter__row">
          <div class="meter__value display-value">${currentStaminaDisplay} / ${staminaMaxDisplay}</div>
          <div class="tracker-input-wrapper">
            <input class="edit-field tracker-input" data-live-edit="true" type="text" data-model="hero.vitals.currentStamina" value="${vitals.currentStamina}" />
          </div>
        </div>
      </div>
      <div class="meter meter--recovery">
        <div class="meter__label-row">
          <span class="tracker-label tracker-label--recovery tracker-label--prominent">Recoveries</span>
        </div>
        <div class="meter__track">
          <div class="meter__fill meter__fill--recovery" style="width:${recoveryWidth}%;"></div>
        </div>
        <div class="meter__row">
          <div class="meter__value display-value">${currentRecoveriesDisplay} / ${recoveriesMaxDisplay}</div>
          <div class="tracker-input-wrapper">
            <input class="edit-field tracker-input" data-live-edit="true" type="text" data-model="hero.vitals.currentRecoveries" value="${vitals.currentRecoveries}" />
          </div>
          <button class="recovery-value-inline recovery-value-btn${currentRecoveries <= 0 ? ' recovery-value-btn--disabled' : ''}" type="button" data-use-recovery ${currentRecoveries <= 0 ? 'disabled' : ''}>
            <span class="recovery-value-label">Use Recovery</span>
            <span class="recovery-value-number">${computeRecoveryValue(vitals)}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('.tracker-input').forEach((input) => {
    const path = input.getAttribute("data-model");
    if (!path) return;

    const apply = () => {
      applyTrackerChange(path, input.value);
      const latestValue = getValue(path);
      input.value = latestValue === null || latestValue === undefined ? "" : latestValue;
    };

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
    });

    input.addEventListener("blur", apply);
  });

  container.querySelectorAll("[data-use-recovery]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const vitals = sheetState.hero.vitals;
      const currentRecoveries = Number(vitals.currentRecoveries) || 0;
      if (currentRecoveries <= 0) return;

      const recoveryVal = Number(computeRecoveryValue(vitals)) || 0;
      if (recoveryVal <= 0) return;
      // Say what it will really do: a Recovery heals as far as the maximum, and at the maximum heals nothing.
      const staminaRoom = (Number(vitals.staminaMax) || 0) > 0 ? Math.max(0, Number(vitals.staminaMax) - (Number(vitals.currentStamina) || 0)) : recoveryVal;
      const willHeal = Math.min(recoveryVal, staminaRoom);
      if (!window.confirm(willHeal > 0 ? `Spend 1 recovery to heal ${willHeal} Stamina?` : "Stamina is already at its maximum. Spend 1 recovery anyway?")) {
        return;
      }

      // The server works it out from the record it holds: one Recovery fewer, Stamina up by the recovery value
      // as far as the maximum. This page used to work it out from its own copy, so one that was behind wrote old
      // Stamina back, Stamina above the maximum was lowered to it, and a sheet with no maximum was set to none.
      await saveSheet();
      pendingSheetWrites++;
      sheetWriteEpoch++;
      let used = null;
      try { used = await askSheetServer("sync-vitals", { useRecovery: 1 }); }
      finally { pendingSheetWrites--; sheetWriteEpoch++; }
      if (!used) return;
      for (const held of [sheetState, sheetBaseline]) {
        held.hero.vitals = { ...held.hero.vitals, currentStamina: used.currentStamina, currentRecoveries: used.currentRecoveries };
      }
      if (!used.spent && used.reason) showSheetNotice(used.reason);
      updateStaminaHistory(Number(used.currentStamina) || 0);
      renderBars();
      broadcastSheetSync("sheet");
      broadcastStaminaToVtt();
    });
  });
}

function closeSkillPickerModal() {
  const modal = document.getElementById(SKILL_MODAL_ID);
  if (modal) {
    modal.remove();
  }
}

function openSkillPickerModal(availableSkills) {
  closeSkillPickerModal();
  const modal = document.createElement("div");
  modal.id = SKILL_MODAL_ID;
  modal.classList.add("modal-overlay");

  const modalBody = availableSkills.length
    ? Object.entries(SORTED_SKILL_GROUPS)
        .map(([group, skillsInGroup]) => {
          const options = skillsInGroup
            .filter((skill) => availableSkills.includes(skill))
            .map((skill) => `<button type="button" class="skill-picker__option" data-pick-skill="${skill}">${skill}</button>`)
            .join("");

          if (!options) return "";

          return `
            <section class="skill-picker__group">
              <div class="skill-picker__title">${group}</div>
              <div class="skill-picker__grid">${options}</div>
            </section>
          `;
        })
        .join("")
    : `<p class="placeholder">All skills are already selected.</p>`;

  modal.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true">
      <header class="modal__header">
        <h2 class="modal__title">Select a Skill</h2>
        <button class="icon-btn" type="button" data-close-skill-modal aria-label="Close skill picker">✕</button>
      </header>
      <div class="modal__body">${modalBody}</div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.addEventListener("click", (event) => {
    if (event.target === modal) {
      closeSkillPickerModal();
    }
  });

  modal.querySelectorAll("[data-close-skill-modal]").forEach((btn) => {
    btn.addEventListener("click", closeSkillPickerModal);
  });

  modal.querySelectorAll("[data-pick-skill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const skill = btn.getAttribute("data-pick-skill");
      if (!skill) return;
      sheetState.sidebar.skills[skill] = { level: "Trained", bonus: "" };
      closeSkillPickerModal();
      renderSkills();
      queueAutoSave();
    });
  });
}

function renderSkills() {
  const container = document.getElementById("sidebar-skills");
  if (!container) return;

  const skills = normalizeSkillsState(sheetState.sidebar.skills);
  sheetState.sidebar.skills = skills;
  const skillEntries = Object.entries(skills);
  const isEditMode = document.body.classList.contains("edit-mode");

  if (!isEditMode) {
    closeSkillPickerModal();
  }

  const displayList =
    !isEditMode && skillEntries.length
      ? `
          <ul class="skill-display-list">
            ${skillEntries
              .map(
                ([skill, data]) => `
                  <li class="skill-display" data-skill-row="${skill}">
                    <div class="skill-display__name">${skill}</div>
                    <div class="skill-display__meta">${getSkillGroup(skill)} • ${formatBonusValue(data.bonus)}</div>
                  </li>
                `
              )
              .join("")}
          </ul>
        `
      : "";

  const editorList = isEditMode && skillEntries.length
    ? `
        <div class="skill-edit-list">
          ${skillEntries
            .map(
              ([skill, data]) => `
                <div class="skill-edit-row" data-skill-row="${skill}">
                  <div class="skill-edit-row__label">
                    <div>
                      <div class="skill-edit-row__name">${skill}</div>
                      <div class="skill-edit-row__group">${getSkillGroup(skill)}</div>
                    </div>
                    <button class="text-btn text-btn--danger" type="button" data-remove-skill="${skill}">Remove</button>
                  </div>
                  <label class="input-stack">
                    <span>Bonus</span>
                    <input class="edit-field" type="text" data-skill-bonus="${skill}" value="${
                      data.bonus || ""
                    }" placeholder="+0" />
                  </label>
                </div>
              `
            )
            .join("")}
        </div>
      `
    : "";

  container.innerHTML = `
    <div class="sidebar__header">Skills <span class="chat-dot-wrap"><button class="chat-dot chat-dot--section" type="button" aria-label="Post skills to chat" data-chat-type="skills"></button></span></div>
    <div class="sidebar__content skills-panel">
      ${isEditMode ? editorList : displayList}
      ${isEditMode ? '<button class="text-btn" type="button" id="open-skill-picker">+ Add New Skill</button>' : ""}
    </div>
  `;

  if (isEditMode) {
    container.querySelectorAll("[data-remove-skill]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const skill = btn.getAttribute("data-remove-skill");
        if (!skill) return;
        delete sheetState.sidebar.skills[skill];
        renderSkills();
        queueAutoSave();
      });
    });

    const addBtn = container.querySelector("#open-skill-picker");
    const availableSkills = ALL_SKILLS.filter((skill) => !skills[skill]);
    if (addBtn) {
      addBtn.addEventListener("click", () => openSkillPickerModal(availableSkills));
    }
  }
  bindChatDots();
}

function renderFeatures() {
  const container = document.getElementById("features-pane");
  if (!container) return;

  if (sheetState.features.length === 0) {
    container.innerHTML = `
      <div class="placeholder">No features yet. Flip to edit mode and add your first feature.</div>
      <button class="text-btn edit-only" id="add-feature">+ Add Feature</button>
    `;
    bindFeatureAdd();
    return;
  }

  container.innerHTML = `
    <div class="card-grid">
      ${sheetState.features
        .map(
          (feature, index) => {
            const automationConfigured = hasAbilityAutomation(feature.automation);
            const automationLabel = automationConfigured ? "Edit Automation" : "Automate";
            return `
            <article class="feature-card ${feature.isWide ? "feature-card--wide" : ""}" data-feature-id="${feature.id}">
              <header class="card-head">
                <div class="feature-head__main">
                  <div class="display-value feature-title">${feature.title || "Untitled Feature"}</div>
                  <input class="edit-field" type="text" data-field="title" value="${feature.title || ""}" placeholder="Feature name" />
                </div>
                <div class="feature-controls">
                  <span class="chat-dot-wrap"><button class="chat-dot" type="button" aria-label="Post to chat" data-chat-type="feature" data-chat-id="${feature.id}"></button></span>
                  <button
                    class="text-btn edit-only automation-action-btn ${automationConfigured ? "automation-action-btn--configured" : ""}"
                    type="button"
                    data-automate-feature="${feature.id}"
                  ><span class="automation-action-btn__status" aria-hidden="true"></span>${automationLabel}</button>
                  ${automationConfigured ? `<button class="text-btn edit-only" type="button" data-inspect-feature="${feature.id}" title="Inspect saved automation JSON">Inspect</button>` : ""}
                  <button
                    class="icon-btn edit-only"
                    data-move-feature="up"
                    data-feature-id="${feature.id}"
                    aria-label="Move feature up"
                    ${index === 0 ? "disabled" : ""}
                  >▲</button>
                  <button
                    class="icon-btn edit-only"
                    data-move-feature="down"
                    data-feature-id="${feature.id}"
                    aria-label="Move feature down"
                    ${index === sheetState.features.length - 1 ? "disabled" : ""}
                  >▼</button>
                  <button
                    class="icon-btn edit-only"
                    data-toggle-feature-width
                    data-feature-id="${feature.id}"
                    aria-label="Toggle feature width"
                    aria-pressed="${feature.isWide ? "true" : "false"}"
                  >2×</button>
                  <button class="icon-btn edit-only" data-remove-feature="${feature.id}" aria-label="Remove feature">✕</button>
                </div>
              </header>
              <div class="chip-row display-value">
                ${(feature.tags || []).map((tag) => `<span class="chip">${tag}</span>`).join("")}
              </div>
              <input class="edit-field" type="text" data-field="tags" value="${(feature.tags || []).join(", ")}" placeholder="Tags" />
              <div class="use-when-row">
                <span class="use-when-label display-value">Use when:</span>
                <span class="use-when-value display-value">${feature.useWhen || "-"}</span>
                <input class="edit-field use-when-input" type="text" data-field="useWhen" value="${feature.useWhen || ""}" placeholder="When to use this ability..." />
              </div>
              <div class="feature-body display-value rich-text-display">${renderRichText(feature.text || "")}</div>
              <div class="rich-text-wrapper">
                <div class="rich-toolbar edit-only" role="toolbar" aria-label="Feature formatting">
                  <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="bold" aria-label="Bold">
                    <strong>B</strong>
                  </button>
                  <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="underline" aria-label="Underline">
                    <span class="rich-toolbar__underline">U</span>
                  </button>
                </div>
                <div
                  class="rich-text-editor edit-field"
                  data-field="text"
                  contenteditable="true"
                  data-placeholder="Describe the feature"
                >${renderRichText(feature.text || "")}</div>
              </div>
            </article>
          `;
          }
        )
        .join("")}
    </div>
    <button class="text-btn edit-only" id="add-feature">+ Add Feature</button>
  `;

  bindFeatureAdd();
  bindFeatureRemovals();
  bindFeatureMoves();
  bindFeatureWidthToggles();
  bindFeatureAutomationButtons();
  bindFeatureInspectorButtons();
  bindRichTextToolbars();
  bindChatDots();
}

function actionDefaults(type) {
  const labelMap = {
    mains: "Main Action",
    maneuvers: "Maneuver",
    triggers: "Triggered Action",
    freeStrikes: "Free Strike",
  };
  const defaults = {
    id: createId("action"),
    name: "",
    actionLabel: labelMap[type] || "Action",
    tags: [],
    range: "",
    target: "",
    cost: "",
    description: "",
    useWhen: "",
    tests: [],
  };
  if (type === "triggers") {
    defaults.trigger = "";
  }
  return defaults;
}

function formatRoll(rollMod) {
  if (rollMod === "" || rollMod === null || rollMod === undefined) return "2d10+__";
  const mod = rollMod.toString();
  const needsPlus = !mod.startsWith("-");
  return `2d10${needsPlus ? "+" : ""}${mod}`;
}

function formatMultiline(text) {
  if (!text) return "";
  return String(text)
    .split("\n")
    .map((line) => line.trim())
    .filter((line, index, arr) => line !== "" || index < arr.length - 1)
    .map((line) => line || "\u00a0")
    .join("<br>");
}

function normalizeRichText(value) {
  if (!value) return "";
  const text = String(value);
  if (/<[a-z][\s\S]*>/i.test(text)) {
    return text;
  }
  return formatMultiline(text);
}

function sanitizeRichText(html) {
  if (!html) return "";
  const allowedTags = new Set(["B", "STRONG", "U", "BR", "P", "DIV", "UL", "OL", "LI", "EM", "SPAN"]);
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;

  const sanitizeNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return document.createTextNode("");
    }
    const tagName = node.tagName.toUpperCase();
    if (!allowedTags.has(tagName)) {
      const fragment = document.createDocumentFragment();
      Array.from(node.childNodes).forEach((child) => {
        fragment.appendChild(sanitizeNode(child));
      });
      return fragment;
    }
    const clean = document.createElement(tagName.toLowerCase());
    Array.from(node.childNodes).forEach((child) => {
      clean.appendChild(sanitizeNode(child));
    });
    return clean;
  };

  const fragment = document.createDocumentFragment();
  Array.from(root.childNodes).forEach((child) => {
    fragment.appendChild(sanitizeNode(child));
  });
  const container = document.createElement("div");
  container.appendChild(fragment);
  return container.innerHTML;
}

function renderRichText(value) {
  return sanitizeRichText(normalizeRichText(value));
}

function renderTierDisplay(tier) {
  const parts = [];
  if (tier.damage || tier.damageType) {
    const damageText = [tier.damage || "-", tier.damageType || ""].filter(Boolean).join(" ");
    parts.push(`<div class="tier-line"><strong>Damage:</strong> ${damageText}</div>`);
  }
  if (tier.notes) {
    parts.push(`<div class="tier-line tier-line--muted">${tier.notes}</div>`);
  }
  if (tier.attributeCheck?.enabled) {
    const attribute = tier.attributeCheck.attribute || "Attribute";
    const threshold = tier.attributeCheck.threshold || "-";
    const effect = tier.attributeCheck.effect || "";
    parts.push(`<div class="tier-line"><strong>${attribute} \u2264 ${threshold}:</strong> ${effect}</div>`);
  }
  return parts.join("") || '<div class="tier-line tier-line--muted">No details set.</div>';
}

function renderTierSection(label, tier, key) {
  const attribute = tier.attributeCheck || {};
  return `
    <div class="test-tier" data-tier="${key}">
      <div class="test-tier__label">${label}</div>
      <div class="test-tier__body">
        <div class="display-value">${renderTierDisplay(tier)}</div>
        <div class="test-tier__inputs edit-field">
          <div class="tier-grid">
            <label class="tier-grid__cell">
              <span>Damage</span>
              <input type="text" class="edit-field" data-tier-field="damage" value="${tier.damage || ""}" />
            </label>
            <label class="tier-grid__cell">
              <span>Damage Type</span>
              <input type="text" class="edit-field" data-tier-field="damageType" value="${tier.damageType || ""}" />
            </label>
            <label class="tier-grid__cell tier-grid__cell--wide">
              <span>Other Info</span>
              <input type="text" class="edit-field" data-tier-field="notes" value="${tier.notes || ""}" />
            </label>
          </div>
          <div class="attribute-check ${attribute.enabled ? "is-active" : ""}">
            <div class="attribute-check__header">
              <label class="attribute-check__toggle">
                <input type="checkbox" class="edit-field" data-tier-field="attr-enabled" ${attribute.enabled ? "checked" : ""} />
                <span>Attribute Check</span>
              </label>
            </div>
            <div class="attribute-check__fields ${attribute.enabled ? "" : "is-hidden"}">
              <select class="edit-field" data-tier-field="attribute">
                <option value="">Select attribute</option>
                ${ATTRIBUTES.map(
                  (attr) => `<option value="${attr}" ${attribute.attribute === attr ? "selected" : ""}>${attr}</option>`
                ).join("")}
              </select>
              <span class="attribute-check__symbol">\u2264</span>
              <input type="number" class="edit-field" data-tier-field="threshold" value="${attribute.threshold || ""}" />
              <input type="text" class="edit-field" data-tier-field="attr-effect" value="${attribute.effect || ""}" placeholder="Effect" />
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderTest(test) {
  const isEditMode = document.body.classList.contains("edit-mode");
  const showBeforeEffect = isEditMode || Boolean(test.beforeEffect);
  const showAfterEffect = isEditMode || Boolean(test.additionalEffect);

  return `
    <div class="test" data-test-id="${test.id}">
      <header class="test__header">
        <div class="display-value action-name">${test.label || "Test"}</div>
        <input class="edit-field" type="hidden" data-test-field="label" value="${test.label || ""}" />
        <button class="icon-btn edit-only" data-remove-test="${test.id}" aria-label="Remove test">✕</button>
      </header>
      ${
        showBeforeEffect
          ? `
              <div class="effect-block test__effects">
                <div class="effect-block__title">Effects</div>
                <p class="display-value">${formatMultiline(test.beforeEffect)}</p>
                <textarea class="edit-field" rows="2" data-test-field="beforeEffect" placeholder="Effects before the test">${
                  test.beforeEffect || ""
                }</textarea>
              </div>
            `
          : ""
      }
      <div class="test__roll">
        <div class="display-value">${formatRoll(test.rollMod)}</div>
        <span class="test__dice edit-only">2d10 +</span>
        <input type="number" class="edit-field" data-test-field="rollMod" value="${test.rollMod}" />
      </div>
      <div class="test__tiers">
        ${TEST_TIERS.map(({ key, label }) => renderTierSection(label, test.tiers?.[key] || defaultTestTier(), key)).join("")}
      </div>
      ${
        showAfterEffect
          ? `
              <div class="effect-block test__effects">
                <div class="effect-block__title">Effects</div>
                <p class="display-value">${formatMultiline(test.additionalEffect)}</p>
                <textarea class="edit-field" rows="2" data-test-field="additionalEffect" placeholder="Additional effects after the test">${
                  test.additionalEffect || ""
                }</textarea>
              </div>
            `
          : ""
      }
    </div>
  `;
}

function getActionCardKey(type, id) {
  return `${type || ""}:${id || ""}`;
}

function isActionCardExpanded(type, id) {
  return expandedActionCards.has(getActionCardKey(type, id));
}

function setActionCardExpanded(type, id, expanded) {
  const key = getActionCardKey(type, id);
  if (expanded) {
    expandedActionCards.add(key);
  } else {
    expandedActionCards.delete(key);
  }
}

function syncExpandedActionState(grid) {
  if (!grid) return;
  grid.querySelectorAll(".action-card").forEach((card) => {
    const type = card.dataset.actionType || "";
    const id = card.dataset.actionId || "";
    setActionCardExpanded(type, id, !card.classList.contains("action-card--collapsed"));
  });
}

function renderActionSection(type, containerId) {
  const actions = sheetState.actions[type] || [];
  const container = document.getElementById(containerId);
  const isEditMode = document.body.classList.contains("edit-mode");
  if (!container) return;

  if (actions.length === 0) {
    container.innerHTML = `
      <div class="placeholder">No ${type} listed. Switch to edit mode to add one.</div>
      <button class="text-btn edit-only" data-add-action="${type}">+ Add ${type.slice(0, 1).toUpperCase() + type.slice(1)}</button>
    `;
    bindActionAdds();
    return;
  }

  container.innerHTML = `
    <div class="card-grid action-grid">
      ${actions
        .map(
          (action, index) => {
            const rangeValue = (action.range || "").trim();
            const targetValue = (action.target || "").trim();
            const triggerValue = (action.trigger || "").trim();
            const costValue = (action.cost || "").trim();
            const metaFields = [
              {
                key: "range",
                label: "Range",
                symbol: "\uD83C\uDFF9",
                value: rangeValue,
                inputValue: action.range || "",
              },
              {
                key: "target",
                label: "Target",
                symbol: "\uD83C\uDFAF",
                value: targetValue,
                inputValue: action.target || "",
              },
              ...(type === "triggers"
                ? [
                    {
                      key: "trigger",
                      label: "Trigger",
                      symbol: "\uD83D\uDD2B",
                      value: triggerValue,
                      inputValue: action.trigger || "",
                    },
                  ]
                : []),
              {
                key: "cost",
                label: "Cost",
                symbol: "\u2728",
                value: costValue,
                inputValue: action.cost || "",
              },
            ];

            const metaMarkup = metaFields
              .filter((field) => isEditMode || field.value)
              .map(
                (field) => `
                <div class="meta-field">
                  <span class="meta-label">${field.label} ${field.symbol}</span>
                  <span class="display-value">${field.value || "-"}</span>
                  <input class="edit-field" type="text" data-field="${field.key}" value="${field.inputValue}" />
                </div>
              `
              )
              .join("");

            const useWhenValue = (action.useWhen || "").trim();
            const automationConfigured = hasAbilityAutomation(action.automation);
            const automationLabel = automationConfigured ? "Edit Automation" : "Automate";
            const collapsedClass = isActionCardExpanded(type, action.id) ? "" : " action-card--collapsed";
            return `
            <article class="action-card${collapsedClass}" data-action-id="${action.id}" data-action-type="${type}">
              <header class="card-head">
                <div class="card-head__left">
                  <div class="display-value action-name" data-action-toggle>${action.name || "New Action"}${costValue ? `<span class="cost-badge">\u2728 ${costValue}</span>` : ""}</div>
                  <input class="edit-field" type="text" data-field="name" value="${action.name || ""}" />
                  <div class="use-when-row">
                    <span class="use-when-label display-value">Use when:</span>
                    <span class="use-when-value display-value">${useWhenValue || "-"}</span>
                    <input class="edit-field use-when-input" type="text" data-field="useWhen" value="${action.useWhen || ""}" placeholder="When to use this ability..." />
                  </div>
                  <div class="chip-row display-value action-collapsible">
                    <span class="chip chip--tone">${action.actionLabel || "Action"}</span>
                    ${(action.tags || []).map((tag) => `<span class="chip">${tag}</span>`).join("")}
                  </div>
                  <input class="edit-field" type="text" data-field="actionLabel" value="${action.actionLabel || ""}" placeholder="Action label" />
                  <input class="edit-field" type="text" data-field="tags" value="${(action.tags || []).join(", ")}" placeholder="Tags" />
                </div>
                <div class="card-head__actions">
                  <span class="chat-dot-wrap"><button class="chat-dot" type="button" aria-label="Post to chat" data-chat-type="action" data-chat-id="${action.id}" data-chat-action-type="${type}"></button></span>
                  ${
                    isEditMode
                      ? `<button
                          class="text-btn edit-only automation-action-btn ${automationConfigured ? "automation-action-btn--configured" : ""}"
                          type="button"
                          data-automate-action="${action.id}"
                          data-action-type="${type}"
                        ><span class="automation-action-btn__status" aria-hidden="true"></span>${automationLabel}</button>
                         ${automationConfigured ? `<button class="text-btn edit-only" type="button" data-inspect-action="${action.id}" data-action-type="${type}" title="Inspect saved automation JSON">Inspect</button>` : ""}`
                      : ""
                  }
                  <button
                    class="icon-btn edit-only"
                    data-move-action="up"
                    data-action-id="${action.id}"
                    data-action-type="${type}"
                    aria-label="Move action up"
                    ${index === 0 ? "disabled" : ""}
                  >▲</button>
                  <button
                    class="icon-btn edit-only"
                    data-move-action="down"
                    data-action-id="${action.id}"
                    data-action-type="${type}"
                    aria-label="Move action down"
                    ${index === actions.length - 1 ? "disabled" : ""}
                  >▼</button>
                  <button class="icon-btn edit-only" data-remove-action="${action.id}" aria-label="Remove action">✕</button>
                </div>
              </header>
              <div class="action-label display-value action-collapsible">${action.actionLabel || "Action"}</div>
              <div class="action-meta action-collapsible">
                ${metaMarkup}
              </div>
              <div class="test-list action-collapsible">
                ${
                  (action.tests || []).length
                    ? (action.tests || []).map((test) => renderTest(test)).join("")
                    : isEditMode
                      ? '<div class="placeholder">No tests yet. Switch to edit mode to add one.</div>'
                      : ""
                }
              </div>
              ${
                (action.tests || []).length || !isEditMode
                  ? ""
                  : `<button class="text-btn edit-only action-collapsible" data-add-test="${action.id}">+ Add Test</button>`
              }
              <div class="action-notes action-collapsible">
                <div class="display-value rich-text-display">${renderRichText(action.description || "")}</div>
                <div class="rich-text-wrapper">
                  <div class="rich-toolbar edit-only" role="toolbar" aria-label="Action notes formatting">
                    <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="bold" aria-label="Bold">
                      <strong>B</strong>
                    </button>
                    <button class="icon-btn rich-toolbar__btn" type="button" data-rich-command="underline" aria-label="Underline">
                      <span class="rich-toolbar__underline">U</span>
                    </button>
                  </div>
                  <div
                    class="rich-text-editor edit-field"
                    data-field="description"
                    contenteditable="true"
                    data-placeholder="Additional notes"
                  >${renderRichText(action.description || "")}</div>
                </div>
              </div>
            </article>
          `;
          }
        )
        .join("")}
    </div>
    <button class="text-btn edit-only" data-add-action="${type}">+ Add ${type.slice(0, 1).toUpperCase() + type.slice(1)}</button>
  `;

  bindActionAdds();
  bindActionRemovals();
  bindActionMoves();
  bindActionToggles();
  bindAutomationButtons();
  bindInspectorButtons();
  bindTestAdds();
  bindTestRemovals();
  bindAttributeToggles();
  bindRichTextToolbars();
  bindChatDots();
  repairGeneratedFormFields(container);
}

function renderSidebarLists() {
  renderCommonThings();
  const weakContainer = document.getElementById("sidebar-weaknesses");
  if (weakContainer) {
    const vulnerabilities = sheetState.sidebar.lists.vulnerability || [];
    const immunities = sheetState.sidebar.lists.immunity || [];
    weakContainer.innerHTML = `
      <div class="sidebar__header">Vulnerability &amp; Immunity <span class="chat-dot-wrap"><button class="chat-dot chat-dot--section" type="button" aria-label="Post vulnerabilities and immunities to chat" data-chat-type="vuln-immunity"></button></span></div>
      <div class="sidebar__content">
        <div class="sub-section">
          <div class="sub-section__title">Vulnerability</div>
          <ul class="display-list">${vulnerabilities
            .map((item) => `<li>${item}</li>`)
            .join("") || '<li class="muted">List vulnerabilities here.</li>'}</ul>
          <textarea class="edit-field" rows="3" data-list="vulnerability" placeholder="List vulnerabilities">${vulnerabilities.join(
            "\n"
          )}</textarea>
        </div>
        <div class="sub-section">
          <div class="sub-section__title">Immunity</div>
          <ul class="display-list">${immunities
            .map((item) => `<li>${item}</li>`)
            .join("") || '<li class="muted">List immunities here.</li>'}</ul>
          <textarea class="edit-field" rows="3" data-list="immunity" placeholder="List immunities">${immunities.join(
            "\n"
          )}</textarea>
        </div>
      </div>
    `;
    bindChatDots();
  }

  renderListSection("sidebar-languages", "Languages", "languages", "Languages known.");
}

function renderAll() {
  renderHeroPane();
  renderBars();
  renderSidebarResource();
  renderHeroTokens();
  renderSidebarLists();
  renderSkills();
  renderFeatures();
  renderActionSection("mains", "mains-pane");
  renderActionSection("maneuvers", "maneuvers-pane");
  renderActionSection("triggers", "triggers-pane");
  renderActionSection("freeStrikes", "free-strikes-pane");
  updateHeading();
  updateResourceDisplays();
  bindTokenButtons();
  bindResourceControls();
  bindRichTextToolbars();
  bindSurgeButtons();
  bindVictoryButtons();
  bindRespiteButton();
  repairGeneratedFormFields(document);
}

function bindTokenButtons() {
  document.querySelectorAll(".token-dot").forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.dataset.tokenIndex);
      const current = Boolean(sheetState.hero.heroTokens[index]);
      if (current) {
        toggleHeroToken(index);
      } else {
        showHeroTokenConfirmation(btn, index);
      }
    });
  });
}

function makeDomId(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getFieldLabel(field) {
  const explicit = field.id
    ? document.querySelector(`label[for="${CSS.escape(field.id)}"]`)
    : null;
  const wrappingLabel = field.closest("label");
  const parentLabel =
    field.parentElement?.querySelector(":scope > label") ||
    field.closest(".input-stack, .meta-field, .card, .detail-item, .sub-section, .tracker-input-wrapper")
      ?.querySelector("label, .meta-label, .detail-item__label, .sub-section__title, .tracker-label");
  return (
    explicit?.textContent ||
    wrappingLabel?.textContent ||
    parentLabel?.textContent ||
    field.getAttribute("placeholder") ||
    field.getAttribute("data-model") ||
    field.getAttribute("data-field") ||
    field.getAttribute("data-list") ||
    field.getAttribute("data-tier-field") ||
    field.getAttribute("data-test-field") ||
    field.getAttribute("data-skill-bonus") ||
    field.getAttribute("data-hireling-field") ||
    field.getAttribute("data-hireling-skill") ||
    field.className ||
    "Field"
  )
    .replace(/\s+/g, " ")
    .trim();
}

function repairGeneratedFormFields(root = document) {
  const fields = Array.from(root.querySelectorAll("input, select, textarea"));
  const usedIds = new Set(
    Array.from(document.querySelectorAll("[id]"))
      .map((el) => el.id)
      .filter(Boolean)
  );

  fields.forEach((field, index) => {
    if (!(field instanceof HTMLElement)) return;
    const type = field.getAttribute("type");
    const isHidden = type === "hidden" || field.hidden;
    const basis =
      field.getAttribute("data-model") ||
      field.getAttribute("data-field") ||
      field.getAttribute("data-list") ||
      field.getAttribute("data-tier-field") ||
      field.getAttribute("data-test-field") ||
      field.getAttribute("data-skill-bonus") ||
      field.getAttribute("data-hireling-field") ||
      field.getAttribute("data-hireling-skill") ||
      field.getAttribute("placeholder") ||
      field.className ||
      field.tagName;
    let id = field.id || `sheet-field-${makeDomId(basis) || "field"}-${index + 1}`;
    if (!field.id) {
      let candidate = id;
      let suffix = 2;
      while (usedIds.has(candidate)) {
        candidate = `${id}-${suffix}`;
        suffix += 1;
      }
      field.id = candidate;
      id = candidate;
      usedIds.add(id);
    }
    if (!field.getAttribute("name")) {
      field.setAttribute("name", makeDomId(basis) || id);
    }
    if (!isHidden && !field.getAttribute("aria-label")) {
      field.setAttribute("aria-label", getFieldLabel(field));
    }
  });

  root.querySelectorAll("label:not([for])").forEach((label) => {
    if (label.querySelector("input, select, textarea")) return;
    const parentField = label.parentElement?.querySelector("input[id], select[id], textarea[id]");
    const nextField = label.nextElementSibling?.matches?.("input[id], select[id], textarea[id]")
      ? label.nextElementSibling
      : null;
    const field = parentField || nextField;
    if (field?.id) {
      label.setAttribute("for", field.id);
    }
  });
}

function bindSurgeButtons() {
  document.querySelectorAll("[data-surge-delta]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const delta = Number(btn.dataset.surgeDelta) || 0;
      const current = Math.max(0, Number(sheetState.hero.surges) || 0);
      sheetState.hero.surges = Math.max(0, current + delta);
      sheetState.hero.surgesUsed = 0;
      renderHeroPane();
      bindSurgeButtons();
      bindVictoryButtons();
      bindRespiteButton();
      saveSheet();
    });
  });
}

function bindVictoryButtons() {
  document.querySelectorAll("[data-add-victory]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const current = Number(sheetState.hero.victories) || 0;
      sheetState.hero.victories = current + 1;
      renderHeroPane();
      bindSurgeButtons();
      bindVictoryButtons();
      bindRespiteButton();
      saveSheet();
    });
  });
}

function clearRespiteConfirmations() {
  document.querySelectorAll(".respite-confirmation").forEach((el) => el.remove());
}

function bindRespiteButton() {
  document.querySelectorAll("[data-respite]").forEach((btn) => {
    btn.addEventListener("click", () => {
      clearRespiteConfirmations();
      const wrapper = btn.closest(".xp-display-row") || btn.parentElement;
      if (!wrapper) return;
      wrapper.style.position = "relative";

      const confirm = document.createElement("div");
      confirm.className = "respite-confirmation";
      confirm.innerHTML = `
        <div class="respite-confirmation__text">Take a respite? Victories will convert to XP, recoveries will be restored, and Stamina will return to full.</div>
        <div class="respite-confirmation__actions">
          <button class="text-btn" data-confirm-respite>Yes</button>
          <button class="text-btn" data-cancel-respite>Cancel</button>
        </div>
      `;
      wrapper.appendChild(confirm);

      confirm.querySelector("[data-cancel-respite]")?.addEventListener("click", () => {
        confirm.remove();
      });

      confirm.querySelector("[data-confirm-respite]")?.addEventListener("click", async () => {
        confirm.remove();

        // The server works the respite out from the record it holds: Victories to XP, Recoveries and Stamina to
        // their maximums. This page used to work it out from its own copy and save the whole sheet with it, so a
        // page that was behind wrote old values back, and one with a blank Recoveries maximum set Recoveries to
        // none. Anything this page has changed and not yet saved goes first.
        await saveSheet();
        pendingSheetWrites++;
        sheetWriteEpoch++;
        let rested = null;
        try { rested = await askSheetServer("respite"); }
        finally { pendingSheetWrites--; sheetWriteEpoch++; }
        if (!rested?.data) return;
        sheetState = mergeWithDefaults(rested.data);
        sheetBaseline = deepClone(sheetState);
        updateStaminaHistory(Number(sheetState.hero.vitals.currentStamina) || 0);
        renderAll();
        if (Array.isArray(rested.notes) && rested.notes.length) showSheetNotice(rested.notes.join(" "));
        broadcastSheetSync("respite");
        broadcastStaminaToVtt();
      });
    });
  });
}

function bindFeatureAdd() {
  const addBtn = document.getElementById("add-feature");
  if (!addBtn) return;
  addBtn.addEventListener("click", () => {
    captureFeatures();
    sheetState.features.push({ id: createId("feature"), title: "", useWhen: "", tags: [], text: "", isWide: false });
    renderFeatures();
    queueAutoSave();
  });
}

function bindFeatureRemovals() {
  document.querySelectorAll("[data-remove-feature]").forEach((btn) => {
    btn.addEventListener("click", () => {
      captureFeatures();
      const id = btn.getAttribute("data-remove-feature");
      sheetState.features = sheetState.features.filter((f) => f.id !== id);
      renderFeatures();
      queueAutoSave();
    });
  });
}

function bindFeatureMoves() {
  document.querySelectorAll("[data-move-feature]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-feature-id");
      const direction = btn.getAttribute("data-move-feature");
      if (!id || !direction) return;
      captureFeatures();
      const index = sheetState.features.findIndex((feature) => feature.id === id);
      if (index === -1) return;
      const swapIndex = direction === "up" ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= sheetState.features.length) return;
      const updated = [...sheetState.features];
      [updated[index], updated[swapIndex]] = [updated[swapIndex], updated[index]];
      sheetState.features = updated;
      renderFeatures();
      queueAutoSave();
    });
  });
}

function bindActionMoves() {
  document.querySelectorAll("[data-move-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-action-id");
      const direction = btn.getAttribute("data-move-action");
      const type = btn.getAttribute("data-action-type");
      if (!id || !direction || !type) return;
      captureActions();
      const list = sheetState.actions[type];
      if (!list) return;
      const index = list.findIndex((a) => a.id === id);
      if (index === -1) return;
      const swapIndex = direction === "up" ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= list.length) return;
      const updated = [...list];
      [updated[index], updated[swapIndex]] = [updated[swapIndex], updated[index]];
      sheetState.actions[type] = updated;
      const containerMap = {
        mains: "mains-pane",
        maneuvers: "maneuvers-pane",
        triggers: "triggers-pane",
        freeStrikes: "free-strikes-pane",
      };
      renderActionSection(type, containerMap[type]);
      queueAutoSave();
    });
  });
}

function bindFeatureWidthToggles() {
  document.querySelectorAll("[data-toggle-feature-width]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-feature-id");
      if (!id) return;
      captureFeatures();
      const feature = sheetState.features.find((item) => item.id === id);
      if (!feature) return;
      feature.isWide = !feature.isWide;
      renderFeatures();
      queueAutoSave();
    });
  });
}

function bindCommonAdds() {
  document.querySelectorAll("[data-add-common]").forEach((btn) => {
    btn.onclick = () => {
      captureCommonThings();
      sheetState.sidebar.lists.common.push(defaultCommonThing());
      renderCommonThings();
      queueAutoSave();
    };
  });
}

function bindCommonRemovals() {
  document.querySelectorAll("[data-remove-common]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-remove-common");
      captureCommonThings();
      sheetState.sidebar.lists.common = (sheetState.sidebar.lists.common || []).filter(
        (thing) => thing.id !== id
      );
      renderCommonThings();
      queueAutoSave();
    };
  });
}

function bindActionAdds() {
  document.querySelectorAll("[data-add-action]").forEach((btn) => {
    btn.onclick = () => {
      const type = btn.getAttribute("data-add-action");
      const list = sheetState.actions[type] || [];
      list.push(actionDefaults(type));
      sheetState.actions[type] = list;
      renderActionSection(type, ACTION_CONTAINER_IDS[type] || `${type}-pane`);
    };
  });
}

function bindActionRemovals() {
  document.querySelectorAll("[data-remove-action]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-remove-action");
      const card = btn.closest(".action-card");
      const type = card?.dataset.actionType;
      if (!type) return;
      sheetState.actions[type] = (sheetState.actions[type] || []).filter((a) => a.id !== id);
      expandedActionCards.delete(getActionCardKey(type, id));
      renderActionSection(type, ACTION_CONTAINER_IDS[type] || `${type}-pane`);
    };
  });
}

function bindActionToggles() {
  document.querySelectorAll("[data-action-toggle]").forEach((toggle) => {
    toggle.onclick = (e) => {
      // Don't toggle if clicking on edit input
      if (e.target.classList.contains("edit-field")) return;

      const card = toggle.closest(".action-card");
      if (!card) return;

      const grid = card.closest(".action-grid");
      if (!grid) return;

      const allCards = Array.from(grid.querySelectorAll(".action-card"));
      const isCurrentlyCollapsed = card.classList.contains("action-card--collapsed");

      if (isCurrentlyCollapsed) {
        // Opening this card - find cards in the same row
        const cardRect = card.getBoundingClientRect();
        const sameRowCards = allCards.filter((c) => {
          const rect = c.getBoundingClientRect();
          // Cards are in same row if their tops are within 10px of each other
          return Math.abs(rect.top - cardRect.top) < 10;
        });

        // Count how many cards are currently expanded
        const expandedCards = allCards.filter((c) => !c.classList.contains("action-card--collapsed"));

        if (expandedCards.length > 0) {
          // At least one card is already open, opening another means open ALL
          allCards.forEach((c) => c.classList.remove("action-card--collapsed"));
        } else {
          // No cards open yet, open this row
          sameRowCards.forEach((c) => c.classList.remove("action-card--collapsed"));
        }
      } else {
        // Closing this card - close ALL cards
        allCards.forEach((c) => c.classList.add("action-card--collapsed"));
      }
      syncExpandedActionState(grid);
    };
  });
}

function bindAutomationButtons() {
  document.querySelectorAll("[data-automate-action]").forEach((btn) => {
    btn.onclick = () => {
      const actionId = btn.getAttribute("data-automate-action");
      const type = btn.getAttribute("data-action-type");
      if (!actionId || !type) return;
      if (!window.AbilityAutomation || typeof window.AbilityAutomation.open !== "function") {
        console.warn("Ability automation builder is not available.");
        return;
      }

      captureActions();
      const action = (sheetState.actions[type] || []).find((item) => item.id === actionId);
      if (!action) return;

      window.AbilityAutomation.open(actionId, type, action.automation, async (automation) => {
        // Re-resolve the action from sheetState. Between open and save, an
        // edit-mode autosave may have run captureActions() and rebuilt the
        // actions array — the original `action` reference may now be an
        // orphan that's no longer in sheetState. Always mutate the current
        // object so the save persists.
        captureActions();
        const freshAction = (sheetState.actions[type] || []).find((item) => item.id === actionId);
        const targetAction = freshAction || action;
        targetAction.automation = normalizeAutomationBlock(automation);
        renderActionSection(type, ACTION_CONTAINER_IDS[type] || `${type}-pane`);
        return await saveSheet();          // true or false: the paste box says which
      });
    };
  });
}

function bindFeatureAutomationButtons() {
  document.querySelectorAll("[data-automate-feature]").forEach((btn) => {
    btn.onclick = () => {
      const featureId = btn.getAttribute("data-automate-feature");
      if (!featureId) return;
      if (!window.AbilityAutomation || typeof window.AbilityAutomation.open !== "function") {
        console.warn("Ability automation paste UI is not available.");
        return;
      }
      const feature = (sheetState.features || []).find((f) => f.id === featureId);
      if (!feature) return;
      window.AbilityAutomation.open(featureId, "feature", feature.automation, async (automation) => {
        // Same orphan-reference defense as the action automation save.
        const freshFeature = (sheetState.features || []).find((f) => f.id === featureId);
        const targetFeature = freshFeature || feature;
        targetFeature.automation = normalizeAutomationBlock(automation);
        renderFeatures();
        return await saveSheet();
      });
    };
  });
}

function bindFeatureInspectorButtons() {
  document.querySelectorAll("[data-inspect-feature]").forEach((btn) => {
    btn.onclick = () => {
      const featureId = btn.getAttribute("data-inspect-feature");
      if (!featureId) return;
      if (!window.AbilityAutomationInspector || typeof window.AbilityAutomationInspector.open !== "function") {
        console.warn("Ability automation inspector is not available.");
        return;
      }
      const feature = (sheetState.features || []).find((f) => f.id === featureId);
      if (!feature) return;
      // Wrap feature as if it were an action for the inspector's display logic.
      const action = {
        id: feature.id,
        name: feature.title || "Feature",
        description: feature.text || "",
        automation: feature.automation,
      };
      window.AbilityAutomationInspector.open({ action, hero: sheetState.hero });
    };
  });
}

function bindInspectorButtons() {
  document.querySelectorAll("[data-inspect-action]").forEach((btn) => {
    btn.onclick = () => {
      const actionId = btn.getAttribute("data-inspect-action");
      const type = btn.getAttribute("data-action-type");
      if (!actionId || !type) return;
      if (!window.AbilityAutomationInspector || typeof window.AbilityAutomationInspector.open !== "function") {
        console.warn("Ability automation inspector is not available.");
        return;
      }
      const action = (sheetState.actions[type] || []).find((item) => item.id === actionId);
      if (!action) return;
      window.AbilityAutomationInspector.open({ action, hero: sheetState.hero });
    };
  });
}

function bindTestAdds() {
  document.querySelectorAll("[data-add-test]").forEach((btn) => {
    btn.onclick = () => {
      const actionId = btn.getAttribute("data-add-test");
      const type = btn.closest(".action-card")?.dataset.actionType;
      if (!type) return;
      const action = (sheetState.actions[type] || []).find((a) => a.id === actionId);
      if (!action) return;
      action.tests = action.tests || [];
      action.tests.push(defaultTest());
      renderActionSection(type, ACTION_CONTAINER_IDS[type] || `${type}-pane`);
    };
  });
}

function bindTestRemovals() {
  document.querySelectorAll("[data-remove-test]").forEach((btn) => {
    btn.onclick = () => {
      const testId = btn.getAttribute("data-remove-test");
      const card = btn.closest(".action-card");
      const type = card?.dataset.actionType;
      const actionId = card?.dataset.actionId;
      if (!type || !actionId) return;
      const action = (sheetState.actions[type] || []).find((a) => a.id === actionId);
      if (!action) return;
      action.tests = (action.tests || []).filter((test) => test.id !== testId);
      renderActionSection(type, ACTION_CONTAINER_IDS[type] || `${type}-pane`);
    };
  });
}

function bindAttributeToggles() {
  document.querySelectorAll('[data-tier-field="attr-enabled"]').forEach((checkbox) => {
    checkbox.onchange = () => {
      const container = checkbox.closest(".attribute-check");
      if (!container) return;
      container.classList.toggle("is-active", checkbox.checked);
      const fields = container.querySelector(".attribute-check__fields");
      if (fields) {
        fields.classList.toggle("is-hidden", !checkbox.checked);
      }
    };
  });
}

function bindRichTextToolbars() {
  document.querySelectorAll("[data-rich-command]").forEach((button) => {
    button.onclick = (event) => {
      event.preventDefault();
      const command = button.getAttribute("data-rich-command");
      if (!command) return;
      const editor = button.closest(".rich-text-wrapper")?.querySelector(".rich-text-editor");
      if (!editor) return;
      editor.focus();
      document.execCommand(command, false, null);
    };
  });
}

function captureCoreFields() {
  document.querySelectorAll("[data-model]").forEach((el) => {
    const path = el.getAttribute("data-model");
    let value = el.value;
    if (el.classList.contains("rich-text-editor")) {
      value = sanitizeRichText(normalizeRichText(el.innerHTML));
    }
    if (el.type === "checkbox") {
      // Checkboxes use .checked, not .value. Without this branch the captured
      // value would always be the literal string "on" or "" regardless of
      // whether the box was toggled.
      value = Boolean(el.checked);
    } else if (el.type === "number") {
      value = el.value === "" ? "" : Number(el.value);
    }
    if (["hero.vitals.currentStamina", "hero.vitals.currentRecoveries"].includes(path)) {
      value = value === "" ? "" : Number(value);
      if (path === "hero.vitals.currentStamina" && value !== "") {
        updateStaminaHistory(value);
        const staminaMax = Number(sheetState.hero.vitals.staminaMax) || 0;
        if (value > staminaMax) {
          triggerTempStaminaFlash();
        }
      }
    }
    setByPath(path, value);
  });

  // Keep hero resource title aligned with sidebar title
  sheetState.sidebar.resource.title = sheetState.hero.resource.title;

  document.querySelectorAll("[data-list]").forEach((textarea) => {
    const key = textarea.getAttribute("data-list");
    if (key === "common") return;
    sheetState.sidebar.lists[key] = textarea.value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  });

  const updatedSkills = {};
  document.querySelectorAll("[data-skill-row]").forEach((row) => {
    const skill = row.getAttribute("data-skill-row");
    if (!skill) return;
    const bonusInput = row.querySelector("[data-skill-bonus]");
    updatedSkills[skill] = {
      level: "Trained",
      bonus: bonusInput?.value || "",
    };
  });
  sheetState.sidebar.skills = updatedSkills;
}

function captureCommonThings() {
  const cards = document.querySelectorAll(".common-card");
  const updated = [];

  cards.forEach((card) => {
    const id = card.getAttribute("data-common-id") || createId("common");
    const title = card.querySelector('[data-common-field="title"]')?.value || "";
    const details = card.querySelector('[data-common-field="details"]')?.innerHTML || "";
    updated.push({ id, title, details: sanitizeRichText(normalizeRichText(details)) });
  });

  sheetState.sidebar.lists.common = updated;
}

function captureFeatures() {
  const cards = document.querySelectorAll(".feature-card");
  const updated = [];
  cards.forEach((card) => {
    const id = card.getAttribute("data-feature-id") || createId("feature");
    const existingFeature = (sheetState.features || []).find((feature) => feature.id === id);
    const title = card.querySelector('[data-field="title"]').value;
    const useWhen = card.querySelector('[data-field="useWhen"]')?.value || "";
    const tagsValue = card.querySelector('[data-field="tags"]').value;
    const text = card.querySelector('[data-field="text"]')?.innerHTML || "";
    updated.push({
      id,
      title,
      useWhen,
      tags: tagsValue
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      text: sanitizeRichText(normalizeRichText(text)),
      isWide: card.classList.contains("feature-card--wide"),
      automation: normalizeAutomationBlock(existingFeature?.automation),
    });
  });
  sheetState.features = updated;
}

function captureActions() {
  ["mains", "maneuvers", "triggers", "freeStrikes"].forEach((type) => {
    const cards = document.querySelectorAll(`.action-card[data-action-type="${type}"]`);
    const updated = [];
    cards.forEach((card) => {
      const id = card.getAttribute("data-action-id") || createId("action");
      const getField = (field) => card.querySelector(`[data-field="${field}"]`);
      const existingAction = (sheetState.actions[type] || []).find((action) => action.id === id);
      const tests = Array.from(card.querySelectorAll(".test")).map((testEl) => {
        const tiers = {};
        TEST_TIERS.forEach(({ key }) => {
          const tierEl = testEl.querySelector(`.test-tier[data-tier="${key}"]`);
          const getTierField = (field) => tierEl?.querySelector(`[data-tier-field="${field}"]`);
          tiers[key] = {
            damage: getTierField("damage")?.value || "",
            damageType: getTierField("damageType")?.value || "",
            notes: getTierField("notes")?.value || "",
            attributeCheck: {
              enabled: Boolean(getTierField("attr-enabled")?.checked),
              attribute: getTierField("attribute")?.value || "",
              threshold: getTierField("threshold")?.value || "",
              effect: getTierField("attr-effect")?.value || "",
            },
          };
        });

        return {
          id: testEl.getAttribute("data-test-id") || createId("test"),
          label: testEl.querySelector('[data-test-field="label"]')?.value || "",
          rollMod: testEl.querySelector('[data-test-field="rollMod"]')?.value || "",
          beforeEffect: testEl.querySelector('[data-test-field="beforeEffect"]')?.value || "",
          additionalEffect: testEl.querySelector('[data-test-field="additionalEffect"]')?.value || "",
          tiers,
        };
      });
      updated.push({
        id,
        name: getField("name")?.value || "",
        actionLabel: getField("actionLabel")?.value || "",
        useWhen: getField("useWhen")?.value || "",
        tags: (getField("tags")?.value || "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        range: getField("range")?.value || "",
        target: getField("target")?.value || "",
        cost: getField("cost")?.value || "",
        description: sanitizeRichText(normalizeRichText(getField("description")?.innerHTML || "")),
        tests,
        automation: normalizeAutomationBlock(existingAction?.automation),
        ...(type === "triggers"
          ? {
              trigger: getField("trigger")?.value || "",
            }
          : {}),
      });
    });
    sheetState.actions[type] = updated;
  });
}

function captureAllSections() {
  captureCoreFields();
  captureCommonThings();
  captureBonuses();
  captureHirelings();
  captureFeatures();
  captureActions();
}

const AUTOSAVE_DELAY_MS = 500;
let autoSaveTimeout;
let sheetSaveQueue = Promise.resolve(true);

function queueAutoSave() {
  if (!document.body.classList.contains("edit-mode")) return;
  clearTimeout(autoSaveTimeout);
  autoSaveTimeout = setTimeout(() => {
    captureAllSections();
    saveSheet();
  }, AUTOSAVE_DELAY_MS);
}

function flushPendingSheetSave({ keepalive = false } = {}) {
  if (sheetLoadBlocked || !document.body.classList.contains("edit-mode")) return;
  clearTimeout(autoSaveTimeout);
  autoSaveTimeout = null;
  captureAllSections();
  saveSheet({ keepalive });
}

function bindAutoSave() {
  const handler = (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.classList.contains("edit-field")) {
      queueAutoSave();
    }
  };

  document.addEventListener("input", handler, true);
  document.addEventListener("change", handler, true);
}

function updateHeading() {
  const heading = document.getElementById("hero-name-heading");
  if (!heading) return;
  const hero = sheetState.hero;
  const name = hero.name || "Tableside Hero View";
  const details = [hero.level ? `Lvl ${hero.level}` : "", hero.class || "", hero.classTrack || ""].filter(Boolean).join(" \u2022 ");
  heading.innerHTML = name + (details ? ` <span class="hero-heading-details">${details}</span>` : "");
}

function showSheetLoadError(message) {
  sheetLoadBlocked = true;
  const heading = document.getElementById("hero-name-heading");
  if (heading) {
    heading.textContent = "Character Sheet Unavailable";
  }

  document.querySelectorAll(".pane").forEach((pane) => {
    pane.classList.add("is-hidden");
    pane.innerHTML = "";
  });

  const heroPane = document.getElementById("hero-pane");
  if (heroPane) {
    heroPane.classList.remove("is-hidden");
    heroPane.innerHTML = `
      <div class="sheet-load-error">
        <h2>Could not load this character sheet.</h2>
        <p>${escapeHtml(message || "The server did not return sheet data.")}</p>
        <p>Sign in as GM or as this character, then reopen the sheet.</p>
      </div>
    `;
  }

  document.querySelectorAll(".sidebar__section").forEach((section) => {
    section.innerHTML = "";
  });

  const editToggle = document.getElementById("edit-toggle");
  if (editToggle) {
    editToggle.checked = false;
    editToggle.disabled = true;
  }
}

function toggleEditMode(enabled) {
  document.body.classList.toggle("edit-mode", enabled);
  document.querySelectorAll(".edit-field").forEach((input) => {
    if (input.dataset.liveEdit === "true") return;
    input.disabled = !enabled;
  });
  document.querySelectorAll(".rich-text-editor").forEach((editor) => {
    editor.contentEditable = enabled ? "true" : "false";
  });
}

function setupTabbing() {
  const tabs = Array.from(document.querySelectorAll(".tab"));
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => t.classList.toggle("tab--active", t === tab));
      document.querySelectorAll(".pane").forEach((pane) => {
        pane.classList.toggle("is-hidden", pane.dataset.pane !== tab.dataset.tab);
      });
    });
  });
}

function bindEditToggle() {
  const toggle = document.getElementById("edit-toggle");
  toggle.addEventListener("change", (event) => {
    const enabled = event.target.checked;
    toggleEditMode(enabled);
    if (enabled) {
      renderAll();
      // The form as it reads before anything is typed. Reading it tidies some values (a list is rebuilt from its
      // rows); taken now, that tidying is never mistaken for an edit, and an untouched list is never sent.
      captureAllSections();
      sheetBaseline = deepClone(sheetState);
    }
    if (!enabled) {
      captureAllSections();
      renderAll();
      saveSheet({ typed: true });
    }
  });
}

async function loadSheet() {
  const payload = new URLSearchParams();
  payload.append("action", "load");
  if (activeCharacter) {
    payload.append("character", activeCharacter);
  }

  try {
    const response = await fetch("handler.php", {
      method: "POST",
      body: payload,
      credentials: "same-origin",
    });

    const result = await response.json();
    if (result.success && result.data) {
      sheetLoadBlocked = false;
      sheetState = mergeWithDefaults(result.data);
      sheetBaseline = deepClone(sheetState);
    } else {
      console.warn("Failed to load sheet", result.error);
      showSheetLoadError(result.error || "Failed to load sheet.");
      return;
    }
  } catch (error) {
    console.error("Error loading sheet", error);
    showSheetLoadError(error?.message || "Network error while loading sheet.");
    return;
  }

  renderAll();
  toggleEditMode(false);
}

function saveSheet({ keepalive = false, typed = false } = {}) {
  if (sheetLoadBlocked) return Promise.resolve(false);

  // Only what this page changed. Nothing changed (turning Edit off, a tab going into the background): nothing sent.
  // A counter pressed up or down outside Edit mode is sent as an amount (sheet-changes.mjs); a number typed in
  // Edit mode is sent as typed.
  const changes = diffSheet(sheetBaseline, sheetState, [], !(typed || document.body.classList.contains("edit-mode")));
  if (!changes.length) return Promise.resolve(true);
  const payload = new URLSearchParams();
  const operationId = globalThis.crypto?.randomUUID?.() || `sheet-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const character = activeCharacter;
  payload.append("action", "save-fields");
  if (activeCharacter) {
    payload.append("character", activeCharacter);
  }
  payload.append("operationId", operationId);
  payload.append("changes", JSON.stringify(changes));
  // They are on their way: a second save started before this one is answered does not send them again. If the
  // server does not take them, the baseline goes back, so the next save sends them again.
  const held = changes.map(({ path }) => ({ path, value: path.reduce((at, step) => (at == null ? undefined : at[step]), sheetBaseline) }));
  applyChanges(sheetBaseline, changes);
  pendingSheetWrites++;
  sheetWriteEpoch++;

  const send = async () => {
    try {
      const response = await fetch("handler.php", {
        method: "POST",
        body: payload,
        credentials: "same-origin",
        keepalive,
      });

      const result = await response.json();
      if (!result.success) {
        console.warn("Failed to save sheet", result.error);
        applyChanges(sheetBaseline, held);
        showSheetSaveProblem(result.error || "The server did not take the change.");
        return false;
      }
      clearSheetSaveProblem();
      broadcastSheetSync("sheet");
      return true;
    } catch (error) {
      console.error("Error saving sheet", error);
      // No answer is not "no": the save may have been stored. Ask once. Stored: done. Not stored: the next save
      // sends it again. Cannot tell: what was an amount is not sent again (twice "one more" is two more; the
      // page takes the server's number at its next read), the rest is.
      const stored = await sheetSaveWasStored(operationId, character);
      if (stored === true) {
        clearSheetSaveProblem();
        broadcastSheetSync("sheet");
        return true;
      }
      applyChanges(sheetBaseline, stored === false ? held : held.filter((_, index) => !("from" in changes[index])));
      showSheetSaveProblem("No answer from the server.");
      return false;
    }
  };

  // Preserve edit order. Keep polling from restoring a pre-save response,
  // including a stale victory count while a respite save is queued.
  const saving = keepalive ? send() : (sheetSaveQueue = sheetSaveQueue.catch(() => false).then(send));
  return saving.finally(() => { pendingSheetWrites--; sheetWriteEpoch++; });
}

// Whether a save that got no answer was stored after all: true, false, or null when that cannot be learned either.
async function sheetSaveWasStored(operationId, character) {
  try {
    const response = await fetch(
      `handler.php?action=operation-status&character=${encodeURIComponent(character || "")}&operationId=${encodeURIComponent(operationId)}`,
      { credentials: "same-origin", cache: "no-store" }
    );
    const result = await response.json();
    return result?.success === true ? result.recorded === true : null;
  } catch (error) {
    return null;
  }
}

// A save that did not happen is said on the page, where the player can see it. It used to go to the console only:
// a respite or an edit could fail (signed out, no connection) and the page looked as if it had worked.
function showSheetSaveProblem(reason) {
  showSheetNotice(`NOT SAVED: ${reason} Your next change will try again. If this message stays, reload the page.`);
}

function showSheetNotice(text) {
  let bar = document.getElementById("sheet-save-problem");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "sheet-save-problem";
    bar.setAttribute("role", "alert");
    bar.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;max-width:min(92vw,560px);padding:10px 14px;border:1px solid #b3261e;border-radius:6px;background:#2b1513;color:#ffd9d5;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.45)";
    document.body.appendChild(bar);
  }
  bar.textContent = text;
}

function clearSheetSaveProblem() {
  document.getElementById("sheet-save-problem")?.remove();
}

// A request the server works out from the record it holds (a respite). Returns its answer, or null.
async function askSheetServer(action, fields = {}) {
  const payload = new URLSearchParams();
  payload.append("action", action);
  if (activeCharacter) {
    payload.append("character", activeCharacter);
  }
  Object.entries(fields).forEach(([key, value]) => payload.append(key, String(value)));
  try {
    const response = await fetch("handler.php", { method: "POST", body: payload, credentials: "same-origin" });
    const result = await response.json();
    if (!result?.success) {
      showSheetSaveProblem(result?.error || "The server did not take the change.");
      return null;
    }
    clearSheetSaveProblem();
    return result;
  } catch (error) {
    console.error(`Error asking the server for ${action}`, error);
    showSheetSaveProblem("No answer from the server.");
    return null;
  }
}

/* ─── Post-to-Chat System ─── */

const CHAT_API = window.chatHandlerUrl || "/dnd/chat_handler.php";

async function postAutomationChat(entry) {
  const message = typeof entry === "string" ? entry : entry?.message || "";
  const type = typeof entry === "object" && entry?.type ? entry.type : "text";
  const payload = typeof entry === "object" ? entry.payload : null;

  if (window.dashboardChat && typeof window.dashboardChat.sendMessage === "function") {
    try {
      return await window.dashboardChat.sendMessage({ message, type, payload });
    } catch (error) {
      console.warn("Failed to post through chat panel", error);
    }
  }

  const params = new URLSearchParams();
  params.append("action", "chat_send");
  params.append("message", message);
  if (type && type !== "text") params.append("type", type);
  if (payload) {
    try {
      params.append("payload", JSON.stringify(payload));
    } catch (error) {
      console.warn("Failed to serialize chat payload", error);
    }
  }
  try {
    const response = await fetch(CHAT_API, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    if (!response.ok) throw new Error("Chat send failed");
    const data = await response.json();
    return Boolean(data && data.success);
  } catch (error) {
    console.warn("Failed to post to chat", error);
    return false;
  }
}

async function sendToChat(text) {
  return postAutomationChat({ message: text, type: "text" });
}

function showChatToast(text) {
  const existing = document.querySelector(".chat-post-toast");
  if (existing) existing.remove();
  const toast = document.createElement("div");
  toast.className = "chat-post-toast";
  toast.textContent = text;
  document.body.appendChild(toast);
  toast.addEventListener("animationend", () => toast.remove());
}

function stripHtmlToText(html) {
  if (!html) return "";
  const div = document.createElement("div");
  div.innerHTML = html;
  return (div.textContent || div.innerText || "").trim();
}

function clearChatDotConfirmations() {
  document.querySelectorAll(".chat-dot-confirm").forEach((el) => el.remove());
}

function showChatDotConfirm(dotWrap, onConfirm) {
  clearChatDotConfirmations();
  const confirm = document.createElement("div");
  confirm.className = "chat-dot-confirm";
  confirm.innerHTML = `
    <div class="chat-dot-confirm__text">Post to chat?</div>
    <div class="chat-dot-confirm__actions">
      <button class="chat-dot-confirm__btn chat-dot-confirm__btn--yes" data-chat-yes>Yes</button>
      <button class="chat-dot-confirm__btn" data-chat-no>No</button>
    </div>
  `;
  dotWrap.appendChild(confirm);

  confirm.querySelector("[data-chat-no]").addEventListener("click", (e) => {
    e.stopPropagation();
    confirm.remove();
  });
  confirm.querySelector("[data-chat-yes]").addEventListener("click", async (e) => {
    e.stopPropagation();
    confirm.remove();
    await onConfirm();
  });

  const dismiss = (e) => {
    if (!dotWrap.contains(e.target)) {
      confirm.remove();
      document.removeEventListener("pointerdown", dismiss, true);
    }
  };
  setTimeout(() => document.addEventListener("pointerdown", dismiss, true), 0);
}

function chatDotHtml(extraClass) {
  const cls = extraClass ? `chat-dot ${extraClass}` : "chat-dot";
  return `<span class="chat-dot-wrap"><button class="${cls}" type="button" aria-label="Post to chat"></button></span>`;
}

/* ─── Chat formatting helpers ─── */

function formatActionForChat(action, type) {
  const heroName = sheetState.hero.name || "Hero";
  const name = action.name || "Unnamed Action";
  const labelMap = { mains: "Action", maneuvers: "Maneuver", triggers: "Triggered Action", freeStrikes: "Free Strike" };
  const actionLabel = action.actionLabel || labelMap[type] || "Action";
  const tags = (action.tags || []).join(", ");

  const lines = [];
  lines.push(`${heroName} — ${name}`);
  lines.push(`Type: ${actionLabel}${tags ? " | " + tags : ""}`);

  if (action.range) lines.push(`Range: ${action.range}`);
  if (action.target) lines.push(`Target: ${action.target}`);
  if (type === "triggers" && action.trigger) lines.push(`Trigger: ${action.trigger}`);
  if (action.cost) lines.push(`Cost: ${action.cost}`);
  if (action.useWhen) lines.push(`Use When: ${action.useWhen}`);
  if (action.description) lines.push(`Effect: ${stripHtmlToText(action.description)}`);

  (action.tests || []).forEach((test) => {
    const testLabel = test.label || "Test";
    lines.push(`--- ${testLabel} (${formatRoll(test.rollMod)}) ---`);
    if (test.beforeEffect) lines.push(`Before: ${test.beforeEffect}`);
    for (const { key, label } of TEST_TIERS) {
      const tier = test.tiers?.[key];
      if (!tier) continue;
      const parts = [];
      if (tier.damage || tier.damageType) {
        parts.push(`${tier.damage || "-"} ${tier.damageType || ""}`.trim());
      }
      if (tier.notes) parts.push(tier.notes);
      if (tier.attributeCheck?.enabled) {
        const attr = tier.attributeCheck.attribute || "Attr";
        const thresh = tier.attributeCheck.threshold || "?";
        const eff = tier.attributeCheck.effect || "";
        parts.push(`${attr} \u2264 ${thresh}: ${eff}`);
      }
      if (parts.length) lines.push(`  ${label}: ${parts.join(" | ")}`);
    }
    if (test.additionalEffect) lines.push(`Additional: ${test.additionalEffect}`);
  });

  return lines.join("\n");
}

function formatFeatureForChat(feature) {
  const heroName = sheetState.hero.name || "Hero";
  const title = feature.title || "Untitled Feature";
  const tags = (feature.tags || []).join(", ");
  const useWhen = (feature.useWhen || "").trim();
  const body = stripHtmlToText(feature.text);

  const lines = [];
  lines.push(`${heroName} — ${title}`);
  if (tags) lines.push(`Tags: ${tags}`);
  if (useWhen) lines.push(`Use When: ${useWhen}`);
  if (body) lines.push(body);
  return lines.join("\n");
}

function formatSkillsForChat() {
  const heroName = sheetState.hero.name || "Hero";
  const skills = normalizeSkillsState(sheetState.sidebar.skills);
  const entries = Object.entries(skills);
  if (!entries.length) return null;

  const lines = [`${heroName} — Skills`];
  entries.forEach(([skill, data]) => {
    const group = getSkillGroup(skill);
    const bonus = formatBonusValue(data.bonus);
    lines.push(`  ${skill} (${group}) ${bonus}`);
  });
  return lines.join("\n");
}

function formatLanguagesForChat() {
  const heroName = sheetState.hero.name || "Hero";
  const languages = sheetState.sidebar.lists.languages || [];
  if (!languages.length) return null;

  return `${heroName} — Languages\n  ${languages.join(", ")}`;
}

function formatBackgroundForChat() {
  const hero = sheetState.hero;
  const heroName = hero.name || "Hero";
  const lines = [`${heroName} — Background`];

  if (hero.ancestry) lines.push(`Ancestry: ${hero.ancestry}`);
  if (hero.complication) lines.push(`Complication: ${hero.complication}`);

  const culture = hero.culture || {};
  const cultureParts = [];
  if (culture.culture) cultureParts.push(`Culture: ${culture.culture}`);
  if (culture.environment) cultureParts.push(`Environment: ${culture.environment}`);
  if (culture.organization) cultureParts.push(`Organization: ${culture.organization}`);
  if (culture.upbringing) cultureParts.push(`Upbringing: ${culture.upbringing}`);
  if (cultureParts.length) lines.push(...cultureParts);

  const career = hero.career || {};
  if (career.career) lines.push(`Career: ${career.career}`);
  if (career.incitingIncident) lines.push(`Inciting Incident: ${career.incitingIncident}`);

  return lines.length > 1 ? lines.join("\n") : null;
}

function formatCommonThingForChat(thing) {
  const heroName = sheetState.hero.name || "Hero";
  const title = thing.title || "Common Thing";
  const details = stripHtmlToText(thing.details);

  const lines = [`${heroName} — ${title}`];
  if (details) lines.push(details);
  return lines.join("\n");
}

function formatVulnImmunityForChat() {
  const heroName = sheetState.hero.name || "Hero";
  const vulns = sheetState.sidebar.lists.vulnerability || [];
  const immunes = sheetState.sidebar.lists.immunity || [];
  if (!vulns.length && !immunes.length) return null;

  const lines = [`${heroName} — Vulnerabilities & Immunities`];
  if (vulns.length) lines.push(`Vulnerable: ${vulns.join(", ")}`);
  if (immunes.length) lines.push(`Immune: ${immunes.join(", ")}`);
  return lines.join("\n");
}

/* ─── Bind post-to-chat dots ─── */

function bindChatDots(scope) {
  const root = scope || document;
  root.querySelectorAll(".chat-dot").forEach((dot) => {
    if (dot.dataset.chatBound) return;
    dot.dataset.chatBound = "1";
    dot.addEventListener("click", (e) => {
      e.stopPropagation();
      const wrap = dot.closest(".chat-dot-wrap");
      if (!wrap) return;

      const dataType = dot.dataset.chatType;
      const dataId = dot.dataset.chatId;
      const dataActionType = dot.dataset.chatActionType;

      showChatDotConfirm(wrap, async () => {
        let text = null;
        if (dataType === "action") {
          const actions = sheetState.actions[dataActionType] || [];
          const action = actions.find((a) => a.id === dataId);
          if (action) text = formatActionForChat(action, dataActionType);
        } else if (dataType === "feature") {
          const feature = sheetState.features.find((f) => f.id === dataId);
          if (feature) text = formatFeatureForChat(feature);
        } else if (dataType === "skills") {
          text = formatSkillsForChat();
        } else if (dataType === "languages") {
          text = formatLanguagesForChat();
        } else if (dataType === "background") {
          text = formatBackgroundForChat();
        } else if (dataType === "common") {
          const commons = sheetState.sidebar.lists.common || [];
          const thing = commons.find((c) => c.id === dataId);
          if (thing) text = formatCommonThingForChat(thing);
        } else if (dataType === "vuln-immunity") {
          text = formatVulnImmunityForChat();
        }

        if (text) {
          const ok = await sendToChat(text);
          showChatToast(ok ? "Posted to chat" : "Failed to post");
        } else {
          showChatToast("Nothing to post");
        }
      });
    });
  });
}

function isCurrentUserGm() {
  return document.body?.dataset?.isGm === "1";
}

function sheetExportFileBase() {
  const heroName = sheetState.hero?.name || activeCharacter || "character";
  return String(heroName)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "character";
}

function downloadTextFile(filename, content, mimeType = "application/json") {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function cloneExportValue(value) {
  if (value === null || value === undefined) return null;
  return deepClone(value);
}

function buildSkillExportPayload() {
  captureAllSections();

  const skills = Object.entries(normalizeSkillsState(sheetState.sidebar.skills || {}))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, data]) => ({
      name,
      group: getSkillGroup(name),
      level: data.level || "Trained",
      bonus: data.bonus ?? "",
    }));

  const features = (sheetState.features || []).map((feature) => ({
    id: feature.id,
    name: feature.title || "",
    type: "feature",
    useWhen: feature.useWhen || "",
    tags: Array.isArray(feature.tags) ? [...feature.tags] : [],
    text: stripHtmlToText(feature.text || ""),
    textHtml: feature.text || "",
    automation: cloneExportValue(feature.automation),
  }));

  const actions = {};
  Object.entries(sheetState.actions || {}).forEach(([type, entries]) => {
    actions[type] = (entries || []).map((action) => ({
      id: action.id,
      name: action.name || "",
      type,
      actionLabel: action.actionLabel || "",
      useWhen: action.useWhen || "",
      tags: Array.isArray(action.tags) ? [...action.tags] : [],
      range: action.range || "",
      target: action.target || "",
      trigger: action.trigger || "",
      cost: action.cost || "",
      description: stripHtmlToText(action.description || ""),
      descriptionHtml: action.description || "",
      tests: cloneExportValue(action.tests || []),
      automation: cloneExportValue(action.automation),
    }));
  });

  return {
    schema: "character-sheet-llm-export/v1",
    exportedAt: new Date().toISOString(),
    characterKey: activeCharacter || "",
    hero: {
      name: sheetState.hero?.name || "",
      level: sheetState.hero?.level || "",
      class: sheetState.hero?.class || "",
      classTrack: sheetState.hero?.classTrack || "",
      ancestry: sheetState.hero?.ancestry || "",
      career: sheetState.hero?.career || {},
      culture: sheetState.hero?.culture || {},
      kit: effectiveKit(sheetState).values,
      complication: sheetState.hero?.complication || "",
    },
    trainedSkills: skills,
    heroicResource: {
      title: sheetState.hero?.resource?.title || "Resource",
      sidebarText: stripHtmlToText(sheetState.sidebar?.resource?.text || ""),
      automation: cloneExportValue(sheetState.hero?.resource?.automation),
    },
    features,
    actions,
    rawSheet: cloneExportValue(sheetState),
  };
}

async function copyExportText(text) {
  if (!navigator.clipboard || !window.isSecureContext) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    console.warn("Clipboard export failed", error);
    return false;
  }
}

function closeSkillExportModal() {
  document.getElementById("skills-export-modal")?.remove();
}

function openSkillExportModal(jsonText) {
  closeSkillExportModal();
  const modal = document.createElement("div");
  modal.id = "skills-export-modal";
  modal.className = "modal-overlay";
  modal.innerHTML = `
    <div class="modal skills-export-modal" role="dialog" aria-modal="true" aria-labelledby="skills-export-title">
      <div class="modal__header">
        <h2 class="modal__title" id="skills-export-title">Export Skills</h2>
        <button class="icon-btn" type="button" data-close-skills-export aria-label="Close export">X</button>
      </div>
      <div class="modal__body">
        <textarea class="skills-export-textarea" data-skills-export-text readonly>${escapeHtml(jsonText)}</textarea>
        <div class="skills-export-actions">
          <span class="skills-export-status" data-skills-export-status></span>
          <button class="text-btn" type="button" data-copy-skills-export>Copy JSON</button>
          <button class="text-btn" type="button" data-download-skills-export>Download JSON</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  const textarea = modal.querySelector("[data-skills-export-text]");
  const status = modal.querySelector("[data-skills-export-status]");
  const close = () => closeSkillExportModal();

  modal.querySelectorAll("[data-close-skills-export]").forEach((button) => {
    button.addEventListener("click", close);
  });
  modal.addEventListener("click", (event) => {
    if (event.target === modal) close();
  });
  modal.querySelector("[data-copy-skills-export]")?.addEventListener("click", async () => {
    const copied = await copyExportText(jsonText);
    if (!copied && textarea) {
      textarea.focus();
      textarea.select();
      try {
        document.execCommand("copy");
      } catch (error) {
        console.warn("Fallback copy failed", error);
      }
    }
    if (status) status.textContent = "Copied";
  });
  modal.querySelector("[data-download-skills-export]")?.addEventListener("click", () => {
    downloadTextFile(`${sheetExportFileBase()}-skills-export.json`, jsonText);
    if (status) status.textContent = "Downloaded";
  });

  textarea?.focus();
  textarea?.select();
}

function exportSkillsForLlm() {
  if (!isCurrentUserGm()) return;
  const jsonText = JSON.stringify(buildSkillExportPayload(), null, 2);
  openSkillExportModal(jsonText);
}

function printableValue(value, fallback = "") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function fieldBox(label, value) {
  return `
    <div class="fs-field">
      <div class="fs-value">${escapeHtml(printableValue(value))}</div>
      <div class="fs-label">${escapeHtml(label)}</div>
    </div>
  `;
}

function sectionTitle(title) {
  return `<div class="fs-section-title"><h2>${escapeHtml(title)}</h2><div class="fs-rule"></div></div>`;
}

function miniHeading(title) {
  return `<div class="fs-mini-heading"><span>${escapeHtml(title)}</span></div>`;
}

function statBox(label, short, value) {
  return `
    <div class="fs-stat">
      <div class="fs-stat-label"><b>${escapeHtml(short)}</b>${escapeHtml(label)}</div>
      <div class="fs-stat-value">${escapeHtml(printableValue(value, "0"))}</div>
    </div>
  `;
}

function vitalMini(label, value) {
  return `
    <div class="fs-vital">
      <div class="fs-vital-value">${escapeHtml(printableValue(value))}</div>
      <div class="fs-vital-label">${escapeHtml(label)}</div>
    </div>
  `;
}

function checkboxLine(label, checked) {
  return `<div class="fs-check-line"><span${checked ? ' class="fs-check-on"' : ""}>${checked ? "◆" : "◇"}</span>${escapeHtml(label)}</div>`;
}

function printableNumber(value, fallback = 0) {
  const num = Number(String(value ?? "").trim());
  return Number.isFinite(num) ? num : fallback;
}

function highestStatValue() {
  const stats = sheetState.hero?.stats || {};
  return Math.max(...["might", "agility", "reason", "intuition", "presence"].map((key) => printableNumber(stats[key], 0)));
}

function shieldSvg(value) {
  return `
    <svg class="fs-shield" viewBox="0 0 100 110" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 3 L97 16 L97 62 L50 107 L3 62 L3 16 Z" fill="none" stroke="#3a3a3a" stroke-width="4" />
      <text x="50" y="62" text-anchor="middle" font-size="34" font-family="Georgia, serif" fill="#1a1a1a">${escapeHtml(printableValue(value))}</text>
    </svg>
  `;
}

function hexSvg(value) {
  return `
    <svg class="fs-hex" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 2 L93 26 L93 74 L50 98 L7 74 L7 26 Z" fill="none" stroke="#3a3a3a" stroke-width="4" />
      <text x="50" y="61" text-anchor="middle" font-size="32" font-family="Georgia, serif" fill="#1a1a1a">${escapeHtml(printableValue(value))}</text>
    </svg>
  `;
}

function trainedSkillMap() {
  return normalizeSkillsState(sheetState.sidebar.skills || {});
}

function renderPrintableSkills() {
  const trained = trainedSkillMap();
  return Object.entries(SORTED_SKILL_GROUPS)
    .map(([group, skills]) => `
      <div class="fs-skill-group">
        <h3>${escapeHtml(group.replace(" Skills", ""))}</h3>
        <div class="fs-skill-grid">
          ${skills
            .map((skill) => {
              const data = trained[skill];
              const suffix = data?.bonus ? ` ${data.bonus}` : "";
              return checkboxLine(`${skill}${suffix}`, Boolean(data));
            })
            .join("")}
        </div>
      </div>
    `)
    .join("");
}

function testTierPrintLine(label, tier) {
  if (!tier) return "";
  const parts = [];
  if (tier.damage || tier.damageType) {
    parts.push(`${tier.damage || ""}${tier.damageType ? " " + tier.damageType : ""}`.trim());
  }
  if (tier.notes) parts.push(tier.notes);
  if (tier.attributeCheck?.enabled) {
    const attr = tier.attributeCheck.attribute || "Attr";
    const threshold = tier.attributeCheck.threshold || "?";
    const effect = tier.attributeCheck.effect || "";
    parts.push(`${attr} <= ${threshold}: ${effect}`);
  }
  if (!parts.length) return "";
  return `<div class="fs-tier"><span class="fs-tier-band">${escapeHtml(label)}</span><div>${escapeHtml(parts.join("; "))}</div></div>`;
}

function actionPrintTone(action, type) {
  const haystack = [type, action.actionLabel, ...(action.tags || [])].join(" ").toLowerCase();
  if (haystack.includes("trigger")) return "green";
  if (haystack.includes("free")) return "gray";
  if (haystack.includes("performance") || haystack.includes("no action")) return "purple";
  if (haystack.includes("maneuver")) return "blue";
  return "red";
}

const PRINT_TYPE_LABELS = {
  mains: "Main Action",
  maneuvers: "Maneuver",
  triggers: "Triggered Action",
  freeStrikes: "Free Strike",
};

function renderPrintableActionCard(action, type) {
  const tone = actionPrintTone(action, type);
  const label = printableValue(action.actionLabel, PRINT_TYPE_LABELS[type] || type);
  const keywords = (action.tags || []).join(", ");

  return `
    <article class="fs-ability-card fs-tone-${tone}">
      <div class="fs-ability-kind">${escapeHtml(label.toUpperCase())}</div>
      ${action.cost ? `<div class="fs-cost"><b>${escapeHtml(action.cost)}</b><small>COST</small></div>` : ""}
      <h3>${escapeHtml(printableValue(action.name, "Unnamed Ability"))}</h3>
      <div class="fs-card-rule"></div>
      ${action.useWhen ? `<p class="fs-flavor">${escapeHtml(action.useWhen)}</p>` : ""}
      ${keywords || action.actionLabel ? `
        <div class="fs-keyword-row">
          <span class="fs-keywords">${escapeHtml(keywords)}</span>
          <span class="fs-action-type">${escapeHtml(label)}</span>
        </div>` : ""}
      ${action.range || action.target ? `
        <div class="fs-range-row">
          <span>${action.range ? `&#9876; ${escapeHtml(action.range)}` : ""}</span>
          <span>${action.target ? `&#9678; ${escapeHtml(action.target)}` : ""}</span>
        </div>` : ""}
      ${type === "triggers" && action.trigger ? `<p class="fs-card-line"><b>Trigger:</b> ${escapeHtml(action.trigger)}</p>` : ""}
      ${(action.tests || [])
        .map((test) => `
          <div class="fs-test">
            <div class="fs-power-roll">${escapeHtml(printableValue(test.label, "Power Roll"))} ${escapeHtml(formatRoll(test.rollMod))}</div>
            ${test.beforeEffect ? `<p>${escapeHtml(test.beforeEffect)}</p>` : ""}
            ${testTierPrintLine("≤11", test.tiers?.low)}
            ${testTierPrintLine("12–16", test.tiers?.mid)}
            ${testTierPrintLine("17+", test.tiers?.high)}
            ${test.additionalEffect ? `<p>${escapeHtml(test.additionalEffect)}</p>` : ""}
          </div>
        `)
        .join("")}
      ${action.description ? `<div class="fs-card-text"><b>Effect:</b> ${renderRichText(action.description)}</div>` : ""}
    </article>
  `;
}

function renderPrintableFeature(feature) {
  const tags = Array.isArray(feature.tags) && feature.tags.length ? feature.tags.join(", ") : "";
  return `
    <div class="fs-feature">
      <h3>${escapeHtml(printableValue(feature.title, "Feature"))}</h3>
      ${tags ? `<div class="fs-chipline">${escapeHtml(tags)}</div>` : ""}
      ${feature.useWhen ? `<p class="fs-flavor">${escapeHtml(feature.useWhen)}</p>` : ""}
      <div>${renderRichText(feature.text || "")}</div>
    </div>
  `;
}

function renderPrintableCommonThing(thing) {
  return `
    <div class="fs-feature">
      <h3>${escapeHtml(printableValue(thing.title, "Common Thing"))}</h3>
      <div>${renderRichText(thing.details || "")}</div>
    </div>
  `;
}

async function fetchInventoryForExport() {
  try {
    const params = new URLSearchParams();
    params.append("action", "load");
    const response = await fetch("inventory_handler.php", {
      method: "POST",
      body: params,
      credentials: "same-origin",
    });
    const result = await response.json();
    return result.success && result.data ? result.data : {};
  } catch (error) {
    console.warn("Inventory export load failed", error);
    return {};
  }
}

function renderPrintableInventory(inventoryData) {
  const currentItems = inventoryData?.[activeCharacter]?.items || [];
  const sharedItems = inventoryData?.shared?.items || [];
  const items = [...currentItems, ...sharedItems].filter((item) => item && item.visible !== false);
  const rendered = items.map((item) => {
    const effects = Array.isArray(item.effectSections) ? item.effectSections : [];
    return `
      <div class="fs-inventory-item">
        <strong>${escapeHtml(printableValue(item.name, "Unnamed Item"))}</strong>
        ${item.keywords ? `<span class="fs-chipline">${escapeHtml(item.keywords)}</span>` : ""}
        ${item.description ? `<p>${escapeHtml(item.description)}</p>` : ""}
        ${effects
          .map((section) => `
            <p><b>${escapeHtml(printableValue(section.title, "Effect"))}${section.cost ? ` (${escapeHtml(section.cost)})` : ""}:</b>
            ${escapeHtml(section.text || "")}</p>
          `)
          .join("")}
      </div>
    `;
  });
  const columns = [[], [], []];
  rendered.forEach((html, index) => columns[index % 3].push(html));
  return columns
    .map((column) => `<div class="fs-inventory-col">${column.join("") || '<div class="fs-empty-box"></div>'}</div>`)
    .join("");
}

function buildPrintableCharacterSheetHtml(inventoryData) {
  captureAllSections();
  const hero = sheetState.hero || {};
  const vitals = hero.vitals || {};
  const resourceTitle = hero.resource?.title || sheetState.sidebar?.resource?.title || "Heroic Resource";
  const actions = [
    ...(sheetState.actions?.mains || []).map((action) => ({ action, type: "mains" })),
    ...(sheetState.actions?.maneuvers || []).map((action) => ({ action, type: "maneuvers" })),
    ...(sheetState.actions?.triggers || []).map((action) => ({ action, type: "triggers" })),
    ...(sheetState.actions?.freeStrikes || []).map((action) => ({ action, type: "freeStrikes" })),
  ];
  const conditions = ["Bleeding", "Dazed", "Frightened", "Grabbed", "Prone", "Restrained", "Slowed", "Taunted", "Weakened", "", ""];
  const vulnerabilities = sheetState.sidebar?.lists?.vulnerability || [];
  const immunities = sheetState.sidebar?.lists?.immunity || [];
  const languages = sheetState.sidebar?.lists?.languages || [];
  const commonThings = normalizeCommonThings(sheetState.sidebar?.lists?.common || []);
  const kit = effectiveKit(sheetState).values;
  const kitHasData = Object.values(kit).some((value) => String(value ?? "").trim() !== "");
  const kitDamageTiers = (prefix) => ["Low", "Mid", "High"].map((tier, index) => `
    <div class="fs-kit-tier">
      <b>${escapeHtml(printableValue(kit[`${prefix}Damage${tier}`]))}</b>
      <span class="fs-tier-band">${["≤11", "12–16", "17+"][index]}</span>
    </div>
  `).join("");
  const kitHasMeleeDamage = ["meleeDamageLow", "meleeDamageMid", "meleeDamageHigh"].some((key) => String(kit[key] ?? "").trim() !== "");
  const kitHasRangedDamage = ["rangedDamageLow", "rangedDamageMid", "rangedDamageHigh"].some((key) => String(kit[key] ?? "").trim() !== "");
  const staminaMax = printableNumber(vitals.staminaMax, 0);
  const windedValue = Math.floor(staminaMax / 2);
  const maxStat = highestStatValue();
  const victories = printableNumber(hero.victories, 0);
  const victoryCells = Array.from({ length: 15 }, (_, index) => `<span class="${index < victories ? "fs-vic-on" : ""}"></span>`).join("");

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(printableValue(hero.name, "Character Sheet"))}</title>
  <style>
    @page { size: letter; margin: 0.2in; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #e6e6e6; color: #1a1a1a; font-family: Georgia, "Times New Roman", serif; font-size: 9pt; line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .fs-page { width: 8.1in; min-height: 10.6in; margin: 0 auto; page-break-after: always; background: #e6e6e6; padding: 0.07in; }
    .fs-page:last-child { page-break-after: auto; }
    b, strong { font-weight: 700; }

    .fs-box { background: #fff; border: 1px solid #c3c3c3; border-radius: 4px; padding: 8px 10px; }
    .fs-section-title h2 { text-align: center; margin: 0; font-size: 11pt; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; }
    .fs-rule { position: relative; height: 4px; border-top: 1px solid #3a3a3a; border-bottom: 1px solid #3a3a3a; margin: 2px 0 8px; }
    .fs-rule::after { content: "◆"; position: absolute; left: 50%; top: -2px; transform: translateX(-50%); background: #fff; color: #3a3a3a; font-size: 6pt; line-height: 8px; padding: 0 4px; }
    .fs-mini-heading { display: flex; align-items: center; gap: 6px; margin: 2px 0 4px; color: #3a3a3a; font-size: 7.5pt; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; }
    .fs-mini-heading::before, .fs-mini-heading::after { content: ""; flex: 1; border-top: 1px solid #999; }

    .fs-brand { display: flex; align-items: center; gap: 10px; margin-bottom: 7px; }
    .fs-brand::before, .fs-brand::after { content: ""; flex: 1; height: 4px; border-top: 1px solid #3a3a3a; border-bottom: 1px solid #3a3a3a; }
    .fs-brand-center { text-align: center; font-family: Arial, sans-serif; color: #3a3a3a; line-height: 1.15; }
    .fs-brand-center small { display: block; font-size: 6.5pt; font-weight: 700; letter-spacing: 0.24em; }
    .fs-brand-center span { display: block; font-size: 13pt; font-weight: 900; letter-spacing: 0.1em; }

    .fs-top { display: grid; grid-template-columns: 1fr 3.55in; gap: 7px; margin-bottom: 7px; }
    .fs-name { font-size: 16pt; border-bottom: 1px solid #999; padding-bottom: 1px; }
    .fs-name-label { color: #666; font-size: 7pt; font-family: Arial, sans-serif; margin-bottom: 6px; }
    .fs-field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; }
    .fs-field { min-height: 26px; }
    .fs-value { font-size: 11pt; min-height: 15px; border-bottom: 1px solid #999; }
    .fs-label { color: #666; font-size: 7pt; font-family: Arial, sans-serif; padding-top: 1px; }
    .fs-adv-top { display: grid; grid-template-columns: 1fr 0.62in; gap: 8px; align-items: center; margin-bottom: 8px; }
    .fs-victories { display: flex; align-items: center; gap: 6px; font-family: Arial, sans-serif; font-size: 8pt; font-weight: 700; letter-spacing: 0.1em; }
    .fs-vic-track { display: flex; flex: 1; height: 0.2in; border: 1.5px solid #444; border-radius: 6px; overflow: hidden; background: #fff; }
    .fs-vic-track span { flex: 1; border-right: 1px solid #aaa; }
    .fs-vic-track span:last-child { border-right: none; }
    .fs-vic-track span.fs-vic-on { background: #444; }
    .fs-level { text-align: center; border-left: 1.5px solid #444; padding-left: 6px; font-family: Arial, sans-serif; }
    .fs-level small { font-size: 7pt; font-weight: 700; letter-spacing: 0.14em; }
    .fs-level strong { display: block; font-family: Georgia, serif; font-size: 24pt; font-weight: 400; line-height: 1; }
    .fs-adv-track { display: flex; gap: 10px; }
    .fs-pill { flex: 1; border: 1px solid #555; border-radius: 8px; box-shadow: inset 0 0 0 2px #fff, inset 0 0 0 3px #555; text-align: center; padding: 3px 2px 4px; }
    .fs-pill small { display: block; font-family: Arial, sans-serif; font-size: 6.5pt; font-weight: 700; letter-spacing: 0.14em; }
    .fs-pill span { font-size: 14pt; }

    .fs-main-row { display: grid; grid-template-columns: 2.55in 1.8in 1.05in 1.1in 1.15in; gap: 0; padding: 8px 4px; margin-bottom: 7px; }
    .fs-main-row > div { padding: 0 7px; }
    .fs-main-row > div + div { border-left: 1px solid #ccc; }
    .fs-main-row .fs-section-title h2 { font-size: 8pt; letter-spacing: 0.12em; }
    .fs-main-row .fs-rule { margin-bottom: 5px; }
    .fs-stats { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
    .fs-stat { text-align: center; }
    .fs-stat-label { font-family: Arial, sans-serif; font-size: 6.5pt; font-weight: 700; letter-spacing: 0.04em; white-space: nowrap; }
    .fs-stat-label b { background: #222; color: #fff; padding: 0 2px; margin-right: 1px; }
    .fs-stat-value { width: 0.4in; height: 0.4in; margin: 4px auto 0; border: 1px solid #444; border-radius: 6px; box-shadow: inset 0 0 0 2px #fff, inset 0 0 0 3px #444; font-size: 16pt; line-height: 0.38in; }
    .fs-vitals { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 8px; }
    .fs-vital-value { border: 1px solid #555; border-radius: 4px; min-height: 0.22in; text-align: center; font-size: 10pt; line-height: 0.22in; }
    .fs-vital-label { text-align: center; font-family: Arial, sans-serif; font-size: 6.5pt; color: #444; padding-top: 1px; }
    .fs-stamina-row { display: flex; gap: 6px; align-items: flex-start; }
    .fs-shield { width: 0.62in; height: 0.68in; flex: 0 0 auto; }
    .fs-shield-label { text-align: center; font-size: 7pt; color: #444; }
    .fs-winded { font-size: 7.5pt; padding-top: 4px; }
    .fs-winded div { margin-bottom: 4px; }
    .fs-winded b { font-size: 8.5pt; }
    .fs-under-row { display: flex; justify-content: space-around; margin-top: 5px; font-size: 7.5pt; color: #444; text-align: center; }
    .fs-under-row b { display: block; font-size: 10pt; color: #1a1a1a; border-bottom: 1px solid #777; padding: 0 8px; }
    .fs-circle { width: 0.55in; height: 0.55in; margin: 2px auto; border: 2px solid #3a3a3a; border-radius: 50%; text-align: center; font-size: 15pt; line-height: 0.52in; }
    .fs-hex { display: block; width: 0.58in; height: 0.58in; margin: 2px auto; }
    .fs-resource-label { text-align: center; font-size: 11pt; border-bottom: 1px solid #999; margin: 0 4px; }
    .fs-resource-name { text-align: center; font-family: Arial, sans-serif; font-size: 6.5pt; color: #666; }
    .fs-square { width: 0.42in; height: 0.42in; margin: 2px auto 5px; border: 2px solid #3a3a3a; text-align: center; font-size: 14pt; line-height: 0.4in; }
    .fs-surge-note { font-size: 7pt; color: #333; margin: 2px 0; }

    .fs-overview-grid { display: grid; grid-template-columns: 2.95in 2.95in 1.78in; gap: 7px; align-items: start; margin-bottom: 7px; }
    .fs-overview-grid > * { min-height: 1in; }
    .fs-equipment-line { border: 1px solid #777; border-radius: 8px; margin: 6px 0; padding: 3px 4px; text-align: center; }
    .fs-equipment-line small { color: #555; font-size: 7pt; font-family: Arial, sans-serif; }
    .fs-kit-two { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .fs-kit-two .fs-equipment-line { margin: 0 0 6px; }
    .fs-kit-mods { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin: 2px 0 6px; }
    .fs-kit-damage { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; border-top: 1px solid #ccc; padding-top: 5px; margin-bottom: 6px; }
    .fs-kit-damage-title { text-align: center; font-family: Arial, sans-serif; font-size: 7pt; font-weight: 700; letter-spacing: 0.06em; margin-bottom: 2px; }
    .fs-kit-damage-row { display: flex; justify-content: space-around; }
    .fs-kit-tier { text-align: center; }
    .fs-kit-tier b { display: block; font-size: 11pt; font-weight: 400; }
    .fs-kit-tier .fs-tier-band { display: inline-block; padding: 0 4px; }
    .fs-condition-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
    .fs-condition-table th { font-weight: 400; font-family: Arial, sans-serif; font-size: 7.5pt; border-bottom: 1px solid #777; padding: 1px 4px; text-align: left; }
    .fs-condition-table td { padding: 2.5px 4px; min-height: 14px; }
    .fs-condition-table tr:nth-child(odd) td { background: #ececec; }
    .fs-footnote { font-size: 7pt; color: #444; margin: 4px 0 6px; }
    .fs-imm-weak { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; border-top: 1px solid #bbb; padding-top: 5px; text-align: center; }
    .fs-imm-weak b { display: block; font-family: Arial, sans-serif; font-size: 7.5pt; }
    .fs-potency-row { display: flex; gap: 5px; margin-bottom: 8px; }
    .fs-potency-row .fs-pill span { font-size: 12pt; }
    .fs-side-note h3 { display: flex; align-items: center; gap: 6px; font-size: 8pt; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; margin: 8px 0 3px; }
    .fs-side-note h3::before, .fs-side-note h3::after { content: ""; flex: 1; border-top: 1px solid #999; }
    .fs-side-note p { font-size: 8pt; margin: 3px 0; }

    .fs-features-two { column-count: 2; column-gap: 14px; column-rule: 1px solid #ccc; }
    .fs-feature { break-inside: avoid; margin: 0 0 8px; }
    .fs-feature h3 { margin: 0 0 2px; font-size: 9.5pt; }
    .fs-feature p { margin: 2px 0; }
    .fs-flavor { font-style: italic; margin: 2px 0 4px; }
    .fs-chipline { display: inline-block; color: #444; background: #eee; border: 1px solid #ccc; border-radius: 2px; padding: 0 4px; font-size: 7.5pt; margin: 1px 3px 1px 0; }

    .fs-culture-grid { display: grid; grid-template-columns: 1fr 1fr 1fr 1.2fr; gap: 8px; }
    .fs-inner-box { border: 1px solid #bbb; border-radius: 4px; padding: 5px 7px; }
    .fs-center-value { text-align: center; font-size: 10.5pt; border-bottom: 1px solid #999; margin: 2px 8px 4px; min-height: 15px; }
    .fs-inner-box ul { margin: 2px 0; padding-left: 16px; }
    .fs-mid-grid { display: grid; grid-template-columns: 2.55in 2.55in 2.6in; gap: 7px; margin-top: 7px; align-items: start; }
    .fs-name-pill { border: 1px solid #555; border-radius: 10px; text-align: center; padding: 3px; margin: 0 12px 8px; font-size: 10.5pt; min-height: 24px; }
    .fs-skill-note { text-align: center; font-size: 7.5pt; color: #555; margin: 0 0 6px; }
    .fs-skill-group { break-inside: avoid; margin-bottom: 9px; }
    .fs-skill-group h3 { font-size: 9pt; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; border-bottom: 2px solid #555; padding-bottom: 1px; margin: 0 0 5px; }
    .fs-skill-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1px 8px; }
    .fs-check-line { break-inside: avoid; margin-bottom: 3px; font-size: 8.5pt; }
    .fs-check-line span { display: inline-block; width: 13px; color: #555; }
    .fs-check-line span.fs-check-on { color: #1a1a1a; }

    .fs-abilities { column-count: 3; column-gap: 8px; }
    .fs-ability-card { position: relative; break-inside: avoid; background: #fff; border: 2.5px solid #999; border-radius: 10px; padding: 12px 9px 8px; margin: 0 0 8px; font-size: 8.5pt; }
    .fs-ability-kind { position: absolute; top: -7px; left: 0; right: 0; text-align: center; font-family: Arial, sans-serif; font-size: 7pt; font-weight: 800; letter-spacing: 0.14em; }
    .fs-ability-kind::after { content: ""; }
    .fs-tone-red .fs-ability-kind, .fs-tone-red .fs-flavor, .fs-tone-red .fs-action-type, .fs-tone-red .fs-cost { color: #e01b24; }
    .fs-tone-blue .fs-ability-kind, .fs-tone-blue .fs-flavor, .fs-tone-blue .fs-action-type, .fs-tone-blue .fs-cost { color: #00a9e0; }
    .fs-tone-green .fs-ability-kind, .fs-tone-green .fs-flavor, .fs-tone-green .fs-action-type, .fs-tone-green .fs-cost { color: #00a651; }
    .fs-tone-purple .fs-ability-kind, .fs-tone-purple .fs-flavor, .fs-tone-purple .fs-action-type, .fs-tone-purple .fs-cost { color: #a2119e; }
    .fs-tone-gray .fs-ability-kind, .fs-tone-gray .fs-flavor, .fs-tone-gray .fs-action-type, .fs-tone-gray .fs-cost { color: #555; }
    .fs-tone-red { border-color: #e01b24; } .fs-tone-red .fs-card-rule { color: #e01b24; }
    .fs-tone-blue { border-color: #00a9e0; } .fs-tone-blue .fs-card-rule { color: #00a9e0; }
    .fs-tone-green { border-color: #00a651; } .fs-tone-green .fs-card-rule { color: #00a651; }
    .fs-tone-purple { border-color: #a2119e; } .fs-tone-purple .fs-card-rule { color: #a2119e; }
    .fs-tone-gray { border-color: #999; } .fs-tone-gray .fs-card-rule { color: #777; }
    .fs-ability-kind { background: #fff; width: fit-content; margin: 0 auto; padding: 0 8px; }
    .fs-ability-card h3 { text-align: center; margin: 0; padding: 0 0.3in; font-size: 10.5pt; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: #1a1a1a; }
    .fs-card-rule { position: relative; height: 3px; border-top: 1px solid currentColor; border-bottom: 1px solid currentColor; margin: 3px 0 5px; }
    .fs-card-rule::after { content: "◆"; position: absolute; left: 50%; top: -3px; transform: translateX(-50%); background: #fff; font-size: 5.5pt; line-height: 9px; padding: 0 3px; }
    .fs-cost { position: absolute; right: 5px; top: 8px; width: 0.3in; height: 0.3in; border: 1.5px solid currentColor; border-radius: 50%; text-align: center; }
    .fs-cost b { display: block; font-size: 9pt; line-height: 1.5; }
    .fs-cost small { display: block; font-size: 4.5pt; font-family: Arial, sans-serif; letter-spacing: 0.08em; margin-top: -3px; }
    .fs-keyword-row { display: flex; justify-content: space-between; gap: 6px; margin: 2px 0; }
    .fs-keywords { font-weight: 700; color: #1a1a1a; }
    .fs-action-type { font-weight: 700; white-space: nowrap; }
    .fs-range-row { display: flex; justify-content: space-between; gap: 6px; margin: 1px 0 3px; color: #1a1a1a; }
    .fs-card-line { margin: 3px 0; color: #1a1a1a; }
    .fs-test { margin-top: 4px; color: #1a1a1a; }
    .fs-power-roll { font-weight: 700; margin-bottom: 2px; }
    .fs-test p, .fs-card-text p { margin: 2px 0; }
    .fs-card-text { color: #1a1a1a; margin-top: 3px; }
    .fs-tier { display: flex; gap: 5px; margin: 3px 0 3px 6px; align-items: flex-start; }
    .fs-tier-band { flex: 0 0 33px; border: 1px solid #1a1a1a; border-radius: 7px; text-align: center; font-size: 6.5pt; font-family: Arial, sans-serif; font-weight: 800; color: #1a1a1a; background: #fff; line-height: 11px; margin-top: 1px; }

    .fs-inventory-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 0; }
    .fs-inventory-grid > div + div { border-left: 1px solid #ccc; }
    .fs-inventory-col { padding: 0 8px; }
    .fs-inventory-item { break-inside: avoid; padding: 4px 0; font-size: 8.5pt; }
    .fs-inventory-item p { margin: 2px 0; }
    .fs-empty-box { min-height: 1.4in; }
    .fs-reference-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin-top: 7px; align-items: start; }
    @media screen { body { padding: 16px; } .fs-page { background: #e6e6e6; margin-bottom: 16px; box-shadow: 0 6px 24px rgba(0,0,0,0.18); } }
  </style>
</head>
<body>
  <section class="fs-page">
    <div class="fs-brand">
      <div class="fs-brand-center"><small>POWERED BY</small><span>DRAW STEEL</span><small>MADE WITH FORGE STEEL</small></div>
    </div>
    <div class="fs-top">
      <div class="fs-box">
        <div class="fs-name">${escapeHtml(printableValue(hero.name, "Unnamed Hero"))}</div>
        <div class="fs-name-label">Character Name</div>
        <div class="fs-field-grid">
          ${fieldBox("Ancestry", hero.ancestry)}
          ${fieldBox("Class", hero.class)}
          ${fieldBox("Career", hero.career?.career)}
          ${fieldBox("Subclass (Class Act)", hero.classTrack)}
        </div>
      </div>
      <div class="fs-box">
        <div class="fs-adv-top">
          <div class="fs-victories"><span>VICTORIES:</span><div class="fs-vic-track">${victoryCells}</div></div>
          <div class="fs-level"><small>LEVEL</small><strong>${escapeHtml(printableValue(hero.level, "1"))}</strong></div>
        </div>
        <div class="fs-adv-track">
          <div class="fs-pill"><small>WEALTH</small><span>${escapeHtml(printableValue(hero.wealth, "0"))}</span></div>
          <div class="fs-pill"><small>RENOWN</small><span>${escapeHtml(printableValue(hero.renown, "0"))}</span></div>
          <div class="fs-pill"><small>XP</small><span>${escapeHtml(printableValue(hero.xp, "0"))}</span></div>
        </div>
      </div>
    </div>
    <div class="fs-main-row fs-box">
      <div>
        <div class="fs-stats">
          ${statBox("IGHT", "M", hero.stats?.might)}
          ${statBox("GILITY", "A", hero.stats?.agility)}
          ${statBox("EASON", "R", hero.stats?.reason)}
          ${statBox("NTUITION", "I", hero.stats?.intuition)}
          ${statBox("RESENCE", "P", hero.stats?.presence)}
        </div>
        <div class="fs-vitals">
          ${vitalMini("Size", vitals.size)}
          ${vitalMini("Speed", vitals.speed)}
          ${vitalMini("Disengage", vitals.disengage)}
          ${vitalMini("Stability", vitals.stability)}
        </div>
      </div>
      <div>
        ${sectionTitle("STAMINA")}
        <div class="fs-stamina-row">
          <div>
            ${shieldSvg(vitals.currentStamina)}
            <div class="fs-shield-label">Current</div>
          </div>
          <div class="fs-winded">
            <div>◇ <b>Winded</b><br>&le; ${escapeHtml(String(windedValue))}</div>
            <div>◇ <b>Dying</b><br>0 to &minus;${escapeHtml(String(windedValue))}</div>
          </div>
        </div>
        <div class="fs-under-row">
          <div><b>&nbsp;</b>Temporary</div>
          <div><b>${escapeHtml(printableValue(vitals.staminaMax, "0"))}</b>Max</div>
        </div>
      </div>
      <div>
        ${sectionTitle("RECOVERIES")}
        <div class="fs-circle">${escapeHtml(printableValue(vitals.currentRecoveries))}</div>
        <div class="fs-under-row">
          <div><b>${escapeHtml(printableValue(vitals.recoveryValue, "-"))}</b>Stamina</div>
          <div><b>${escapeHtml(printableValue(vitals.recoveriesMax, "0"))}</b>Max</div>
        </div>
      </div>
      <div>
        ${sectionTitle("HEROIC RESOURCE")}
        ${hexSvg(hero.resource?.value)}
        <div class="fs-resource-label">${escapeHtml(resourceTitle)}</div>
        <div class="fs-resource-name">Name</div>
      </div>
      <div>
        ${sectionTitle("SURGES")}
        <div class="fs-square">${escapeHtml(printableValue(hero.surges))}</div>
        <div class="fs-surge-note">1 Surge = Damage <b>+${escapeHtml(String(maxStat))}</b></div>
        <div class="fs-surge-note">2 Surges = Potency +1</div>
      </div>
    </div>
    <div class="fs-overview-grid">
      <div class="fs-box">
        ${sectionTitle("EQUIPMENT AND MODIFIERS")}
        ${kitHasData ? `
          <div class="fs-equipment-line">${escapeHtml(printableValue(kit.name))}<br><small>Kit</small></div>
          <div class="fs-kit-two">
            <div class="fs-equipment-line">${escapeHtml(printableValue(kit.weapon))}<br><small>Weapon / Implement</small></div>
            <div class="fs-equipment-line">${escapeHtml(printableValue(kit.armor))}<br><small>Armor / Ward</small></div>
          </div>
          <div class="fs-kit-mods">
            ${vitalMini("Speed", kit.speed)}
            ${vitalMini("Disengage", kit.disengage)}
            ${vitalMini("Stamina", kit.stamina)}
            ${vitalMini("Stability", kit.stability)}
            ${vitalMini("Melee Dist.", kit.meleeDistance)}
            ${vitalMini("Ranged Dist.", kit.rangedDistance)}
          </div>
          ${kitHasMeleeDamage || kitHasRangedDamage ? `
            <div class="fs-kit-damage">
              <div>
                <div class="fs-kit-damage-title">Melee Damage Bonus</div>
                <div class="fs-kit-damage-row">${kitDamageTiers("melee")}</div>
              </div>
              <div>
                <div class="fs-kit-damage-title">Ranged Damage Bonus</div>
                <div class="fs-kit-damage-row">${kitDamageTiers("ranged")}</div>
              </div>
            </div>
          ` : ""}
        ` : ""}
        ${(hero.bonuses || []).map((bonus) => `<div class="fs-equipment-line">${renderRichText(bonus.bonus || "")}<br><small>${renderRichText(bonus.source || "")}</small></div>`).join("") || (kitHasData ? "" : '<div class="fs-empty-box"></div>')}
      </div>
      <div class="fs-box">
        ${sectionTitle("CONDITIONS")}
        <table class="fs-condition-table"><thead><tr><th>Condition</th><th style="text-align:center;">End of Turn</th><th style="text-align:center;">Save Ends*</th></tr></thead><tbody>
          ${conditions.map((condition) => `<tr><td>${escapeHtml(condition)}&nbsp;</td><td style="text-align:center;">◇</td><td style="text-align:center;">◇</td></tr>`).join("")}
        </tbody></table>
        <p class="fs-footnote">* Save Ends = <b>6</b> or higher on 1d10 at the end of your turn removes the effect.</p>
        <div class="fs-imm-weak">
          <div><b>Immunities</b>${escapeHtml(immunities.join(", ") || "None")}</div>
          <div><b>Weaknesses</b>${escapeHtml(vulnerabilities.join(", ") || "None")}</div>
        </div>
      </div>
      <div class="fs-box fs-side-note">
        ${sectionTitle("POTENCY")}
        <div class="fs-potency-row">
          <div class="fs-pill"><small>WEAK</small><span>${escapeHtml(String(maxStat - 2))}</span></div>
          <div class="fs-pill"><small>AVERAGE</small><span>${escapeHtml(String(maxStat - 1))}</span></div>
          <div class="fs-pill"><small>STRONG</small><span>${escapeHtml(String(maxStat))}</span></div>
        </div>
        <h3>Your Turn</h3>
        <p>Each creature can take a move action, a maneuver, and a main action on their turn — in any order.</p>
        <p>You can also take <b>one triggered action per round</b> when the trigger happens. There is no limit to the number of free triggered actions you can take.</p>
      </div>
    </div>
    <div class="fs-box">
      ${sectionTitle("CLASS FEATURES")}
      <div class="fs-features-two">${(sheetState.features || []).slice(0, 8).map(renderPrintableFeature).join("") || '<div class="fs-empty-box"></div>'}</div>
    </div>
  </section>

  <section class="fs-page">
    <div class="fs-box" style="margin-bottom:7px;">
      ${sectionTitle("CULTURE")}
      <div class="fs-culture-grid">
        <div class="fs-inner-box">${miniHeading("Culture Name")}<div class="fs-center-value">${escapeHtml(printableValue(hero.culture?.culture))}</div></div>
        <div class="fs-inner-box">${miniHeading("Environment")}<div class="fs-center-value">${escapeHtml(printableValue(hero.culture?.environment))}</div></div>
        <div class="fs-inner-box">${miniHeading("Organization")}<div class="fs-center-value">${escapeHtml(printableValue(hero.culture?.organization))}</div>${miniHeading("Upbringing")}<div class="fs-center-value">${escapeHtml(printableValue(hero.culture?.upbringing))}</div></div>
        <div class="fs-inner-box">${miniHeading("Languages")}<ul>${languages.map((lang) => `<li>${escapeHtml(lang)}</li>`).join("") || "<li>&nbsp;</li>"}</ul></div>
      </div>
    </div>
    <div class="fs-mid-grid">
      <div>
        <div class="fs-box">
          ${sectionTitle("CAREER")}
          <div class="fs-name-pill">${escapeHtml(printableValue(hero.career?.career))}</div>
          ${miniHeading("Inciting Incident")}
          <div class="fs-center-value">${escapeHtml(printableValue(hero.career?.incitingIncident))}</div>
        </div>
        <div class="fs-box" style="margin-top:7px;">${sectionTitle("COMMON THINGS")}${commonThings.map(renderPrintableCommonThing).join("") || '<div class="fs-empty-box"></div>'}</div>
      </div>
      <div>
        <div class="fs-box">
          ${sectionTitle("COMPLICATION")}
          <div class="fs-name-pill">${escapeHtml(printableValue(hero.complication))}</div>
        </div>
        <div class="fs-box" style="margin-top:7px;">${sectionTitle("ANCESTRY TRAITS AND PERKS")}${(sheetState.features || []).slice(8).map(renderPrintableFeature).join("") || '<div class="fs-empty-box"></div>'}</div>
      </div>
      <div class="fs-box">
        ${sectionTitle("SKILLS")}
        <p class="fs-skill-note">Have 1+ skills that apply to a test? +2 bonus</p>
        ${renderPrintableSkills()}
      </div>
    </div>
  </section>

  <section class="fs-page">
    <div class="fs-abilities">${actions.map(({ action, type }) => renderPrintableActionCard(action, type)).join("") || '<div class="fs-box fs-empty-box"></div>'}</div>
  </section>

  <section class="fs-page">
    <div class="fs-box">
      ${sectionTitle("INVENTORY")}
      <div class="fs-inventory-grid">${renderPrintableInventory(inventoryData)}</div>
    </div>
    <div class="fs-reference-grid">
      <div class="fs-box">${sectionTitle("HIRELINGS")}${(hero.hirelings || []).map((hireling) => `<p><b>${escapeHtml(hireling.name || "Hireling")}</b> ${escapeHtml((hireling.skills || []).join(", "))}<br>${renderRichText(hireling.notes || "")}</p>`).join("") || '<div class="fs-empty-box"></div>'}</div>
      <div class="fs-box">${sectionTitle("NOTES")}<div class="fs-empty-box"></div></div>
    </div>
  </section>
</body>
</html>`;
}

async function exportPrintableCharacterSheet() {
  if (!isCurrentUserGm()) return;
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    showChatToast("Allow popups to export the sheet");
    return;
  }
  printWindow.document.write("<!doctype html><title>Preparing character sheet...</title><body>Preparing character sheet...</body>");
  printWindow.document.close();

  const inventoryData = await fetchInventoryForExport();
  const html = buildPrintableCharacterSheetHtml(inventoryData);
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => printWindow.print(), 300);
}

function bindExportButtons() {
  if (!isCurrentUserGm()) return;
  document.getElementById("export-skills-btn")?.addEventListener("click", exportSkillsForLlm);
  document.getElementById("export-character-sheet-btn")?.addEventListener("click", exportPrintableCharacterSheet);
}

async function ready() {
  activeCharacter = document.body.dataset.character || "";
  setupTabbing();
  bindEditToggle();
  bindAutoSave();
  bindExportButtons();
  await loadSheet();
  startStaminaSync();
  startHeroTokenSync();
  startSheetSync();
  // The sheet is loaded and drawn. The page-start check (vtt ui/__tests__/pages-start.test.mjs) waits for this.
  document.documentElement.dataset.sheetStarted = "1";
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushPendingSheetSave();
    }
  });
  window.addEventListener("pagehide", () => {
    flushPendingSheetSave({ keepalive: true });
    stopStaminaSync();
    stopHeroTokenSync();
    stopSheetSync();
  });
}

// Start now if the page is already ready (it is, whenever anything above made this file finish late).
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
else ready();
