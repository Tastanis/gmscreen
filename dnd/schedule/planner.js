/* Browsing a plan is local. Only the GM's explicit clock buttons move the party. */
(function () {
    'use strict';
    const time = window.PartyTime;
    const $ = selector => document.querySelector(selector);
    const rows = Array.from(document.querySelectorAll('.plan-row'));
    const dialog = $('#timeDialog'), now = $('#goNow'), editor = $('#editor');
    const calendar = $('#calendar'), compact = $('#compact');
    const capital = day => day.charAt(0).toUpperCase() + day.slice(1);
    let live, setRevision, selected = null, following = true;

    // Preserve the original hero/week/day/block storage and conflict handling.
    // A single disclosure shows all entries for a cell, including read-only plans.
    const cells = [];
    const names = new Map();
    // The shared event and a player's own plan come first in a crowded preview.
    const priority = field => field.dataset.character === '_party' ? 0 : field.readOnly ? 2 : 1;
    for (const row of rows) {
        const block = row.dataset.block;
        for (const button of row.querySelectorAll('.cell')) {
            const day = button.dataset.day;
            const fields = [...editor.querySelectorAll(`textarea[data-day="${day}"][data-block="${block}"]`)];
            for (const field of fields) names.set(field.dataset.character, field.labels[0].textContent);
            const preview = [...fields].sort((a, b) => priority(a) - priority(b));
            const cell = { day, block, row, button, fields, preview, summary: button.querySelector('.summary') };
            cells.push(cell);
            button.onclick = () => select(selected === cell ? null : cell, true);
        }
    }
    const isLive = cell => !!live && currentWeek === live.week && cell.day === live.day && cell.block === live.block;
    const rollsFor = cell => (weekRolls || []).filter(r => r.day === cell.day && r.block === cell.block);
    const actor = roll => (names.get(roll.actor) || roll.actor) + (roll.followerName ? ' · ' + roll.followerName : '');
    function line(parent, cls, value) {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = value;
        parent.append(span);
        return span;
    }
    function summary(cell, target) {
        target.replaceChildren();
        for (const field of cell.preview) {
            const value = field.value.trim();
            if (!value) continue;
            const id = field.dataset.character;
            const item = line(target, 'plan', '');
            item.style.setProperty('--hero', field.parentElement.style.getPropertyValue('--hero'));
            line(item, 'who', id === '_party' ? 'Party' : names.get(id));
            line(item, 'what', value);
            item.title = names.get(id) + ' · ' + value;
        }
        if (target === cell.summary && target.childElementCount > 2) {
            const extra = [...target.children].slice(2);
            line(target, 'more-plans', '+' + extra.length + ' more').title = extra.map(item => item.title).join('\n');
        }
        const rolls = rollsFor(cell);
        if (rolls.length) {
            const label = rolls.map(r => actor(r) + ' · ' + r.project).join('\n');
            const detail = line(target, 'roll-badge', rolls.length === 1 ? label : rolls.length + ' project rolls');
            detail.title = label;
            detail.dataset.count = rolls.length;
        }
        if (!target.childElementCount) line(target, 'plus', '+');
    }
    function renderEditor(resize = false) {
        if (!selected) return;
        const { day, block, button } = selected;
        $('#editTitle').textContent = 'Week ' + currentWeek + ' · ' + button.dataset.label;
        if (dialog) {
            $('#setHere').hidden = isLive(selected);
            $('#setHere').disabled = !live || !!time.status || time.pending;
        }
        $('#openProjects').href = '../campaign/?view=projects&' + new URLSearchParams({ week: currentWeek, day, block });
        for (const field of selected.fields) {
            const entry = field.parentElement;
            entry.hidden = field.readOnly && !field.value;
            if (resize && !entry.hidden) autoResize(field);
        }
        const list = $('#rollList');
        list.replaceChildren();
        for (const r of rollsFor(selected)) {
            const owner = r.owner !== r.actor ? ' (' + names.get(r.owner) + ')' : '';
            line(list, 'roll-badge', `${actor(r)} · ${r.project}${owner} · ${r.status === 'pending' ? 'Awaiting DM' : capital(r.status)}`);
        }
    }
    function render() {
        const sameWeek = live && currentWeek === live.week;
        document.querySelectorAll('.plan-head [data-day]').forEach(head => {
            head.classList.toggle('active', !!sameWeek && head.dataset.day === live.day);
        });
        for (const row of rows) row.classList.toggle('current-block', !!sameWeek && row.dataset.block === live.block);
        for (const cell of cells) {
            const { button } = cell, active = isLive(cell);
            button.classList.toggle('active', active);
            if (active) button.setAttribute('aria-current', 'time');
            else button.removeAttribute('aria-current');
            button.setAttribute('aria-expanded', String(selected === cell));
            summary(cell, cell.summary);
            button.setAttribute('aria-label', button.dataset.label + (active ? ', current block' : '') + ', ' +
                [...cell.summary.children].filter(item => !item.classList.contains('more-plans'))
                    .map(item => item.title || 'Add plan').join(', '));
        }
        now.disabled = !live;
        now.classList.toggle('away', !sameWeek || !!selected && !isLive(selected));
        $('#nextWeekBtn').disabled = currentWeek >= Number.MAX_SAFE_INTEGER;
        showNotice('#rollStatus', weekRolls === null ? 'Could not check project rolls. Plans are still available.' : '');
        renderEditor(true);
        if (calendar.hidden) {
            const cell = cells.find(isLive) || cells[0];
            compact.replaceChildren();
            const button = document.createElement('button');
            button.onclick = () => select(cell, true);
            line(button, 'compact-title', cell.button.dataset.label);
            summary(cell, line(button, 'summary', ''));
            compact.append(button);
        }
    }

    function select(cell, reveal = false) {
        if (selected) {
            for (const field of selected.fields) field.parentElement.hidden = true;
            if (!cell && reveal) selected.button.focus({ preventScroll: true });
        }
        selected = cell;
        editor.hidden = !cell;
        if (cell) {
            expand(true);
            cell.row.after(editor);
        }
        render();
        if (reveal && cell) {
            const own = cell.fields.find(input => !input.readOnly && !input.disabled);
            own?.focus({ preventScroll: true });
            editor.scrollIntoView({ block: 'nearest' });
        }
    }
    function expand(open) {
        $('#toggleCalendar').setAttribute('aria-expanded', String(open));
        calendar.hidden = !open;
        compact.hidden = open;
    }
    $('#toggleCalendar').onclick = () => {
        expand(calendar.hidden);
        select(null);
    };
    $('#closeEditor').onclick = () => select(null, true);
    $('#openProjects').onclick = e => {
        if (!selected || window.parent === window) return;
        const { day, block } = selected;
        if (window.parent.TableApps?.openBlock('Projects', { week: currentWeek, day, block })) e.preventDefault();
    };
    editor.onkeydown = e => { if (e.key === 'Escape') select(null, true); };
    editor.oninput = () => { if (selected) summary(selected, selected.summary); };

    function goToCurrent(reveal = !calendar.hidden) {
        if (!live) return;
        following = true;
        if (reveal) select(null);
        if (currentWeek !== live.week) navigateToWeek(live.week, false);
        render();
        if (reveal) $('.cell.active')?.scrollIntoView({ block: 'nearest' });
    }
    function showNotice(selector, message) {
        const note = $(selector);
        note.textContent = message;
        note.hidden = !message;
    }
    function clockUpdated(clock, status, pending) {
        showNotice('#clockStatus', status);
        if (dialog) {
            const disabled = !clock || !!status || pending;
            $('#setTimeBtn').disabled = $('#nextBlock').disabled = $('#nextDay').disabled = disabled;
            $('#previousBlock').disabled = disabled || time.isStart(clock);
            $('#applyTime').disabled = $('#setHere').disabled = disabled;
        }
        if (!clock) {
            $('#nowTime').textContent = 'Time unavailable';
            return;
        }
        if (live && live.revision === clock.revision) return;
        // Do not switch weeks under someone typing a plan.
        if (live && selected && currentWeek !== clock.week) following = false;
        live = clock;
        $('.banner').dataset.block = live.block;
        $('#nowWeek').textContent = 'Week ' + live.week;
        $('#nowTime').textContent = capital(live.day) + ' · ' + time.labels[live.block] + (live.block === 'block3' ? ' ½' : '');
        if (following) goToCurrent(false);
        else render();
    }
    async function changeTime(command) {
        showNotice('#clockError', '');
        showNotice('#setError', '');
        try {
            await time.change(command);
            if (dialog.open) dialog.close();
            goToCurrent();
        } catch (error) {
            showNotice(dialog.open ? '#setError' : '#clockError', error.message);
            if (dialog.open) setRevision = live.revision;
        }
    }
    if (dialog) {
        $('#previousBlock').onclick = () => changeTime({ action: 'previous' });
        $('#nextBlock').onclick = () => changeTime({ action: 'next' });
        $('#nextDay').onclick = () => changeTime({ action: 'nextDay' });
        $('#setHere').onclick = () => changeTime({ action: 'set', week: currentWeek, day: selected.day, block: selected.block });
        $('#setTimeBtn').onclick = () => {
            setRevision = live.revision;
            $('#timeWeek').value = live.week;
            $('#timeDay').value = live.day;
            $('#timeForm').elements.block.value = live.block;
            showNotice('#setError', '');
            dialog.showModal();
        };
        $('#cancelTime').onclick = () => dialog.close();
        $('#timeForm').onsubmit = event => {
            event.preventDefault();
            changeTime({ action: 'set', revision: setRevision, week: $('#timeWeek').valueAsNumber,
                day: $('#timeDay').value, block: $('#timeForm').elements.block.value });
        };
    }
    now.onclick = () => goToCurrent();
    document.addEventListener('schedule:week', event => {
        if (event.detail.remember) following = !!live && currentWeek === live.week;
        select(null);
    });
    document.addEventListener('schedule:loaded', render);
    window.addEventListener('resize', () => renderEditor(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkPlans(); });
    window.addEventListener('online', checkPlans);
    window.addEventListener('focus', checkPlans);
    setInterval(checkPlans, 6000);
    render();
    if (!time) {
        showNotice('#clockStatus', 'Party time could not load. Reload to reconnect.');
        return;
    }
    let unsubscribe, chatSync;
    function connect() {
        if (!unsubscribe) unsubscribe = time.subscribe(clockUpdated);
        if (!chatSync) {
            try {
                chatSync = new BroadcastChannel('dnd-chat-sync-v1');
                chatSync.onmessage = event => {
                    // The channel is just a nudge. Read the confirmed week again
                    // instead of replacing marks or plans with a chat message.
                    if (event.data?.message?.payload?.slot?.week === currentWeek) checkPlans();
                };
            } catch (_) { /* The regular refresh covers other browsers. */ }
        }
        time.start();
    }
    connect();
    window.showPartyBlock = at => {
        following = live?.week === at.week;
        if (currentWeek !== at.week) navigateToWeek(at.week, false);
        else checkPlans();
        select(cells.find(c => at.day === c.day && at.block === c.block), true);
    };
    const requested = time.selection(location.search);
    if (requested) window.showPartyBlock(requested);
    window.addEventListener('pagehide', () => {
        unsubscribe?.();
        unsubscribe = null;
        chatSync?.close();
        chatSync = null;
    });
    window.addEventListener('pageshow', connect);
}());
