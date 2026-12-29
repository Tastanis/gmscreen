// Timed changes to a creature's own numbers (November 26, 2026): "your stability increases by 1 until the start of
// your next turn" (Acolyte of Earth), "+1 bonus to saving throws", "each characteristic treated as 1 higher for the
// purpose of resisting potencies" (Swarm of Spirits), an animal form's Stability.
//
// They ride the same thing a timed roll bonus or a speed bonus rides: a shown hiddenEffect condition on the token
// whose rider carries the numbers (the runner's `buff` effect). So they have a label with an x, end with the
// condition's duration, show to every page, and several add up (Acolyte of Earth: "this benefit is cumulative").
//
// Pure: the board asks this for Stability (forced movement), for the save window's bonus and for a potency check.

export const STAT_BONUS_FIELDS = Object.freeze(['stabilityBonus', 'saveBonus', 'potencyResist']);

const whole = (value) => Number.parseInt(value, 10) || 0;

// Evaluate the current occupants only when the save window opens. These
// contributions live in that one prompt, never on the token or sheet.
export async function standingSaveBonuses(standing, stats, ruleOnMissing) {
  const out = [];
  for (const { label, rules } of standing) {
    const saveBonus = whole(rules?.saveBonus);
    if (!saveBonus) continue;
    const check = rules.ifBelow;
    if (check) {
      const raw = stats?.[check.attribute.toLowerCase()] ?? stats?.[check.attribute];
      const value = raw == null || String(raw).trim() === '' ? NaN : Number(raw);
      if (Number.isFinite(value)) {
        if (value >= check.threshold) continue;
      } else if (!await ruleOnMissing?.({ ...check, label, saveBonus })) continue;
    }
    out.push({ label, rider: { saveBonus } });
  }
  return out;
}

/** The total of each bonus over a token's conditions, and which labels gave each. */
export function statBonusesOf(conditions) {
  const out = { stability: 0, save: 0, potencyResist: 0, labels: { stability: [], save: [], potencyResist: [] } };
  const take = (key, amount, label) => {
    if (!amount) return;
    out[key] += amount;
    if (label && !out.labels[key].includes(label)) out.labels[key].push(label);
  };
  for (const condition of Array.isArray(conditions) ? conditions : []) {
    const rider = condition?.rider;
    if (!rider || typeof rider !== 'object') continue;
    const label = String(condition.label || condition.name || '').trim();
    take('stability', whole(rider.stabilityBonus), label);
    take('save', whole(rider.saveBonus), label);
    take('potencyResist', whole(rider.potencyResist), label);
  }
  return out;
}

/** A number with its sign, as a bonus or a penalty is written: "+2", "-1", "+0". */
export function signed(value) {
  const amount = Number.parseInt(value, 10) || 0;
  return `${amount < 0 ? '-' : '+'}${Math.abs(amount)}`;
}

/** "+1 (Swarm of Spirits)" for a chat line or a panel. Empty when there is no bonus. */
export function statBonusNote(bonuses, key) {
  const amount = bonuses?.[key] || 0;
  if (!amount) return '';
  const labels = bonuses.labels?.[key] || [];
  return `${amount > 0 ? '+' : ''}${amount}${labels.length ? ` (${labels.join(', ')})` : ''}`;
}
