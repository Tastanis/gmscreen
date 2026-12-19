/* One small clock per Table. The embedded planner shares the same connection.
   Standalone planners follow the clock but never receive window requests. */
(function () {
  'use strict';
  const table = window.TABLE_CONFIG;
  const config = table?.party || window.SCHEDULE_CONFIG?.party || window.CAMPAIGN_CONFIG?.party;
  if (!config || /[?&]mock\b/.test(location.search)) return;
  if (!table && window.parent !== window) {
    try {
      const parentClock = window.parent.PartyTime;
      if (parentClock?.user === config.user && parentClock.selection) {
        window.PartyTime = parentClock;
        return;
      }
    } catch (_) { /* A standalone page in another host uses its own connection. */ }
  }

  const { days, labels, targets, user, snapshot } = config;
  const blocks = Object.keys(labels);
  // Browsing dates must never publish a clock change.
  function shift(at, offset) {
    const index = blocks.indexOf(at.block) + offset;
    const day = days.indexOf(at.day) + Math.floor(index / blocks.length);
    const week = at.week + Math.floor(day / days.length);
    if (week < 1 || !Number.isSafeInteger(week)) return null;
    return { week, day: days[(day % days.length + days.length) % days.length],
      block: blocks[(index % blocks.length + blocks.length) % blocks.length] };
  }
  function selection(query) {
    const params = new URLSearchParams(query);
    const week = Number(params.get('week')), day = params.get('day'), block = params.get('block');
    return Number.isSafeInteger(week) && week > 0 && days.includes(day) && blocks.includes(block)
      ? { week, day, block } : null;
  }
  let clock = snapshot?.clock || null, sequence = snapshot?.sequence ?? null;
  let status = clock ? '' : 'Connecting to party time…';
  let receiver, timer, polling, failures = 0, started = false, pending = false;
  const listeners = new Set();
  const describe = value => value ? `Week ${value.week} · ${value.day[0].toUpperCase() + value.day.slice(1)} · ${labels[value.block]}${value.block === 'block3' ? ' (half block)' : ''}` : 'Party time unavailable';
  function notify() {
    for (const listener of listeners) listener(clock, status, pending);
  }
  function accept(next) {
    if (!next?.clock || !Number.isSafeInteger(next.sequence)) throw new Error('Missing clock');
    const changed = !clock || next.clock.revision > clock.revision;
    if (changed) clock = next.clock;
    if (receiver && sequence !== null && next.sequence > sequence) {
      for (const event of next.windows) {
        if (event.sequence <= sequence || !targets.includes(event.target)) continue;
        sequence = event.sequence;
        receiver(event.target);
      }
    }
    sequence = Math.max(sequence ?? 0, next.sequence);
    const recovering = status !== '';
    status = '';
    failures = 0;
    if (changed || recovering) notify();
  }
  async function request(command) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const since = !command && receiver && sequence !== null ? '?since=' + sequence : '';
    try {
      const response = await fetch('/dnd/table/party.php' + since, {
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: { 'X-Table-User': user, ...(command && { 'Content-Type': 'application/json' }) },
        method: command ? 'POST' : 'GET', body: command ? JSON.stringify(command) : undefined,
      });
      const result = await response.json();
      if (response.status === 401) {
        status = 'Session changed. Reload the Table.';
        notify();
      }
      if (result.snapshot) accept(result.snapshot);
      if (!response.ok || !result.success || !result.snapshot) {
        const error = new Error(result.error || 'Unable to reach the Table.');
        error.rejected = true;
        throw error;
      }
    } finally { clearTimeout(timeout); }
  }
  function offline() {
    if (!status || status.startsWith('Connecting')) {
      status = clock ? 'Reconnecting. Showing the last known time.' : 'Party time unavailable. Retrying…';
      notify();
    }
  }
  async function refresh() {
    if (polling || !started) return;
    clearTimeout(timer);
    polling = true;
    try {
      await request();
    } catch (_) {
      failures++;
      offline();
    } finally {
      polling = false;
      const wait = document.hidden ? 12000 : receiver ? 2000 : 4000;
      timer = setTimeout(refresh, Math.min(30000, wait * 2 ** Math.min(failures, 4)));
    }
  }
  async function send(command) {
    try {
      await request(command);
    } catch (error) {
      if (error.rejected) throw error;
      // A failed response could still mean a successful write. Never repeat
      // an advance or reopen everyone's windows automatically.
      offline();
      refresh();
      throw new Error(command.action === 'open' ? 'Could not confirm the window request.' : 'Could not confirm the change. Check party time before retrying.');
    }
  }
  window.PartyTime = {
    user, days, blocks, labels, targets, describe, refresh, shift, selection,
    icon(block) { return `<svg aria-hidden="true" viewBox="0 0 24 24">${config.icons?.[block] || ''}</svg>`; },
    get clock() { return clock; },
    get status() { return status; },
    get pending() { return pending; },
    isStart(at) { return at.week === 1 && at.day === days[0] && at.block === 'block1'; },
    start(openWindow) {
      if (table && !table.isGM && openWindow) receiver = openWindow;
      if (started) return;
      started = true;
      window.addEventListener('online', refresh);
      window.addEventListener('offline', offline);
      window.addEventListener('pageshow', refresh);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
      refresh();
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(clock, status, pending);
      return () => listeners.delete(listener);
    },
    open(target) { return send({ action: 'open', target }); },
    async change(command) {
      if (pending || !clock || status) throw new Error(status || 'Wait for the current change to finish.');
      pending = true;
      notify();
      try { await send({ revision: clock.revision, ...command }); }
      finally { pending = false; notify(); }
    },
  };
}());
