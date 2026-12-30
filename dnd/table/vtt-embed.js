/* The VTT inside a table window ("embedded"). The table adds this file to the framed VTT page.
   - One slim strip of map tools on the left, grouped: tools you use on the board, then a View menu, then GM edits.
     Each strip button presses the VTT's own (now hidden) button, so behaviour and menus are unchanged.
   - window.vttEmbed: what the table uses to run table-wide things (dice, chat, combat, scenes, tokens, tests),
     to read live state for its rail, and to take the strip onto its own rail when the map fills the table. */
(function () {
  'use strict';
  if (window.vttEmbed) return;
  const doc = document, $ = (s) => doc.querySelector(s);
  doc.documentElement.classList.add('vtt-embed');
  const gm = !!$('[data-viewer-role="gm"]');

  const I = {
    tokens: '<path d="M12 3c-4.4 0-8 3.2-8 7.3 0 2.4 1.2 4.4 3 5.7V20h10v-4c1.8-1.3 3-3.3 3-5.7C20 6.2 16.4 3 12 3z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M10 20v-2M14 20v-2"/>',
    measure: '<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
    mark: '<path d="M4 20l4-1 9-9-3-3-9 9z"/><circle cx="17" cy="17" r="4" stroke-dasharray="2 2"/>',
    templates: '<circle cx="8" cy="8" r="5"/><rect x="11" y="11" width="10" height="10" rx="1"/>',
    draw: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
    damage: '<path d="M12 21s-8-5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 6-8 11-8 11z"/><path d="M8 12h2l1.5-3 2 5 1.5-2H16"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
    history: '<path d="M3 12a9 9 0 109-9 9 9 0 00-7.5 4"/><path d="M3 3v4h4"/><path d="M12 7v5l3.5 2"/>',
    view: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    levels: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5M3 17.5l9 5 9-5"/>',
    find: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    first: '<circle cx="12" cy="12" r="3"/><path d="M3 12h3M18 12h3M12 3v3M12 18v3"/>',
    vision: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><path d="M4 4l16 16"/>',
    zones: '<path d="M12 2l8.7 5v10L12 22l-8.7-5V7z"/><path d="M12 8l3.5 2v4L12 16l-3.5-2v-4z"/>',
    show: '<path d="M4 10v4l11 5V5z"/><path d="M15 9a3 3 0 010 6"/>',
    edits: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12.5 4l-2.5 5 4.5 3-3.5 4 1.5 4" stroke-width="2.1"/><path d="M3 12h6.500M15.5 12H21"/>',
    walls: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M3 14h18M9 4v5M15 9v5M9 14v6"/>',
    clear: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    fog: '<path d="M6 16a4 4 0 01.5-8A5.5 5.5 0 0117 8.5a3.8 3.8 0 01.5 7.5z"/><path d="M5 20h14"/>',
    break: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4l-2 5 4 3-3 4 1 4"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24">${I[k] || ''}</svg>`;
  const press = (sel) => { const b = typeof sel === 'string' ? $(sel) : sel; if (!b) return false; b.click(); return true; };
  const pressed = (sel) => { const b = $(sel); return !!b && (b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-expanded') === 'true' || b.classList.contains('is-active')); };

  // ---------------------------------------------------------------- the tools (also what the table puts on its rail)
  const TOOLS = [
    { id: 'measure', t: 'Measure', key: 'Hold M', d: 'Ruler. Click again to stop, or hold M to measure and let go to stop.', sel: '[data-action="measure-distance"]', toggle: true },
    { id: 'mark', t: 'Mark the board', d: 'Templates (circle, rectangle, wall) and the pen.', menu: 'mark', on: () => pressed('[data-action="toggle-draw"]') },
    // Creatures and Tokens are one (Brandon, December 2, 2026: "let's fold those into one ... and it opens in the vtt
    // too"): on the Table this opens its Creatures window; on a map by itself, the map's own token panel.
    { id: 'tokens', t: 'Creatures', d: 'Every monster, the heroes and your own tokens. Drag one onto the map; right-click one to change its size, side, Stamina or picture.', sel: '[data-settings-launch="tokens"]', gm: true },
    { id: 'damage', t: 'Damage / heal', d: 'Set the amount, press Damage or Heal, then click a token.', sel: '#vtt-damage-heal-btn' },
    // The History window (history-panel.js; Brandon, December 2, 2026: "a history button for the vtt on the side pannel").
    { id: 'history', t: 'History', d: 'Everything done this round and the last, by turn, with the sums behind it. The Director can go back to any point.', on: () => !!window.vttHistory?.isOpen?.() },
    { sep: true },
    { id: 'view', t: 'View', d: 'Vision, find token, 1st person, zones.', menu: 'view', on: () => pressed('[data-action="sight-test"]') || pressed('[data-action="first-person"]') },
    { id: 'edits', t: 'Map edits', d: 'Walls, stairs, height brush, floors, fog of war.', menu: 'edits', gm: true, on: () => pressed('[data-action="map-edits"]') || pressed('[data-action="map-break"]') },
  ].filter((t) => gm || !t.gm);

  // ---------------------------------------------------------------- tip + menus
  const tip = doc.createElement('div'); tip.id = 'te-tip'; doc.body.append(tip);
  function showTip(btn, t) {
    tip.innerHTML = `<b>${t.t}</b>${t.key ? `<kbd>${t.key}</kbd>` : ''}${t.gm ? '<kbd>GM</kbd>' : ''}<i>${t.d}</i>`;
    tip.classList.add('show');
    const r = btn.getBoundingClientRect();
    tip.style.left = r.right + 8 + 'px'; tip.style.top = Math.max(4, Math.min(innerHeight - tip.offsetHeight - 4, r.top + r.height / 2 - tip.offsetHeight / 2)) + 'px';
  }
  const hideTip = () => tip.classList.remove('show');
  let menu = null;
  const TOP_BAR = 106;   // #te-top's height (fallback, two rows): menus open below it
  const topBarBottom = () => { const t = doc.getElementById('te-top'); const b = t && getComputedStyle(t).display !== 'none' ? t.getBoundingClientRect().bottom : 0; return b > 0 ? b : TOP_BAR; };
  let menuTool = '';   // the strip/rail tool whose menu is open: pressing it again closes the menu
  function closeMenu() { menu?.remove(); menu = null; menuTool = ''; }
  doc.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target) && !e.target.closest('.te-btn')) closeMenu(); }, true);
  // Break consumes Escape on the document. Close its menu before the tool exits.
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); }, true);
  function openMenu(anchor, html, wire) {
    closeMenu();
    menu = doc.createElement('div'); menu.className = 'te-menu'; menu.innerHTML = html; doc.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = r.right + 8 + 'px'; menu.style.top = Math.max(topBarBottom() + 6, Math.min(innerHeight - menu.offsetHeight - 6, r.top - 6)) + 'px';
    wire?.(menu);
  }
  const levelName = () => ($('[data-map-level-nav-name]')?.textContent || '').trim();
  // Mirror the same two choices as the standalone board. Only the board saves the setting.
  let viewAnchor;
  doc.addEventListener('vtt:vision-setting', () => {
    if (menuTool !== 'view' || !menu) return;
    const focus = doc.activeElement?.dataset;
    viewMenu(viewAnchor);
    menuTool = 'view';
    if (focus?.visionLook) menu.querySelector('[data-vision-look][aria-pressed="true"]')?.focus({preventScroll:true});
    else if (focus?.sel === '[data-action="sight-test"]') menu.querySelector('[data-vision-toggle]')?.focus({preventScroll:true});
  });
  function viewMenu(anchor) {
    viewAnchor = anchor;
    const vision = gm && $('[data-action="sight-test"]');
    const on = vision && pressed('[data-action="sight-test"]');
    const look = on && $('[data-action="sight-look"]');
    const explored = look?.value === 'Explored';
    const rows = [
      ['find', gm ? 'Find token' : 'My token', '[data-action="return-token-floor"]'],
      ['first', '1st person: walk / fly (V)', '[data-action="first-person"]'],
    ];
    openMenu(anchor, `<h5>View</h5>
      ${'' /* height and Show players live in the top bar, always in sight: not repeated here */}
      ${gm && $('[data-action="terrain-zones"]') ? `<div class="te-row" style="cursor:default">${svg('zones')}Zones${pressed('[data-action="terrain-zones"]') || pressed('[data-action="terrain-zones-players"]') ? '' : ' <span class="te-off">off</span>'}<span class="te-switch"><button class="${pressed('[data-action="terrain-zones"]') ? 'on' : ''}" data-sel='[data-action="terrain-zones"]' title="Zones on your screen">Me</button>${gm && $('[data-action="terrain-zones-players"]') ? `<button class="${pressed('[data-action="terrain-zones-players"]') ? 'on' : ''}" data-sel='[data-action="terrain-zones-players"]' title="Zones on the players' screens">Players</button>` : ''}</span></div>` : ''}
      ${vision ? `<button class="te-row${on ? ' on' : ''}" data-vision-toggle data-sel='[data-action="sight-test"]' aria-pressed="${on}">${svg('vision')}Vision for everyone<span class="k">${on ? 'On' : 'Off'}</span></button>` : ''}
      ${look ? `<div class="te-vision">
        <div class="te-switch" role="group" aria-label="Map outside current sight">
          <button data-vision-look="Explored" aria-pressed="${explored}" class="${explored ? 'on' : ''}">Explored only</button>
          <button data-vision-look="Grey" aria-pressed="${!explored}" class="${!explored ? 'on' : ''}">Whole map</button>
        </div>
        <div class="te-vision-hint">${explored ? 'Explored areas are light gray. Unexplored areas stay black.' : 'Everything outside current sight is light gray.'}</div>
      </div>` : ''}
      ${explored && window.vttVisionForget ? `<button class="te-row" data-forget>${svg('clear')}Forget exploration<span class="k">This scene</span></button>` : ''}
      ${rows.map(([icon, label, sel]) => { if (!$(sel)) return ''; const active = pressed(sel); return `<button class="te-row${active ? ' on' : ''}" data-sel='${sel}'>${svg(icon)}${label}${active ? '<span class="k">on</span>' : ''}</button>`; }).join('')}`,
    (m) => {
      m.querySelectorAll('[data-vision-look]').forEach((b) => b.onclick = () => {
        if (look.value === b.dataset.visionLook) return;
        look.value = b.dataset.visionLook;
        look.dispatchEvent(new Event('change', {bubbles:true}));
      });
      m.querySelectorAll('[data-sel]').forEach((r) => r.onclick = () => { press(r.dataset.sel);
        if (r.hasAttribute('data-vision-toggle')) return;
        if (r.dataset.sel.includes('first-person')) { closeMenu(); setTimeout(refresh, 60); return; }   // 1st person takes the board's clicks and keys: no menu left over it (November 10, 2026)
        setTimeout(() => { if (menu === m) { viewMenu(anchor); menuTool = 'view'; } }, 60); });
      m.querySelector('[data-forget]')?.addEventListener('click', () => { if (!window.confirm('Forget every square the party has explored on this scene? It goes black again for them.')) return; window.vttVisionForget(); closeMenu(); });
      m.querySelectorAll('[data-l]').forEach((b) => b.onclick = () => { press(`[data-action="view-map-level-${b.dataset.l}"]`); setTimeout(() => { const n = m.querySelector('[data-l="name"]'); if (n) n.textContent = levelName(); refresh(); }, 80); });
    });
  }

  function markMenu(anchor) {
    const drawing = pressed('[data-action="toggle-draw"]');
    openMenu(anchor, `<h5>Mark the board</h5>
      <button class="te-row" data-m="templates">${svg('templates')}Template…<span class="k">circle · rectangle · wall</span></button>
      <button class="te-row${drawing ? ' on' : ''}" data-m="draw">${svg('draw')}${drawing ? 'Stop drawing' : 'Pen'}</button>
      <button class="te-row" data-m="clear">${svg('clear')}Clear my drawings</button>`, (m) => {
      m.querySelector('[data-m="templates"]').onclick = () => { closeMenu(); press('[data-action="open-templates"]'); setTimeout(() => besideStrip($('.vtt-template-menu'), anchor), 0); };
      m.querySelector('[data-m="draw"]').onclick = () => { closeMenu(); press('[data-action="toggle-draw"]'); setTimeout(refresh, 60); };
      m.querySelector('[data-m="clear"]').onclick = () => { closeMenu(); press('[data-action="clear-drawings"]'); };
    });
  }
  function editsMenu(anchor) {
    const breaking = pressed('[data-action="map-break"]');
    const modes = [...doc.querySelectorAll('#edits-panel [data-break-mode]')];
    openMenu(anchor, `<h5>Map edits</h5>
      <button class="te-row${pressed('[data-action="map-edits"]') ? ' on' : ''}" data-m="edits">${svg('walls')}Walls, stairs, height, floors</button>
      <button class="te-row${breaking ? ' on' : ''}" data-m="break" aria-pressed="${breaking}">${svg('break')}${breaking ? 'Stop breaking' : 'Break or mend things'}</button>
      ${modes.length ? `<div class="te-break">
        <div class="te-switch" role="group" aria-label="Break targets">
          ${modes.map(b => `<button type="button" data-m-break="${b.dataset.breakMode}">${b.textContent}</button>`).join('')}
        </div>
        <div class="te-break-hint">Objects in both modes</div>
      </div>` : ''}
      <button class="te-row" data-m="fog">${svg('fog')}Fog of war</button>`, (m) => {
      m.querySelector('[data-m="edits"]').onclick = () => { closeMenu(); press('[data-action="map-edits"]'); setTimeout(refresh, 60); };
      // The board owns the mode, including changes made in its Edits panel.
      const choices = m.querySelectorAll('[data-m-break]');
      const syncModes = () => choices.forEach((button, index) => {
        const on = modes[index].getAttribute('aria-pressed') === 'true';
        button.setAttribute('aria-pressed', String(on));
        button.classList.toggle('on', on);
      });
      choices.forEach((button, index) => { button.onclick = () => { press(modes[index]); syncModes(); }; });
      syncModes();
      m.querySelector('[data-m="break"]').onclick = () => {
        press('[data-action="map-break"]');
        if (pressed('[data-action="map-break"]')) {
          editsMenu(anchor); menuTool = 'edits';
          menu.querySelector('[data-m="break"]').focus({ preventScroll: true });
        } else closeMenu();
        refresh();
      };
      m.querySelector('[data-m="fog"]').onclick = () => { closeMenu(); press('[data-settings-launch="fog"]'); };
    });
  }
  const key = (k, shift) => doc.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'Key' + k.toUpperCase(), ctrlKey: true, shiftKey: !!shift, bubbles: true, cancelable: true }));

  // The Templates menu places itself under its own (hidden) button: move it beside the strip button instead.
  function besideStrip(menuEl, anchor) {
    if (!menuEl || menuEl.hidden) return;
    const r = anchor.getBoundingClientRect();
    menuEl.style.left = r.right + 8 + 'px'; menuEl.style.top = Math.max(topBarBottom() + 6, Math.min(innerHeight - menuEl.offsetHeight - 6, r.top - 6)) + 'px'; menuEl.style.right = '';
  }

  function run(id, anchor) {
    const t = TOOLS.find((x) => x.id === id);
    if (t?.menu && menu && menuTool === id) { closeMenu(); return true; }   // pressed again: close its menu
    if (t?.menu === 'view') { viewMenu(anchor); menuTool = id; return true; }
    if (t?.menu === 'mark') { markMenu(anchor); menuTool = id; return true; }
    if (t?.menu === 'edits') { editsMenu(anchor); menuTool = id; return true; }
    if (id === 'tokens') { let opened = false; try { opened = !!window.parent?.TableApps?.creatures?.(); } catch (_) { opened = false; } if (opened) return true; }
    if (id === 'tokenMaker') return press('[data-settings-launch="tokens"]');
    if (id === 'history') { window.vttHistory?.toggle?.(); setTimeout(refresh, 60); return !!window.vttHistory; }
    if (id === 'undo') { key('z'); return true; }
    if (id === 'undoTurn') { key('z', true); return true; }
    if (id === 'endCombat') return status().combat ? press('[data-action="start-combat"]') : false;
    if (id === 'openScene' || id === 'showScene') {
      const sceneId = anchor;
      return press(`[data-action="${id === 'openScene' ? 'activate-scene' : 'show-scene-to-players'}"][data-scene-id="${CSS.escape(sceneId)}"]`);
    }
    if (t?.sel) {
      const ok = press(t.sel);
      if (t.menu === 'own') setTimeout(() => besideStrip($('.vtt-template-menu'), anchor), 0);
      setTimeout(refresh, 60);
      return ok;
    }
    // Table-wide things the table runs from its own rail.
    const table = {
      dice: '#vtt-dice-roller-btn', chat: '#chat-panel-toggle', test: '#vtt-ask-test-btn', scenes: '[data-settings-launch="scenes"]',
      tokens: '[data-settings-launch="tokens"]', startCombat: '[data-action="start-combat"]', endRound: '[data-action="end-round"]', malice: '[data-malice-button]', display: '[data-vtt-theme-settings-toggle]',
    };
    if (id === 'tracker') { const tr = $('.vtt-board__tracker'); tr?.classList.toggle('te-show'); return true; }
    return table[id] ? press(table[id]) : false;
  }

  // ---------------------------------------------------------------- the top bar: height, the fight, the tokens
  const top = doc.createElement('div'); top.id = 'te-top';
  top.innerHTML = `<span class="te-scene" data-scene></span><div class="te-height" data-h><button data-l="down" title="Lower viewing height">▼</button><span data-l="name" role="button" tabindex="0" aria-label="Follow token height">Height 0</span><button data-l="up" title="Raise viewing height">▲</button></div>${gm ? '<button class="te-show-scene" data-show-scene title="Show this scene to the players">Show players</button>' : ''}<div class="te-fight" data-fight hidden></div><div class="te-tokens"></div>`;
  // The fight's buttons (Director: start/end, end round, malice; everyone: undo). Each presses the board's own button.
  const fightBar = doc.createElement('div'); fightBar.className = 'te-combat';
  fightBar.innerHTML = (gm ? '<button data-c="start" title="Start or end the fight">Start combat</button><button data-c="round" title="End the current round early" hidden>End round</button><button data-c="malice" title="Malice" hidden>Malice</button>' : '')
    + '<button data-c="undo" title="Undo the last action (Ctrl+Z). Shift-click: undo the whole turn (Ctrl+Shift+Z)">↶ Undo</button>';
  top.querySelector('.te-tokens')?.before(fightBar);
  const partyTokens = doc.querySelector('[data-party-tokens]');
  if (partyTokens) top.append(partyTokens);
  fightBar.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', (e) => {
    const c = b.dataset.c;
    if (c === 'start') press('[data-action="start-combat"]');
    else if (c === 'round') press('[data-action="end-round"]');
    else if (c === 'malice') press('[data-malice-button]');
    else if (c === 'undo') key('z', e.shiftKey);
    setTimeout(paintTop, 120);
  }));
  const heightName = top.querySelector('[data-l="name"]');
  heightName.style.cursor = 'pointer';
  heightName.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation(); heightName.click();
  });
  top.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => {
    const l = b.dataset.l;
    if (l === 'name') { window.gmVision?.follow?.(); paintTop(); return; }
    press(`[data-action="view-map-level-${l}"]`); paintTop();
  }));
  // Show players: the scene open here goes to the players, as the Scenes list's own button does (Brandon, November 17,
  // 2026: the top one "doesnt work"; it was the old show-this-floor switch). On every scene, with or without heights.
  const openSceneId = () => window.terrainContext?.()?.state?.boardState?.activeSceneId || status().sceneId || '';
  top.querySelector('[data-show-scene]')?.addEventListener('click', () => {
    const id = openSceneId(); if (!id || status().playerSceneId === id) return;
    press(`[data-action="show-scene-to-players"][data-scene-id="${CSS.escape(id)}"]`); setTimeout(paintTop, 300);
  });
  function paintTop() {
    const nav = $('[data-map-level-nav]'), levels = nav && !nav.hidden;
    const h = top.querySelector('[data-h]'); h.style.display = levels ? '' : 'none';
    if (levels) {
      const label = nav.querySelector('[data-map-level-nav-name]');
      const pinned = label?.dataset.pinned === 'true', text = levelName() || 'Height 0';
      if (heightName.textContent !== text) {
        heightName.textContent = text;
        heightName.setAttribute('aria-label', text + '. Follow token height.');
      }
      if (heightName.dataset.pinned !== String(pinned)) {
        heightName.dataset.pinned = String(pinned);
        heightName.style.textDecoration = pinned ? 'underline dotted' : 'none';
        heightName.style.color = pinned ? '#ffda80' : '';
      }
      if (label && heightName.title !== label.title) heightName.title = label.title;
      for (const dir of ['up','down']) {
        const command = nav.querySelector('[data-action="view-map-level-' + dir + '"]');
        const arrow = top.querySelector('[data-l="' + dir + '"]');
        if (arrow.disabled !== !!command?.disabled) arrow.disabled = !!command?.disabled;
      }
    }
    const st = status(), fight = top.querySelector('[data-fight]');
    const sn = top.querySelector('[data-scene]'); if (sn && sn.textContent !== st.scene) sn.textContent = st.scene;
    const showBtn = top.querySelector('[data-show-scene]');
    if (showBtn) { const here = !!st.playerSceneId && st.playerSceneId === openSceneId(), t = here ? 'Players see this' : 'Show players';
      if (showBtn.textContent !== t) showBtn.textContent = t; showBtn.classList.toggle('on', here); showBtn.hidden = !openSceneId(); showBtn.title = here ? 'The players see this scene' : 'Show this scene to the players'; }
    fight.hidden = !st.combat; if (st.combat) fight.textContent = `Round ${st.round} · ${st.turn || ''}`;
    // The heroes' turns show green, the Director's red (vtt-embed.css .te-fight.heroes).
    fight.classList.toggle('heroes', st.combat && st.turnSide === 'ally');
    const startBtn = fightBar.querySelector('[data-c="start"]');
    if (startBtn) { const t = st.combat ? 'End combat' : 'Start combat'; if (startBtn.textContent !== t) startBtn.textContent = t; startBtn.classList.toggle('on', st.combat); }
    const roundBtn = fightBar.querySelector('[data-c="round"]'); if (roundBtn) roundBtn.hidden = !st.combat;
    const maliceBtn = fightBar.querySelector('[data-c="malice"]'); if (maliceBtn) { maliceBtn.hidden = !st.combat; const t = `Malice ${st.malice || 0}`; if (maliceBtn.textContent !== t) maliceBtn.textContent = t; }
    // The token bar starts right after whatever is on the left of the top bar.
    // Two rows: the token bar takes the whole second row, from the bar's own left edge.
    const r = top.getBoundingClientRect();
    doc.documentElement.style.setProperty('--te-tracker-left', Math.round(r.left + 6) + 'px');
  }

  // ---------------------------------------------------------------- the strip
  const strip = doc.createElement('nav'); strip.id = 'te-strip'; strip.setAttribute('aria-label', 'Map tools');
  function build() {
    strip.innerHTML = '';
    TOOLS.forEach((t) => {
      if (t.sep) { const s = doc.createElement('div'); s.className = 'te-sep'; strip.append(s); return; }
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'te-btn' + (t.gm ? ' gm' : ''); b.dataset.tool = t.id; b.innerHTML = svg(t.id);
      b.addEventListener('mouseenter', () => showTip(b, t)); b.addEventListener('mouseleave', hideTip);
      b.addEventListener('click', () => { hideTip(); run(t.id, b); });
      strip.append(b);
    });
    doc.body.append(strip, top);
    refresh();
  }
  function refresh() {
    TOOLS.forEach((t) => { if (t.sep) return; const on = t.on ? t.on() : t.toggle ? pressed(t.sel) : false; strip.querySelector(`[data-tool="${t.id}"]`)?.classList.toggle('on', on); });
    const lv = strip.querySelector('[data-level]'); const nav = $('[data-map-level-nav]');
    if (lv) lv.textContent = nav && !nav.hidden ? levelName().replace(/^Height\s*/i, 'H') : '';
  }
  new MutationObserver(refresh).observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-expanded', 'class', 'hidden'] });
  // The board's Damage / Heal box opens in the top-left corner (inline 16px, 16px), over the strip and the top bar:
  // it opens beside the strip and under the top bar instead. Dragged afterwards, it stays where it is put.
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.nodeType !== 1 || !n.classList.contains('vtt-damage-heal') || n.style.left !== '16px' || n.style.top !== '16px') return;
    n.style.left = (doc.documentElement.classList.contains('te-docked') ? 16 : 52) + 'px'; n.style.top = Math.round(topBarBottom() + 8) + 'px';
  }))).observe(doc.body, { childList: true });

  // ---------------------------------------------------------------- live state for the table's rail
  function status() {
    const tracker = $('[data-combat-tracker]');
    const combat = tracker?.dataset.combatActive === 'true';
    // How much Malice there is: the board writes the number on its bar (data-malice). The bar is ten spots that fill
    // again past ten, so counting its dots, as this did, read 10 whatever the Malice was (November 28, 2026).
    const maliceBar = doc.querySelector('[data-malice-pips]');
    const pips = maliceBar && maliceBar.dataset.malice !== undefined ? (Number.parseInt(maliceBar.dataset.malice, 10) || 0)
      : doc.querySelectorAll('[data-malice-pips] .vtt-malice__pip').length;
    let heroes = [];
    try {
      heroes = window.VTTBoardCallbacks?.getHeroPlacementsForScene?.() ?? [];
    } catch (_) { /* board not ready */ }
    return {
      scene: ($('#active-scene-name')?.textContent || '').trim(), level: $('[data-map-level-nav]')?.hidden === false ? levelName() : '',
      combat, round: combat ? Number($('[data-round-value]')?.textContent) || 1 : 0, turn: ($('[data-turn-indicator]')?.textContent || '').trim(), turnSide: $('[data-turn-indicator]')?.dataset.turnSide || '',
      waiting: [...doc.querySelectorAll('[data-combat-tracker-waiting] [data-combatant-id], [data-combat-tracker-waiting] > *')].length,
      malice: pips, trackerShown: !!$('.vtt-board__tracker.te-show'), heroes, gm,
      chatOpen: !!$('#chat-panel:not(.chat-panel--closed)'),
      sceneId: window.vtt3dBridge?.getContext?.().sceneId || '',
      playerSceneId: (() => { const it = [...doc.querySelectorAll('.scene-item')].find((n) => /Players/.test(n.querySelector('.scene-item__status')?.textContent || '')); return it?.dataset.sceneId || ''; })(),
      playerSceneName: (() => { const it = [...doc.querySelectorAll('.scene-item')].find((n) => /Players/.test(n.querySelector('.scene-item__status')?.textContent || '')); return it?.querySelector('h4')?.textContent || ''; })(),
      // Heroes on the scene the players see, when the Director has another one open (their stamina stays in sight).
      partyHeroes: (() => { try {
        const bs = window.terrainContext?.()?.state?.boardState, pid = (() => { const it = [...doc.querySelectorAll('.scene-item')].find((n) => /Players/.test(n.querySelector('.scene-item__status')?.textContent || '')); return it?.dataset.sceneId || ''; })();
        const scene = bs?.playerActiveSceneId || pid;
        if (!bs || bs.playerMapDisabled || !scene || scene === bs.activeSceneId) return [];
        return window.VTTBoardCallbacks?.getHeroPlacementsForScene?.(scene) ?? [];
      } catch (_) { return []; } })(),
      foes: (() => { try { return (window.VTTBoardCallbacks?.getActiveScenePlacements?.() || []).filter((p) => String(p.combatTeam || p.team || '').toLowerCase() === 'enemy' && !p.hidden).length; } catch (_) { return 0; } })(),
      onMap: (() => { try { return (window.VTTBoardCallbacks?.getActiveScenePlacements?.() || []).map((p) => p.name); } catch (_) { return []; } })(),
      chatCount: (() => { try { return window.dashboardChat?.getMessages?.().length || 0; } catch (_) { return 0; } })(),
      chatHistory: window.dashboardChat?.historyCursor?.() ?? null,
      acted: [...doc.querySelectorAll('[data-combat-tracker-completed] .vtt-combat-token')].map((n) => n.getAttribute('title') || n.getAttribute('aria-label') || ''),
      waitingNames: [...doc.querySelectorAll('[data-combat-tracker-waiting] .vtt-combat-token')].map((n) => n.getAttribute('title') || n.getAttribute('aria-label') || ''),
      foeList: (() => { try { return (window.VTTBoardCallbacks?.getActiveScenePlacements?.() || []).filter((p) => String(p.combatTeam || p.team || '').toLowerCase() === 'enemy' && !p.hidden && p.dead !== true).map((p) => ({ name: p.name, hp: Number(p.hp?.current), max: Number(p.hp?.max) })); } catch (_) { return []; } })(),
    };
  }

  function dock(on) { doc.documentElement.classList.toggle('te-docked', !!on); setTimeout(() => dispatchEvent(new Event('resize')), 30); }

  // What the Table's side drawers cover of the map (table-apps.js sendMapInsets): the ability trays centre in the rest.
  function setInsets(insets) { try { window.vttBoardFreeArea?.setOutside?.(insets); } catch (_) { /* not mounted yet */ } }

  // ---------------------------------------------------------------- ability cards above the Table's windows
  // Brandon, November 10, 2026: "The chat while over the VTT covers the ability. ... I need the ability to show up over
  // the chat so I can see the ability. The ability pops up while I'm hovering, shows up over the chat, and then goes
  // away when I move off of it." The hover card (hero and monster ability bars) is drawn in this page, so a Table
  // window over the map covers it. While one is open, a copy is drawn in the Table's own page above every window, on
  // the same spot of the screen, and it goes when the card closes. A map on its own (not framed by the Table) keeps
  // its card as before.
  const CARD = '.vtt-character-ability-preview', CARD_OPEN = 'vtt-character-ability-preview--open';
  let frame = null, table = null;
  try { frame = window.frameElement; table = frame && window.parent !== window ? window.parent.document : null; } catch (_) { table = null; }
  if (table && frame) {
    let lifted = null, queued = false;
    const watched = new WeakSet();
    const drop = () => { lifted?.remove(); lifted = null; doc.documentElement.classList.remove('te-card-lifted'); };
    // The card's look as drawn here, written onto the copy (the Table's page has none of the map's styles).
    const copyLook = (from, to) => {
      const cs = getComputedStyle(from);
      for (let i = 0; i < cs.length; i += 1) if (cs[i] !== 'visibility') to.style.setProperty(cs[i], cs.getPropertyValue(cs[i]));   // the card here is hidden while lifted
      for (let i = 0; i < from.children.length && i < to.children.length; i += 1) copyLook(from.children[i], to.children[i]);
    };
    const paintLifted = () => {
      queued = false;
      const card = [...doc.querySelectorAll(CARD)].find((n) => n.classList.contains(CARD_OPEN));
      const r = card?.getBoundingClientRect();
      if (!card || !frame.isConnected || !r.width || !r.height) { drop(); return; }
      const f = frame.getBoundingClientRect(), view = table.defaultView;
      const copy = card.cloneNode(true);
      copy.removeAttribute('id'); copy.removeAttribute('aria-hidden'); copy.setAttribute('aria-hidden', 'true');
      copy.classList.add('te-lifted-card');
      copyLook(card, copy);
      // The same spot on the screen, kept inside the Table's page.
      const left = Math.max(4, Math.min(view.innerWidth - r.width - 4, f.left + frame.clientLeft + r.left));
      const top = Math.max(4, Math.min(view.innerHeight - r.height - 4, f.top + frame.clientTop + r.top));
      Object.assign(copy.style, { position: 'fixed', left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, right: 'auto', bottom: 'auto', margin: '0',
        boxSizing: 'border-box', width: `${Math.round(r.width)}px`, height: `${Math.round(r.height)}px`, maxHeight: 'none', transform: 'none',
        zIndex: '2147483600', pointerEvents: 'none', visibility: 'visible', display: 'block' });
      lifted?.remove(); lifted = copy; table.body.append(copy);
      copy.scrollTop = card.scrollTop;
      doc.documentElement.classList.add('te-card-lifted');
    };
    const queue = () => { if (queued) return; queued = true; (window.requestAnimationFrame || setTimeout)(paintLifted); };
    const watch = (n) => {
      if (n?.nodeType !== 1 || !n.matches(CARD) || watched.has(n)) return;
      watched.add(n);
      new MutationObserver(queue).observe(n, { attributes: true, attributeFilter: ['class', 'style'], childList: true, subtree: true, characterData: true });
      queue();
    };
    doc.querySelectorAll(CARD).forEach(watch);
    new MutationObserver((list) => list.forEach((m) => { m.addedNodes.forEach(watch); if ([...m.removedNodes].some((n) => n.nodeType === 1 && n.matches(CARD))) queue(); })).observe(doc.body, { childList: true });
    // The pointer moving on the Table's own page is off the map, so off any ability: no card left behind.
    const offMap = () => { if (lifted) drop(); };
    table.addEventListener('pointermove', offMap, { passive: true });
    addEventListener('pagehide', () => { table.removeEventListener('pointermove', offMap); drop(); });
  }

  window.vttEmbed = { tools: () => TOOLS.map(({ sel, on, ...t }) => t), run, status, dock, refresh, setInsets, isActive: (id) => { const t = TOOLS.find((x) => x.id === id); return Boolean(t && (t.on ? t.on() : t.sel && t.toggle && pressed(t.sel))); } };   // always true or false: an undefined made the rail flip a tool on and off every second
  build();
  setInterval(() => { try { paintTop(); } catch (_) { /* not ready */ } }, 1000);
  setTimeout(() => dispatchEvent(new Event('resize')), 50);
  window.parent?.postMessage?.({ type: 'vtt-embed-ready' }, location.origin);
})();
