/* The date here is a roll target, independent of the DM's clock. Follow the
   live block by default, and pin a specific slot when browsing the calendar. */
'use strict';
window.projectWeekRolls = async function (week) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('../schedule/get_schedule.php', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      body: new URLSearchParams({ action: 'blocks', week }),
    });
    const data = await response.json();
    if (!response.ok || !data.success || data.week !== week || !Array.isArray(data.rolls)) {
      throw Error('Could not check project rolls.');
    }
    return data.rolls;
  } finally { clearTimeout(timeout); }
};

window.ProjectBlocks = function (state, { api, flash, changed, showProjects }) {
  const time = window.PartyTime;
  if (!time) return null;
  const { esc } = window.CampaignViews;
  const followers = window.ProjectFollowers(api, changed);
  const popups = new Map();
  const panel = () => document.getElementById('projectBlocks');
  const date = value => ({ week: value.week, day: value.day, block: value.block });
  const title = value => value.charAt(0).toUpperCase() + value.slice(1);
  const same = (a, b) => a && b && a.week === b.week && a.day === b.day && a.block === b.block;
  const requested = time.selection(location.search);
  let at = requested || time.clock, follow = !requested || same(requested, time.clock);
  let actorId = '', followerId = '', loadedWeek = null, rows = [], failed = false;
  let request = 0, loadingWeek, unsubscribe;
  const contributor = () => state.heroes.find(h => h.id === (state.isGM ? actorId || state.who : state.me))
    || (state.isGM ? state.heroes[0] : null);
  const entries = (actor, slot) => rows.filter(r => r.actor === actor.id && same(slot, r));
  const selected = (actor, slot) => entries(actor, slot).filter(r => r.followerId === followerId);
  const slotLabel = b => time.labels[b] + (b === 'block3' ? ' ½' : '');
  const latest = used => used[used.length - 1];
  const rollStatus = roll => roll.status === 'pending' ? 'Awaiting DM' : title(roll.status);

  async function refresh(force = false) {
    if (!at || !panel() || (!force && (document.hidden || loadingWeek === at.week))) return;
    const week = at.week, ticket = ++request;
    loadingWeek = week;
    try {
      const rolls = await window.projectWeekRolls(week);
      if (ticket !== request || week !== at.week) return;
      const update = failed || loadedWeek !== week || JSON.stringify(rolls) !== JSON.stringify(rows);
      rows = rolls;
      loadedWeek = week;
      failed = false;
      if (update) paint();
    } catch (_) {
      if (ticket !== request) return;
      failed = true;
      paint();
    } finally {
      if (ticket === request) loadingWeek = null;
    }
  }

  function choose(slot, follows = same(slot, time.clock)) {
    if (!slot) return;
    follow = follows;
    if (!same(at, slot)) followerId = '';
    at = date(slot);
    if (loadedWeek !== at.week) {
      loadedWeek = null;
      rows = [];
      failed = false;
      refresh();
    }
    paint();
  }

  function paint() {
    const root = panel();
    if (!root) return;
    const actor = contributor();
    if (!actor || !at) {
      root.textContent = !actor ? 'No active heroes.' : 'Connecting to party time…';
      return;
    }
    const roster = actor.followers || [];
    if (at.block !== 'block3' || !roster.some(f => f.id === followerId)) followerId = '';
    const ready = !failed && loadedWeek === at.week;
    const disabled = step => time.shift(at, step) ? '' : 'disabled';
    const playing = same(at, time.clock);
    const picker = state.isGM
      ? `<label>Roll as <select data-actor>${state.heroes.map(h =>
        `<option value="${esc(h.id)}" ${actor.id === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select></label>`
      : `<strong>${esc(actor.name)}</strong>`;
    const phases = time.blocks.map(block => {
      const slot = { ...at, block };
      const used = entries(actor, slot);
      const own = latest(used.filter(r => !r.followerId));
      const left = roster.filter(f => !used.some(r => r.followerId === f.id)).length;
      const extra = block === 'block3' && roster.length ? ` · ${left}/${roster.length} ${roster.length === 1 ? 'follower' : 'followers'} left` : '';
      const status = ready ? (own ? 'Rolled' : 'Available') + extra : failed ? 'Unknown' : 'Checking…';
      return `<button data-phase="${block}" aria-pressed="${block === at.block}" ${same(slot, time.clock) ? 'aria-current="time"' : ''}>
        <span>${time.icon(block)}${slotLabel(block)}</span>
        <small ${used.length ? 'class="used"' : ''}>${status}</small></button>`;
    }).join('');
    const who = (id, name) => {
      const used = entries(actor, at).filter(r => r.followerId === id);
      return `<button data-follower="${esc(id)}" aria-pressed="${id === followerId}">
        <span class="${used.length ? 'used' : ''}">${esc(name)}</span>${ready ? (used.length ? ' · Rolled' : ' · Ready') : ''}</button>`;
    };
    const people = at.block !== 'block3' || !roster.length ? '' :
      `<div class="contributors" role="group" aria-label="Evening contributor">${who('', actor.name)}${roster.map(f => who(f.id, f.name)).join('')}</div>`;
    const history = selected(actor, at).map(r => `<span class="used">${esc(r.project)} · ${esc(rollStatus(r))}</span>`).join('');
    const live = time.clock ? esc(time.describe(time.clock)) : 'Unavailable';
    const schedule = '../schedule/?' + new URLSearchParams(at);
    root.innerHTML = `<div class="block-top">
      <div class="block-date"><button data-step="-4" aria-label="Previous day" ${disabled(-4)}>‹</button>
        <strong>Week ${at.week} · ${title(at.day)}</strong>
        <button data-step="4" aria-label="Next day" ${disabled(4)}>›</button></div>
      <button data-now class="${playing ? 'here' : ''}" title="Follow the current party block" ${time.clock ? '' : 'disabled'}>${playing ? 'Party time' : 'Back to now'}</button>
      <a data-schedule href="${esc(schedule)}" target="_blank" rel="noopener">Calendar</a>
      <div class="block-person">${picker}<button data-followers>Followers (${roster.length})</button></div>
    </div>
    <div class="phases" role="group" aria-label="Choose a project block">${phases}</div>
    ${people}
    <div class="block-detail"><span>${playing ? '' : `Party now · ${live} &nbsp; / &nbsp; `}<b>Rolling for ${esc(slotLabel(at.block))}</b></span>
      ${history}
      <button data-step="1" title="Select the next roll block without changing the clock" ${disabled(1)}>Next roll block ›</button>
    </div>
    ${time.status ? `<p role="status">${esc(time.status)}</p>` : ''}
    ${failed ? '<p role="alert">Could not check project rolls. <button data-retry>Retry</button></p>' : ''}`;
    root.onchange = event => {
      if (!event.target.matches('[data-actor]')) return;
      actorId = event.target.value;
      followerId = '';
      paint();
    };
    root.onclick = event => {
      const button = event.target.closest('button, a');
      if (!button) return;
      const d = button.dataset;
      if (d.phase) choose({ ...at, block: d.phase });
      if (d.step) choose(time.shift(at, Number(d.step)));
      if ('now' in d) choose(time.clock, true);
      if ('followers' in d) followers.open(actor.id, actor.name);
      if ('follower' in d) { followerId = d.follower; paint(); }
      if ('retry' in d) refresh(true);
      if ('schedule' in d && window.parent !== window && window.parent.TableApps?.openBlock('Schedule', date(at))) {
        event.preventDefault();
      }
    };
  }

  function roll(owner, project, roller) {
    const actor = contributor();
    if (!at || !actor || failed || loadedWeek !== at.week) {
      refresh(true);
      flash('Checking the calendar. Try again in a moment.', true);
      return;
    }
    const slot = { ...date(at), actor: actor.id, followerId };
    const query = new URLSearchParams({ view: 'roll', owner: owner.id, project: project.projectId, ...slot }).toString();
    if (window.parent !== window && window.parent.TableApps?.openProjectRoll?.(query, project.project_name)) return;
    // Projects may itself be on a second screen. Keep its roller independent
    // there too, with the existing in-page calculator if pop-ups are blocked.
    if (window.parent === window && window.opener) {
      for (const [key, popup] of popups) if (popup.closed) popups.delete(key);
      const popup = popups.get(query) || window.open('index.php?' + query, '_blank', 'popup,width=430,height=620');
      if (popup) {
        popups.set(query, popup);
        popup.focus();
        return;
      }
    }
    // Followers have one daily slot recorded under Evening, regardless of when the roller opens.
    const history = entries(actor, slot);
    const evening = entries(actor, { ...slot, block: 'block3' });
    window.openBlockRoll({
      actor, owner, project, roller, slot, time, history, evening,
      addFollower: callback => followers.open(actor.id, actor.name, callback),
      posted(result, recorded) {
        if (recorded && same(at, recorded) && contributor()?.id === actor.id) followerId = recorded.followerId;
        flash(`${result.total} sent to chat · ${recorded ? time.describe(recorded) : 'Multi-day roll'}`);
        refresh(true);
        changed();
      },
      refresh: () => refresh(true),
    });
  }

  function clockChanged(clock) {
    if (follow && clock) choose(clock, true);
    else paint();
  }
  function connect() {
    if (!unsubscribe) unsubscribe = time.subscribe(clockChanged);
    time.start();
  }
  function mount() {
    if (!panel()) return;
    connect();
    paint();
    if (loadedWeek !== at?.week) refresh();
  }
  window.showPartyBlock = slot => {
    if (state.view !== 'projects') showProjects();
    choose(slot);
    if (loadedWeek === slot.week) refresh();
    panel()?.scrollIntoView({ block: 'nearest' });
  };
  window.addEventListener('pagehide', () => {
    request++;
    loadingWeek = null;
    unsubscribe?.();
    unsubscribe = null;
  });
  window.addEventListener('pageshow', mount);
  window.addEventListener('focus', () => refresh());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(() => {
    if (window.frameElement && !window.frameElement.getClientRects().length) return;
    refresh();
  }, 5000);
  return { mount, roll, refresh };
};
