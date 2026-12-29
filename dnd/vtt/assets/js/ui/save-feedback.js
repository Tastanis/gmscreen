export function describeSaveFailure(error, source = 'change') {
  const status = Number(error?.status) || 0;
  const rawReason = String(error?.message || error?.reason || '').trim();
  const reason = rawReason === 'checkpoint_preview_stale'
    ? 'The board changed after the preview. Create a fresh checkpoint preview before restoring.' : rawReason;
  if (status === 401) return `${source}: sign in again. ${reason}`.trim();
  if (status >= 400 && status < 500 && ![408, 429].includes(status)) {
    return `${source} rejected: ${reason || `HTTP ${status}`}`;
  }
  return `${source}: acceptance is unconfirmed. ${reason || 'Check your connection and refresh to reconcile the board.'}`;
}

function actionLabel(type = 'Change', field) {
  if (type === 'environment.set') {
    return ({ walls: 'Walls and floors', terrain: 'Terrain', zones: 'Terrain zones', exploration: 'Explored fog' })[field] || 'Map edit';
  }
  return ({ 'token.move': 'Token movement', 'placement.batch': 'Token changes', 'checkpoint.restorePositions': 'Checkpoint position restore', 'checkpoint.restoreLayout': 'Checkpoint layout restore',
    'environment.terrain.patch': 'Terrain', 'environment.portal.set': 'Door change',
    'drawing.upsert': 'Drawing', 'drawing.remove': 'Drawing removal',
    'template.upsert': 'Template', 'template.remove': 'Template removal',
    'level.user.set': 'Viewed floor', 'level.config.set': 'Floor configuration', 'level.delete': 'Floor deletion',
    'combat.transition': 'Combat action' })[type] || String(type).replaceAll('.', ' ');
}

export function createSaveFeedbackState() {
  const pending = new Map(), failures = new Map();
  let lastAccepted = '', lastField;
  return {
    update(entry) {
      const id = entry.operationId;
      if (entry.status === 'sending') pending.set(id, entry);
      else {
        pending.delete(id);
        if (entry.status === 'superseded') { failures.delete(id); return; }
        if (entry.status === 'accepted') { failures.delete(id); lastAccepted = entry.type; lastField = entry.field; }
        else failures.set(id, entry);
      }
      while (failures.size > 20) failures.delete(failures.keys().next().value);
    },
    dismiss() { failures.clear(); },
    snapshot: () => ({ pending: [...pending.values()], failures: [...failures.values()], lastAccepted, lastField }),
  };
}

export function mountSaveFeedback(root, { slowAfter = 1500, now = () => Date.now() } = {}) {
  const state = createSaveFeedbackState();
  if (!root) return { update() {}, report() {} };
  const summary = root.querySelector('summary'), list = root.querySelector('[data-save-feedback-list]');
  const dismiss = root.querySelector('[data-dismiss-save-issues]');
  const doc = root.ownerDocument;
  let slowTimer = null;
  root.addEventListener('toggle', () => {
    if (!root.open) return;
    const navigation = root.closest('[data-map-navigation-root]');
    const help = navigation?.querySelector('[data-navigation-help]');
    if (help) help.hidden = true;
    navigation?.querySelector('[data-map-navigation="help"]')?.setAttribute('aria-expanded', 'false');
  });
  function render() {
    const snapshot = state.snapshot();
    // Overlapping quick saves must not inherit the age of one long request.
    clearTimeout(slowTimer);
    const time = now();
    const slow = snapshot.pending.filter(entry => entry.showAt <= time);
    const next = snapshot.pending.find(entry => entry.showAt > time);
    if (next) slowTimer = setTimeout(render, next.showAt - time);
    const count = snapshot.failures.length;
    root.dataset.hasFailure = String(count > 0);
    dismiss.hidden = count === 0;
    root.hidden = !slow.length && !count;
    if (root.hidden) {
      root.open = false;
      return;
    }
    summary.textContent = [slow.length && `Saving ${slow.length}…`,
      count && `${count} ${slow.length ? 'earlier ' : ''}save issue${count === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
    list.replaceChildren();
    if (slow.length) {
      const item = doc.createElement('p');
      item.textContent = 'Waiting for confirmation of ' + [...new Set(slow.map(entry => actionLabel(entry.type, entry.field)))].join(', ') + '.';
      list.append(item);
    }
    for (const entry of snapshot.failures) {
      const item = doc.createElement('p');
      item.textContent = describeSaveFailure({ status: entry.httpStatus, reason: entry.reason }, actionLabel(entry.type, entry.field));
      list.append(item);
    }
    const accepted = doc.createElement('p');
    accepted.textContent = snapshot.lastAccepted ? `Last accepted change: ${actionLabel(snapshot.lastAccepted, snapshot.lastField)}.`
      : 'No changes submitted in this tab yet.';
    list.append(accepted);
  }
  dismiss.addEventListener('click', () => { state.dismiss(); render(); root.open = false; });
  render();
  return {
    update(entry) {
      state.update(entry.status === 'sending' ? { ...entry, showAt: now() + slowAfter } : entry);
      render();
    },
    report(error, source) {
      if (error?.operationId) return;
      state.update({ operationId: `local:${source}`, type: source, status: 'failed', httpStatus: error?.status, reason: error?.message });
      render();
    },
  };
}
