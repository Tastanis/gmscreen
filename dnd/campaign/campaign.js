/* Projects and Relationships (campaign/index.php): loads the heroes from api/campaign.php, draws them with
   campaign-views.js, and handles the clicks. Project rolls use the site's dice roller (dice-roller/dice-roller.js)
   and shared party time. The result goes to chat for the Director to accept or deny. The screen
   then refreshes by itself: a light revision check every few seconds and the chat's own sync channel. */
(function () {
  'use strict';
  const V = window.CampaignViews;
  const cfg = window.CAMPAIGN_CONFIG || {};
  const $ = (s, r = document) => r.querySelector(s);
  const esc = V.esc;
  const POLL_MS = 4000;

  const state = {
    isGM: !!cfg.isGM,
    me: cfg.user || '',
    view: cfg.view === 'relationships' ? 'relationships' : 'projects',
    who: String(cfg.character || 'all'),
    filter: 'active',
    query: '',
    heroes: [],
    pending: {},
    base: cfg.base || '../',
    theme: 'diablo',
  };
  let rev = null;
  let loading = null;
  let people = null; // students and staff, for "Add someone"

  // ---------------------------------------------------------------- theme (shared with the character sheet)
  try { state.theme = localStorage.getItem('sheet-theme') === 'parchment' ? 'parchment' : 'diablo'; } catch (_) { /* no storage */ }
  function applyTheme() {
    document.documentElement.classList.toggle('diablo', state.theme === 'diablo');
    document.body.classList.toggle('diablo-theme', state.theme === 'diablo'); // the dice roller's Diablo skin
  }

  // ---------------------------------------------------------------- server
  async function api(params) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch(cfg.api, { method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
      const j = await r.json();
      if (!r.ok || !j?.success) throw new Error(j?.error || `The server said ${r.status}`);
      return j;
    } finally { clearTimeout(timer); }
  }

  let syncChannel = null;
  try { syncChannel = new BroadcastChannel('campaign-sync-v1'); } catch (_) { syncChannel = null; }
  if (cfg.view === 'roll') {
    applyTheme();
    document.body.classList.add('project-roll-window');
    // The detached calculator has no Projects list and needs no revision polling.
    window.addEventListener('DOMContentLoaded', () => {
      window.startProjectRollWindow(api, receipt => syncChannel?.postMessage({ type: 'changed', receipt }))
        .catch(error => {
          const notice = $('#app .placeholder');
          notice.textContent = error.message + ' Reopen the roll from Projects.';
          notice.setAttribute('role', 'alert');
        });
    }, { once: true });
    return;
  }
  // The contributor stays fixed when browsing another hero's projects.
  function selectProjects(owner) {
    state.who = owner;
    state.query = '';
    state.filter = 'active';
    state.searchOpen = false;
  }
  function posted(receipt) {
    if (!receipt) return;
    if (state.view === 'projects' && state.projectActor === receipt.actor &&
        state.who !== state.projectActor && (state.who === receipt.owner || state.who === 'all')) {
      selectProjects(state.projectActor);
    }
  }
  function switchView(view) {
    if (view === 'projects') {
      if (state.isGM && state.who !== 'all') state.projectActor = state.who;
      selectProjects(state.projectActor);
    }
    else { state.who = state.isGM ? state.projectActor : state.me; state.query = ''; }
    state.view = view;
    remember();
    render();
  }
  const blocks = window.ProjectBlocks?.(state, {
    api, flash,
    changed(receipt) { posted(receipt); syncChannel?.postMessage({ type: 'changed', receipt }); load(); },
    showProjects() { switchView('projects'); },
  });

  let reloadWanted = false;
  async function refreshHeroes() {
    try {
      const j = await api({ action: 'character', character: 'all' });
      state.heroes = j.heroes || [];
      rev = j.rev;
      const exists = id => state.heroes.some(h => h.id === id);
      if (!exists(state.projectActor)) {
        state.projectActor = state.isGM ? (exists(state.who) ? state.who : state.heroes[0]?.id) : state.me;
        if (state.view === 'projects' && (state.who === 'all' || !exists(state.who))) state.who = state.projectActor || 'all';
      }
      if (state.who !== 'all' && !exists(state.who)) state.who = state.projectActor || 'all';
      // A player's relationships are their own: that view always shows their hero.
      if (!state.isGM && state.view === 'relationships') state.who = cfg.user;
      state.pending = currentPending();
      render();
    } catch (e) {
      if (rev === null) $('#app').innerHTML = `<p class="placeholder">Could not load: ${esc(e.message)}</p>`;
      else flash('Could not refresh. Showing previously loaded values.', true);
      return false;
    }
    return true;
  }

  function load() {
    // A notification or change received mid-read needs a subsequent read,
    // even when the earlier snapshot has not arrived yet.
    if (loading) { reloadWanted = true; return loading; }
    loading = (async () => {
      let fresh;
      do {
        reloadWanted = false;
        fresh = await refreshHeroes();
      } while (reloadWanted);
      return fresh;
    })().finally(() => { loading = null; });
    return loading;
  }

  /** A change, then everyone's screens catch up (this one at once, other windows through the channel or the poll). */
  async function change(params, done) {
    try {
      const j = await api(params);
      if (params.action === 'project_add' && state.view === 'projects') {
        selectProjects(params.character);
        if (Number(params.total_points) > 0 && Number(params.points_earned) >= Number(params.total_points)) state.filter = 'done';
      }
      if (syncChannel) syncChannel.postMessage({ type: 'changed' });
      const fresh = await load();
      if (j.warning) flash(j.warning, true);
      else if (fresh && done) flash(done);
      return j;
    } catch (e) {
      flash(e.name === 'AbortError' ? 'Save unconfirmed. Check the latest values before repeating it.' : e.message, true);
      await load();
      return null;
    }
  }

  // ---------------------------------------------------------------- drawing
  // The students list, fetched once when Relationships first shows: faces for people not linked to a student record
  // (a picture and college colour when exactly one student's name matches). A failed fetch just leaves the letters.
  let peopleAsked = false;
  function wantPeople() {
    if (peopleAsked || state.view !== 'relationships') return;
    peopleAsked = true;
    api({ action: 'students_lookup' }).then((j) => {
      people = people || j.students || [];
      state.people = people;
      render();
    }).catch(() => { /* letters stay */ });
  }
  function render() {
    wantPeople();
    const s = $('.search');
    const focused = s && document.activeElement === s;
    const pos = focused ? s.selectionStart : 0;
    const open = new Map();
    document.querySelectorAll('[data-card][open]').forEach(card => {
      const row = card.closest('.project-row');
      const historyOpen = !!card.querySelector('[data-history][open]');
      open.set(card.dataset.card, historyOpen);
      // Older projects get a permanent ID on their first write.
      if (card.dataset.card.includes(':legacy_')) open.set(row.dataset.key + ':' + row.dataset.name, historyOpen);
    });
    const scroll = window.scrollY;
    $('#app').innerHTML = V.page(state);
    document.querySelectorAll('.project-row').forEach(row => {
      const card = row.querySelector('[data-card]');
      const historyOpen = open.get(card.dataset.card) ?? open.get(row.dataset.key + ':' + row.dataset.name);
      card.open = historyOpen !== undefined;
      if (historyOpen) card.querySelector('[data-history]').open = true;
    });
    blocks?.mount();
    if (scroll) window.scrollTo(0, scroll);
    document.title = state.view === 'relationships' ? 'Relationships' : 'Projects';
    if (focused) { const n = $('.search'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
  }
  function remember() {
    const character = state.view === 'projects' ? state.projectActor || state.who : state.who;
    try { history.replaceState(null, '', `?view=${state.view}&character=${encodeURIComponent(character)}`); } catch (_) { /* sandboxed */ }
  }

  function flash(text, bad) {
    document.querySelectorAll('.flash-note').forEach((n) => n.remove());
    const n = document.createElement('div');
    n.className = `flash-note${bad ? ' bad' : ''}`;
    n.textContent = text;
    document.body.append(n);
    setTimeout(() => n.remove(), bad ? 4500 : 2200);
  }

  function find(key, section) {
    const [heroId, idx] = String(key).split(':');
    const h = state.heroes.find((x) => x.id === heroId);
    const item = h && (h[section] || []).find((x) => String(x.index) === idx);
    return [h, item];
  }

  // ---------------------------------------------------------------- dialogs
  function dialog(title, body, buttons) {
    const el = document.createElement('div');
    el.className = 'modal';
    el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true"><header><h4>${esc(title)}</h4><button class="ic" data-x title="Close">×</button></header>
      <div class="modal-body">${body}</div>
      <footer>${buttons.map((b, i) => `<button data-b="${i}" class="${b.primary ? 'primary' : ''}${b.danger ? ' danger' : ''}">${esc(b.label)}</button>`).join('')}</footer></div>`;
    const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'search') {
        const i = buttons.findIndex((b) => b.primary);
        if (i >= 0) { e.preventDefault(); el.querySelector(`[data-b="${i}"]`).click(); }
      }
    };
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-x]')) { close(); return; }
      const b = e.target.closest('[data-b]');
      if (b) { const def = buttons[Number(b.dataset.b)]; if (def.onClick ? def.onClick(el) !== false : true) close(); }
    });
    document.addEventListener('keydown', onKey, true);
    document.body.append(el);
    const first = el.querySelector('input:not([type=hidden]), textarea, select');
    if (first) first.focus();
    return el;
  }
  const field = (label, html) => `<label class="fld"><span>${esc(label)}</span>${html}</label>`;
  const val = (el, name) => { const f = el.querySelector(`[name="${name}"]`); return f ? f.value.trim() : ''; };
  const heroSelect = (selected) => (state.heroes.length > 1
    ? field('Hero', `<select name="hero">${state.heroes.map((h) => `<option value="${esc(h.id)}"${h.id === selected ? ' selected' : ''}>${esc(h.name)}</option>`).join('')}</select>`)
    : `<input type="hidden" name="hero" value="${esc(cfg.user || '')}">`);
  const defaultHero = () => (state.who !== 'all' ? state.who : (state.heroes[0] ? state.heroes[0].id : ''));

  // ---------------------------------------------------------------- projects
  function newProject() {
    if (!state.isGM) {
      const hero = state.me;   // a player adds projects to their own hero only
      dialog('New project', `<p class="hint">Name your project. The Director sets how many points it needs; you can roll once that is set.</p>${field('Project', '<input name="project_name" maxlength="120">')}`, [
        { label: 'Cancel' },
        { label: 'Add project', primary: true, onClick: (el) => { const n = val(el, 'project_name'); if (!n) return false; change({ action: 'project_add', character: hero, project_name: n }, 'Project added'); return true; } },
      ]);
      return;
    }
    dialog('New project', `${heroSelect(defaultHero())}${field('Project', '<input name="project_name" maxlength="120">')}${field('Source', '<input name="source" maxlength="200">')}
      <div class="row2f">${field('Total points', '<input name="total_points" type="number" min="0" placeholder="set later">')}${field('Points so far', '<input name="points_earned" type="number" min="0" value="0">')}</div>
      ${field('Notes', '<textarea name="extra" rows="3"></textarea>')}`, [
      { label: 'Cancel' },
      { label: 'Add project', primary: true, onClick: (el) => {
        const n = val(el, 'project_name'); if (!n) return false;
        change({ action: 'project_add', character: val(el, 'hero'), project_name: n, source: val(el, 'source'), total_points: val(el, 'total_points'), points_earned: val(el, 'points_earned'), extra: val(el, 'extra') }, 'Project added');
        return true;
      } },
    ]);
  }

  function editProject(key) {
    const [h, p] = find(key, 'projects'); if (!h || !p) return;
    const ref = { character: h.id, index: String(p.index), name: p.project_name, projectId: p.projectId || '' };
    dialog(`Edit · ${p.project_name}`, `${field('Project', `<input name="project_name" maxlength="120" value="${esc(p.project_name)}">`)}${field('Source', `<input name="source" maxlength="200" value="${esc(p.source || '')}">`)}
      <div class="row2f">${field('Total points', `<input name="total_points" type="number" min="0" value="${p.total_points ?? ''}" placeholder="not set">`)}${field('Points so far', `<input name="points_earned" type="number" min="0" value="${Number(p.points_earned) || 0}">`)}</div>
      ${field('Notes', `<textarea name="extra" rows="3">${esc(p.extra || '')}</textarea>`)}`, [
      { label: 'Delete', danger: true, onClick: () => { if (!confirm(`Delete "${p.project_name}" from ${h.name}'s projects?`)) return false; change(Object.assign({ action: 'project_delete' }, ref), 'Project deleted'); return true; } },
      { label: 'Cancel' },
      { label: 'Save', primary: true, onClick: (el) => {
        if (!val(el, 'project_name')) return false;
        change(Object.assign({ action: 'project_update', project_name: val(el, 'project_name'), source: val(el, 'source'), total_points: val(el, 'total_points'), points_earned: val(el, 'points_earned'), extra: val(el, 'extra') }, ref), 'Saved');
        return true;
      } },
    ]);
  }

  function addPoints(key) {
    const [h, p] = find(key, 'projects'); if (!h || !p) return;
    dialog(`Points · ${p.project_name}`, `<p class="hint">Now ${Number(p.points_earned) || 0}${p.total_points ? ` of ${p.total_points}` : ''}. Use a minus number to take points away.</p>${field('Add', '<input name="delta" type="number" step="1" placeholder="e.g. 10">')}`, [
      { label: 'Cancel' },
      { label: 'Add', primary: true, onClick: (el) => {
        const d = Math.trunc(Number(val(el, 'delta'))); if (!d) return false;
        change({ action: 'project_add_points', character: h.id, index: String(p.index), name: p.project_name, projectId: p.projectId || '', delta: String(d) }, `${d > 0 ? '+' : ''}${d} points`);
        return true;
      } },
    ]);
  }

  function setBack(key, pos) {
    const [h, p] = find(key, 'projects'); if (!h || !p) return;
    const req = V.setBackRequest(h.id, p, Number(pos)); if (!req) return;
    if (!confirm(`Set "${p.project_name}" back to ${req.to} points? The rolls after it are removed.`)) return;
    change(req, `Set back to ${req.to}`);
  }

  function roll(key) {
    const [h, p] = find(key, 'projects'); if (!h || !p) return;
    const roller = window.dashboardDiceRoller;
    if (!roller || !window.dashboardChat) { flash('The dice roller is still starting; try again in a moment.', true); return; }
    if (!blocks) { flash('Reload Projects to reconnect to the party calendar.', true); return; }
    blocks.roll(h, p, roller);
  }

  // ---------------------------------------------------------------- relationships
  function relPoints(key, delta) {
    const [h, r] = find(key, 'relationships'); if (!h || !r) return;
    change({ action: 'relationship_points', character: h.id, index: String(r.index), name: r.npc_name, delta: String(delta) });
  }

  function editRel(key) {
    const [h, r] = find(key, 'relationships'); if (!h || !r) return;
    const ref = { character: h.id, index: String(r.index), name: r.npc_name };
    const linked = r.link && r.link.type;
    dialog(`Edit · ${r.display_name}`, `${linked ? `<p class="hint">${r.link.type === 'student' ? 'Linked to the Students page: points and notes stay in step.' : 'Linked to the Staff page (name only; staff records keep no points).'}</p>` : field('Name', `<input name="npc_name" maxlength="100" value="${esc(r.npc_name)}">`)}
      ${field('Points', `<input name="points" type="number" step="1" value="${Number(r.points) || 0}">`)}
      <div class="row2f">${field('Boon', `<input name="boon" maxlength="300" value="${esc(r.boon)}">`)}${field('Bane', `<input name="bane" maxlength="300" value="${esc(r.bane)}">`)}</div>
      ${field('Notes', `<textarea name="extra" rows="4">${esc(r.extra)}</textarea>`)}`, [
      { label: 'Delete', danger: true, onClick: () => { if (!confirm(`Remove ${r.display_name} from ${h.name}'s relationships?`)) return false; change(Object.assign({ action: 'relationship_delete' }, ref), 'Removed'); return true; } },
      { label: 'Cancel' },
      { label: 'Save', primary: true, onClick: (el) => {
        const params = Object.assign({ action: 'relationship_update', points: val(el, 'points') || '0', boon: val(el, 'boon'), bane: val(el, 'bane'), extra: val(el, 'extra') }, ref);
        if (!linked) { params.npc_name = val(el, 'npc_name'); if (!params.npc_name) return false; }
        change(params, 'Saved');
        return true;
      } },
    ]);
  }

  async function addRel() {
    if (!people) {
      try { people = (await api({ action: 'students_lookup' })).students || []; state.people = people; } catch (e) { flash(e.message, true); return; }
    }
    const el = dialog('Add someone', `${heroSelect(defaultHero())}${field('Who', '<input name="q" type="search" placeholder="Type a student’s name, or any name…" autocomplete="off">')}<div class="picklist"></div>`, [{ label: 'Cancel' }]);
    const q = el.querySelector('[name="q"]'), list = el.querySelector('.picklist'), heroSel = el.querySelector('[name="hero"]');
    const draw = () => {
      const text = q.value.trim().toLowerCase();
      const hero = state.heroes.find((x) => x.id === heroSel.value);
      const taken = new Set((hero ? hero.relationships : []).filter((r) => r.link).map((r) => `${r.link.type}:${r.link.id}`));
      const hits = people.filter((p) => !text || String(p.name).toLowerCase().includes(text)).slice(0, 40);
      list.innerHTML = hits.map((p) => {
        const has = taken.has(`${p.type}:${p.id}`);
        return `<button class="pick" data-type="${esc(p.type)}" data-id="${esc(p.id)}"${has ? ' disabled' : ''}><span class="face sm" style="${p.image ? `background-image:url('${esc(V.mediaUrl(state.base, p.image).replace(/'/g, '%27'))}')` : ''}">${p.image ? '' : esc(String(p.name).slice(0, 1))}</span>
          <span class="pk"><b>${esc(p.name)}</b><small>${esc([p.type === 'staff' ? 'Staff' : 'Student', p.college, p.grade || p.role].filter(Boolean).join(' · '))}${has ? ' · already on the list' : ''}</small></span></button>`;
      }).join('') + (text ? `<button class="pick plain" data-type="" data-name="${esc(q.value.trim())}"><span class="pk"><b>Add “${esc(q.value.trim())}” by name only</b><small>Not on the Students or Staff pages</small></span></button>` : '');
    };
    q.addEventListener('input', draw);
    heroSel.addEventListener('change', draw);
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.pick'); if (!b || b.disabled) return;
      const params = { action: 'relationship_add', character: heroSel.value, link_type: b.dataset.type };
      if (b.dataset.type) params.link_id = b.dataset.id; else params.npc_name = b.dataset.name;
      el.remove();
      change(params, 'Added');
    });
    draw();
  }

  // ---------------------------------------------------------------- clicks
  function wire() {
    const app = $('#app');
    app.addEventListener('change', e => {
      const d = e.target.dataset;
      if ('actor' in d && state.isGM) {
        state.projectActor = e.target.value;
        selectProjects(state.projectActor);
        remember();
      } else if ('owner' in d) selectProjects(e.target.value);
      else if ('status' in d) state.filter = e.target.value;
      else return;
      render();
    });
    app.addEventListener('click', (e) => {
      if (!e.target.closest('.project-menu summary')) $('.project-menu')?.removeAttribute('open');
      const t = e.target.closest('button'); if (!t) return;
      const d = t.dataset;
      if (d.view) { switchView(d.view); return; }
      if ('back' in d) { selectProjects(state.projectActor); render(); return; }
      if ('search' in d) {
        state.searchOpen = !state.searchOpen;
        state.query = '';
        render();
        $('.search')?.focus();
        return;
      }
      if (d.who) { state.who = d.who; remember(); render(); return; }
      if ('themeToggle' in d) { state.theme = state.theme === 'diablo' ? 'parchment' : 'diablo'; try { localStorage.setItem('sheet-theme', state.theme); } catch (_) { /* no storage */ } applyTheme(); render(); return; }
      if (d.roll) { roll(d.roll); return; }
      if ('newproj' in d) { newProject(); return; }
      if (!state.isGM) return; // everything below is the Director's
      if (d.pts) addPoints(d.pts);
      else if (d.pedit) editProject(d.pedit);
      else if (d.setback) setBack(d.setback, d.pos);
      else if (d.rp) relPoints(d.rel, Number(d.rp));
      else if (d.redit) editRel(d.redit);
      else if ('add' in d) addRel();
    });
    app.addEventListener('input', (e) => {
      if (!e.target.classList.contains('search')) return;
      state.query = e.target.value.trim().toLowerCase();
      render();
    });
  }

  // ---------------------------------------------------------------- keeping up with chat and other windows
  function currentPending() {
    try { return V.pendingRolls(window.dashboardChat ? window.dashboardChat.getMessages() : [], state.heroes); } catch (_) { return {}; }
  }
  function refreshPending() {
    const next = currentPending();
    if (JSON.stringify(next) !== JSON.stringify(state.pending)) { state.pending = next; render(); }
  }
  // One revision check out at a time: the next is not sent while the last is unanswered.
  let polling = false;
  async function poll() {
    if (document.hidden || loading || polling) return;
    polling = true;
    try {
      const j = await api({ action: 'revision' });
      if (j.rev !== rev) load();
    } catch (_) { /* next time */ } finally { polling = false; }
  }
  let soon = null, rollsChanged = false;
  function reloadSoon() {
    clearTimeout(soon);
    soon = setTimeout(async () => {
      // The first roll on an older project assigns its permanent ID. Refresh
      // the cards before showing "Rolled" so a quick reopen uses that ID.
      const refreshRolls = rollsChanged;
      rollsChanged = false;
      await load();
      if (refreshRolls) blocks?.refresh();
    }, 250);
  }

  // The chat's Accept in the Table's chat window (another page) tells every page through this channel.
  try {
    const chatSync = new BroadcastChannel('dnd-chat-sync-v1');
    chatSync.addEventListener('message', (e) => {
      const m = e.data && e.data.message;
      if (e.data && e.data.type === 'chat-message-updated' && m && m.type === 'project_roll') {
        rollsChanged = true;
        reloadSoon();
        setTimeout(refreshPending, 400);
      }
    });
  } catch (_) { /* polling covers it */ }
  if (syncChannel) syncChannel.addEventListener('message', e => {
    if (e.data?.receipt) rollsChanged = true;
    posted(e.data?.receipt);
    reloadSoon();
  });
  // When this page's own (hidden) chat accepted a roll — only if the Director ever uses it here.
  window.handleAcceptedProjectRoll = () => reloadSoon();

  applyTheme();
  wire();
  remember();
  load();
  setInterval(poll, POLL_MS);
  setInterval(refreshPending, 1500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
})();
