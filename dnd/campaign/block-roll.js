/* Calendar metadata belongs to the roll that opened the calculator. Party time
   and the Projects page may change independently while it is open. */
'use strict';
window.openBlockRoll = function ({ actor, owner, project, roller, slot, time, history, evening, posted, refresh, addFollower }) {
  if (roller.calendarRoll?.sending) return;
  if (roller.calendarRoll) roller.close();
  window.currentCharacter = owner.id;
  window.currentUser = actor.id;
  roller.dayCounterValue = 0;
  roller.updateDayCounterDisplays();
  roller.startProjectRollForProject(project.index, project.project_name, project.projectId);

  const view = roller.projectReadyView;
  const submit = roller.projectReadyRollButton;
  const counter = view.querySelector('.dice-day-counter');
  const panel = document.createElement('section');
  panel.className = 'block-roll';
  panel.innerHTML = `
    <div class="roll-target"></div>
    <div class="clock-note" hidden></div>
    <button type="button" data-followers></button>
    <div class="roll-picker" hidden>
      <label>Roll as<select name="contributor"></select></label>
      <div class="roll-options" hidden>
        <label>Characteristic<select name="stat"></select></label>
        <label>Related skill<select name="skill"></select></label>
      </div>
    </div>
    <label class="roll-warning" hidden><input type="checkbox" name="extra"><span></span></label>
    <div role="alert" hidden></div>`;
  view.prepend(panel);
  const bounds = window.ResizeObserver && new ResizeObserver(() => roller.keepModalInBounds());
  bounds?.observe(roller.modal);
  view.parentElement.scrollTop = 0;
  const $ = selector => panel.querySelector(selector);
  const picker = $('.roll-picker'), toggle = $('[data-followers]');
  const person = $('[name=contributor]'), stat = $('[name=stat]'), skill = $('[name=skill]');
  const warning = $('.roll-warning'), extra = $('[name=extra]'), error = $('[role=alert]');
  const roster = [...(actor.followers || [])];
  const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  let follower, recorded, extraAfter = '', sending = false, result = null;
  const signed = n => n >= 0 ? '+' + n : String(n);
  const name = () => follower ? actor.name + ' · ' + follower.name : actor.name;
  const previous = id => (id ? evening : history).findLast(r => r.followerId === id);

  function draw() {
    submit.textContent = sending ? 'Sending…' : result ? 'Retry this result' : 'Roll Project';
    submit.disabled = sending || (!warning.hidden && !extra.checked);
    extra.disabled = sending;
  }
  function warn(id, title) {
    extraAfter = id || '';
    warning.hidden = !id;
    extra.checked = false;
    if (id) warning.querySelector('span').textContent = name() + ' already rolled' + (title ? ' on ' + title : '')
      + ' for ' + time.labels[recorded.block] + '. Allow an extra roll.';
    draw();
  }
  function daysChanged(days) {
    // The original counter groups whole days. Only individual rolls mark a block.
    recorded = days ? null : { ...slot, requestId, block: follower ? 'block3' : slot.block, followerId: follower?.id || '' };
    $('.roll-target').textContent = name() + ' · ' + (recorded ? time.describe(recorded) : 'Multi-day · No block marks');
    const used = recorded && previous(recorded.followerId);
    warn(used?.id, used?.project);
  }
  function queueFollower() {
    const bonus = Number(follower[stat.value] || 0) + (skill.value ? 2 : 0);
    roller.projectBaseQueue = ['2d10', ...(bonus ? [signed(bonus)] : [])];
    roller.currentRollQueue = [...roller.projectBaseQueue, ...roller.projectExtraQueue];
    roller.updateQueueDisplay();
    roller.updateProjectStatusMessage('Full follower roll · Uses the daily Evening slot.');
  }
  function choose(id) {
    follower = roster.find(f => f.id === id);
    counter.hidden = !!follower;
    $('.roll-options').hidden = !follower;
    roller.dayCounterValue = 0;
    roller.updateDayCounterDisplays();
    roller.projectVariant = null;
    roller.resetRetainerCount();
    roller.projectExtraQueue = [];
    roller.clearQueue();
    roller.clearProjectManualInput();
    daysChanged(0);
    if (follower) {
      stat.replaceChildren(...['Might','Agility','Reason','Intuition','Presence'].map(key =>
        new Option(key + ' ' + signed(Number(follower[key] || 0)), key)));
      stat.value = 'Reason';
      const skills = new Set((follower.skills || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean));
      skill.replaceChildren(new Option('No skill', ''), ...[...skills].map(s => new Option(s + ' +2', s)));
      queueFollower();
    } else {
      roller.updateProjectStatusMessage('Add dice for this block or increase the day counter for a grouped roll.');
    }
  }
  function showRoster(id) {
    toggle.textContent = roster.length ? 'Followers' : '+ Add follower';
    const option = (id, label) => new Option(label + (previous(id) ? ' · Rolled' : ' · Ready'), id);
    person.replaceChildren(option('', actor.name), ...roster.map(f => option(f.id, f.name)));
    person.value = id;
    picker.hidden = !id;
    choose(id);
  }
  toggle.onclick = () => {
    if (!roster.length) return addFollower(f => {
      if (!panel.isConnected) return;
      roster.push(f);
      showRoster(f.id);
    });
    picker.hidden = !picker.hidden;
    if (!picker.hidden) person.focus();
  };
  person.onchange = () => choose(person.value);
  stat.onchange = skill.onchange = queueFollower;
  extra.onchange = draw;
  const unsubscribe = time.subscribe((clock, status) => {
    const note = $('.clock-note');
    note.textContent = [status, clock && time.describe(clock) !== time.describe(slot) ? 'Party now · ' + time.describe(clock) : ''].filter(Boolean).join(' ');
    note.hidden = !note.textContent;
  });

  // A lost reply must resend the original dice and request ID, even if another
  // contributor has since posted a roll. Only the extra-roll acknowledgement can change.
  const controls = [...view.querySelectorAll('button, input, select')].filter(node => node !== submit && node !== extra);
  async function send(roll) {
    if (submit.disabled || sending) return;
    if (follower) roll.total = Math.max(1, roll.total);
    result = roll;
    roller.updateResultDisplay(result);
    controls.forEach(node => node.disabled = true);
    sending = true;
    error.hidden = true;
    draw();
    let problem;
    try {
      const ok = await roller.publishRollToChat('project_roll', result, {
        characterId: owner.id, projectId: project.projectId || '', projectIndex: project.index,
        projectName: project.project_name, ...(recorded ? { slot: recorded, extraAfter } : {}),
      }, { onError: (message, data) => { problem = data; } });
      if (ok) {
        sending = false;
        roller.close();
        posted(result, recorded);
        return;
      }
      if (problem?.duplicate) warn(problem.duplicate);
      refresh();
      throw Error(problem?.error || 'Could not confirm delivery. Retry to send the same result.');
    } catch (e) {
      error.hidden = false;
      error.textContent = e.message;
      sending = false;
      draw();
    }
  }
  roller.calendarRoll = {
    get sending() { return sending; },
    get blocked() { return sending || (!warning.hidden && !extra.checked); },
    daysChanged, submit: send,
    canRoll() {
      if (this.blocked) return false;
      if (result) { send(result); return false; }
      const value = roller.projectManualInput.value;
      if (value && (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 1000000)) {
        roller.updateProjectStatusMessage('Enter a whole result between 1 and 1,000,000.');
        return false;
      }
      return true;
    },
    dispose() {
      bounds?.disconnect();
      unsubscribe();
      controls.forEach(node => node.disabled = false);
      counter.hidden = false;
      submit.textContent = 'Roll Project';
      panel.remove();
    },
  };
  showRoster(slot.followerId);
};