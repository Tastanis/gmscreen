/* Freeze the target for the lifetime of this dialog. A DM advancing time
   while a player chooses a skill must not silently move that player's roll. */
'use strict';
window.openBlockRoll = function (options) {
  const { actor, owner, project, roller, slot, time, history, posted, refresh } = options;
  const { esc } = window.CampaignViews;
  const signed = n => n >= 0 ? '+' + n : String(n);
  const stats = ['Might', 'Agility', 'Reason', 'Intuition', 'Presence'];
  const follower = (actor.followers || []).find(f => f.id === slot.followerId);
  const previous = id => history.findLast(r => r.followerId === id);
  const used = previous(slot.followerId);
  const choice = (id, name) => `<option value="${esc(id)}" ${slot.followerId === id ? 'selected' : ''}>
    ${esc(name)} · ${previous(id) ? 'Rolled' : 'Ready'}</option>`;
  const skills = [...new Set((follower?.skills || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean))];
  const who = follower ? `${actor.name} · ${follower.name}` : actor.name;
  const target = time.describe(slot);
  const label = time.labels[slot.block];
  const dialog = document.createElement('dialog');
  dialog.className = 'block-roll';
  dialog.setAttribute('aria-labelledby', 'rollTitle');
  dialog.innerHTML = `<form>
    <div class="roll-target">${time.icon(slot.block)}${esc(target)}</div>
    <h2 id="rollTitle">${esc(project.project_name)}</h2>
    <p class="roll-credit">${esc(who)}${owner.id !== actor.id ? ' → ' + esc(owner.name) + '’s project' : ''}</p>
    <p class="clock-note" role="status" hidden></p>
    <fieldset>
      ${slot.block === 'block3' && actor.followers?.length ? `<label class="evening-choice">Evening roll
        <select name="contributor">${choice('', actor.name)}${actor.followers.map(f => choice(f.id, f.name)).join('')}</select>
      </label>` : ''}
      ${follower ? `<div class="roll-options">
        <label>Characteristic<select name="stat">${stats.map(s =>
          `<option ${s === 'Reason' ? 'selected' : ''} value="${s}">${s} ${signed(follower[s])}</option>`).join('')}</select></label>
        <label>Related skill<select name="skill"><option value="">No skill</option>${skills.map(s =>
          `<option value="${esc(s)}">${esc(s)} +2</option>`).join('')}</select></label>
      </div>` : `<div class="roll-options types">
        <label><input type="radio" name="kind" value="normal" checked> Normal +4</label>
        <label><input type="radio" name="kind" value="school"> School +2</label>
      </div>`}
      <div class="roll-preview"><output></output>
        <label><input type="checkbox" name="advantage"> Advantage</label>
      </div>
      <details><summary>Adjust dice or enter a result</summary>
        <div class="roll-options">
          <label>Extra modifier<input type="number" min="-999" max="999" step="1" name="modifier" placeholder="0"></label>
          <label>Manual result<input type="number" min="1" max="1000000" step="1" name="manual" placeholder="Roll dice"></label>
        </div>
        ${!follower ? '<button type="button" data-bulk>Open multi-day roller</button> <small>Separate from block tracking</small>' : ''}
      </details>
    </fieldset>
    <label class="roll-warning" hidden><input type="checkbox" name="extra"><span></span></label>
    <p role="alert" hidden></p>
    <div class="roll-actions"><button type="button" data-cancel>Cancel</button>
      <button type="submit">Roll for ${esc(label)}</button></div>
  </form>`;
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const form = $('form'), fields = form.elements, submit = $('[type=submit]');
  const warning = $('.roll-warning'), error = $('[role=alert]');
  let sending = false, result = null, extraAfter = '', changeContributor = false;
  slot.requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

  function warn(id, projectName) {
    extraAfter = id;
    warning.hidden = false;
    fields.extra.checked = false;
    fields.extra.required = true;
    warning.querySelector('span').textContent = `${who} already rolled${projectName ? ' on ' + projectName : ''} for ${label}. Allow an extra roll.`;
  }
  if (used) warn(used.id, used.project);
  function queue() {
    const half = !follower && slot.block === 'block3';
    const mod = follower ? Number(follower[fields.stat.value]) + (fields.skill.value ? 2 : 0)
      : fields.kind.value === 'school' ? 2 : 4;
    const bonus = mod + Number(fields.modifier.value || 0);
    return [half ? '1d10' : '2d10', ...(bonus ? [signed(bonus)] : [])];
  }
  function draw() {
    const manual = fields.manual.value !== '';
    fields.advantage.disabled = manual;
    fields.modifier.disabled = manual;
    $('output').textContent = result ? 'Result · ' + result.total : manual ? 'Manual · ' + fields.manual.value : queue().join(' ');
    submit.textContent = sending ? 'Sending…' : result ? 'Retry this result' :
      (manual ? 'Send' : 'Roll') + ' for ' + label;
    submit.disabled = sending || (!!extraAfter && !fields.extra.checked);
    $('[data-cancel]').disabled = sending;
    fields.extra.disabled = sending;
  }
  function rollDice() {
    if (fields.manual.value !== '') {
      const total = fields.manual.valueAsNumber;
      return { total, components: [], breakdown: [], expression: String(total), manualEntry: { active: true, value: total } };
    }
    const dice = queue();
    let best = roller.performRollOnQueue(dice);
    if (fields.advantage.checked) {
      const second = roller.performRollOnQueue(dice);
      if (second.total > best.total) best = second;
      best.advantage = { active: true };
    }
    if (follower) best.total = Math.max(1, best.total);
    return best;
  }

  form.oninput = draw;
  if (fields.contributor) fields.contributor.onchange = () => {
    // Switch contributors without requiring a trip back up to the block strip.
    slot.followerId = fields.contributor.value;
    changeContributor = true;
    dialog.close();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (sending || submit.disabled) return;
    sending = true;
    error.hidden = true;
    let problem;
    try {
      // Retry the same request and the same dice after an uncertain send.
      result ||= rollDice();
      $('fieldset').disabled = true;
      draw();
      const ok = await roller.publishRollToChat('project_roll', result, {
        characterId: owner.id, projectId: project.projectId || '', projectIndex: project.index,
        projectName: project.project_name, slot, extraAfter,
      }, { onError: (message, data) => { problem = data; } });
      if (ok) {
        dialog.close();
        posted(result);
        return;
      }
      if (problem?.duplicate) warn(problem.duplicate);
      refresh();
      throw Error(problem?.error || 'Could not confirm delivery. Retry to send the same result.');
    } catch (e) {
      error.hidden = false;
      error.textContent = e.message;
    } finally {
      sending = false;
      draw();
    }
  };
  const bulk = $('[data-bulk]');
  if (bulk) bulk.onclick = () => {
    dialog.close();
    window.currentCharacter = owner.id;
    window.currentUser = actor.id;
    roller.startProjectRollForProject(project.index, project.project_name, project.projectId);
  };
  $('[data-cancel]').onclick = () => dialog.close();
  dialog.oncancel = e => { if (sending) e.preventDefault(); };
  const unsubscribe = time.subscribe((clock, status) => {
    const text = [status, clock && time.describe(clock) !== target ? 'Party now · ' + time.describe(clock) : ''].filter(Boolean).join(' ');
    $('.clock-note').textContent = text;
    $('.clock-note').hidden = !text;
  });
  dialog.onclose = () => {
    unsubscribe();
    dialog.remove();
    if (changeContributor) window.openBlockRoll(options);
  };
  draw();
  dialog.showModal();
};
