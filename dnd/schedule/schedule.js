// A textarea is reused every week. Pending writes belong to the original
// hero, week, day and block, independently of what that element now displays.
const drafts = new Map();
const inputs = () => document.querySelectorAll('.schedule-input');
const keyFor = ({ character, week, day, block }) => JSON.stringify([character, week, day, block]);
let currentWeek = typeof initialWeek !== 'undefined' ? initialWeek : 1;
let lastScheduleData = {};
let weekRolls = [];
let loadGeneration = 0, loading = false, loadError = false;
let navigation = Promise.resolve(), navigationError = false;
let writes = 0;
let planStamp = '', checkingPlans = false, checkFailed = false;
const savedDuringLoad = new Map();

async function request(endpoint, fields) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch(endpoint, {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            body: new URLSearchParams(fields), signal: controller.signal
        });
        const result = await response.json();
        if (!result?.success && !result?.conflict) {
            const error = new Error(result?.error || 'Save failed');
            error.permanent = response.status < 500 && response.status !== 429;
            throw error;
        }
        return result;
    } finally { clearTimeout(timer); }
}

function paintScheduleStatus() {
    const entries = [...drafts.values()];
    const failure = entries.find(d => d.error);
    const keep = document.getElementById('useSaved');
    if (keep) keep.hidden = !failure?.conflict || !navigator.onLine;
    if (!navigator.onLine) return updateSaveStatus(entries.length ? 'Offline. Keep this page open to save your edits.' : 'No connection', 'error');
    if (failure) return updateSaveStatus(`Week ${failure.week} · ${failure.day} · ${window.PartyTime?.labels[failure.block] || failure.block} — ${failure.error}`, 'error');
    if (loadError) return updateSaveStatus('Could not load this week. Click to reload.', 'error');
    if (loading) return updateSaveStatus('Loading week…', 'loading');
    if (navigationError) return updateSaveStatus('Week preference unsaved. Click to retry.', 'error');
    if (entries.length) return updateSaveStatus('Saving…', 'saving');
    if (checkFailed) return updateSaveStatus('Could not check for other edits. Retry', 'error');
    updateSaveStatus(writes ? 'Saved' : 'Ready', writes ? 'saved' : 'ready');
}

function rememberWeek(week) {
    navigation = navigation.then(async () => {
        if (week !== currentWeek) return;
        try {
            await request('update_current_week.php', { action: 'update_week', week });
            navigationError = false;
        } catch { navigationError = true; }
        paintScheduleStatus();
    });
}

function navigateToWeek(week, remember = true) {
    if (!Number.isSafeInteger(week) || week < 1 || week === currentWeek) return;
    flushDrafts();
    currentWeek = week;
    updateWeekDisplay();
    if (remember) rememberWeek(week);
    document.dispatchEvent(new CustomEvent('schedule:week', { detail: { remember } }));
    loadScheduleData();
}

function paint(input, draft) {
    input.classList.toggle('saving', !!draft && !draft.error);
    input.classList.toggle('error', !!draft?.error);
}

function offerPunctuationReview(input, week, suggestion) {
    if (input.readOnly || typeof suggestion !== 'string' || input.value === suggestion) return;
    const button = document.createElement('button');
    button.className = 'schedule-punctuation';
    button.type = 'button';
    button.textContent = 'Review punctuation';
    button.addEventListener('click', () => {
        if (currentWeek !== week || input.disabled || input.value !== input.dataset.original) return;
        const { character, day, block } = input.dataset;
        if (!confirm(`Week ${week}, ${character}, ${day}, ${block}\n\nCurrent text\n${input.value}\n\nSuggested text\n${suggestion}\n\nSave this change to this block only?`)) return;
        input.value = suggestion;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
    });
    input.after(button);
}

async function loadScheduleData() {
    const generation = ++loadGeneration, week = currentWeek;
    savedDuringLoad.clear();
    loading = true;
    loadError = false;
    checkFailed = false;
    planStamp = '';
    document.querySelectorAll('.schedule-punctuation').forEach(button => button.remove());
    inputs().forEach(input => { input.disabled = true; input.value = ''; paint(input, null); });
    weekRolls = [];
    document.dispatchEvent(new Event('schedule:loaded'));
    paintScheduleStatus();
    try {
        const data = await request('get_schedule.php', { action: 'load', week });
        if (generation !== loadGeneration) return;
        if (Number(data.week) !== week || !data.schedules) throw new Error('Wrong schedule response');
        lastScheduleData = data.schedules;
        weekRolls = data.rolls;
        planStamp = data.stamp || '';
        inputs().forEach(input => {
            const { character, day, block } = input.dataset;
            const key = keyFor({ character, week, day, block });
            const draft = drafts.get(key);
            const original = savedDuringLoad.get(key) ?? data.schedules[character]?.[day]?.[block] ?? '';
            input.dataset.original = original;
            input.value = draft?.value ?? original;
            input.disabled = false;
            if (!draft && !savedDuringLoad.has(key)) offerPunctuationReview(input, week, data.suggestions?.[character]?.[day]?.[block]);
            paint(input, draft);
            autoResize(input);
        });
        document.dispatchEvent(new Event('schedule:loaded'));
    } catch {
        if (generation === loadGeneration) loadError = true;
    } finally {
        if (generation === loadGeneration) { loading = false; savedDuringLoad.clear(); paintScheduleStatus(); }
    }
}

