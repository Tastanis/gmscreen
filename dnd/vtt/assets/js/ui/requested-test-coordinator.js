import { autoTestRoll, skillBonusFromSkills } from './hiding.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function key(value) {
  return String(value ?? '').trim().toLowerCase();
}

function createId(prefix = 'requested-test') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function buildRequestedTestUnits(spec, getProfile, getOwnerId) {
  const enriched = [];
  for (const target of Array.isArray(spec?.targets) ? spec.targets : []) {
    if (!target?.id) continue;
    const profile = await getProfile(target.id);
    const stats = profile?.stats && typeof profile.stats === 'object' ? profile.stats : {};
    // One side of an opposed test may roll its own characteristic and skill (a search against those hiding).
    const attribute = target.attribute || spec?.attribute || 'Might';
    const skill = String(target.skill ?? spec?.skill ?? '').trim();
    enriched.push({
      target: clone(target),
      profile: { name: profile?.name || target.name || 'Creature', stats: clone(stats) || {} },
      attribute,
      skill,
      skillBonus: skill ? skillBonusFromSkills(profile?.skills, skill) : 0,
      label: target.label || '',
      bonus: Number.parseInt(stats[key(attribute)] ?? 0, 10) || 0,
      recipientId: key(getOwnerId(target.id)) || '__gm__',
    });
  }
  const mode = spec?.rollMode || 'individual';
  if (mode === 'singleHighest') {
    const representative = enriched.reduce((best, item) => !best || item.bonus > best.bonus ? item : best, null);
    return representative ? [{ representative, members: enriched }] : [];
  }
  if (mode === 'groupByAttribute') {
    const groups = new Map();
    for (const item of enriched) {
      // Keep ownership in the grouping key. Equal stats owned by different
      // players must not silently assign one player's roll to another player.
      const groupKey = `${item.bonus}:${item.recipientId}`;
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(item);
    }
    return Array.from(groups.values()).map((members) => ({ representative: members[0], members }));
  }
  return enriched.map((item) => ({ representative: item, members: [item] }));
}

