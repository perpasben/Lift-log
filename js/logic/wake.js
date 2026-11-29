// Keeps the screen on while you are using the app, and lets it sleep after `idleMs` with no interaction.
// The browser's Screen Wake Lock is released by the browser when the page is hidden, so it is asked for again when you come back.
export function createWake({ request, idleMs = 5 * 60 * 1000, setT = setTimeout, clearT = clearTimeout }) {
  let lock = null, timer = null, pending = false, visible = true;
  const drop = () => { const l = lock; lock = null; if (l) Promise.resolve(l.release?.()).catch(() => {}); };
  const acquire = async () => {
    if (lock || pending || !visible) return;
    pending = true;
    try {
      const l = await request();
      if (!visible || !timer) Promise.resolve(l.release?.()).catch(() => {}); // went idle or hidden while we were asking
      else { lock = l; l.addEventListener?.('release', () => { if (lock === l) lock = null; }); }
    } catch { /* not allowed right now (e.g. low battery): try again on the next interaction */ }
    pending = false;
  };
  const arm = () => { clearT(timer); timer = setT(() => { timer = null; drop(); }, idleMs); };
  return {
    /** Call on any touch, key press or scroll. */
    activity() { arm(); acquire(); },
    /** Call with true when the app becomes visible, false when it is hidden. */
    visibility(v) { visible = v; if (v) { arm(); acquire(); } else { clearT(timer); timer = null; drop(); } },
    get held() { return !!lock; },
  };
}
