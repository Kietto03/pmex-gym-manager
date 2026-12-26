/* ═══════════════════════════════════════════════════════════════
   Keeping a live connection. The Realtime library joins again by itself after a network drop, but a channel the
   server closes (the sign-in expired while a phone slept, a restart) stays closed for good: status CLOSED. This
   opens a new one, waiting a little longer after each failed try, at once when asked (back on the app, back online).
   No DOM, no network. Tested in test/live.test.mjs.
     connect(status) → a promise of { close() }, calling status('SUBSCRIBED' | 'CLOSED' | …) as things happen
   ═══════════════════════════════════════════════════════════════ */
export function keepLive(connect, { status = () => {}, opened = () => {}, waits = [1000, 3000, 10000, 30000] } = {}) {
  let cur = null, gen = 0, tries = 0, timer = null, stopped = false;
  const again = () => { if (!stopped && !timer) timer = setTimeout(open, waits[Math.min(tries++, waits.length - 1)]); };
  async function open() {
    const mine = ++gen, live = () => !stopped && mine === gen;   // what an older connection still says is ignored
    clearTimeout(timer); timer = null;
    try {
      const old = cur; cur = null;
      await old?.close();   // gone before the same channels are opened again
      if (!live()) return;
      const c = await connect(st => {
        if (!live()) return;
        if (st === 'SUBSCRIBED') tries = 0;
        status(st);
        if (st === 'CLOSED') again();
      });
      if (!live()) { c.close(); return; }
      cur = c;
      opened(c);
    } catch (e) {
      if (!live()) return;
      console.warn('no live connection:', e);
      status('CLOSED'); again();
    }
  }
  return {
    ready: open(),
    retry() { if (timer) open(); },   // closed and waiting: try now
    close() { stopped = true; clearTimeout(timer); timer = null; const c = cur; cur = null; return c?.close(); },
  };
}
