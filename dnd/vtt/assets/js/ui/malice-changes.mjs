// Malice changes on their way to the server. Pure: no board, no page.
//
// Brandon, October 12, 2026: "Malace sometimes pops back or doenst work right. make sure it comes and goes
// correctly. and doesnt pop back."
//
// A change used to be sent as "set Malice to N", N being the page's own copy. Any combat news that arrived before
// the answer overwrote that copy with the old number (the pop back), and any other combat change the page sent in
// that moment carried the old number to the server, which kept it (the pop back that stayed). A second Director
// page did the same to the first.
//
// A change is now sent as an amount, one at a time, and the server does the sum (combat.patch, maliceDelta). While
// any of this page's changes is unanswered the pips keep the number the Director means. Every stored number heard
// meanwhile is kept aside, newest by the combat's own count of changes (its sequence). When the last change has
// been answered the newest is shown: it includes this page's changes and anything another page did in between.
//
//   submit(amount, context) sends one amount with its original scene, encounter and action.
//   show(value)           the page shows this number (called when the last change has been answered).
//   failed(error)         a change was not taken.
export function createMaliceChanges({ submit, show = () => {}, failed = () => {} } = {}) {
  const waiting = [];
  let flight = null, newest = null, generation = 0;
  const hear = (value, sequence) => {
    if (!Number.isFinite(value)) return;
    const at = Number.isFinite(sequence) ? sequence : 0;
    if (!newest || at >= newest.sequence) newest = { value: Math.max(0, Math.trunc(value)), sequence: at };
  };
  function next() {
    if (flight || !waiting.length) return;
    const { amount, context } = waiting.shift();
    const epoch = generation;
    flight = Promise.resolve().then(() => epoch === generation && submit(amount, context))
      .then((stored) => {
        if (epoch !== generation) return false;
        if (stored) hear(Number(stored.malice), Number(stored.sequence));
        return true;
      }, (error) => {
        if (epoch === generation) { waiting.length = 0; failed(error); }
        return false;
      })
      .finally(() => {
        if (epoch !== generation) return;
        flight = null;
        if (waiting.length) next();
        else if (newest) show(newest.value);
      });
  }
  return {
    send(amount, context = null) {
      const whole = Math.trunc(Number(amount) || 0);
      if (!whole) return;
      const last = waiting.at(-1);
      // Adjacent pip clicks may combine. Each ability and its refund keep their own place in History.
      if (last && !context?.tag?.undoGroup && JSON.stringify(last.context) === JSON.stringify(context)) {
        last.amount += whole;
        if (!last.amount) waiting.pop();
      } else waiting.push({ amount: whole, context });
      next();
    },
    async settled() {
      while (flight) if (!await flight) return false;
      return true;
    },
    heard(value, sequence) { hear(Number(value), Number(sequence)); return flight || waiting.length ? null : newest?.value ?? null; },
    reset() { generation++; flight = null; waiting.length = 0; newest = null; },
    get busy() { return Boolean(flight || waiting.length); },
  };
}