// Compare only this user's visible week. Never replace an active editor, a
// local draft or the result of a write completed while the read was in flight.
async function checkPlans() {
    if (checkingPlans || loading || loadError || document.hidden || !navigator.onLine) return;
    if (window.frameElement && !window.frameElement.getClientRects().length) return;
    const generation = loadGeneration, week = currentWeek, before = writes;
    checkingPlans = true;
    try {
        const data = await request('get_schedule.php', { action: 'load', week, stamp: planStamp });
        if (generation !== loadGeneration || before !== writes || Number(data.week) !== week) return;
        checkFailed = false;
        if (data.unchanged) return;
        if (!data.schedules) throw new Error('Missing schedule');
        let skipped = false;
        inputs().forEach(input => {
            const { character, day, block } = input.dataset;
            const value = data.schedules[character]?.[day]?.[block];
            if (typeof value !== 'string') return;
            if ((input === document.activeElement && document.hasFocus()) || drafts.has(keyFor({ character, week, day, block }))) {
                skipped = true;
                return;
            }
            if (input.nextElementSibling?.classList.contains('schedule-punctuation')) input.nextElementSibling.remove();
            if (value !== input.dataset.original) {
                input.value = input.dataset.original = value;
                autoResize(input);
            }
            offerPunctuationReview(input, week, data.suggestions?.[character]?.[day]?.[block]);
        });
        lastScheduleData = data.schedules;
        weekRolls = data.rolls;
        planStamp = skipped ? '' : data.stamp || '';
        document.dispatchEvent(new Event('schedule:loaded'));
    } catch {
        if (generation === loadGeneration) checkFailed = true;
    } finally {
        checkingPlans = false;
        paintScheduleStatus();
    }
}

function edit(input) {
    if (input.disabled || input.readOnly) return;
    if (input.nextElementSibling?.classList.contains('schedule-punctuation')) input.nextElementSibling.remove();
    const { character, day, block } = input.dataset;
    const cell = { character, week: currentWeek, day, block };
    const key = keyFor(cell);
    const draft = drafts.get(key) || { ...cell, key, input, original: input.dataset.original ?? '', attempts: 0 };
    draft.value = input.value;
    clearTimeout(draft.timer);
    if (!draft.saving && draft.value === draft.original && !draft.uncertain && !draft.conflict) {
        drafts.delete(key);
    } else {
        drafts.set(key, draft);
        draft.attempts = 0;
        if (!draft.conflict) {
            draft.error = '';
            draft.timer = setTimeout(() => saveDraft(draft), 500);
        }
    }
    paint(input, drafts.get(key));
    paintScheduleStatus();
}

async function saveDraft(draft, explicit = false) {
    if (!draft || draft.saving || drafts.get(draft.key) !== draft) return;
    if (draft.conflict) {
        if (!explicit) return;
        // Each explicit decision still compares against the last server answer.
        const overwrite = confirm(`Week ${draft.week}, ${draft.character}, ${draft.day}, ${draft.block}\nSaved elsewhere: ${draft.current}\nYour draft: ${draft.value}\n\nReplace the saved text with your draft? Cancel keeps your draft here.`);
        if (!overwrite) return;
        draft.original = draft.current;
        draft.conflict = false;
    }
    clearTimeout(draft.timer);
    const { character, week, day, block, value, original, key, input } = draft;
    draft.saving = true;
    draft.error = '';
    paintScheduleStatus();
    let again = false;
    try {
        const result = await request('save_schedule.php', { action: 'save', character, week, day, block, value, original });
        if (result.conflict) {
            draft.conflict = true;
            draft.current = result.current;
            draft.error = 'Changed elsewhere. Click here to compare.';
        } else {
            writes++;
            planStamp = '';
            draft.original = value;
            draft.uncertain = false;
            draft.attempts = 0;
            if (currentWeek === week) {
                input.dataset.original = value;
                if (loading) savedDuringLoad.set(key, value);
            }
            if (draft.value === value) drafts.delete(key);
            else again = true; // Including an edit back to the original value.
        }
    } catch (error) {
        draft.uncertain = true;
        const retry = !error.permanent && ++draft.attempts <= 3;
        draft.error = error.permanent ? error.message : retry ? 'Unsaved. Retrying…' : 'Unsaved. Click to retry.';
        if (retry) draft.timer = setTimeout(() => saveDraft(draft), 2000 * draft.attempts);
    } finally {
        draft.saving = false;
        if (currentWeek === week && !loading) paint(input, drafts.get(key));
        paintScheduleStatus();
        if (again) saveDraft(draft);
    }
}

