// Runs tasks one at a time, in order.
//
// Each change to a shared record carries the revision the sender believes the record is at. Two
// changes sent at once both carry the same revision, and the server refuses the second. Sending
// them one after the other lets the second read the revision the first has just produced.
// Only a running task can stall. Commands with their own network deadlines use
// stallMs: 0 so even a retry or a slow acknowledgement stays ordered.
export function createSerialQueue({ stallMs = 20000, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let tail = Promise.resolve();
  return function enqueue(task) {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const run = tail.then(async () => {
      const timer = stallMs > 0 ? setTimer(release, stallMs) : null;
      try {
        return await task();
      } finally {
        if (timer !== null) clearTimer(timer);
        release();
      }
    });
    tail = gate;
    // Keep the queue usable if a fire-and-forget caller ignores a rejected task.
    run.catch(() => {});
    return run;
  };
}
