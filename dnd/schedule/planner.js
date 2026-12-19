/* Browsing a plan is local. Only the GM's explicit clock buttons move the party. */
(function () {
    'use strict';
    const time = window.PartyTime;
    const $ = selector => document.querySelector(selector);
    const planner = $('.planner');
    const rows = Array.from(document.querySelectorAll('.plan-row'));
    const days = Array.from(document.querySelectorAll('.days button'));
    const hero = $('#hero');
    const dialog = $('#timeDialog');
    const now = $('#goNow');
    const capital = day => day.charAt(0).toUpperCase() + day.slice(1);
    let selectedDay = time?.clock?.day || 'monday';
    let live, setRevision, resizeFrame;
    let following = true;

    function resizeCells() {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
            const visible = rows.filter(row => !row.hidden).flatMap(row => [...row.querySelectorAll('textarea')]);
            // Batch layout reads between writes, including after unminimizing the frame.
            visible.forEach(input => { input.style.height = 'auto'; });
            const heights = visible.map(input => input.scrollHeight);
            visible.forEach((input, i) => { if (heights[i]) input.style.height = (heights[i] + 2) + 'px'; });
        });
    }

    function isCurrent() {
        return !!live && currentWeek === live.week && (planner.dataset.view === 'week' || selectedDay === live.day);
    }

    function render() {
        const daily = planner.dataset.view === 'day';
        const sameWeek = live && currentWeek === live.week;
        if (hero) {
            hero.hidden = daily;
            $('#dayView').setAttribute('aria-pressed', String(daily));
            $('#weekView').setAttribute('aria-pressed', String(!daily));
        }
        $('#rowHeading').textContent = daily ? 'Hero' : 'Day';
        days.forEach(button => {
            button.setAttribute('aria-pressed', String(button.dataset.day === selectedDay));
            button.classList.toggle('today', !!sameWeek && button.dataset.day === live.day);
        });
        document.querySelectorAll('.plan-head [data-block]').forEach(head => {
            head.classList.toggle('active', isCurrent() && head.dataset.block === live.block);
        });
        for (const row of rows) {
            row.hidden = daily ? row.dataset.day !== selectedDay : !!hero && row.dataset.character !== hero.value;
            const today = !!sameWeek && row.dataset.day === live.day;
            row.classList.toggle('today', today);
            for (const cell of row.querySelectorAll('.cell')) {
                const current = today && cell.dataset.block === live.block;
                cell.classList.toggle('active', current);
                if (current) cell.setAttribute('aria-current', 'time');
                else cell.removeAttribute('aria-current');
            }
        }
        now.disabled = !live;
        now.classList.toggle('away', !isCurrent());
        $('#nextWeekBtn').disabled = currentWeek >= Number.MAX_SAFE_INTEGER;
        resizeCells();
    }

    function goToCurrent(reveal = true) {
        if (!live) return;
        following = true;
        selectedDay = live.day;
        if (currentWeek !== live.week) navigateToWeek(live.week, false);
        render();
        if (reveal) requestAnimationFrame(() => {
            $('.plan-row:not([hidden]) .cell.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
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
            $('#setTimeBtn').disabled = $('#nextBlock').disabled = disabled;
            $('#previousBlock').disabled = disabled || time.isStart(clock);
            $('#applyTime').disabled = disabled;
        }
        if (!clock) {
            $('#nowTime').textContent = 'Time unavailable';
            return;
        }
        if (live && live.revision === clock.revision) return;
        const first = !live;
        const editing = document.activeElement?.matches('.schedule-input');
        live = clock;
        $('.banner').dataset.block = live.block;
        $('#nowWeek').textContent = 'Week ' + live.week;
        $('#nowTime').textContent = capital(live.day) + ' · ' + time.labels[live.block] + (live.block === 'block3' ? ' ½' : '');
        if (!first && editing && !isCurrent()) following = false;
        if (following) goToCurrent(false);
        else render();
    }

    function switchView(view) {
        planner.dataset.view = view;
        if (following && live) selectedDay = live.day;
        following = isCurrent();
        render();
    }

    async function changeTime(command) {
        showNotice('#clockError', '');
        showNotice('#setError', '');
        try {
            await time.change(command);
            if (command.action === 'set') {
                dialog.close();
                goToCurrent();
            }
        } catch (error) {
            showNotice(dialog.open ? '#setError' : '#clockError', error.message);
            if (dialog.open) setRevision = live.revision;
        }
    }

    if (dialog) {
        $('#previousBlock').onclick = () => changeTime({ action: 'previous' });
        $('#nextBlock').onclick = () => changeTime({ action: 'next' });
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
        $('#dayView').onclick = () => switchView('day');
        $('#weekView').onclick = () => switchView('week');
        hero.onchange = render;
        for (const row of rows) {
            row.querySelector('.hero-name').onclick = () => {
                hero.value = row.dataset.character;
                switchView('week');
            };
        }
        days.forEach(button => {
            button.onclick = () => {
                selectedDay = button.dataset.day;
                following = isCurrent();
                render();
            };
        });
    }
    now.onclick = () => goToCurrent();
    document.addEventListener('schedule:week', event => {
        if (event.detail.remember) following = isCurrent();
        render();
    });
    document.addEventListener('schedule:loaded', resizeCells);
    window.addEventListener('resize', resizeCells);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkPlans(); });
    window.addEventListener('online', checkPlans);
    window.addEventListener('focus', checkPlans);
    setInterval(checkPlans, 6000);

    render();
    if (!time) {
        showNotice('#clockStatus', 'Party time could not load. Reload to reconnect.');
        return;
    }
    let unsubscribe;
    function connect() {
        if (!unsubscribe) unsubscribe = time.subscribe(clockUpdated);
        time.start();
    }
    connect();
    window.addEventListener('pagehide', () => { unsubscribe?.(); unsubscribe = null; });
    window.addEventListener('pageshow', connect);
}());
