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
  let request = 0, loadingWeek, unsubscribe, manual = false;
  const contributor = () => state.heroes.find(h => h.id === (state.isGM ? state.projectActor || state.who : state.me))
    || (state.isGM ? state.heroes[0] : null);
  const entries = (actor, slot) => rows.filter(r => r.actor === actor.id && same(slot, r));
  const slotLabel = b => time.labels[b] + (b === 'block3' ? ' ½' : '');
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
    if (!same(at, slot)) manual = false;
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
    const usedHere = entries(actor, at);
    const people = [{ id: '', name: actor.name }, ...(at.block === 'block3' ? roster : [])];
    const usedBy = id => usedHere.some(r => r.followerId === id);
    if (actorId !== actor.id || !people.some(f => f.id === followerId)) manual = false;
    actorId = actor.id;
    if (!manual) followerId = people.find(f => !usedBy(f.id))?.id || '';
    const contributorName = id => people.find(f => f.id === id)?.name || 'Follower';
    const ready = !failed && loadedWeek === at.week;
    const disabled = step => time.shift(at, step) ? '' : 'disabled';
    const playing = same(at, time.clock);
    const phases = time.blocks.map(block => {
      const slot = { ...at, block };
      const used = entries(actor, slot);
      const own = used.some(r => !r.followerId);
      const total = block === 'block3' ? roster.length + 1 : 1;
      const count = Number(own) + (total > 1 ? roster.filter(f => used.some(r => r.followerId === f.id)).length : 0);
      const status = !ready ? (failed ? 'Unknown' : 'Checking…') :
        count === total ? '✓ Rolled' : count ? `${count}/${total} rolled` : 'Ready';
      return `<button data-phase="${block}" aria-pressed="${block === at.block}" ${same(slot, time.clock) ? 'aria-current="time"' : ''}>
        <span>${slotLabel(block)}</span><small class="${ready && count === total ? 'used' : ''}">${status}</small></button>`;
    }).join('');
    const contributors = people.length === 1 ? '' : `<div class="contributors" role="group" aria-label="Evening contributor">
      ${people.map(f => `<button data-follower="${esc(f.id)}" aria-pressed="${f.id === followerId}">
        ${esc(f.name)}${ready ? (usedBy(f.id) ? '<small class="used">✓ Rolled</small>' : '<small>○ Ready</small>') : ''}</button>`).join('')}
    </div>`;
    const history = usedHere.map(r => `<div>✓ <b>${esc(contributorName(r.followerId))}</b> rolled on ${esc(r.project)} · ${esc(rollStatus(r))}</div>`).join('');
    const live = time.clock ? esc(playing ? slotLabel(at.block) : time.describe(time.clock)) : 'Unavailable';
    const schedule = '../schedule/?' + new URLSearchParams(at);
    root.innerHTML = `<div class="block-top">
      <div class="block-date"><button data-step="-4" aria-label="Previous day" ${disabled(-4)}>‹</button>
        <a data-schedule href="${esc(schedule)}" title="Open calendar" target="_blank" rel="noopener">${time.icon(at.block)}Week ${at.week} · ${title(at.day)}</a>
        <button data-step="4" aria-label="Next day" ${disabled(4)}>›</button></div>
      ${state.isGM ? `<button data-advance title="Advance party time for everyone" ${!time.clock || time.status || time.pending ? 'disabled' : ''}>GM · Next block ›</button>` : ''}
    </div>
    <div class="phases" role="group" aria-label="Choose a project block">${phases}</div>
    <div class="block-tools">Party time · ${live}
      <button data-now class="${playing ? 'used' : ''}" ${time.clock ? '' : 'disabled'}>${playing ? '● Now' : '↶ Back to now'}</button>
    </div>
    ${contributors}
    <div class="block-detail">${history}</div>
    <div class="block-tools">
      <button data-followers>Followers (${roster.length})</button>
      <button data-step="1" title="Select the next roll block without changing the clock" ${disabled(1)}>Next roll block ›</button>
    </div>
    ${time.status ? `<p role="status">${esc(time.status)}</p>` : ''}
    ${failed ? '<p role="alert">Could not check project rolls. <button data-retry>Retry</button></p>' : ''}`;
    const banner = document.querySelector('[data-rolling]');
    if (banner) banner.textContent = 'Rolling as ' + contributorName(followerId);
    document.querySelectorAll('.project-row [data-roll]').forEach(button => {
      const repeat = ready && usedBy(followerId);
      button.classList.toggle('repeat', repeat);
      button.querySelector('span').textContent = repeat ? 'Extra roll' : 'Roll';
      button.title = contributorName(followerId) + ' · ' + time.describe(at);
    });
    root.onclick = event => {
      const button = event.target.closest('button, a');
      if (!button) return;
      const d = button.dataset;
      if (d.phase) choose({ ...at, block: d.phase });
      if (d.step) choose(time.shift(at, Number(d.step)));
      if ('now' in d) choose(time.clock, true);
      if ('followers' in d) followers.open(actor.id, actor.name);
      if ('follower' in d) { manual = true; followerId = d.follower; paint(); }
      if ('advance' in d && state.isGM) {
        time.change({ action: 'next' }).then(() => choose(time.clock, true)).catch(error => flash(error.message, true));
      }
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
        if (recorded && same(at, recorded) && contributor()?.id === actor.id) manual = false;
        flash(`${result.total} sent to chat · ${recorded ? time.describe(recorded) : 'Multi-day roll'}`);
        refresh(true);
        changed({ actor: actor.id, owner: owner.id });
      },
      refresh: () => refresh(true),
    });
    if (actor.id !== owner.id) roller.projectSelectedLabel.textContent = owner.name + ' · ' + project.project_name;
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