function flushDrafts(explicit = false) {
    for (const draft of drafts.values()) saveDraft(draft, explicit);
}

function keepSavedVersion() {
    const draft = [...drafts.values()].find(d => d.error);
    if (!draft?.conflict) return;
    const { input, week, current, key } = draft;
    if (!confirm(`Week ${week}, ${draft.character}, ${draft.day}, ${draft.block}\nSaved elsewhere: ${current}\nYour draft: ${draft.value}\n\nDiscard this draft and keep the saved version?`)) return;
    drafts.delete(key);
    planStamp = '';
    if (currentWeek === week && !loading) {
        input.value = input.dataset.original = current;
        paint(input, null);
        autoResize(input);
        document.dispatchEvent(new Event('schedule:loaded'));
    }
    paintScheduleStatus();
    checkPlans();
}

function retry() {
    if (checkFailed) checkPlans();
    if (loadError) loadScheduleData();
    if (navigationError) rememberWeek(currentWeek);
    flushDrafts(true);
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('prevWeekBtn')?.addEventListener('click', () => navigateToWeek(currentWeek - 1));
    document.getElementById('nextWeekBtn')?.addEventListener('click', () => navigateToWeek(currentWeek + 1));
    const progress = document.getElementById('saveStatus');
    progress?.addEventListener('click', retry);
    document.getElementById('useSaved')?.addEventListener('click', keepSavedVersion);
    inputs().forEach(input => {
        const { character, day, block } = input.dataset;
        if (!input.hasAttribute('aria-label')) input.setAttribute('aria-label', `${character}, ${day}, ${block}`);
        input.addEventListener('input', () => { edit(input); autoResize(input); });
        input.addEventListener('blur', () => {
            if (!input.disabled) saveDraft(drafts.get(keyFor({ ...input.dataset, week: currentWeek })));
        });
    });
    updateWeekDisplay();
    if (!loadGeneration) loadScheduleData();
});

document.addEventListener('keydown', e => {
    if (document.getElementById('timeDialog')?.open) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        retry();
    } else if ((e.altKey || e.ctrlKey) && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        navigateToWeek(currentWeek + (e.key === 'ArrowRight' ? 1 : -1));
    }
});
window.addEventListener('offline', paintScheduleStatus);
window.addEventListener('online', () => {
    flushDrafts();
    if (loadError) loadScheduleData();
    if (navigationError) rememberWeek(currentWeek);
    paintScheduleStatus();
});
window.scheduleCanLeave = () => {
    flushDrafts();
    return drafts.size === 0;
};
window.addEventListener('beforeunload', event => {
    if (!drafts.size) return;
    flushDrafts();
    event.preventDefault();
    event.returnValue = '';
});

function updateWeekDisplay() {
    const weekNumberElement = document.getElementById('currentWeekNumber');
    const prevBtn = document.getElementById('prevWeekBtn');
    
    if (weekNumberElement) {
        weekNumberElement.textContent = currentWeek;
    }
    
    if (prevBtn) {
        prevBtn.disabled = currentWeek <= 1;
    }
}

function autoResize(textarea) {
    if (!textarea.getClientRects().length) return;
    textarea.style.height = 'auto';
    textarea.style.height = Math.ceil(textarea.scrollHeight + 2) + 'px';
}

function updateSaveStatus(message, type) {
    const statusElement = document.getElementById('saveStatus');
    if (statusElement) {
        statusElement.textContent = message;
        statusElement.className = `save-status ${type}`;
    }
}

// ===== DEVELOPMENT HELPERS =====
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    // Add some development logging
    console.log('Schedule system running in development mode');
    
    // Expose some functions globally for debugging
    window.scheduleDebug = {
        loadData: loadScheduleData,
        isGM: isGM,
        currentUser: currentUser,
        currentWeek: () => currentWeek,
        navigateToWeek: navigateToWeek,
        lastData: () => lastScheduleData
    };
}
