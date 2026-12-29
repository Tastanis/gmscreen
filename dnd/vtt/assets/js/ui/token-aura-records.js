// Each ability owns one change in size. Recasting replaces its contribution.
// Recalculate from the base so removing a capped bonus cannot shrink the aura too far.
export function resizeAuraRecord(record, { change, expire } = {}) {
  const previous = Array.isArray(record?.growth) ? record.growth : [];
  const growth = previous.filter(entry => entry?.key && (expire !== 'combatEnd' || !['combatEnd','turnStart'].includes(entry.until))
    && (!expire || expire !== entry.until) && (!change || entry.key !== change.key));
  if (!change && previous.length === growth.length) return record;
  if (change) growth.push(change);
  const baseRadius = Number.parseInt(record.baseRadius ?? record.radius, 10) || 1;
  const radius = Math.max(1, Math.min(20, baseRadius + growth.reduce((sum, item) => sum + (Number(item.by) || 0), 0)));
  return { ...record, baseRadius, growth, radius };
}

export function normalizeAutomationAuraId(value) {
  return String(value || '').trim();
}

export function createAutomationAuraId(automation = {}, payload = {}) {
  const explicit = normalizeAutomationAuraId(payload.auraId || payload.id || automation.id);
  if (explicit) return explicit;
  const abilityId = normalizeAutomationAuraId(automation.abilityId);
  const sourceId = normalizeAutomationAuraId(automation.sourceId || payload.placementId);
  const abilityName = normalizeAutomationAuraId(automation.abilityName || 'Aura')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return [sourceId, abilityId || abilityName || 'aura'].filter(Boolean).join(':');
}

export function cloneAutomationAuraRecord(record) {
  if (!record || typeof record !== 'object') return null;
  const automation = record.automation && typeof record.automation === 'object'
    ? record.automation
    : null;
  if (!automation) return null;
  const id = normalizeAutomationAuraId(record.id) || createAutomationAuraId(automation);
  return {
    id,
    enabled: record.enabled !== false,
    radius: Math.max(1, Math.min(20, Number.parseInt(record.radius, 10) || 1)),
    color: typeof record.color === 'string' && record.color ? record.color : '#3b82f6',
    automation,
    legacy: Boolean(record.legacy),
  };
}

export function getAutomationAuraRecords(placement, { includeDisabled = false } = {}) {
  if (!placement || typeof placement !== 'object') return [];
  const records = [];
  const manualAura = placement.aura && typeof placement.aura === 'object' ? placement.aura : null;
  if (manualAura?.automation && (includeDisabled || manualAura.enabled !== false)) {
    const legacyRecord = cloneAutomationAuraRecord({
      id: '__legacy__',
      enabled: manualAura.enabled !== false,
      radius: manualAura.radius,
      color: manualAura.color,
      automation: manualAura.automation,
      legacy: true,
    });
    if (legacyRecord) records.push(legacyRecord);
  }
  const stored = Array.isArray(placement.automationAuras) ? placement.automationAuras : [];
  stored.forEach((record) => {
    if (!includeDisabled && record?.enabled === false) return;
    const normalized = cloneAutomationAuraRecord(record);
    if (normalized) records.push(normalized);
  });
  return records;
}

export function getRenderableAurasForPlacement(placement) {
  if (!placement || typeof placement !== 'object') return [];
  const result = [];
  const manualAura = placement.aura && typeof placement.aura === 'object' ? placement.aura : null;
  if (manualAura?.enabled) {
    result.push({
      id: 'manual',
      radius: manualAura.radius,
      color: manualAura.color || '#3b82f6',
    });
  }
  const current = Number.parseInt(placement.hp?.current ?? placement.hp, 10);
  const dying = Number.isFinite(current) && current <= 0;
  getAutomationAuraRecords(placement).forEach((record) => {
    if (record.legacy && manualAura?.enabled) return;
    // An aura that goes along with another (the Null Field's options) has no ring of its own; one that ends while its
    // owner is dying is not drawn then.
    if (record.automation?.followsAura) return;
    if (record.automation?.requires?.notDying && dying) return;
    result.push({
      id: `automation:${record.id}`,
      radius: record.radius,
      color: record.color,
    });
  });
  return result;
}