export function createRequestedTestCoordinator({
  enabled = true,
  getCurrentUserId,
  getSceneId,
  getProfile,
  getOwnerId,
  getPlacement,
  submitCommand,
  rollRequestedTest,
  cancelRequestedTestRoll = () => {},
  applyContinuation,
  refundContinuation = async () => {},
  getRollContext = () => ({}),
  onError = (error) => console.warn('[RequestedTest]', error),
} = {}) {
  const batches = new Map();
  const rolling = new Set();
  const applying = new Set();
  let snapshot = { state: { requestedTests: {} } };
  let waitingHost = null;
  let activeRollId = null;

  function records() {
    return Object.values(snapshot?.state?.requestedTests ?? {}).filter(Boolean);
  }

  function currentUserId() {
    return key(getCurrentUserId?.());
  }

  async function command(type, record, payload = {}) {
    return submitCommand(type, record.sceneId || getSceneId(), record.id, payload);
  }

  function closeWaiting() {
    waitingHost?.remove();
    waitingHost = null;
  }

  function renderWaiting(batchId, count, completed) {
    closeWaiting();
    const host = document.createElement('div');
    host.className = 'vtt-requested-test-waiting';
    host.innerHTML = `
      <section class="vtt-requested-test-waiting__panel" role="status">
        <strong>Waiting for requested tests</strong>
        <span>${completed} of ${count} accepted</span>
        <div>
          <button type="button" data-requested-test-recall>Make myself</button>
          <button type="button" data-requested-test-cancel>Cancel</button>
        </div>
      </section>`;
    // Who was meant to roll and was not on the VTT page (a sheet-only player, a tab in the background): the server
    // sent theirs to the Director. Said here in a line, so "0 of 2 accepted" is not a mystery.
    const skipped = records().filter((record) => record?.test?.batchId === batchId && record.wantedRecipientId && record.wantedRecipientId !== record.recipientId)
      .map((record) => (Array.isArray(record.targetNames) && record.targetNames.length ? record.targetNames.join(', ') : String(record.wantedRecipientId)));
    if (skipped.length) {
      const line = document.createElement('span');
      line.dataset.requestedTestSkipped = '';
      line.textContent = `Not on the VTT page, so it came to you: ${[...new Set(skipped)].join(', ')}`;
      host.querySelector('section')?.insertBefore(line, host.querySelector('section > div'));
    }
    document.body.appendChild(host);
    waitingHost = host;
    host.dataset.batchId = batchId;
    host.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-requested-test-recall]')) recallBatch(batchId);
      if (target?.closest('[data-requested-test-cancel]')) cancelBatch(batchId);
    });
  }

  async function recallBatch(batchId) {
    const pending = records().filter((record) => record?.test?.batchId === batchId && record.status === 'pending');
    await Promise.allSettled(pending.map((record) => command('requestedTest.reassign', record)));
  }

  async function cancelBatch(batchId) {
    const active = records().filter((record) => record?.test?.batchId === batchId && !['canceled', 'completed'].includes(record.status));
    await Promise.allSettled(active.map((record) => command('requestedTest.cancel', record)));
  }

  function onEscape(event) {
    if (event.key !== 'Escape' || !waitingHost) return;
    const batchId = waitingHost.dataset.batchId;
    if (batchId) cancelBatch(batchId);
  }
  document.addEventListener('keydown', onEscape);

  async function createRequests(spec) {
    if (!enabled) return { canceled: true, reason: 'disabled' };
    const units = await buildRequestedTestUnits(spec, getProfile, getOwnerId);
    if (!units.length) return { canceled: true, reason: 'no-targets' };
    const batchId = createId('requested-test-batch');
    const sceneId = getSceneId();
    const requestIds = [];
    const promise = new Promise((resolve) => batches.set(batchId, { resolve, requestIds, creating: true }));
    try {
      for (let index = 0; index < units.length; index += 1) {
        const unit = units[index];
        const requestId = createId('requested-test');
        requestIds.push(requestId);
        await submitCommand('requestedTest.create', sceneId, requestId, {
          request: {
            recipientId: unit.representative.recipientId,
            abilityName: spec.abilityName || 'Ability',
            sourcePlacementId: spec.sourcePlacementId || null,
            attribute: unit.representative.attribute || spec.attribute || 'Might',
            rollMode: spec.rollMode || 'individual',
            targetIds: unit.members.map((item) => item.target.id),
            targetNames: unit.members.map((item) => item.target.name || 'Creature'),
            test: {
              batchId, index, count: units.length,
              label: unit.representative.label || spec.label || `${spec.attribute || 'Might'} test`,
              ...(unit.representative.skill ? { skill: unit.representative.skill, skillBonus: unit.representative.skillBonus } : {}),
              // A creature with no player: rolled without a window, wherever the request lands.
              ...(spec.autoRollUnowned === true && unit.representative.recipientId === '__gm__' ? { auto: true } : {}),
              prompt: spec.prompt || '', rollFormula: spec.rollFormula || '2d10',
              bonus: Number(spec.bonus) || 0, edge: Number(spec.edge) || 0, bane: Number(spec.bane) || 0,
              profile: unit.representative.profile,
              representativeId: unit.representative.target.id,
              representativeName: unit.representative.target.name || 'Creature',
            },
            continuation: { ...(clone(spec.continuation) || {}), batchId },
            resourceReservation: clone(spec.resourceReservation),
          },
        });
      }
    } catch (error) {
      batches.delete(batchId);
      await Promise.allSettled(requestIds.map((id) => submitCommand(
        'requestedTest.cancel', sceneId, id, {}
      )));
      onError(error);
      return { canceled: true, requestIds };
    }
    const batch = batches.get(batchId);
    if (batch) batch.creating = false;
    processSnapshot(snapshot).catch(onError);
    return promise;
  }

  // The test has been made and handed in: said for each creature it was rolled for, as an ability that has finished
  // is ("actionResolved"). The board's bleeding rule hangs on it: a test using Might or Agility (bleeding-rules.js).
  function sayTestsResolved(record) {
    try {
      const fire = getRollContext(record)?.fireTriggerEvent;
      if (typeof fire !== 'function' || !record?.attribute) return;
      const ids = Array.isArray(record.targetIds) && record.targetIds.length ? record.targetIds : [record.test?.representativeId];
      for (const actorId of ids.filter(Boolean)) {
        fire({ eventType: 'actionResolved', payload: { actorId, actionId: '', actionName: record.abilityName || `${record.attribute} test`, actionKind: '', rolledWith: [record.attribute], test: true } });
      }
    } catch (error) {
      onError(error);
    }
  }

  async function resolveAsRecipient(record) {
    if (rolling.has(record.id)) return;
    rolling.add(record.id);
    // A roll made without a window is not "the roll that is open": a window open for another creature stays open.
    const windowed = record.test?.auto !== true;
    if (windowed) activeRollId = record.id;
    try {
      const test = record.test || {};
      if (test.auto === true) {
        const stats = test.profile?.stats && typeof test.profile.stats === 'object' ? test.profile.stats : {};
        const rolled = autoTestRoll({
          bonus: (Number.parseInt(stats[key(record.attribute)] ?? 0, 10) || 0) + (Number(test.bonus) || 0) + (Number(test.skillBonus) || 0),
          edge: test.edge, bane: test.bane,
        });
        await command('requestedTest.resolve', record, {
          result: {
            tier: rolled.tier, total: rolled.total, dice: rolled.dice, bonus: rolled.bonus, edgeCount: rolled.edge, baneCount: rolled.bane,
            rollerTokenId: test.representativeId, rollerTokenName: test.representativeName, targetIds: record.targetIds, auto: true,
          },
        });
        sayTestsResolved(record);
        return;
      }
      const result = await rollRequestedTest({
        profile: test.profile || {},
        target: getPlacement(test.representativeId) || { id: test.representativeId, name: test.representativeName },
        targetId: test.representativeId,
        targetName: test.representativeName,
        attribute: record.attribute,
        label: `${test.label || record.attribute} (${Number(test.index || 0) + 1} of ${Number(test.count || 1)})`,
        prompt: test.prompt,
        skill: test.skill || '',
        skillBonus: test.skillBonus || 0,
        rollFormula: test.rollFormula,
        bonus: test.bonus,
        edge: test.edge,
        bane: test.bane,
        context: getRollContext(record),
      });
      if (result?.canceled) {
        await command('requestedTest.cancel', record);
        return;
      }
      await command('requestedTest.resolve', record, {
        result: {
          tier: result.tier, total: result.total, dice: result.dice,
          bonus: result.bonus, edgeCount: result.edge, baneCount: result.bane,
          rollerTokenId: test.representativeId, rollerTokenName: test.representativeName,
          targetIds: record.targetIds,
        },
      });
      sayTestsResolved(record);
    } catch (error) {
      if (error?.status !== 409) onError(error);
    } finally {
      rolling.delete(record.id);
      if (activeRollId === record.id) activeRollId = null;
    }
  }

  async function claimRecords(group) {
    if (!group.length) return [];
    try {
      await command('requestedTest.claim', group[0]);
      return group;
    } catch (error) {
      if (error?.status !== 409) onError(error);
      return [];
    }
  }

  async function completeRecords(group) {
    await Promise.allSettled(group.map((record) => command('requestedTest.complete', record)));
  }

  async function processInitiatorBatch(batchId, group) {
    if (applying.has(batchId)) return;
    const local = batches.get(batchId);
    if (local?.creating) return;
    if (!local && group.every((record) => record.status === 'applying')) return;
    if (group.some((record) => record.status === 'canceled')) {
      applying.add(batchId);
      await cancelBatch(batchId);
      closeWaiting();
      batches.delete(batchId);
      const requestIds = group.map((record) => record.id);
      if (local) {
        local.resolve({ canceled: true, requestIds });
      } else {
        await refundContinuation(group[0]);
        await completeRecords(group);
      }
      applying.delete(batchId);
      return;
    }
    const count = Number(group[0]?.test?.count || group.length);
    const resolved = group.filter((record) => record.status === 'resolved');
    renderWaiting(batchId, count, resolved.length);
    if (group.length < count || resolved.length !== count) return;
    applying.add(batchId);
    const claimed = await claimRecords(resolved);
    if (claimed.length !== count) {
      applying.delete(batchId);
      return;
    }
    closeWaiting();
    const results = claimed.map((record) => ({
      ...(record.result || {}), requestId: record.id, targetIds: record.targetIds || [],
    }));
    if (local) {
      batches.delete(batchId);
      local.resolve({ canceled: false, results, requestIds: claimed.map((record) => record.id) });
    } else {
      for (const record of claimed) {
        await applyContinuation(record, getRollContext(record));
      }
      await completeRecords(claimed);
    }
    applying.delete(batchId);
  }

  async function processSnapshot(nextSnapshot) {
    snapshot = nextSnapshot || snapshot;
    const userId = currentUserId();
    if (activeRollId) {
      const active = records().find((record) => record.id === activeRollId);
      if (!active || active.status !== 'pending' || key(active.recipientId) !== userId) {
        cancelRequestedTestRoll();
      }
    }
    for (const record of records()) {
      if (record.status === 'pending' && key(record.recipientId) === userId) resolveAsRecipient(record);
    }
    const initiated = records().filter((record) => key(record.initiatorId) === userId);
    const groups = new Map();
    for (const record of initiated) {
      const batchId = record?.test?.batchId || record.id;
      if (!groups.has(batchId)) groups.set(batchId, []);
      groups.get(batchId).push(record);
    }
    for (const [batchId, group] of groups) processInitiatorBatch(batchId, group);
  }

  async function complete(requestIds = []) {
    const wanted = new Set(requestIds);
    const byId = new Map(records().map((record) => [record.id, record]));
    await completeRecords(Array.from(wanted).map((id) => byId.get(id) || {
      id, sceneId: getSceneId(),
    }));
  }

  return { requestTest: createRequests, processSnapshot, complete, recallBatch, cancelBatch, destroy: () => document.removeEventListener('keydown', onEscape) };
}
