/* ============================================================
   Smart alert sounds — synthesised with the Web Audio API
   (no audio files needed). Browsers only allow audio after a
   user gesture, so pending sounds are played on the first click.
   ============================================================ */
(function () {
  'use strict';
  let ctx = null;
  let pending = null;

  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    return ctx;
  }

  function tone(c, freq, start, dur, type, vol) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(c.destination);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  const patterns = {
    // gentle three-note rising chime: something is coming up
    due: [[523.25, 0, 0.35], [659.25, 0.16, 0.35], [783.99, 0.32, 0.6]],
    // double "ding-dong" repeated: within 2 days
    urgent: [[880, 0, 0.3], [659.25, 0.22, 0.4], [880, 0.6, 0.3], [659.25, 0.82, 0.5]],
    // insistent alarm: already expired
    overdue: [[988, 0, 0.14, 'square'], [740, 0.16, 0.14, 'square'], [988, 0.32, 0.14, 'square'], [740, 0.48, 0.14, 'square'], [988, 0.64, 0.14, 'square'], [740, 0.8, 0.3, 'square']],
    success: [[659.25, 0, 0.18], [987.77, 0.1, 0.35]],
    click: [[1200, 0, 0.06, 'triangle']],
  };

  function play(name) {
    const s = window.Store && Store.data ? Store.data.settings : { sound: true, volume: 0.6 };
    if (!s.sound) return;
    const c = getCtx(); if (!c) return;
    if (c.state === 'suspended') {
      pending = name;
      c.resume().then(() => { if (c.state === 'running' && pending) { const p = pending; pending = null; play(p); } }).catch(() => {});
      return;
    }
    const vol = Math.max(0.02, Math.min(1, Number(s.volume) || 0.6)) * (name === 'overdue' ? 0.18 : 0.35);
    const t0 = c.currentTime + 0.03;
    (patterns[name] || patterns.due).forEach(([f, at, dur, type]) => tone(c, f, t0 + at, dur, type, vol));
  }

  // unlock audio on first interaction and play anything that was queued
  function unlock() {
    const c = getCtx();
    if (c && c.state === 'suspended') c.resume().then(() => { if (pending) { const p = pending; pending = null; play(p); } });
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));

  window.Sound = {
    play,
    isBlocked() { const c = getCtx(); return !!c && c.state === 'suspended'; },
  };
})();
