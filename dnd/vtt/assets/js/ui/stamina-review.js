function display([current, max, temp]) {
  return `${current ?? '–'}/${max ?? '–'}${temp ? ` + ${temp} temporary` : ''}`;
}

// Only the Director gets this element. Keep the last decision local to this
// page. Any change to the token, the scene or either value reopens review.
export function createStaminaReview(root, { confirm, repair }) {
  if (!root) return () => {};
  const summary = root.querySelector('summary');
  const list = root.querySelector('[data-stamina-differences]');
  const status = root.querySelector('[role="status"]');
  const dismissed = new Map();
  let previous = '', working = false, latest = [];
  root.querySelector('[data-dismiss-stamina-review]').addEventListener('click', () => {
    if (working) return;
    for (const row of latest) dismissed.set(row.profileId, row.key);
    render(latest);
  });

  async function choose(row, use = 'sheet') {
    if (working) return;
    working = true;
    status.textContent = '';
    let result = '';
    try {
      const message = use === 'token'
        ? `Change ${row.name}’s sheet from ${display(row.sheet)} to ${display([row.board[0], row.sheet[1], row.board[2]])} using the token on ${row.scene}? The sheet sets the maximum.`
        : `Change ${row.name} on ${row.scene} from ${display(row.board)} to ${display(row.sheet)}? Only this token will change.`;
      const options = use === 'token'
        ? { title: 'Use token Stamina?', confirmText: 'Update sheet' }
        : { title: 'Use sheet Stamina?', confirmText: 'Update token' };
      if (!await confirm(message, { ...options, cancelText: 'Cancel' })) return;
      status.textContent = 'Checking the token and sheet…';
      result = await repair(row, use);
    } catch {
      result = 'Could not confirm the update. Check the token and sheet before trying again.';
    } finally {
      working = false;
      render(latest);
      status.textContent = result;
    }
  }

  function render(rows) {
    latest = rows;
    if (working) return;
    for (const [id, key] of dismissed) {
      if (!rows.some(row => row.profileId === id && row.key === key)) dismissed.delete(id);
    }
    const visible = rows.filter(row => !dismissed.has(row.profileId));
    const signature = JSON.stringify(visible);
    if (signature === previous) return;
    previous = signature;
    root.hidden = visible.length === 0;
    if (root.hidden) root.open = false;
    summary.textContent = `Review Stamina (${visible.length})`;
    status.textContent = '';
    list.replaceChildren();
    const doc = root.ownerDocument;
    for (const row of visible) {
      const section = doc.createElement('section');
      const title = doc.createElement('strong');
      title.textContent = `${row.name} · ${row.scene}`;
      const values = doc.createElement('p');
      values.textContent = `Token ${display(row.board)} · Sheet ${display(row.sheet)}`;
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.dataset.staminaRepair = row.profileId;
      button.textContent = 'Use sheet';
      button.setAttribute('aria-label', `Use sheet on ${row.name} on ${row.scene}`);
      button.addEventListener('click', () => choose(row));
      section.append(title, values);
      if (row.note) {
        const note = doc.createElement('p');
        note.textContent = row.note;
        section.append(note);
      }
      section.append(button);
      if (row.board[0] !== null && row.board[0] <= row.sheet[1]
        && (row.board[0] !== row.sheet[0] || row.board[2] !== row.sheet[2])) {
        const keep = doc.createElement('button');
        keep.type = 'button';
        keep.className = 'btn';
        keep.dataset.staminaKeep = row.profileId;
        keep.textContent = 'Use token';
        keep.setAttribute('aria-label', `Use token on ${row.scene} to update ${row.name}’s sheet`);
        keep.addEventListener('click', () => choose(row, 'token'));
        section.append(' ', keep);
      }
      list.append(section);
    }
  }
  return render;
}
